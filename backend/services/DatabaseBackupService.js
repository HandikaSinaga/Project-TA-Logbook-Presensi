import fs from "fs/promises";
import { createReadStream, createWriteStream } from "fs";
import path from "path";
import crypto from "crypto";
import zlib from "zlib";
import { StringDecoder } from "string_decoder";
import { pipeline } from "stream/promises";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";
import cron from "node-cron";
import db from "../database/db.js";
import models from "../models/index.js";

const { AppSetting } = models;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKUP_DIR = path.resolve(__dirname, "../storage/backups");
const UPLOAD_TMP_DIR = path.join(BACKUP_DIR, ".uploads");
const META_FILE = path.join(BACKUP_DIR, "backups-meta.json");
const AUDIT_FILE = path.join(BACKUP_DIR, "backup-audit.log.jsonl");

const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}\.sql(\.gz)?$/;
const VALID_TABLE_RE = /^[a-zA-Z0-9_]+$/;
const BATCH_SIZE = 500;
const MAX_SQL_BYTES = 500 * 1024 * 1024; // 500 MB uncompressed safety cap (streamed, anti zip-bomb)
const MAX_AUDIT_ENTRIES = 500;
const MAX_AUDIT_DISK_ENTRIES = 5000;
const AUDIT_ROTATE_BYTES = 2 * 1024 * 1024; // Trim audit log when exceeding 2 MB
const EXACT_COUNT_ROW_THRESHOLD = 50000; // Use information_schema approx_rows above 50k rows

const toJakartaYMD = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(d);
};

let backupCronJob = null;
let operationLock = null; // Exclusive lock name when backup/restore is running

const withExclusiveLock = async (opName, fn) => {
    if (operationLock) {
        const err = new Error(
            `Operasi database lain (${operationLock}) sedang berjalan. Tunggu beberapa detik hingga selesai.`,
        );
        err.statusCode = 409;
        throw err;
    }
    operationLock = opName;
    try {
        return await fn();
    } finally {
        operationLock = null;
    }
};

const getDbConfig = () => ({
    host: process.env.DB_HOST || "127.0.0.1",
    port: parseInt(process.env.DB_PORT || "3306", 10),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME,
    timezone: "+07:00",
    dateStrings: true,
    multipleStatements: false, // Hard lock: never allow multi-statement injection
});

const ensureBackupDir = async () => {
    await fs.mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });
};

const ensureUploadTmpDir = async () => {
    await fs.mkdir(UPLOAD_TMP_DIR, { recursive: true, mode: 0o700 });
    return UPLOAD_TMP_DIR;
};

const getBackupExtension = (filename) => {
    const lower = String(filename || "").toLowerCase();
    if (lower.endsWith(".sql.gz")) return ".sql.gz";
    if (lower.endsWith(".sql")) return ".sql";
    return null;
};

const sanitizeBaseName = (rawName) => {
    if (!rawName || typeof rawName !== "string") return "";
    let clean = rawName.trim();
    clean = clean.replace(/\.sql\.gz$/i, "").replace(/\.(sql|gz)$/i, "");
    clean = clean
        .replace(/\s+/g, "-")
        .replace(/[^a-zA-Z0-9._-]/g, "")
        .replace(/\.{2,}/g, ".")
        .replace(/[-_]{2,}/g, "-")
        .replace(/^[._-]+|[._-]+$/g, "")
        .slice(0, 80);
    return clean;
};

const assertSafeBackupPath = async (filename, { mustExist = false } = {}) => {
    if (
        !filename ||
        typeof filename !== "string" ||
        filename.includes("\0") ||
        filename.includes("..") ||
        filename.includes("/") ||
        filename.includes("\\") ||
        !SAFE_FILENAME_RE.test(filename)
    ) {
        const err = new Error("Nama file backup tidak valid");
        err.statusCode = 400;
        throw err;
    }
    const resolved = path.resolve(BACKUP_DIR, filename);
    if (!resolved.startsWith(BACKUP_DIR + path.sep)) {
        const err = new Error("Akses file tidak diizinkan");
        err.statusCode = 400;
        throw err;
    }

    if (mustExist) {
        const lstat = await fs.lstat(resolved).catch(() => null);
        if (!lstat) {
            const err = new Error("File backup tidak ditemukan");
            err.statusCode = 404;
            throw err;
        }
        if (lstat.isSymbolicLink() || !lstat.isFile()) {
            const err = new Error("Akses file tidak diizinkan");
            err.statusCode = 403;
            throw err;
        }
    }

    return resolved;
};

const readMetaMap = async () => {
    await ensureBackupDir();
    try {
        const raw = await fs.readFile(META_FILE, "utf8");
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
        return {};
    }
};

const writeMetaMap = async (map) => {
    await ensureBackupDir();
    const tmpFile = `${META_FILE}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(map, null, 2), {
        encoding: "utf8",
        mode: 0o600,
    });
    await fs.rename(tmpFile, META_FILE);
};

// ================= IMMUTABLE SECURITY AUDIT LOG =================

const appendAuditLog = async ({
    action,
    status = "success", // "success" | "blocked" | "failed"
    target = "",
    detail = "",
    actor = null,
    ip = "",
}) => {
    try {
        await ensureBackupDir();
        const entry = {
            id: crypto.randomUUID(),
            timestamp: new Date().toISOString(),
            action,
            status,
            target: String(target || "").slice(0, 150),
            detail: String(detail || "").slice(0, 260),
            actor: actor
                ? {
                      id: actor.id,
                      name: actor.name,
                      email: actor.email || "",
                  }
                : { id: null, name: "Sistem Otomatis", email: "" },
            ip: String(ip || "").slice(0, 64),
        };
        await fs.appendFile(AUDIT_FILE, `${JSON.stringify(entry)}\n`, {
            encoding: "utf8",
            mode: 0o600,
        });

        // Opportunistic log rotation so audit file never grows unbounded on disk
        const st = await fs.stat(AUDIT_FILE).catch(() => null);
        if (st && st.size > AUDIT_ROTATE_BYTES) {
            const raw = await fs.readFile(AUDIT_FILE, "utf8");
            const lines = raw.trim().split("\n").filter(Boolean);
            if (lines.length > MAX_AUDIT_DISK_ENTRIES) {
                const trimmed = `${lines.slice(-MAX_AUDIT_DISK_ENTRIES).join("\n")}\n`;
                const tmpAudit = `${AUDIT_FILE}.tmp`;
                await fs.writeFile(tmpAudit, trimmed, {
                    encoding: "utf8",
                    mode: 0o600,
                });
                await fs.rename(tmpAudit, AUDIT_FILE);
            }
        }
    } catch (err) {
        console.error("[DatabaseBackup.audit] Failed writing audit:", err.message);
    }
};

const readAllAuditEntries = async () => {
    await ensureBackupDir();
    try {
        const raw = await fs.readFile(AUDIT_FILE, "utf8");
        const lines = raw.trim().split("\n").filter(Boolean);
        const parsed = [];
        for (let i = lines.length - 1; i >= 0; i--) {
            try {
                parsed.push(JSON.parse(lines[i]));
            } catch {
                // Skip malformed line
            }
        }
        return parsed;
    } catch {
        return [];
    }
};

const getAuditLogs = async (limit = 100) => {
    const all = await readAllAuditEntries();
    return all.slice(0, Math.min(limit, MAX_AUDIT_ENTRIES));
};

const getAuditSummary = async () => {
    const all = await readAllAuditEntries();
    let blockedCount = 0;
    let failedCount = 0;
    for (const item of all) {
        if (item.status === "blocked") blockedCount++;
        else if (item.status === "failed") failedCount++;
    }
    return {
        total: all.length,
        blockedCount,
        failedCount,
    };
};

const queryAuditLogs = async ({
    page = 1,
    limit = 20,
    search = "",
    status = "",
    action = "",
    start_date = "",
    end_date = "",
} = {}) => {
    const all = await readAllAuditEntries();
    const q = String(search || "").trim().toLowerCase();
    const statusFilter = String(status || "").trim().toLowerCase();
    const actionFilter = String(action || "").trim().toUpperCase();
    const startDate = String(start_date || "").trim().slice(0, 10);
    const endDate = String(end_date || "").trim().slice(0, 10);

    const filtered = all.filter((log) => {
        if (statusFilter && statusFilter !== "all" && log.status !== statusFilter) {
            return false;
        }
        if (actionFilter && actionFilter !== "ALL" && log.action !== actionFilter) {
            return false;
        }
        if (startDate || endDate) {
            const ymd = toJakartaYMD(log.timestamp);
            if (!ymd) return false;
            if (startDate && ymd < startDate) return false;
            if (endDate && ymd > endDate) return false;
        }
        if (q) {
            const hay = [
                log.action,
                log.target,
                log.detail,
                log.actor?.name,
                log.actor?.email,
                log.ip,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const totalRecords = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / safeLimit));
    const safePage = Math.min(Math.max(1, parseInt(page, 10) || 1), totalPages);
    const offset = (safePage - 1) * safeLimit;

    return {
        items: filtered.slice(offset, offset + safeLimit),
        pagination: {
            page: safePage,
            limit: safeLimit,
            total_records: totalRecords,
            total_pages: totalPages,
        },
    };
};

const computeFileSha256 = async (filePath) => {
    const hash = crypto.createHash("sha256");
    await new Promise((resolve, reject) => {
        const rs = createReadStream(filePath);
        rs.on("data", (chunk) => hash.update(chunk));
        rs.on("end", resolve);
        rs.on("error", reject);
    });
    return hash.digest("hex");
};

const formatReadableJakartaStamp = () => {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    })
        .formatToParts(now)
        .reduce((acc, p) => {
            acc[p.type] = p.value;
            return acc;
        }, {});
    return `${parts.year}-${parts.month}-${parts.day}_${parts.hour}-${parts.minute}-${parts.second}`;
};

const escapeSqlValue = (val) => {
    if (val === null || val === undefined) return "NULL";
    if (Buffer.isBuffer(val)) return `0x${val.toString("hex")}`;
    if (typeof val === "object" && !(val instanceof Date)) {
        return mysql.escape(JSON.stringify(val));
    }
    return mysql.escape(val);
};

/**
 * Split a SQL dump into individual executable statements while safely
 * ignoring semicolons inside single-quoted, double-quoted, backtick strings,
 * or SQL comments (-- ... and /* ... *\/).
 */
export const splitSqlStatements = (sqlText) => {
    const statements = [];
    let current = "";
    let inSingle = false;
    let inDouble = false;
    let inBacktick = false;
    let inLineComment = false;
    let inBlockComment = false;

    const len = sqlText.length;
    for (let i = 0; i < len; i++) {
        const ch = sqlText[i];
        const next = i + 1 < len ? sqlText[i + 1] : "";

        if (inLineComment) {
            if (ch === "\n") {
                inLineComment = false;
                current += ch;
            }
            continue;
        }

        if (inBlockComment) {
            if (ch === "*" && next === "/") {
                inBlockComment = false;
                i++;
            }
            continue;
        }

        if (!inSingle && !inDouble && !inBacktick) {
            if (
                ch === "-" &&
                next === "-" &&
                (i + 2 >= len || /\s/.test(sqlText[i + 2]))
            ) {
                inLineComment = true;
                i++;
                continue;
            }
            if (ch === "#") {
                inLineComment = true;
                continue;
            }
            if (ch === "/" && next === "*") {
                if (sqlText[i + 2] !== "!") {
                    inBlockComment = true;
                    i++;
                    continue;
                }
            }
        }

        if (ch === "'" && !inDouble && !inBacktick) {
            current += ch;
            if (inSingle) {
                if (next === "'") {
                    current += next;
                    i++;
                } else {
                    inSingle = false;
                }
            } else {
                inSingle = true;
            }
            continue;
        }

        if (ch === '"' && !inSingle && !inBacktick) {
            current += ch;
            if (inDouble) {
                if (next === '"') {
                    current += next;
                    i++;
                } else {
                    inDouble = false;
                }
            } else {
                inDouble = true;
            }
            continue;
        }

        if (ch === "`" && !inSingle && !inDouble) {
            inBacktick = !inBacktick;
            current += ch;
            continue;
        }

        if (ch === "\\" && (inSingle || inDouble)) {
            current += ch;
            if (i + 1 < len) {
                current += next;
                i++;
            }
            continue;
        }

        if (ch === ";" && !inSingle && !inDouble && !inBacktick) {
            const trimmed = current.trim();
            if (trimmed.length > 0) {
                statements.push(trimmed);
            }
            current = "";
            continue;
        }

        current += ch;
    }

    const tail = current.trim();
    if (tail.length > 0) {
        statements.push(tail);
    }

    return statements;
};

/**
 * Strip single/double quoted string literals before running security regex scans
 * so benign text inside logbook descriptions (e.g. "how to use grant") never
 * causes false positives, while real SQL keywords outside quotes are strictly caught!
 */
const stripSqlStringLiterals = (stmt) =>
    stmt
        .replace(/'(?:\\.|''|[^'\\])*'/g, "''")
        .replace(/"(?:\\.|""|[^"\\])*"/g, '""');

const FORBIDDEN_SQL_PATTERNS = [
    { re: /\bINTO\s+(OUTFILE|DUMPFILE)\b/i, reason: "INTO OUTFILE/DUMPFILE dilarang" },
    { re: /\bLOAD_FILE\s*\(/i, reason: "Fungsi LOAD_FILE() dilarang" },
    { re: /\bLOAD\s+DATA\b/i, reason: "LOAD DATA INFILE dilarang" },
    { re: /\b(CREATE|ALTER|DROP)\s+(DATABASE|SCHEMA)\b/i, reason: "Manipulasi DATABASE/SCHEMA dilarang" },
    { re: /^\s*USE\s+/i, reason: "Perpindahan database (USE) dilarang" },
    { re: /\b(CREATE|ALTER|DROP|RENAME)\s+USER\b/i, reason: "Manipulasi USER MySQL dilarang" },
    { re: /^\s*(GRANT|REVOKE)\b/i, reason: "Perintah GRANT/REVOKE dilarang" },
    { re: /\bSET\s+(GLOBAL|PERSIST|PERSIST_ONLY|PASSWORD)\b/i, reason: "SET GLOBAL/PERSIST/PASSWORD dilarang" },
    { re: /\b(INSTALL|UNINSTALL)\s+(PLUGIN|COMPONENT)\b/i, reason: "INSTALL PLUGIN/COMPONENT dilarang" },
    { re: /\bCREATE\s+(DEFINER\s*=\s*\S+\s+)?(FUNCTION|PROCEDURE|TRIGGER|EVENT)\b/i, reason: "Pembuatan routine/trigger/event tidak diizinkan saat restore" },
    { re: /^\s*SHUTDOWN\b/i, reason: "Perintah SHUTDOWN dilarang" },
    { re: /\bmysql\.(user|db|tables_priv|global_priv)\b/i, reason: "Akses tabel sistem mysql.* dilarang" },
    { re: /\binformation_schema\b/i, reason: "Modifikasi information_schema dilarang" },
];

const ALLOWED_STATEMENT_PREFIXES = [
    /^SET\s+(NAMES|TIME_ZONE|FOREIGN_KEY_CHECKS|SQL_MODE|CHARACTER_SET_CLIENT|CHARACTER_SET_RESULTS|COLLATION_CONNECTION|UNIQUE_CHECKS|AUTOCOMMIT|SQL_NOTES)\b/i,
    /^\/\*!\d+\s+SET\s+/i,
    /^DROP\s+TABLE\s+IF\s+EXISTS\s+`?[a-zA-Z0-9_]+`?$/i,
    /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?[a-zA-Z0-9_]+`?\b/i,
    /^INSERT\s+(?:IGNORE\s+)?INTO\s+`?[a-zA-Z0-9_]+`?\b/i,
    /^REPLACE\s+INTO\s+`?[a-zA-Z0-9_]+`?\b/i,
    /^DROP\s+VIEW\s+IF\s+EXISTS\s+`?[a-zA-Z0-9_]+`?$/i,
    /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:ALGORITHM\s*=\s*\w+\s+)?(?:SQL\s+SECURITY\s+\w+\s+)?VIEW\s+`?[a-zA-Z0-9_]+`?\b/i,
    /^LOCK\s+TABLES\s+`?[a-zA-Z0-9_]+`?\s+(?:WRITE|READ)$/i,
    /^UNLOCK\s+TABLES$/i,
    /^START\s+TRANSACTION$/i,
    /^COMMIT$/i,
];

/**
 * Validate a single SQL statement against denylist + allowlist (shared by batch & streaming paths).
 */
const validateSingleSqlStatement = (rawStmt, stmtIndex) => {
    const codeOnly = stripSqlStringLiterals(rawStmt);

    for (const rule of FORBIDDEN_SQL_PATTERNS) {
        if (rule.re.test(codeOnly)) {
            return {
                ok: false,
                reason: `Diblokir oleh Kebijakan Keamanan SQL (pernyataan #${stmtIndex + 1}): ${rule.reason}`,
                tableName: null,
            };
        }
    }

    const isAllowed = ALLOWED_STATEMENT_PREFIXES.some((re) =>
        re.test(codeOnly),
    );
    if (!isAllowed) {
        const preview = codeOnly.replace(/\s+/g, " ").slice(0, 48);
        return {
            ok: false,
            reason: `Perintah SQL tidak diizinkan pada pernyataan #${stmtIndex + 1} ("${preview}...")`,
            tableName: null,
        };
    }

    const tblMatch = rawStmt.match(
        /^(?:CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?|INSERT\s+(?:IGNORE\s+)?INTO\s+|REPLACE\s+INTO\s+|DROP\s+TABLE\s+IF\s+EXISTS\s+)`?([a-zA-Z0-9_]+)`?/i,
    );
    return {
        ok: true,
        reason: null,
        tableName: tblMatch?.[1] || null,
    };
};

/**
 * SQL Firewall: Strictly validates every statement in a backup/restore SQL file
 * against both denylist (RCE/priv-esc) and allowlist (safe table/data statements).
 */
export const validateSqlStatementsSecurity = (statements) => {
    if (!Array.isArray(statements) || statements.length === 0) {
        return {
            ok: false,
            reason: "File tidak berisi perintah SQL yang valid",
            tables: [],
        };
    }

    const tablesSet = new Set();
    let hasDataOrSchema = false;

    for (let i = 0; i < statements.length; i++) {
        const rawStmt = statements[i].trim();
        if (!rawStmt) continue;

        const check = validateSingleSqlStatement(rawStmt, i);
        if (!check.ok) {
            return { ok: false, reason: check.reason, tables: [] };
        }
        if (check.tableName) {
            tablesSet.add(check.tableName);
            hasDataOrSchema = true;
        }
    }

    if (!hasDataOrSchema) {
        return {
            ok: false,
            reason: "File SQL tidak berisi definisi tabel atau data untuk dipulihkan",
            tables: [],
        };
    }

    return {
        ok: true,
        reason: null,
        tables: Array.from(tablesSet).sort(),
    };
};

/**
 * Canonical content fingerprint of SQL schema + row data.
 * Strips timestamps, session SET commands, and volatile AUTO_INCREMENT counters
 * so two identical DB states ALWAYS yield the exact same SHA-256 fingerprint.
 */
const normalizeStatementForFingerprint = (stmt) => {
    const trimmed = stmt.trim();
    if (
        /^(SET\s+|\/\*!|LOCK\s+TABLES|UNLOCK\s+TABLES|START\s+TRANSACTION|COMMIT)/i.test(
            trimmed,
        )
    ) {
        return null;
    }
    let norm = trimmed.replace(/\s+/g, " ");
    if (/^CREATE\s+TABLE\b/i.test(norm)) {
        norm = norm.replace(/\s+AUTO_INCREMENT=\d+/gi, "");
    }
    return norm;
};

export const computeCanonicalSqlHash = (statements) => {
    const hash = crypto.createHash("sha256");
    let included = 0;
    for (const stmt of statements) {
        const norm = normalizeStatementForFingerprint(stmt);
        if (!norm) continue;
        hash.update(norm);
        hash.update("\n");
        included++;
    }
    return included > 0 ? hash.digest("hex") : null;
};

/**
 * Detect single-column numeric/indexed PRIMARY KEY for O(N) keyset export pagination.
 */
const getSinglePrimaryKeyColumn = async (conn, tableName) => {
    try {
        const [keys] = await conn.query(
            `SHOW KEYS FROM \`${tableName}\` WHERE Key_name = 'PRIMARY'`,
        );
        if (keys.length !== 1) return null;
        const colName = keys[0]?.Column_name;
        if (!colName || !VALID_TABLE_RE.test(colName)) return null;
        return colName;
    } catch {
        return null;
    }
};

/**
 * Stream a table's canonical SQL statements (used identically by createBackup AND live diff check).
 * Uses O(N) keyset pagination on single-column PK tables, falling back to OFFSET for composite/no-PK tables.
 */
const emitTableStatements = async (conn, tableName, onStatement) => {
    const [createRows] = await conn.query(`SHOW CREATE TABLE \`${tableName}\``);
    const createSql =
        createRows[0]?.["Create Table"] || Object.values(createRows[0] || {})[1];

    await onStatement(`DROP TABLE IF EXISTS \`${tableName}\``);
    await onStatement(createSql);

    const pkCol = await getSinglePrimaryKeyColumn(conn, tableName);
    let lastPk = null;
    let offset = 0;
    let rowsCount = 0;

    while (true) {
        let rows;
        if (pkCol) {
            if (lastPk === null) {
                [rows] = await conn.query(
                    `SELECT * FROM \`${tableName}\` ORDER BY \`${pkCol}\` ASC LIMIT ?`,
                    [BATCH_SIZE],
                );
            } else {
                [rows] = await conn.query(
                    `SELECT * FROM \`${tableName}\` WHERE \`${pkCol}\` > ? ORDER BY \`${pkCol}\` ASC LIMIT ?`,
                    [lastPk, BATCH_SIZE],
                );
            }
        } else {
            [rows] = await conn.query(
                `SELECT * FROM \`${tableName}\` LIMIT ? OFFSET ?`,
                [BATCH_SIZE, offset],
            );
        }

        if (!rows.length) break;

        const cols = Object.keys(rows[0]);
        const colList = cols.map((c) => `\`${c}\``).join(", ");
        const valuesSql = rows
            .map(
                (r) => `(${cols.map((c) => escapeSqlValue(r[c])).join(", ")})`,
            )
            .join(",\n");

        await onStatement(
            `INSERT INTO \`${tableName}\` (${colList}) VALUES\n${valuesSql}`,
        );
        rowsCount += rows.length;
        if (pkCol) {
            lastPk = rows[rows.length - 1][pkCol];
        } else {
            offset += rows.length;
        }
        if (rows.length < BATCH_SIZE) break;
    }
    return rowsCount;
};

const computeLiveDatabaseContentHash = async (conn, tableNames) => {
    const [allRows] = await conn.query("SHOW FULL TABLES");
    const existingBaseTables = new Set();
    const existingViews = [];
    for (const row of allRows) {
        const vals = Object.values(row);
        const tName = String(vals[0]);
        const tType = String(vals[1] || "BASE TABLE");
        if (!VALID_TABLE_RE.test(tName)) continue;
        if (tType === "VIEW") existingViews.push(tName);
        else existingBaseTables.add(tName);
    }

    const sortedTargets = [...tableNames].sort();
    // If any target table doesn't exist in live DB yet, live state is definitely different
    for (const t of sortedTargets) {
        if (!existingBaseTables.has(t)) return null;
    }

    const hash = crypto.createHash("sha256");
    for (const t of sortedTargets) {
        await emitTableStatements(conn, t, async (stmt) => {
            const norm = normalizeStatementForFingerprint(stmt);
            if (norm) {
                hash.update(norm);
                hash.update("\n");
            }
        });
    }
    // Include views only if full database comparison
    if (sortedTargets.length === existingBaseTables.size) {
        for (const v of existingViews.sort()) {
            const [vRows] = await conn.query(`SHOW CREATE VIEW \`${v}\``);
            const createViewSql =
                vRows[0]?.["Create View"] || Object.values(vRows[0] || {})[1];
            if (createViewSql) {
                const n1 = normalizeStatementForFingerprint(
                    `DROP VIEW IF EXISTS \`${v}\``,
                );
                const n2 = normalizeStatementForFingerprint(createViewSql);
                if (n1) {
                    hash.update(n1);
                    hash.update("\n");
                }
                if (n2) {
                    hash.update(n2);
                    hash.update("\n");
                }
            }
        }
    }

    return hash.digest("hex");
};

// ================= SCHEDULE SETTINGS =================

const DEFAULT_SCHEDULE = {
    backup_auto_enabled: false,
    backup_schedule_frequency: "daily",
    backup_schedule_time: "02:00",
    backup_schedule_day: 0,
    backup_retention_count: 7,
    backup_compress: true,
};

const getScheduleSettings = async () => {
    const keys = Object.keys(DEFAULT_SCHEDULE);
    const rows = await AppSetting.findAll({
        where: { key: keys },
        raw: true,
    });
    const map = {};
    rows.forEach((r) => {
        map[r.key] = r.value;
    });

    return {
        backup_auto_enabled:
            map.backup_auto_enabled === "true" ||
            map.backup_auto_enabled === true,
        backup_schedule_frequency:
            map.backup_schedule_frequency === "weekly" ? "weekly" : "daily",
        backup_schedule_time: /^\d{2}:\d{2}$/.test(
            map.backup_schedule_time || "",
        )
            ? map.backup_schedule_time
            : DEFAULT_SCHEDULE.backup_schedule_time,
        backup_schedule_day: Math.min(
            6,
            Math.max(0, parseInt(map.backup_schedule_day ?? "0", 10) || 0),
        ),
        backup_retention_count: Math.min(
            90,
            Math.max(1, parseInt(map.backup_retention_count ?? "7", 10) || 7),
        ),
        backup_compress:
            map.backup_compress === undefined
                ? true
                : map.backup_compress === "true" || map.backup_compress === true,
    };
};

const saveScheduleSettings = async (payload) => {
    const current = await getScheduleSettings();
    const next = {
        backup_auto_enabled: Boolean(
            payload.backup_auto_enabled ?? current.backup_auto_enabled,
        ),
        backup_schedule_frequency:
            payload.backup_schedule_frequency === "weekly" ? "weekly" : "daily",
        backup_schedule_time: /^\d{2}:\d{2}$/.test(
            payload.backup_schedule_time || "",
        )
            ? payload.backup_schedule_time
            : current.backup_schedule_time,
        backup_schedule_day: Math.min(
            6,
            Math.max(
                0,
                parseInt(
                    payload.backup_schedule_day ?? current.backup_schedule_day,
                    10,
                ) || 0,
            ),
        ),
        backup_retention_count: Math.min(
            90,
            Math.max(
                1,
                parseInt(
                    payload.backup_retention_count ??
                        current.backup_retention_count,
                    10,
                ) || 7,
            ),
        ),
        backup_compress:
            payload.backup_compress === undefined
                ? current.backup_compress
                : Boolean(payload.backup_compress),
    };

    const descriptions = {
        backup_auto_enabled: "Aktifkan backup database otomatis terjadwal",
        backup_schedule_frequency:
            "Frekuensi jadwal backup otomatis (daily/weekly)",
        backup_schedule_time: "Jam eksekusi backup otomatis (WIB HH:mm)",
        backup_schedule_day: "Hari eksekusi backup mingguan (0=Minggu..6=Sabtu)",
        backup_retention_count: "Jumlah maksimal snapshot otomatis yang disimpan",
        backup_compress:
            "Kompresi hasil backup otomatis menggunakan GZIP (.sql.gz)",
    };

    for (const [key, val] of Object.entries(next)) {
        const strVal = String(val);
        const type =
            typeof val === "boolean"
                ? "boolean"
                : typeof val === "number"
                  ? "number"
                  : "string";
        const [setting, created] = await AppSetting.findOrCreate({
            where: { key },
            defaults: {
                key,
                value: strVal,
                type,
                description: descriptions[key] || "",
            },
        });
        if (!created) {
            await setting.update({ value: strVal, type });
        }
    }

    await startScheduler();
    return next;
};

// ================= DATABASE INSPECTOR =================

const getDatabaseStats = async () => {
    const dbName = process.env.DB_NAME;
    const [[versionRow]] = await db.query("SELECT VERSION() AS version");
    const [tables] = await db.query(
        `SELECT
            TABLE_NAME AS name,
            TABLE_TYPE AS table_type,
            ENGINE AS engine,
            TABLE_ROWS AS approx_rows,
            DATA_LENGTH AS data_bytes,
            INDEX_LENGTH AS index_bytes,
            (COALESCE(DATA_LENGTH, 0) + COALESCE(INDEX_LENGTH, 0)) AS total_bytes,
            TABLE_COLLATION AS collation,
            UPDATE_TIME AS updated_at
        FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = ?
        ORDER BY TABLE_NAME ASC`,
        { replacements: [dbName] },
    );

    const enrichedTables = await Promise.all(
        tables.map(async (t) => {
            const approxRows = Number(t.approx_rows || 0);
            let exactRows = approxRows;
            let isApproxRows = false;
            if (t.table_type === "BASE TABLE" && VALID_TABLE_RE.test(t.name)) {
                if (approxRows <= EXACT_COUNT_ROW_THRESHOLD) {
                    try {
                        const [[cnt]] = await db.query(
                            `SELECT COUNT(*) AS c FROM \`${t.name}\``,
                        );
                        exactRows = Number(cnt?.c || 0);
                    } catch {
                        isApproxRows = true;
                    }
                } else {
                    isApproxRows = true;
                }
            }
            return {
                name: t.name,
                tableType: t.table_type,
                engine: t.engine || "-",
                rows: exactRows,
                isApproxRows,
                dataBytes: Number(t.data_bytes || 0),
                indexBytes: Number(t.index_bytes || 0),
                totalBytes: Number(t.total_bytes || 0),
                collation: t.collation || "-",
                updatedAt: t.updated_at || null,
            };
        }),
    );

    const totalBytes = enrichedTables.reduce((s, t) => s + t.totalBytes, 0);
    const totalRows = enrichedTables.reduce((s, t) => s + t.rows, 0);

    return {
        databaseName: dbName,
        mysqlVersion: versionRow?.version || "MySQL",
        tableCount: enrichedTables.length,
        totalRows,
        totalBytes,
        tables: enrichedTables,
    };
};

const listBackups = async () => {
    await ensureBackupDir();
    const metaMap = await readMetaMap();
    const files = await fs.readdir(BACKUP_DIR);
    const entries = [];

    for (const file of files) {
        if (!SAFE_FILENAME_RE.test(file)) continue;
        const fullPath = path.join(BACKUP_DIR, file);
        try {
            const stat = await fs.lstat(fullPath);
            if (stat.isSymbolicLink() || !stat.isFile()) continue;
            const meta = metaMap[file] || {};
            entries.push({
                filename: file,
                format: file.endsWith(".gz") ? "sql.gz" : "sql",
                type: meta.type || "manual",
                scope: meta.scope || "full",
                note: meta.note || "",
                tables: Array.isArray(meta.tables) ? meta.tables : [],
                tablesCount: meta.tablesCount ?? (meta.tables?.length || 0),
                rowsCount: meta.rowsCount ?? null,
                sizeBytes: stat.size,
                checksumSha256: meta.checksumSha256 || null,
                contentSha256: meta.contentSha256 || null,
                integrityStatus: meta.integrityStatus || (meta.checksumSha256 ? "valid" : null),
                lastVerifiedAt: meta.lastVerifiedAt || meta.createdAt || null,
                createdBy: meta.createdBy || null,
                createdAt: meta.createdAt || stat.birthtime.toISOString(),
                durationMs: meta.durationMs ?? null,
            });
        } catch {
            // Skip unreadable entry
        }
    }

    entries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return entries;
};

const queryBackups = async ({
    page = 1,
    limit = 10,
    search = "",
    type = "all",
    format = "all",
    start_date = "",
    end_date = "",
} = {}) => {
    const all = await listBackups();
    const q = String(search || "").trim().toLowerCase();
    const typeFilter = String(type || "all").trim().toLowerCase();
    const formatFilter = String(format || "all").trim().toLowerCase();
    const startDate = String(start_date || "").trim().slice(0, 10);
    const endDate = String(end_date || "").trim().slice(0, 10);

    const filtered = all.filter((b) => {
        if (typeFilter && typeFilter !== "all" && b.type !== typeFilter) {
            return false;
        }
        if (formatFilter && formatFilter !== "all" && b.format !== formatFilter) {
            return false;
        }
        if (startDate || endDate) {
            const ymd = toJakartaYMD(b.createdAt);
            if (!ymd) return false;
            if (startDate && ymd < startDate) return false;
            if (endDate && ymd > endDate) return false;
        }
        if (q) {
            const hay = [
                b.filename,
                b.note,
                b.createdBy?.name,
                b.createdBy?.email,
                b.checksumSha256,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const totalRecords = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / safeLimit));
    const safePage = Math.min(Math.max(1, parseInt(page, 10) || 1), totalPages);
    const offset = (safePage - 1) * safeLimit;

    return {
        items: filtered.slice(offset, offset + safeLimit),
        pagination: {
            page: safePage,
            limit: safeLimit,
            total_records: totalRecords,
            total_pages: totalPages,
        },
    };
};

const pruneScheduledBackups = async (retentionCount) => {
    const all = await listBackups();
    const scheduled = all.filter((b) => b.type === "scheduled");
    if (scheduled.length <= retentionCount) return 0;

    const toDelete = scheduled.slice(retentionCount);
    const metaMap = await readMetaMap();
    let pruned = 0;

    for (const item of toDelete) {
        try {
            const fp = await assertSafeBackupPath(item.filename, {
                mustExist: true,
            });
            await fs.unlink(fp);
            delete metaMap[item.filename];
            pruned++;
        } catch (err) {
            console.error(
                `[DatabaseBackupService] Failed pruning ${item.filename}:`,
                err.message,
            );
        }
    }

    if (pruned > 0) {
        await writeMetaMap(metaMap);
    }
    return pruned;
};

// ================= CORE BACKUP CREATION =================

const _createBackupInternal = async ({
    type = "manual",
    compress = true,
    scope = "full",
    tables = [],
    customName = "",
    note = "",
    createdBy = null,
    allowDuplicateContent = false,
} = {}) => {
    await ensureBackupDir();
    const startedAt = Date.now();
    const config = getDbConfig();
    const conn = await mysql.createConnection(config);

    try {
        const [allTablesRows] = await conn.query("SHOW FULL TABLES");
        const baseTables = [];
        const views = [];

        for (const row of allTablesRows) {
            const values = Object.values(row);
            const tableName = String(values[0]);
            const tableType = String(values[1] || "BASE TABLE");
            if (!VALID_TABLE_RE.test(tableName)) continue;
            if (tableType === "VIEW") views.push(tableName);
            else baseTables.push(tableName);
        }

        let targetTables = [...baseTables].sort();
        let targetViews = [...views].sort();
        let effectiveScope = "full";

        if (scope === "custom" && Array.isArray(tables) && tables.length > 0) {
            const allowedSet = new Set(baseTables);
            targetTables = [...new Set(tables.filter((t) => allowedSet.has(t)))].sort();
            targetViews = [];
            if (targetTables.length === 0) {
                const err = new Error(
                    "Tidak ada tabel valid yang dipilih untuk backup",
                );
                err.statusCode = 400;
                throw err;
            }
            if (targetTables.length < baseTables.length) {
                effectiveScope = "custom";
            }
        }

        const stamp = formatReadableJakartaStamp();
        const dbSlug = sanitizeBaseName(config.database || "database") || "database";
        const prefixTag =
            type === "scheduled"
                ? "auto"
                : type === "pre_restore"
                  ? "pre-restore"
                  : effectiveScope === "custom"
                    ? "parsial"
                    : "full";
        const ext = compress ? ".sql.gz" : ".sql";
        const sanitizedCustom = sanitizeBaseName(customName);
        if (customName && !sanitizedCustom) {
            const err = new Error(
                "Nama file kustom hanya boleh menggunakan huruf, angka, titik, strip (-), atau garis bawah (_)",
            );
            err.statusCode = 400;
            throw err;
        }

        const filename = sanitizedCustom
            ? `${sanitizedCustom}${ext}`
            : `${dbSlug}_${prefixTag}_${stamp}${ext}`;
        const finalPath = await assertSafeBackupPath(filename);

        const existingStat = await fs.lstat(finalPath).catch(() => null);
        if (existingStat) {
            const err = new Error(
                `Nama file "${filename}" sudah digunakan oleh snapshot lain. Gunakan nama berbeda.`,
            );
            err.statusCode = 409;
            throw err;
        }

        const tempSqlPath = path.join(
            BACKUP_DIR,
            `.tmp_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.sql`,
        );

        const outStream = createWriteStream(tempSqlPath, {
            encoding: "utf8",
            mode: 0o600,
        });
        let streamError = null;
        outStream.on("error", (err) => {
            streamError = err;
        });

        const writeChunk = (str) =>
            new Promise((resolve, reject) => {
                if (streamError) return reject(streamError);
                if (outStream.write(str)) return resolve();
                const onDrain = () => {
                    outStream.off("error", onErr);
                    resolve();
                };
                const onErr = (err) => {
                    outStream.off("drain", onDrain);
                    reject(err);
                };
                outStream.once("drain", onDrain);
                outStream.once("error", onErr);
            });

        const contentHash = crypto.createHash("sha256");
        let totalRowsExported = 0;

        try {
            await writeChunk(
                `-- ============================================================\n` +
                    `-- Database Backup Snapshot\n` +
                    `-- Database : ${config.database}\n` +
                    `-- Type     : ${type} (${effectiveScope})\n` +
                    `-- Created  : ${new Date().toISOString()}\n` +
                    `-- Tables   : ${targetTables.length}\n` +
                    (note
                        ? `-- Note     : ${String(note).replace(/[\r\n]+/g, " ").slice(0, 200)}\n`
                        : "") +
                    `-- ============================================================\n\n` +
                    `SET NAMES utf8mb4;\n` +
                    `SET TIME_ZONE = '+07:00';\n` +
                    `SET FOREIGN_KEY_CHECKS = 0;\n` +
                    `SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';\n\n`,
            );

            for (const tableName of targetTables) {
                await writeChunk(
                    `-- ------------------------------------------------------------\n` +
                        `-- Table \`${tableName}\`\n` +
                        `-- ------------------------------------------------------------\n`,
                );
                const rows = await emitTableStatements(
                    conn,
                    tableName,
                    async (stmt) => {
                        const norm = normalizeStatementForFingerprint(stmt);
                        if (norm) {
                            contentHash.update(norm);
                            contentHash.update("\n");
                        }
                        await writeChunk(`${stmt};\n`);
                    },
                );
                totalRowsExported += rows;
                await writeChunk("\n");
            }

            for (const viewName of targetViews) {
                const [viewRows] = await conn.query(
                    `SHOW CREATE VIEW \`${viewName}\``,
                );
                const createViewSql =
                    viewRows[0]?.["Create View"] ||
                    Object.values(viewRows[0] || {})[1];
                if (createViewSql) {
                    const dropStmt = `DROP VIEW IF EXISTS \`${viewName}\``;
                    for (const s of [dropStmt, createViewSql]) {
                        const norm = normalizeStatementForFingerprint(s);
                        if (norm) {
                            contentHash.update(norm);
                            contentHash.update("\n");
                        }
                        await writeChunk(`${s};\n`);
                    }
                    await writeChunk("\n");
                }
            }

            await writeChunk(`SET FOREIGN_KEY_CHECKS = 1;\n`);
            await new Promise((resolve, reject) => {
                if (streamError) return reject(streamError);
                outStream.end(resolve);
                outStream.once("error", reject);
            });

            // Single-pass duplicate content check (avoids double full-DB scan)
            const contentSha256Preview = contentHash.digest("hex");
            if (!allowDuplicateContent && type === "manual" && contentSha256Preview) {
                const existingList = await listBackups();
                const duplicate = existingList.find(
                    (b) =>
                        b.contentSha256 &&
                        b.contentSha256 === contentSha256Preview,
                );
                if (duplicate) {
                    const err = new Error(
                        `Backup ditolak: Kondisi database saat ini sama persis dengan snapshot "${duplicate.filename}" (tidak ada perubahan data).`,
                    );
                    err.statusCode = 409;
                    throw err;
                }
            }

            if (compress) {
                await pipeline(
                    createReadStream(tempSqlPath),
                    zlib.createGzip({ level: 6 }),
                    createWriteStream(finalPath, { mode: 0o600 }),
                );
                await fs.unlink(tempSqlPath);
            } else {
                await fs.rename(tempSqlPath, finalPath);
                await fs.chmod(finalPath, 0o600).catch(() => {});
            }

            var contentSha256Final = contentSha256Preview;
        } catch (err) {
            outStream.destroy();
            await fs.unlink(tempSqlPath).catch(() => {});
            await fs.unlink(finalPath).catch(() => {});
            throw err;
        }

        const stat = await fs.stat(finalPath);
        const checksumSha256 = await computeFileSha256(finalPath);
        const contentSha256 = contentSha256Final;
        const nowIso = new Date().toISOString();

        const record = {
            filename,
            format: compress ? "sql.gz" : "sql",
            type,
            scope: effectiveScope,
            note: String(note || "").trim().slice(0, 200),
            tables: targetTables,
            tablesCount: targetTables.length,
            rowsCount: totalRowsExported,
            sizeBytes: stat.size,
            checksumSha256,
            contentSha256,
            integrityStatus: "valid",
            lastVerifiedAt: nowIso,
            createdBy,
            createdAt: nowIso,
            durationMs: Date.now() - startedAt,
        };

        const metaMap = await readMetaMap();
        metaMap[filename] = record;
        await writeMetaMap(metaMap);

        return record;
    } finally {
        await conn.end();
    }
};

const createBackup = (options = {}) =>
    withExclusiveLock("Backup Database", () => _createBackupInternal(options));

// ================= STREAMING SQL PARSER & ANTI ZIP-BOMB =================

const isFileGzipped = async (filePath, originalName = "") => {
    const fh = await fs.open(filePath, "r");
    try {
        const header = Buffer.alloc(2);
        const { bytesRead } = await fh.read(header, 0, 2, 0);
        if (bytesRead >= 2 && header[0] === 0x1f && header[1] === 0x8b) {
            return true;
        }
    } finally {
        await fh.close();
    }
    return (
        filePath.toLowerCase().endsWith(".gz") ||
        String(originalName || "").toLowerCase().endsWith(".gz")
    );
};

/**
 * Stream a .sql or .sql.gz file from disk and invoke async `onStatement(stmt, index)`
 * one statement at a time without buffering the entire file in RAM.
 * Enforces MAX_SQL_BYTES uncompressed safety cap (anti zip-bomb).
 */
const streamSqlStatements = async (filePath, onStatement, { originalName = "" } = {}) => {
    const gzipped = await isFileGzipped(filePath, originalName);
    const rs = createReadStream(filePath, { highWaterMark: 64 * 1024 });
    const source = gzipped ? rs.pipe(zlib.createGunzip()) : rs;

    let totalBytes = 0;
    let current = "";
    let inSingle = false;
    let inDouble = false;
    let inBacktick = false;
    let inLineComment = false;
    let inBlockComment = false;
    let carry = "";
    let stmtIndex = 0;

    const processText = async (text, isFinal) => {
        const buf = carry + text;
        const limit = isFinal ? buf.length : Math.max(0, buf.length - 3);
        let i = 0;

        for (; i < limit; i++) {
            const ch = buf[i];
            const next = i + 1 < buf.length ? buf[i + 1] : "";

            if (inLineComment) {
                if (ch === "\n") {
                    inLineComment = false;
                    current += ch;
                }
                continue;
            }

            if (inBlockComment) {
                if (ch === "*" && next === "/") {
                    inBlockComment = false;
                    i++;
                }
                continue;
            }

            if (!inSingle && !inDouble && !inBacktick) {
                if (
                    ch === "-" &&
                    next === "-" &&
                    (i + 2 >= buf.length || /\s/.test(buf[i + 2]))
                ) {
                    inLineComment = true;
                    i++;
                    continue;
                }
                if (ch === "#") {
                    inLineComment = true;
                    continue;
                }
                if (ch === "/" && next === "*") {
                    if (buf[i + 2] !== "!") {
                        inBlockComment = true;
                        i++;
                        continue;
                    }
                }
            }

            if (ch === "'" && !inDouble && !inBacktick) {
                current += ch;
                if (inSingle) {
                    if (next === "'") {
                        current += next;
                        i++;
                    } else {
                        inSingle = false;
                    }
                } else {
                    inSingle = true;
                }
                continue;
            }

            if (ch === '"' && !inSingle && !inBacktick) {
                current += ch;
                if (inDouble) {
                    if (next === '"') {
                        current += next;
                        i++;
                    } else {
                        inDouble = false;
                    }
                } else {
                    inDouble = true;
                }
                continue;
            }

            if (ch === "`" && !inSingle && !inDouble) {
                inBacktick = !inBacktick;
                current += ch;
                continue;
            }

            if (ch === "\\" && (inSingle || inDouble)) {
                current += ch;
                if (i + 1 < buf.length) {
                    current += next;
                    i++;
                }
                continue;
            }

            if (ch === ";" && !inSingle && !inDouble && !inBacktick) {
                const trimmed = current.trim();
                current = "";
                if (trimmed.length > 0) {
                    await onStatement(trimmed, stmtIndex++);
                }
                continue;
            }

            current += ch;
        }

        carry = isFinal ? "" : buf.slice(i);
    };

    const decoder = new StringDecoder("utf8");
    try {
        for await (const chunk of source) {
            totalBytes += chunk.length;
            if (totalBytes > MAX_SQL_BYTES) {
                const err = new Error(
                    `Ukuran file SQL setelah dekompresi melebihi batas keamanan (${Math.round(
                        MAX_SQL_BYTES / (1024 * 1024),
                    )} MB)`,
                );
                err.statusCode = 400;
                throw err;
            }
            await processText(decoder.write(chunk), false);
        }
        await processText(decoder.end(), true);
        const tail = current.trim();
        if (tail.length > 0) {
            await onStatement(tail, stmtIndex++);
        }
    } catch (err) {
        rs.destroy();
        if (source !== rs) source.destroy();
        if (err.code && String(err.code).startsWith("Z_")) {
            const wrapped = new Error(
                `File GZIP korup atau tidak valid: ${err.message}`,
            );
            wrapped.statusCode = 400;
            throw wrapped;
        }
        throw err;
    }

    return stmtIndex;
};

/**
 * Single streaming pass to validate SQL Firewall + compute canonical content SHA-256 + list tables.
 */
const inspectSqlFileStream = async (filePath, { originalName = "" } = {}) => {
    const tablesSet = new Set();
    const contentHash = crypto.createHash("sha256");
    let hasDataOrSchema = false;
    let includedInHash = 0;
    let statementCount = 0;
    let policyFailure = null;

    await streamSqlStatements(
        filePath,
        async (stmt, idx) => {
            statementCount++;
            if (policyFailure) return;
            const check = validateSingleSqlStatement(stmt, idx);
            if (!check.ok) {
                policyFailure = check.reason;
                const stopErr = new Error(check.reason);
                stopErr._isSqlPolicyStop = true;
                throw stopErr;
            }
            if (check.tableName) {
                tablesSet.add(check.tableName);
                hasDataOrSchema = true;
            }
            const norm = normalizeStatementForFingerprint(stmt);
            if (norm) {
                contentHash.update(norm);
                contentHash.update("\n");
                includedInHash++;
            }
        },
        { originalName },
    ).catch((err) => {
        if (!err._isSqlPolicyStop) throw err;
    });

    if (policyFailure) {
        return {
            ok: false,
            reason: policyFailure,
            tables: [],
            statementCount,
            contentSha256: null,
        };
    }

    if (statementCount === 0) {
        return {
            ok: false,
            reason: "File tidak berisi perintah SQL yang valid",
            tables: [],
            statementCount: 0,
            contentSha256: null,
        };
    }

    if (!hasDataOrSchema) {
        return {
            ok: false,
            reason: "File SQL tidak berisi definisi tabel atau data untuk dipulihkan",
            tables: [],
            statementCount,
            contentSha256: null,
        };
    }

    return {
        ok: true,
        reason: null,
        tables: Array.from(tablesSet).sort(),
        statementCount,
        contentSha256: includedInHash > 0 ? contentHash.digest("hex") : null,
    };
};

// ================= VERIFY INTEGRITY (PERSISTED, STREAMING) =================

const verifyBackup = async (filename) => {
    const filePath = await assertSafeBackupPath(filename, { mustExist: true });
    const stat = await fs.stat(filePath);

    const metaMap = await readMetaMap();
    const meta = metaMap[filename] || null;
    const currentHash = await computeFileSha256(filePath);

    let readableSql = false;
    let statementCount = 0;
    let errorReason = null;
    let contentSha256 = meta?.contentSha256 || null;

    try {
        const inspect = await inspectSqlFileStream(filePath, {
            originalName: filename,
        });
        statementCount = inspect.statementCount;
        readableSql = inspect.ok;
        if (!inspect.ok) {
            errorReason = inspect.reason;
        } else {
            contentSha256 = inspect.contentSha256;
        }
    } catch (err) {
        errorReason = err.message;
    }

    const checksumMatched = meta?.checksumSha256
        ? meta.checksumSha256 === currentHash
        : true;
    const valid = readableSql && checksumMatched;
    const verifiedAt = new Date().toISOString();

    // Persist verification result so badge & timestamp stay visible across reloads
    if (meta) {
        metaMap[filename] = {
            ...meta,
            contentSha256: contentSha256 || meta.contentSha256 || null,
            integrityStatus: valid ? "valid" : "corrupted",
            lastVerifiedAt: verifiedAt,
        };
        await writeMetaMap(metaMap);
    }

    return {
        filename,
        valid,
        checksumMatched,
        readableSql,
        statementCount,
        sizeBytes: stat.size,
        checksumSha256: currentHash,
        expectedChecksumSha256: meta?.checksumSha256 || null,
        verifiedAt,
        errorReason: !checksumMatched
            ? "Checksum SHA-256 tidak cocok — file mungkin telah dimodifikasi atau rusak di disk"
            : errorReason,
    };
};

// ================= RESTORE WITH IDENTICAL-DATA GUARD & SQL FIREWALL (STREAMING) =================

const executeRestoreFromFile = async (filePath, actor, sourceLabel = "file") => {
    // 1. Streaming SQL Security Firewall + canonical hash + table discovery
    const inspect = await inspectSqlFileStream(filePath, {
        originalName: sourceLabel,
    });
    if (!inspect.ok) {
        const err = new Error(inspect.reason);
        err.statusCode = 400;
        err.auditStatus = "blocked";
        err.auditAction = "BLOCKED_SQL_POLICY";
        throw err;
    }

    // 2. Identical-Data Guard: Compare target SQL canonical hash vs live DB
    const targetContentHash = inspect.contentSha256;
    const config = getDbConfig();
    const checkConn = await mysql.createConnection(config);
    try {
        const liveContentHash = await computeLiveDatabaseContentHash(
            checkConn,
            inspect.tables,
        );
        if (
            targetContentHash &&
            liveContentHash &&
            targetContentHash === liveContentHash
        ) {
            const err = new Error(
                "Restore ditolak: Data pada file backup ini sama persis dengan kondisi database saat ini (tidak ada perubahan data).",
            );
            err.statusCode = 409;
            err.auditStatus = "blocked";
            err.auditAction = "BLOCKED_IDENTICAL_RESTORE";
            throw err;
        }
    } finally {
        await checkConn.end();
    }

    // 3. Mandatory Pre-Restore Safety Snapshot (clean readable name, never random!)
    const sourceSlug = sanitizeBaseName(sourceLabel).slice(0, 28) || "restore";
    const safetyName = `pre-restore_${formatReadableJakartaStamp()}`;
    const safetyBackup = await _createBackupInternal({
        type: "pre_restore",
        compress: true,
        scope: "full",
        customName: safetyName,
        note: `Snapshot keamanan otomatis sebelum restore dari "${sourceLabel}"`,
        createdBy: actor || null,
        allowDuplicateContent: true,
    });

    // 4. Execute validated SQL statements via streaming (constant low RAM)
    const conn = await mysql.createConnection(config);
    let executed = 0;

    try {
        await conn.query("SET FOREIGN_KEY_CHECKS = 0");
        await streamSqlStatements(
            filePath,
            async (stmt) => {
                await conn.query(stmt);
                executed++;
            },
            { originalName: sourceLabel },
        );
        await conn.query("SET FOREIGN_KEY_CHECKS = 1");
    } catch (err) {
        await conn.query("SET FOREIGN_KEY_CHECKS = 1").catch(() => {});
        const wrapped = new Error(
            `Restore gagal pada pernyataan ke-${executed + 1}. Snapshot keamanan tersimpan di ${safetyBackup.filename}.`,
        );
        wrapped.statusCode = 500;
        throw wrapped;
    } finally {
        await conn.end();
    }

    return {
        executedStatements: executed,
        tablesRestored: inspect.tables,
        sourceSlug,
        safetyBackup,
    };
};

const restoreFromServerBackup = (filename, actor) =>
    withExclusiveLock("Restore Database", async () => {
        // Automatic mandatory SHA-256 + SQL integrity verification before restore
        const check = await verifyBackup(filename);
        if (!check.valid) {
            const err = new Error(
                `Restore dibatalkan otomatis karena integritas file tidak valid: ${check.errorReason}`,
            );
            err.statusCode = 422;
            err.auditStatus = "blocked";
            err.auditAction = "BLOCKED_CORRUPT_BACKUP";
            throw err;
        }

        const filePath = await assertSafeBackupPath(filename, {
            mustExist: true,
        });
        return executeRestoreFromFile(filePath, actor, filename);
    });

const restoreFromUploadedFile = (fileOrBuffer, originalName, actor) =>
    withExclusiveLock("Restore Database (Upload)", async () => {
        const ext = getBackupExtension(originalName);
        if (!ext) {
            const err = new Error("Format file harus .sql atau .sql.gz");
            err.statusCode = 400;
            throw err;
        }
        let tempPath = typeof fileOrBuffer === "string" ? fileOrBuffer : null;
        let createdTemp = false;
        if (!tempPath && Buffer.isBuffer(fileOrBuffer)) {
            await ensureUploadTmpDir();
            tempPath = path.join(
                UPLOAD_TMP_DIR,
                `buf_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`,
            );
            await fs.writeFile(tempPath, fileOrBuffer, { mode: 0o600 });
            createdTemp = true;
        }
        if (!tempPath) {
            const err = new Error("File backup tidak valid");
            err.statusCode = 400;
            throw err;
        }
        try {
            return await executeRestoreFromFile(tempPath, actor, originalName);
        } finally {
            if (createdTemp) {
                await fs.unlink(tempPath).catch(() => {});
            }
        }
    });

// ================= RENAME, UPLOAD TO VAULT & DELETE =================

const renameBackup = async (oldFilename, { newName, note } = {}) => {
    const oldPath = await assertSafeBackupPath(oldFilename, { mustExist: true });
    const stat = await fs.stat(oldPath);

    const ext = getBackupExtension(oldFilename);
    if (!ext) {
        const err = new Error("Ekstensi file backup tidak valid");
        err.statusCode = 400;
        throw err;
    }

    const sanitizedBase = sanitizeBaseName(newName);
    if (!sanitizedBase) {
        const err = new Error(
            "Nama baru tidak valid. Gunakan huruf, angka, titik, strip (-), atau garis bawah (_).",
        );
        err.statusCode = 400;
        throw err;
    }

    const newFilename = `${sanitizedBase}${ext}`;
    const newPath = await assertSafeBackupPath(newFilename);
    const metaMap = await readMetaMap();
    const oldMeta = metaMap[oldFilename] || {};

    if (newFilename !== oldFilename) {
        const collision = await fs.lstat(newPath).catch(() => null);
        if (collision) {
            const err = new Error(
                `Nama file "${newFilename}" sudah digunakan snapshot lain. Gunakan nama berbeda.`,
            );
            err.statusCode = 409;
            throw err;
        }
        await fs.rename(oldPath, newPath);
    }

    const updatedRecord = {
        ...oldMeta,
        filename: newFilename,
        format: ext === ".sql.gz" ? "sql.gz" : "sql",
        note:
            note !== undefined
                ? String(note || "").trim().slice(0, 200)
                : oldMeta.note || "",
        sizeBytes: stat.size,
        updatedAt: new Date().toISOString(),
    };

    if (newFilename !== oldFilename) {
        delete metaMap[oldFilename];
    }
    metaMap[newFilename] = updatedRecord;
    await writeMetaMap(metaMap);

    return updatedRecord;
};

const uploadBackupToVault = async (
    fileOrBuffer,
    originalName,
    { customName = "", note = "", createdBy = null } = {},
) => {
    await ensureBackupDir();
    const ext = getBackupExtension(originalName);
    if (!ext) {
        const err = new Error("Format file harus .sql atau .sql.gz");
        err.statusCode = 400;
        throw err;
    }

    let tempPath = typeof fileOrBuffer === "string" ? fileOrBuffer : null;
    let createdTemp = false;
    if (!tempPath && Buffer.isBuffer(fileOrBuffer)) {
        await ensureUploadTmpDir();
        tempPath = path.join(
            UPLOAD_TMP_DIR,
            `vault_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`,
        );
        await fs.writeFile(tempPath, fileOrBuffer, { mode: 0o600 });
        createdTemp = true;
    }
    if (!tempPath) {
        const err = new Error("File backup tidak valid");
        err.statusCode = 400;
        throw err;
    }

    try {
        // 1. Streaming SQL Security Firewall + canonical hash before moving to vault
        const inspect = await inspectSqlFileStream(tempPath, { originalName });
        if (!inspect.ok) {
            const err = new Error(inspect.reason);
            err.statusCode = 400;
            err.auditStatus = "blocked";
            err.auditAction = "BLOCKED_SQL_POLICY";
            throw err;
        }

        // 2. Clean exact filename — NEVER append random timestamp silently!
        const baseInput = customName || originalName;
        const sanitizedBase = sanitizeBaseName(baseInput);
        if (!sanitizedBase) {
            const err = new Error(
                "Nama file tidak valid. Gunakan huruf, angka, strip (-), atau garis bawah (_).",
            );
            err.statusCode = 400;
            throw err;
        }
        const filename = `${sanitizedBase}${ext}`;
        const finalPath = await assertSafeBackupPath(filename);

        // 3. Reject duplicate filename explicitly (no silent random rename!)
        const existingByName = await fs.lstat(finalPath).catch(() => null);
        if (existingByName) {
            const err = new Error(
                `Nama file "${filename}" sudah ada di daftar snapshot. Ubah nama file terlebih dahulu agar tidak menimpa.`,
            );
            err.statusCode = 409;
            throw err;
        }

        // 4. Reject duplicate identical database content already stored in vault
        const contentSha256 = inspect.contentSha256;
        if (contentSha256) {
            const existingList = await listBackups();
            const dupContent = existingList.find(
                (b) => b.contentSha256 && b.contentSha256 === contentSha256,
            );
            if (dupContent) {
                const err = new Error(
                    `File ditolak: Isi database pada file ini sama persis dengan snapshot "${dupContent.filename}" yang sudah tersimpan.`,
                );
                err.statusCode = 409;
                throw err;
            }
        }

        // Move validated file into private vault (atomic rename, fallback copy+unlink across devices)
        try {
            await fs.rename(tempPath, finalPath);
        } catch (moveErr) {
            if (moveErr.code === "EXDEV") {
                await fs.copyFile(tempPath, finalPath);
                await fs.unlink(tempPath).catch(() => {});
            } else {
                throw moveErr;
            }
        }
        createdTemp = false;
        await fs.chmod(finalPath, 0o600).catch(() => {});

        const stat = await fs.stat(finalPath);
        const checksumSha256 = await computeFileSha256(finalPath);
        const nowIso = new Date().toISOString();

        const record = {
            filename,
            format: ext === ".sql.gz" ? "sql.gz" : "sql",
            type: "uploaded",
            scope: "full",
            note: String(note || "").trim().slice(0, 200),
            tables: inspect.tables,
            tablesCount: inspect.tables.length,
            rowsCount: null,
            sizeBytes: stat.size,
            checksumSha256,
            contentSha256,
            integrityStatus: "valid",
            lastVerifiedAt: nowIso,
            createdBy,
            createdAt: nowIso,
            durationMs: null,
        };

        const metaMap = await readMetaMap();
        metaMap[filename] = record;
        await writeMetaMap(metaMap);

        return record;
    } finally {
        if (createdTemp) {
            await fs.unlink(tempPath).catch(() => {});
        }
    }
};

const runScheduledBackupNow = (actor = null) =>
    withExclusiveLock("Backup Terjadwal", async () => {
        const liveCfg = await getScheduleSettings();
        const created = await _createBackupInternal({
            type: "scheduled",
            compress: liveCfg.backup_compress,
            scope: "full",
            note: `Backup otomatis (${
                liveCfg.backup_schedule_frequency === "weekly"
                    ? "Mingguan"
                    : "Harian"
            } ${liveCfg.backup_schedule_time} WIB)`,
            createdBy: actor,
            allowDuplicateContent: true,
        });
        const pruned = await pruneScheduledBackups(
            liveCfg.backup_retention_count,
        );
        return { created, pruned };
    });

const deleteBackup = async (filename) => {
    const filePath = await assertSafeBackupPath(filename, { mustExist: true });
    await fs.unlink(filePath);
    const metaMap = await readMetaMap();
    if (metaMap[filename]) {
        delete metaMap[filename];
        await writeMetaMap(metaMap);
    }
    return { filename };
};

const getBackupFilePath = async (filename) => {
    const filePath = await assertSafeBackupPath(filename, { mustExist: true });
    const stat = await fs.stat(filePath);
    return { filePath, sizeBytes: stat.size };
};

// ================= CRON SCHEDULER =================

const stopScheduler = () => {
    if (backupCronJob) {
        backupCronJob.stop();
        backupCronJob = null;
    }
};

const startScheduler = async () => {
    try {
        stopScheduler();
        const cfg = await getScheduleSettings();
        if (!cfg.backup_auto_enabled) {
            console.log("[DatabaseBackup] Auto-backup scheduler is disabled");
            return cfg;
        }

        const [hh, mm] = cfg.backup_schedule_time.split(":").map(Number);
        const cronExpr =
            cfg.backup_schedule_frequency === "weekly"
                ? `${mm} ${hh} * * ${cfg.backup_schedule_day}`
                : `${mm} ${hh} * * *`;

        backupCronJob = cron.schedule(
            cronExpr,
            async () => {
                try {
                    const { created, pruned } = await runScheduledBackupNow(null);
                    await appendAuditLog({
                        action: "SCHEDULED_BACKUP",
                        status: "success",
                        target: created.filename,
                        detail: `Backup otomatis berhasil (${created.rowsCount} baris, ${pruned} lama dibersihkan)`,
                    });
                } catch (err) {
                    console.error(
                        "[DatabaseBackup] Scheduled backup failed:",
                        err.message,
                    );
                    await appendAuditLog({
                        action: "SCHEDULED_BACKUP",
                        status: "failed",
                        detail: err.message,
                    });
                }
            },
            { timezone: "Asia/Jakarta" },
        );

        console.log(
            `[DatabaseBackup] Auto-backup scheduled (${cronExpr} Asia/Jakarta, keep ${cfg.backup_retention_count})`,
        );
        return cfg;
    } catch (err) {
        console.error("[DatabaseBackup] Failed to start scheduler:", err.message);
        return DEFAULT_SCHEDULE;
    }
};

export default {
    UPLOAD_TMP_DIR,
    ensureUploadTmpDir,
    getDatabaseStats,
    listBackups,
    queryBackups,
    createBackup,
    renameBackup,
    uploadBackupToVault,
    runScheduledBackupNow,
    sanitizeBaseName,
    getBackupExtension,
    verifyBackup,
    restoreFromServerBackup,
    restoreFromUploadedFile,
    deleteBackup,
    getBackupFilePath,
    getScheduleSettings,
    saveScheduleSettings,
    pruneScheduledBackups,
    startScheduler,
    stopScheduler,
    appendAuditLog,
    getAuditLogs,
    getAuditSummary,
    queryAuditLogs,
};
