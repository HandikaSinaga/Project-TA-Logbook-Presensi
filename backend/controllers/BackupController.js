import { createReadStream } from "fs";
import fsPromises from "fs/promises";
import bcrypt from "bcryptjs";
import models from "../models/index.js";
import DatabaseBackupService from "../services/DatabaseBackupService.js";

const { User } = models;

// In-memory brute-force & heavy-operation rate limiting per Admin ID
const authFailBuckets = new Map(); // userId -> { count, resetAt }
const opBuckets = new Map(); // userId -> { count, resetAt }

const AUTH_FAIL_MAX = 5;
const AUTH_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const OP_MAX = 25;
const OP_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

const getClientIp = (req) => {
    const raw =
        req.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() ||
        req.headers?.["x-real-ip"] ||
        req.socket?.remoteAddress ||
        req.ip ||
        "";
    return String(raw).replace("::ffff:", "");
};

const getActor = (req) =>
    req.user
        ? {
              id: req.user.id,
              name: req.user.name || req.user.email || "Admin",
              email: req.user.email || "",
          }
        : null;

const setNoStoreHeaders = (res) => {
    res.setHeader?.(
        "Cache-Control",
        "no-store, no-cache, must-revalidate, private",
    );
    res.setHeader?.("Pragma", "no-cache");
    res.setHeader?.("Expires", "0");
    res.setHeader?.("X-Content-Type-Options", "nosniff");
};

const checkRateLimit = (userId) => {
    if (!userId) return;
    const now = Date.now();
    const b = opBuckets.get(userId);
    if (!b || now > b.resetAt) {
        opBuckets.set(userId, { count: 1, resetAt: now + OP_WINDOW_MS });
        return;
    }
    if (b.count >= OP_MAX) {
        const waitMin = Math.ceil((b.resetAt - now) / 60000);
        const err = new Error(
            `Terlalu banyak permintaan backup/operasi database. Coba lagi dalam ${waitMin} menit.`,
        );
        err.statusCode = 429;
        throw err;
    }
    b.count += 1;
};

const verifyAdminPassword = async (req, passwordRaw, actionLabel, target = "") => {
    const userId = req.user?.id;
    const now = Date.now();
    const failEntry = authFailBuckets.get(userId);

    if (failEntry && now < failEntry.resetAt && failEntry.count >= AUTH_FAIL_MAX) {
        const waitMin = Math.ceil((failEntry.resetAt - now) / 60000);
        await DatabaseBackupService.appendAuditLog({
            action: "FAILED_AUTH_LOCKOUT",
            status: "blocked",
            target,
            detail: `Terkunci sementara setelah ${AUTH_FAIL_MAX} percobaan password salah (${actionLabel})`,
            actor: getActor(req),
            ip: getClientIp(req),
        });
        const err = new Error(
            `Akses tindakan sensitif dikunci sementara karena terlalu banyak percobaan password salah. Coba lagi dalam ${waitMin} menit.`,
        );
        err.statusCode = 429;
        throw err;
    }

    const pwd = String(passwordRaw || "");
    if (!pwd) {
        const err = new Error(
            "Password akun Admin wajib dimasukkan untuk verifikasi keamanan.",
        );
        err.statusCode = 400;
        throw err;
    }

    const admin = await User.findByPk(userId, {
        attributes: ["id", "password", "role", "is_active"],
        raw: true,
    });
    if (!admin || admin.role !== "admin" || !admin.is_active) {
        const err = new Error("Akses ditolak: akun Admin tidak valid atau nonaktif");
        err.statusCode = 403;
        throw err;
    }

    const matched = await bcrypt.compare(pwd, admin.password);
    if (!matched) {
        const nextCount =
            failEntry && now < failEntry.resetAt ? failEntry.count + 1 : 1;
        authFailBuckets.set(userId, {
            count: nextCount,
            resetAt:
                failEntry && now < failEntry.resetAt
                    ? failEntry.resetAt
                    : now + AUTH_WINDOW_MS,
        });
        const remaining = Math.max(0, AUTH_FAIL_MAX - nextCount);
        await DatabaseBackupService.appendAuditLog({
            action: "FAILED_ADMIN_PASSWORD",
            status: "blocked",
            target,
            detail: `Password Admin salah saat ${actionLabel} (sisa ${remaining} percobaan)`,
            actor: getActor(req),
            ip: getClientIp(req),
        });
        const err = new Error(
            remaining > 0
                ? `Password Admin tidak sesuai (tersisa ${remaining} percobaan sebelum kunci sementara).`
                : "Password Admin tidak sesuai. Akses tindakan sensitif dikunci sementara 15 menit.",
        );
        err.statusCode = 401;
        throw err;
    }

    // Clear failure counter on valid re-auth
    authFailBuckets.delete(userId);
};

const sendError = (res, error, fallbackMsg) => {
    setNoStoreHeaders(res);
    const statusCode = error.statusCode || 500;
    if (statusCode >= 500) {
        console.error("[BackupController]", error.message);
    }
    return res.status(statusCode).json({
        success: false,
        message: statusCode < 500 ? error.message : fallbackMsg,
    });
};

class BackupController {
    async getOverview(req, res) {
        try {
            setNoStoreHeaders(res);
            const [dbStats, backups, schedule, auditSummary] = await Promise.all([
                DatabaseBackupService.getDatabaseStats(),
                DatabaseBackupService.listBackups(),
                DatabaseBackupService.getScheduleSettings(),
                DatabaseBackupService.getAuditSummary(),
            ]);

            const totalStorageBytes = backups.reduce(
                (sum, b) => sum + (b.sizeBytes || 0),
                0,
            );
            const lastBackup = backups[0] || null;

            return res.json({
                success: true,
                data: {
                    database: dbStats,
                    storage: {
                        totalBackups: backups.length,
                        manualCount: backups.filter((b) => b.type === "manual")
                            .length,
                        scheduledCount: backups.filter(
                            (b) => b.type === "scheduled",
                        ).length,
                        preRestoreCount: backups.filter(
                            (b) => b.type === "pre_restore",
                        ).length,
                        uploadedCount: backups.filter(
                            (b) => b.type === "uploaded",
                        ).length,
                        totalBytes: totalStorageBytes,
                        lastBackup,
                    },
                    schedule,
                    auditSummary,
                    security: {
                        passwordReauthRequired: true,
                        sqlFirewallActive: true,
                        privateStorageIsolated: true,
                        autoPreRestoreSnapshot: true,
                        maxUploadMb: 200,
                    },
                },
            });
        } catch (error) {
            return sendError(res, error, "Gagal memuat ringkasan backup database");
        }
    }

    async listBackups(req, res) {
        try {
            setNoStoreHeaders(res);
            const {
                page = 1,
                limit = 10,
                search = "",
                type = "all",
                format = "all",
                start_date = "",
                end_date = "",
            } = req.query || {};

            const result = await DatabaseBackupService.queryBackups({
                page,
                limit,
                search,
                type,
                format,
                start_date,
                end_date,
            });
            return res.json({
                success: true,
                data: result.items,
                pagination: result.pagination,
            });
        } catch (error) {
            return sendError(res, error, "Gagal memuat daftar backup");
        }
    }

    async getAuditLogs(req, res) {
        try {
            setNoStoreHeaders(res);
            const {
                page = 1,
                limit = 20,
                search = "",
                status = "",
                action = "",
                start_date = "",
                end_date = "",
            } = req.query || {};

            const result = await DatabaseBackupService.queryAuditLogs({
                page,
                limit,
                search,
                status,
                action,
                start_date,
                end_date,
            });
            return res.json({
                success: true,
                data: result.items,
                pagination: result.pagination,
            });
        } catch (error) {
            return sendError(res, error, "Gagal memuat log audit keamanan");
        }
    }

    async createBackup(req, res) {
        try {
            setNoStoreHeaders(res);
            checkRateLimit(req.user?.id);
            const {
                format = "sql.gz",
                scope = "full",
                tables = [],
                custom_name = "",
                note = "",
            } = req.body || {};

            const compress = format !== "sql";
            const record = await DatabaseBackupService.createBackup({
                type: "manual",
                compress,
                scope: scope === "custom" ? "custom" : "full",
                tables: Array.isArray(tables) ? tables : [],
                customName: custom_name,
                note,
                createdBy: getActor(req),
            });

            await DatabaseBackupService.appendAuditLog({
                action: "CREATE_BACKUP",
                status: "success",
                target: record.filename,
                detail: `${record.scope === "custom" ? "Parsial" : "Penuh"} (${record.tablesCount} tabel, ${record.rowsCount} baris)`,
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.status(201).json({
                success: true,
                message: `Backup berhasil dibuat (${record.filename})`,
                data: record,
            });
        } catch (error) {
            if (error.statusCode === 409) {
                await DatabaseBackupService.appendAuditLog({
                    action: "BLOCKED_DUPLICATE_BACKUP",
                    status: "blocked",
                    target: req.body?.custom_name || "",
                    detail: error.message,
                    actor: getActor(req),
                    ip: getClientIp(req),
                });
            }
            return sendError(res, error, "Gagal membuat backup database");
        }
    }

    async renameBackup(req, res) {
        try {
            setNoStoreHeaders(res);
            const { filename } = req.params;
            const { new_name, note } = req.body || {};
            const updated = await DatabaseBackupService.renameBackup(filename, {
                newName: new_name,
                note,
            });

            await DatabaseBackupService.appendAuditLog({
                action: "RENAME_BACKUP",
                status: "success",
                target: updated.filename,
                detail:
                    filename !== updated.filename
                        ? `Diubah dari ${filename} → ${updated.filename}`
                        : `Catatan snapshot diperbarui`,
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.json({
                success: true,
                message: `Snapshot diperbarui: ${updated.filename}`,
                data: updated,
            });
        } catch (error) {
            return sendError(res, error, "Gagal mengubah nama file backup");
        }
    }

    async uploadBackup(req, res) {
        const tempFilePath = req.file?.path || null;
        try {
            setNoStoreHeaders(res);
            checkRateLimit(req.user?.id);
            const fileSource = tempFilePath || req.file?.buffer;
            if (!req.file || !fileSource) {
                return res.status(400).json({
                    success: false,
                    message: "File backup (.sql atau .sql.gz) wajib dipilih",
                });
            }
            const { custom_name = "", note = "" } = req.body || {};
            const record = await DatabaseBackupService.uploadBackupToVault(
                fileSource,
                req.file.originalname,
                {
                    customName: custom_name,
                    note,
                    createdBy: getActor(req),
                },
            );

            await DatabaseBackupService.appendAuditLog({
                action: "UPLOAD_VAULT",
                status: "success",
                target: record.filename,
                detail: `File unggahan tervalidasi SQL Firewall (${record.tablesCount} tabel)`,
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.status(201).json({
                success: true,
                message: `Snapshot tersimpan di server (${record.filename})`,
                data: record,
            });
        } catch (error) {
            if (error.auditAction || error.statusCode === 409) {
                await DatabaseBackupService.appendAuditLog({
                    action: error.auditAction || "BLOCKED_UPLOAD_DUPLICATE",
                    status: "blocked",
                    target: req.file?.originalname || "",
                    detail: error.message,
                    actor: getActor(req),
                    ip: getClientIp(req),
                });
            }
            return sendError(res, error, "Gagal mengunggah file backup");
        } finally {
            if (tempFilePath) {
                await fsPromises.unlink(tempFilePath).catch(() => {});
            }
        }
    }

    async downloadBackup(req, res) {
        try {
            setNoStoreHeaders(res);
            checkRateLimit(req.user?.id);
            const { filename } = req.params;
            const { filePath, sizeBytes } =
                await DatabaseBackupService.getBackupFilePath(filename);

            let downloadName = filename;
            const customDownload = req.query?.download_name;
            if (customDownload) {
                const ext = DatabaseBackupService.getBackupExtension(filename);
                const base = DatabaseBackupService.sanitizeBaseName(
                    String(customDownload),
                );
                if (base && ext) {
                    downloadName = `${base}${ext}`;
                }
            }

            await DatabaseBackupService.appendAuditLog({
                action: "DOWNLOAD_BACKUP",
                status: "success",
                target: filename,
                detail: `Diunduh sebagai ${downloadName} (${sizeBytes} byte)`,
                actor: getActor(req),
                ip: getClientIp(req),
            });

            res.setHeader(
                "Content-Type",
                filename.endsWith(".gz")
                    ? "application/gzip"
                    : "application/sql; charset=utf-8",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename="${downloadName}"`,
            );
            res.setHeader("X-Download-Options", "noopen");
            res.setHeader("Content-Length", String(sizeBytes));

            const stream = createReadStream(filePath);
            stream.on("error", (err) => {
                console.error("[BackupController.download] Stream error:", err);
                if (!res.headersSent) {
                    res.status(500).json({
                        success: false,
                        message: "Gagal membaca file backup",
                    });
                }
            });
            stream.pipe(res);
        } catch (error) {
            return sendError(res, error, "Gagal mengunduh file backup");
        }
    }

    async verifyBackup(req, res) {
        try {
            setNoStoreHeaders(res);
            checkRateLimit(req.user?.id);
            const { filename } = req.params;
            const result = await DatabaseBackupService.verifyBackup(filename);

            await DatabaseBackupService.appendAuditLog({
                action: "VERIFY_INTEGRITY",
                status: result.valid ? "success" : "failed",
                target: filename,
                detail: result.valid
                    ? `SHA-256 & ${result.statementCount} pernyataan SQL valid`
                    : result.errorReason || "Integritas tidak valid",
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.json({
                success: true,
                message: result.valid
                    ? "Integritas file backup terverifikasi valid"
                    : result.errorReason || "File backup tidak valid",
                data: result,
            });
        } catch (error) {
            return sendError(res, error, "Gagal memverifikasi integritas backup");
        }
    }

    async restoreBackup(req, res) {
        try {
            setNoStoreHeaders(res);
            checkRateLimit(req.user?.id);
            const { filename } = req.params;

            // 1. Strict case-sensitive phrase guard
            const confirmText = String(req.body?.confirm || "").trim();
            if (confirmText !== "RESTORE") {
                return res.status(400).json({
                    success: false,
                    message:
                        'Konfirmasi tidak valid. Ketik persis "RESTORE" (huruf besar semua, case-sensitive).',
                });
            }

            // 2. Mandatory Admin password re-authentication
            await verifyAdminPassword(
                req,
                req.body?.password,
                "Restore Database",
                filename,
            );

            const result = await DatabaseBackupService.restoreFromServerBackup(
                filename,
                getActor(req),
            );

            await DatabaseBackupService.appendAuditLog({
                action: "RESTORE_SERVER",
                status: "success",
                target: filename,
                detail: `Restore berhasil (${result.executedStatements} perintah SQL). Pre-restore: ${result.safetyBackup.filename}`,
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.json({
                success: true,
                message: `Restore berhasil (${result.executedStatements} perintah SQL). Snapshot keamanan: ${result.safetyBackup.filename}`,
                data: result,
            });
        } catch (error) {
            if (error.auditAction) {
                await DatabaseBackupService.appendAuditLog({
                    action: error.auditAction,
                    status: error.auditStatus || "blocked",
                    target: req.params?.filename || "",
                    detail: error.message,
                    actor: getActor(req),
                    ip: getClientIp(req),
                });
            }
            return sendError(res, error, "Gagal memulihkan database");
        }
    }

    async restoreUploadedBackup(req, res) {
        const tempFilePath = req.file?.path || null;
        try {
            setNoStoreHeaders(res);
            checkRateLimit(req.user?.id);

            // 1. Strict case-sensitive phrase guard
            const confirmText = String(req.body?.confirm || "").trim();
            if (confirmText !== "RESTORE") {
                return res.status(400).json({
                    success: false,
                    message:
                        'Konfirmasi tidak valid. Ketik persis "RESTORE" (huruf besar semua, case-sensitive).',
                });
            }
            const fileSource = tempFilePath || req.file?.buffer;
            if (!req.file || !fileSource) {
                return res.status(400).json({
                    success: false,
                    message: "File backup (.sql atau .sql.gz) wajib dipilih",
                });
            }

            // 2. Mandatory Admin password re-authentication
            await verifyAdminPassword(
                req,
                req.body?.password,
                "Restore dari File",
                req.file.originalname,
            );

            const result = await DatabaseBackupService.restoreFromUploadedFile(
                fileSource,
                req.file.originalname,
                getActor(req),
            );

            await DatabaseBackupService.appendAuditLog({
                action: "RESTORE_UPLOAD",
                status: "success",
                target: req.file.originalname,
                detail: `Restore file unggahan berhasil (${result.executedStatements} SQL). Pre-restore: ${result.safetyBackup.filename}`,
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.json({
                success: true,
                message: `Restore berhasil (${result.executedStatements} perintah SQL). Snapshot keamanan: ${result.safetyBackup.filename}`,
                data: result,
            });
        } catch (error) {
            if (error.auditAction) {
                await DatabaseBackupService.appendAuditLog({
                    action: error.auditAction,
                    status: error.auditStatus || "blocked",
                    target: req.file?.originalname || "",
                    detail: error.message,
                    actor: getActor(req),
                    ip: getClientIp(req),
                });
            }
            return sendError(
                res,
                error,
                "Gagal memulihkan database dari file unggahan",
            );
        } finally {
            if (tempFilePath) {
                await fsPromises.unlink(tempFilePath).catch(() => {});
            }
        }
    }

    async deleteBackup(req, res) {
        try {
            setNoStoreHeaders(res);
            checkRateLimit(req.user?.id);
            const { filename } = req.params;

            // 1. Strict case-sensitive phrase guard
            const confirmText = String(req.body?.confirm || "").trim();
            if (confirmText !== "HAPUS") {
                return res.status(400).json({
                    success: false,
                    message:
                        'Konfirmasi tidak valid. Ketik persis "HAPUS" (huruf besar semua, case-sensitive).',
                });
            }

            // 2. Mandatory Admin password re-authentication
            await verifyAdminPassword(
                req,
                req.body?.password,
                "Hapus Snapshot",
                filename,
            );

            await DatabaseBackupService.deleteBackup(filename);

            await DatabaseBackupService.appendAuditLog({
                action: "DELETE_BACKUP",
                status: "success",
                target: filename,
                detail: "Snapshot dihapus permanen oleh Admin terverifikasi",
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.json({
                success: true,
                message: `Snapshot ${filename} berhasil dihapus permanen`,
            });
        } catch (error) {
            return sendError(res, error, "Gagal menghapus file backup");
        }
    }

    async updateSchedule(req, res) {
        try {
            setNoStoreHeaders(res);
            const saved = await DatabaseBackupService.saveScheduleSettings(
                req.body || {},
            );

            await DatabaseBackupService.appendAuditLog({
                action: "UPDATE_SCHEDULE",
                status: "success",
                target: saved.backup_auto_enabled ? "Aktif" : "Nonaktif",
                detail: `Frekuensi ${saved.backup_schedule_frequency}, jam ${saved.backup_schedule_time} WIB, retensi ${saved.backup_retention_count}`,
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.json({
                success: true,
                message: saved.backup_auto_enabled
                    ? "Jadwal backup otomatis disimpan dan diaktifkan"
                    : "Jadwal backup otomatis disimpan (nonaktif)",
                data: saved,
            });
        } catch (error) {
            return sendError(res, error, "Gagal menyimpan jadwal backup otomatis");
        }
    }

    async runScheduledNow(req, res) {
        try {
            setNoStoreHeaders(res);
            checkRateLimit(req.user?.id);
            const { created, pruned } =
                await DatabaseBackupService.runScheduledBackupNow(getActor(req));

            await DatabaseBackupService.appendAuditLog({
                action: "TEST_SCHEDULED_BACKUP",
                status: "success",
                target: created.filename,
                detail: `Uji jadwal selesai (${created.rowsCount} baris, ${pruned} lama dibersihkan)`,
                actor: getActor(req),
                ip: getClientIp(req),
            });

            return res.status(201).json({
                success: true,
                message:
                    pruned > 0
                        ? `Uji backup terjadwal selesai (${created.filename}), ${pruned} snapshot lama dibersihkan`
                        : `Uji backup terjadwal selesai (${created.filename})`,
                data: { created, pruned },
            });
        } catch (error) {
            return sendError(res, error, "Gagal menjalankan uji backup terjadwal");
        }
    }
}

export default new BackupController();
