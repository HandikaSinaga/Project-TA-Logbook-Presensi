import models from "../models/index.js";
import { Op } from "sequelize";
import {
    getJakartaDate,
    getTodayJakarta,
    formatDateToString,
    isFutureDate,
} from "../utils/dateHelper.js";
import LogbookService from "../services/LogbookService.js";
import NotificationService from "../services/NotificationService.js";
import WorkCalendarService from "../services/WorkCalendarService.js";

const { Logbook, User, Division, Attendance } = models;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const normalizeDateStr = (val) => {
    if (!val) return null;
    const str = String(val).trim().slice(0, 10);
    return DATE_RE.test(str) ? str : null;
};

const buildDateRange = ({ date_from, date_to, start_date, end_date, month, year }) => {
    let fromStr = normalizeDateStr(date_from || start_date);
    let toStr = normalizeDateStr(date_to || end_date);
    if (fromStr && toStr && fromStr > toStr) {
        [fromStr, toStr] = [toStr, fromStr];
    }

    if (fromStr || toStr) {
        const filter = {};
        if (fromStr) filter[Op.gte] = fromStr;
        if (toStr) filter[Op.lte] = toStr;
        return { filter, startStr: fromStr, endStr: toStr };
    }

    if (month && year) {
        const y = Number(year);
        const m = Number(month);
        if (y && m >= 1 && m <= 12) {
            const mm = String(m).padStart(2, "0");
            const lastDay = String(new Date(y, m, 0).getDate()).padStart(2, "0");
            const startStr = `${y}-${mm}-01`;
            const endStr = `${y}-${mm}-${lastDay}`;
            return {
                filter: { [Op.between]: [startStr, endStr] },
                startStr,
                endStr,
            };
        }
    }

    return { filter: null, startStr: null, endStr: null };
};

const parseUserIds = (raw) => {
    if (!raw) return [];
    const arr = Array.isArray(raw)
        ? raw
        : typeof raw === "string"
          ? raw.split(",")
          : [raw];
    return arr.map(Number).filter((n) => Number.isInteger(n) && n > 0);
};

const canAuditLogbook = (actor, logbook) => {
    if (!actor || !logbook) return false;
    if (actor.role === "admin") return true;
    if (actor.role === "supervisor") {
        return (
            Boolean(actor.division_id) &&
            logbook.user?.division_id === actor.division_id
        );
    }
    return false;
};

// Standalone query builders (safe for unbound Express route handlers — zero `this.`)
const buildTeamLogbookQuery = (supervisor, query) => {
    const {
        month,
        year,
        date_from,
        date_to,
        start_date,
        end_date,
        status,
        search,
        user_ids,
        periode,
        sumber_magang,
    } = query;

    const whereClause = {};
    const userWhereClause = {
        division_id: supervisor.division_id,
        role: "user",
    };

    if (periode) userWhereClause.periode = periode;
    if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

    const userIdsList = parseUserIds(user_ids);
    if (userIdsList.length > 0) {
        whereClause.user_id = { [Op.in]: userIdsList };
    }

    if (search && search.trim() !== "") {
        const term = `%${search.trim()}%`;
        whereClause[Op.or] = [
            { activity: { [Op.like]: term } },
            { description: { [Op.like]: term } },
            { review_notes: { [Op.like]: term } },
            { "$user.name$": { [Op.like]: term } },
            { "$user.email$": { [Op.like]: term } },
            { "$user.nip$": { [Op.like]: term } },
        ];
    }

    const { filter: dateFilter } = buildDateRange({
        date_from,
        date_to,
        start_date,
        end_date,
        month,
        year,
    });
    if (dateFilter) {
        whereClause.date = dateFilter;
    }

    const baseWhere = { ...whereClause };
    if (status && status !== "all") {
        whereClause.status = status;
    }

    return { whereClause, baseWhere, userWhereClause };
};

const buildAdminLogbookQuery = (query) => {
    const {
        start_date,
        end_date,
        date_from,
        date_to,
        status,
        division_id,
        search,
        user_ids,
        periode,
        sumber_magang,
    } = query;

    const whereClause = {};
    const userWhereClause = { role: "user" };

    if (division_id) userWhereClause.division_id = division_id;
    if (periode) userWhereClause.periode = periode;
    if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

    const userIdsList = parseUserIds(user_ids);
    if (userIdsList.length > 0) {
        whereClause.user_id = { [Op.in]: userIdsList };
    }

    if (search && search.trim() !== "") {
        const term = `%${search.trim()}%`;
        whereClause[Op.or] = [
            { activity: { [Op.like]: term } },
            { description: { [Op.like]: term } },
            { review_notes: { [Op.like]: term } },
            { "$user.name$": { [Op.like]: term } },
            { "$user.email$": { [Op.like]: term } },
            { "$user.nip$": { [Op.like]: term } },
        ];
    }

    const { filter: dateFilter } = buildDateRange({
        date_from,
        date_to,
        start_date,
        end_date,
    });
    if (dateFilter) {
        whereClause.date = dateFilter;
    }

    const baseWhere = { ...whereClause };
    if (status && status !== "all") {
        whereClause.status = status;
    }

    return { whereClause, baseWhere, userWhereClause };
};

class LogbookController {
    // Get user's logbooks - with pagination, search, and stats
    async getUserLogbooks(req, res) {
        try {
            const userId = req.user.id;
            const {
                month,
                year,
                date_from,
                date_to,
                status,
                search,
                page = 1,
                limit = 15,
            } = req.query;

            const { filter: dateFilter, startStr, endStr } = buildDateRange({
                date_from,
                date_to,
                month,
                year,
            });

            // Backfill not_filled records untuk hari kerja yang terlewat
            const todayStr = formatDateToString(getTodayJakarta());
            if (startStr) {
                await LogbookService.ensureLogbookRecords(
                    userId,
                    startStr,
                    endStr || todayStr,
                );
            } else {
                const start = getTodayJakarta();
                start.setDate(start.getDate() - 30);
                await LogbookService.ensureLogbookRecords(
                    userId,
                    formatDateToString(start),
                    todayStr,
                );
            }

            const statsBase = {
                user_id: userId,
                ...(dateFilter ? { date: dateFilter } : {}),
            };

            const [
                totalAll,
                totalApproved,
                totalPending,
                totalRejected,
                totalNotFilled,
                totalRejectedAll,
            ] = await Promise.all([
                Logbook.count({ where: statsBase }),
                Logbook.count({ where: { ...statsBase, status: "approved" } }),
                Logbook.count({ where: { ...statsBase, status: "pending" } }),
                Logbook.count({ where: { ...statsBase, status: "rejected" } }),
                Logbook.count({ where: { ...statsBase, status: "not_filled" } }),
                Logbook.count({ where: { user_id: userId, status: "rejected" } }),
            ]);

            const whereClause = { ...statsBase };
            if (status && status !== "all") {
                whereClause.status = status;
            }
            if (search && search.trim() !== "") {
                const term = `%${search.trim()}%`;
                whereClause[Op.or] = [
                    { activity: { [Op.like]: term } },
                    { description: { [Op.like]: term } },
                    { review_notes: { [Op.like]: term } },
                ];
            }

            const pageNum = Math.max(1, parseInt(page, 10) || 1);
            const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 15));
            const offset = (pageNum - 1) * limitNum;

            const totalRecords = await Logbook.count({ where: whereClause });

            const logbooks = await Logbook.findAll({
                where: whereClause,
                include: [
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role"],
                        required: false,
                    },
                ],
                order: [
                    ["date", "DESC"],
                    ["created_at", "DESC"],
                    ["id", "DESC"],
                ],
                limit: limitNum,
                offset,
            });

            const totalPages = Math.ceil(totalRecords / limitNum);

            res.json({
                success: true,
                data: logbooks,
                stats: {
                    total: totalAll,
                    approved: totalApproved,
                    pending: totalPending,
                    rejected: totalRejected,
                    not_filled: totalNotFilled,
                    total_rejected_all: totalRejectedAll,
                },
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total_records: totalRecords,
                    total_pages: totalPages,
                    has_next: pageNum < totalPages,
                    has_prev: pageNum > 1,
                },
            });
        } catch (error) {
            console.error("Get user logbooks error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal memuat data logbook",
            });
        }
    }

    // Get today's logbook (Jakarta date) + workday / holiday / weekend / leave context
    async getTodayLogbook(req, res) {
        try {
            const userId = req.user.id;
            const todayStr = formatDateToString(getTodayJakarta());

            const [logbook, baseDayCtx, approvedLeave, todayAtt] = await Promise.all([
                Logbook.findOne({
                    where: {
                        user_id: userId,
                        date: todayStr,
                    },
                    include: [
                        {
                            model: User,
                            as: "reviewer",
                            attributes: ["id", "name", "role"],
                            required: false,
                        },
                    ],
                    order: [["created_at", "DESC"]],
                }),
                WorkCalendarService.getDayContext(todayStr),
                WorkCalendarService.getApprovedLeaveForDate(userId, todayStr),
                Attendance.findOne({
                    where: {
                        user_id: userId,
                        date: todayStr,
                        status: { [Op.in]: ["present", "late"] },
                    },
                    attributes: ["id", "check_in_time", "status"],
                    raw: true,
                }),
            ]);

            const isOnLeave = Boolean(approvedLeave);
            const hasCheckedInToday = Boolean(todayAtt?.check_in_time);

            res.json({
                success: true,
                data: logbook,
                dayContext: {
                    ...baseDayCtx,
                    isOnLeave,
                    leave: approvedLeave || null,
                    hasCheckedInToday,
                    isObligated:
                        hasCheckedInToday || (baseDayCtx.isWorkday && !isOnLeave),
                },
            });
        } catch (error) {
            console.error("Get today logbook error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal memuat logbook hari ini",
            });
        }
    }

    // Get recent logbooks
    async getRecentLogbooks(req, res) {
        try {
            const userId = req.user.id;
            const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));

            const logbooks = await Logbook.findAll({
                where: { user_id: userId },
                include: [
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role"],
                        required: false,
                    },
                ],
                order: [["date", "DESC"]],
                limit,
            });

            res.json({
                success: true,
                data: logbooks,
            });
        } catch (error) {
            console.error("Get recent logbooks error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal memuat logbook terbaru",
            });
        }
    }

    // Create logbook
    async create(req, res) {
        try {
            const userId = req.user.id;
            const { date, time, activity, description, location, attachments } = req.body;

            const user = await User.findByPk(userId);
            if (!user?.division_id) {
                return res.status(403).json({
                    success: false,
                    message:
                        "Anda belum ditempatkan di divisi mana pun. Silakan hubungi admin.",
                });
            }

            const division = await Division.findByPk(user.division_id);
            if (!division || !division.is_active) {
                return res.status(403).json({
                    success: false,
                    message:
                        "Divisi Anda sedang dinonaktifkan atau Anda telah dikeluarkan dari divisi. Silakan hubungi admin.",
                });
            }

            const dateStr = normalizeDateStr(date);
            const cleanActivity = typeof activity === "string" ? activity.trim() : "";
            const cleanDescription =
                typeof description === "string" ? description.trim() : "";
            const cleanLocation = typeof location === "string" ? location.trim() : null;

            if (!dateStr) {
                return res.status(400).json({
                    success: false,
                    message: "Tanggal logbook tidak valid (gunakan format YYYY-MM-DD)",
                });
            }

            if (isFutureDate(dateStr)) {
                return res.status(400).json({
                    success: false,
                    message: "Tidak dapat membuat logbook untuk tanggal di masa depan",
                });
            }

            // Guard: user on approved leave does not need to fill logbook
            const approvedLeave = await WorkCalendarService.getApprovedLeaveForDate(
                userId,
                dateStr,
            );
            if (approvedLeave) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Anda sedang dalam masa izin yang disetujui pada tanggal ini, sehingga tidak perlu mengisi logbook.",
                });
            }

            // Guard: non-working day / holiday (allowed only if user clocked in for overtime or override is enabled)
            const dayInfo = await WorkCalendarService.isWorkday(dateStr);
            if (!dayInfo.isWorkday) {
                const [hasAttendanceOnDate, overrideAllowed] = await Promise.all([
                    Attendance.findOne({
                        where: {
                            user_id: userId,
                            date: dateStr,
                            status: { [Op.in]: ["present", "late"] },
                        },
                        attributes: ["id"],
                        raw: true,
                    }),
                    WorkCalendarService.isNonWorkdayOverrideAllowed(dayInfo.reason),
                ]);

                if (!hasAttendanceOnDate && !overrideAllowed) {
                    const reasonText =
                        dayInfo.reason === "holiday"
                            ? `hari libur (${dayInfo.holiday?.name || "Hari Libur"})`
                            : "akhir pekan / bukan hari kerja";
                    return res.status(400).json({
                        success: false,
                        message: `Tanggal ini adalah ${reasonText}. Pengisian logbook hanya berlaku pada hari kerja.`,
                    });
                }
            }

            if (cleanActivity.length < 3) {
                return res.status(400).json({
                    success: false,
                    message: "Judul aktivitas wajib diisi minimal 3 karakter",
                });
            }

            // Prevent duplicate manual logbook on the same date
            const existingLogbook = await Logbook.findOne({
                where: {
                    user_id: userId,
                    date: dateStr,
                    status: { [Op.ne]: "not_filled" },
                },
            });
            if (existingLogbook) {
                return res.status(409).json({
                    success: false,
                    message:
                        existingLogbook.status === "rejected"
                            ? "Logbook untuk tanggal ini berstatus ditolak. Silakan gunakan tombol Perbaiki pada logbook tersebut."
                            : "Logbook untuk tanggal ini sudah ada. Silakan edit logbook tersebut jika masih menunggu review.",
                });
            }

            // Remove system-generated 'not_filled' record for this date if any
            await Logbook.destroy({
                where: {
                    user_id: userId,
                    date: dateStr,
                    status: "not_filled",
                    is_system_generated: true,
                },
            });

            const now = getJakartaDate();
            const logbookTime =
                time ||
                `${String(now.getHours()).padStart(2, "0")}:${String(
                    now.getMinutes(),
                ).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;

            const logbook = await Logbook.create({
                user_id: userId,
                date: dateStr,
                time: logbookTime,
                activity: cleanActivity,
                description: cleanDescription,
                location: cleanLocation || null,
                attachments: attachments || [],
                status: "pending",
            });

            // Notify division supervisor(s) and admin(s) (non-blocking)
            NotificationService.notifyLogbookSubmitted(logbook, user).catch(
                (notifyErr) => {
                    console.error(
                        "[LogbookController] Failed to notify logbook submission:",
                        notifyErr,
                    );
                },
            );

            res.status(201).json({
                success: true,
                message: "Logbook berhasil ditambahkan",
                data: logbook,
            });
        } catch (error) {
            console.error("[LogbookController.create] Error:", error.name, "-", error.message);
            if (error.name === "SequelizeValidationError") {
                return res.status(400).json({
                    success: false,
                    message:
                        "Validasi gagal: " +
                        error.errors.map((e) => e.message).join(", "),
                });
            }
            res.status(500).json({
                success: false,
                message: "Gagal menambahkan logbook",
            });
        }
    }

    // Get logbook by ID
    async getById(req, res) {
        try {
            const { id } = req.params;

            const logbook = await Logbook.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: [
                            "id",
                            "name",
                            "email",
                            "avatar",
                            "nip",
                            "division_id",
                            "periode",
                            "sumber_magang",
                        ],
                        include: [
                            {
                                association: "division",
                                attributes: ["id", "name"],
                            },
                        ],
                    },
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role"],
                        required: false,
                    },
                ],
            });

            if (!logbook) {
                return res.status(404).json({
                    success: false,
                    message: "Logbook tidak ditemukan",
                });
            }

            if (req.user.role === "user" && logbook.user_id !== req.user.id) {
                return res.status(403).json({
                    success: false,
                    message: "Akses ditolak",
                });
            }

            if (req.user.role === "supervisor") {
                const supervisor = await User.findByPk(req.user.id);
                if (!canAuditLogbook(supervisor, logbook)) {
                    return res.status(403).json({
                        success: false,
                        message: "Akses ditolak untuk divisi lain",
                    });
                }
            }

            res.json({
                success: true,
                data: logbook,
            });
        } catch (error) {
            console.error("Get logbook by ID error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal memuat detail logbook",
            });
        }
    }

    // Update logbook (allowed for pending & rejected; rejected resubmits back to pending)
    async update(req, res) {
        try {
            const { id } = req.params;
            const userId = req.user.id;
            const { date, activity, description, location, attachments } = req.body;

            const logbook = await Logbook.findByPk(id);

            if (!logbook) {
                return res.status(404).json({
                    success: false,
                    message: "Logbook tidak ditemukan",
                });
            }

            if (logbook.user_id !== userId) {
                return res.status(403).json({
                    success: false,
                    message: "Anda tidak memiliki akses untuk mengubah logbook ini",
                });
            }

            if (logbook.status === "approved") {
                return res.status(400).json({
                    success: false,
                    message: "Logbook yang sudah disetujui tidak dapat diubah",
                });
            }

            if (logbook.status === "not_filled" || logbook.is_system_generated) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Logbook yang dibuat otomatis oleh sistem tidak dapat diubah",
                });
            }

            const nextDate = date ? normalizeDateStr(date) : logbook.date;
            if (!nextDate) {
                return res.status(400).json({
                    success: false,
                    message: "Format tanggal tidak valid",
                });
            }
            if (isFutureDate(nextDate)) {
                return res.status(400).json({
                    success: false,
                    message: "Tanggal logbook tidak boleh di masa depan",
                });
            }

            const nextActivity =
                activity !== undefined ? String(activity).trim() : logbook.activity;
            if (!nextActivity || nextActivity.length < 3) {
                return res.status(400).json({
                    success: false,
                    message: "Judul aktivitas wajib diisi minimal 3 karakter",
                });
            }

            const nextDescription =
                description !== undefined
                    ? String(description).trim()
                    : logbook.description;

            // Check duplicate date if date changed
            if (nextDate !== logbook.date) {
                const conflict = await Logbook.findOne({
                    where: {
                        user_id: userId,
                        date: nextDate,
                        id: { [Op.ne]: logbook.id },
                        status: { [Op.ne]: "not_filled" },
                    },
                });
                if (conflict) {
                    return res.status(409).json({
                        success: false,
                        message: "Sudah ada logbook lain pada tanggal tersebut",
                    });
                }
            }

            const wasRejected = logbook.status === "rejected";

            await logbook.update({
                date: nextDate,
                activity: nextActivity,
                description: nextDescription,
                location:
                    location !== undefined
                        ? String(location || "").trim() || null
                        : logbook.location,
                attachments: attachments !== undefined ? attachments : logbook.attachments,
                status: "pending",
                review_notes: null,
                reviewed_by: null,
                reviewed_at: null,
            });

            if (wasRejected) {
                try {
                    const owner = await User.findByPk(userId, {
                        attributes: ["id", "name", "email", "division_id"],
                    });
                    NotificationService.notifyLogbookResubmitted(logbook, owner).catch(
                        (notifyErr) => {
                            console.error(
                                "[LogbookController] Failed to notify resubmission:",
                                notifyErr,
                            );
                        },
                    );
                } catch (notifyErr) {
                    console.error("[LogbookController] Failed to notify resubmission:", notifyErr);
                }
            }

            res.json({
                success: true,
                resubmitted: wasRejected,
                message: wasRejected
                    ? "Logbook berhasil diperbaiki dan diajukan ulang untuk review supervisor"
                    : "Logbook berhasil diperbarui",
                data: logbook,
            });
        } catch (error) {
            console.error("Update logbook error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal memperbarui logbook",
            });
        }
    }

    // Delete logbook (only pending or rejected; NEVER approved or not_filled)
    async delete(req, res) {
        try {
            const { id } = req.params;
            const userId = req.user.id;

            const logbook = await Logbook.findByPk(id);

            if (!logbook) {
                return res.status(404).json({
                    success: false,
                    message: "Logbook tidak ditemukan",
                });
            }

            if (logbook.user_id !== userId) {
                return res.status(403).json({
                    success: false,
                    message: "Anda tidak memiliki akses untuk menghapus logbook ini",
                });
            }

            if (logbook.status === "approved") {
                return res.status(400).json({
                    success: false,
                    message: "Logbook yang sudah disetujui tidak dapat dihapus",
                });
            }

            if (logbook.status === "not_filled" || logbook.is_system_generated) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Logbook yang dibuat otomatis oleh sistem tidak dapat dihapus",
                });
            }

            await logbook.destroy();

            res.json({
                success: true,
                message: "Logbook berhasil dihapus",
            });
        } catch (error) {
            console.error("Delete logbook error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal menghapus logbook",
            });
        }
    }

    // Shared filter builder for Supervisor team logbooks & stats
    _buildTeamQuery(supervisor, query) {
        const {
            month,
            year,
            date_from,
            date_to,
            start_date,
            end_date,
            status,
            search,
            user_ids,
            periode,
            sumber_magang,
        } = query;

        const whereClause = {};
        const userWhereClause = {
            division_id: supervisor.division_id,
            role: "user",
        };

        if (periode) userWhereClause.periode = periode;
        if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

        const userIdsList = parseUserIds(user_ids);
        if (userIdsList.length > 0) {
            whereClause.user_id = { [Op.in]: userIdsList };
        }

        if (search && search.trim() !== "") {
            const term = `%${search.trim()}%`;
            whereClause[Op.or] = [
                { activity: { [Op.like]: term } },
                { description: { [Op.like]: term } },
                { review_notes: { [Op.like]: term } },
                { "$user.name$": { [Op.like]: term } },
                { "$user.email$": { [Op.like]: term } },
                { "$user.nip$": { [Op.like]: term } },
            ];
        }

        const { filter: dateFilter } = buildDateRange({
            date_from,
            date_to,
            start_date,
            end_date,
            month,
            year,
        });
        if (dateFilter) {
            whereClause.date = dateFilter;
        }

        const baseWhere = { ...whereClause };
        if (status && status !== "all") {
            whereClause.status = status;
        }

        return { whereClause, baseWhere, userWhereClause };
    }

    // Get team logbooks (Supervisor) - WITH PAGINATION
    async getTeamLogbooks(req, res) {
        try {
            const supervisor = await User.findByPk(req.user.id);
            if (!supervisor?.division_id) {
                return res.json({
                    success: true,
                    data: [],
                    pagination: {
                        page: 1,
                        limit: 20,
                        total_records: 0,
                        total_pages: 0,
                        has_next: false,
                        has_prev: false,
                    },
                });
            }

            const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limitNum = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
            const offset = (pageNum - 1) * limitNum;

            const { whereClause, userWhereClause } = buildTeamLogbookQuery(
                supervisor,
                req.query,
            );

            const totalRecords = await Logbook.count({
                where: whereClause,
                include: [
                    {
                        model: User,
                        as: "user",
                        where: userWhereClause,
                        attributes: [],
                        required: true,
                    },
                ],
            });

            const logbooks = await Logbook.findAll({
                where: whereClause,
                include: [
                    {
                        model: User,
                        as: "user",
                        where: userWhereClause,
                        required: true,
                        attributes: [
                            "id",
                            "name",
                            "email",
                            "avatar",
                            "nip",
                            "position",
                            "periode",
                            "sumber_magang",
                        ],
                        include: [
                            {
                                association: "division",
                                attributes: ["id", "name"],
                            },
                        ],
                    },
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "avatar", "role"],
                        required: false,
                    },
                ],
                order: [
                    ["date", "DESC"],
                    ["time", "DESC"],
                    ["id", "DESC"],
                ],
                limit: limitNum,
                offset,
                subQuery: false,
            });

            const totalPages = Math.ceil(totalRecords / limitNum);

            res.json({
                success: true,
                data: logbooks,
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total_records: totalRecords,
                    total_pages: totalPages,
                    has_next: pageNum < totalPages,
                    has_prev: pageNum > 1,
                },
            });
        } catch (error) {
            console.error("Get team logbooks error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal memuat logbook tim",
            });
        }
    }

    // Get team logbook stats (Supervisor) - accurate counts honoring ALL active filters
    async getTeamLogbookStats(req, res) {
        try {
            const supervisor = await User.findByPk(req.user.id);
            if (!supervisor?.division_id) {
                return res.json({
                    success: true,
                    data: { total: 0, pending: 0, approved: 0, rejected: 0, not_filled: 0 },
                });
            }

            const { baseWhere, userWhereClause } = buildTeamLogbookQuery(
                supervisor,
                req.query,
            );
            const userInclude = {
                model: User,
                as: "user",
                where: userWhereClause,
                attributes: [],
                required: true,
            };

            const [total, pending, approved, rejected, not_filled] = await Promise.all([
                Logbook.count({ where: baseWhere, include: [userInclude] }),
                Logbook.count({
                    where: { ...baseWhere, status: "pending" },
                    include: [userInclude],
                }),
                Logbook.count({
                    where: { ...baseWhere, status: "approved" },
                    include: [userInclude],
                }),
                Logbook.count({
                    where: { ...baseWhere, status: "rejected" },
                    include: [userInclude],
                }),
                Logbook.count({
                    where: { ...baseWhere, status: "not_filled" },
                    include: [userInclude],
                }),
            ]);

            res.json({
                success: true,
                data: { total, pending, approved, rejected, not_filled },
            });
        } catch (error) {
            console.error("Get team logbook stats error:", error);
            res.status(500).json({ success: false, message: "Gagal memuat statistik logbook" });
        }
    }

    // Review logbook note (Supervisor or Admin)
    async reviewLogbook(req, res) {
        try {
            const { id } = req.params;
            const reviewerId = req.user.id;
            const { review_notes } = req.body;

            const logbook = await Logbook.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "email", "division_id"],
                    },
                ],
            });

            if (!logbook) {
                return res.status(404).json({
                    success: false,
                    message: "Logbook tidak ditemukan",
                });
            }

            const actor = await User.findByPk(reviewerId);
            if (!canAuditLogbook(actor, logbook)) {
                return res.status(403).json({
                    success: false,
                    message: "Anda tidak memiliki izin untuk mereview logbook ini",
                });
            }

            await logbook.update({
                reviewed_by: reviewerId,
                reviewed_at: new Date(),
                review_notes:
                    typeof review_notes === "string" && review_notes.trim()
                        ? review_notes.trim()
                        : null,
            });

            res.json({
                success: true,
                message: "Catatan review berhasil disimpan",
                data: logbook,
            });
        } catch (error) {
            console.error("Review logbook error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal menyimpan catatan review",
            });
        }
    }

    // Get logbook report
    async getLogbookReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                date_from,
                date_to,
                division_id,
                user_id,
                periode,
                sumber_magang,
            } = req.query;

            const whereClause = {};
            const { filter: dateFilter } = buildDateRange({
                start_date,
                end_date,
                date_from,
                date_to,
            });
            if (dateFilter) whereClause.date = dateFilter;
            if (user_id) whereClause.user_id = user_id;

            const userWhereClause = { role: "user" };
            if (division_id) userWhereClause.division_id = division_id;
            if (periode) userWhereClause.periode = periode;
            if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

            const include = [
                {
                    model: User,
                    as: "user",
                    attributes: ["id", "name", "email", "division_id", "avatar", "nip"],
                    where: userWhereClause,
                    required: true,
                },
                {
                    model: User,
                    as: "reviewer",
                    attributes: ["id", "name", "role"],
                    required: false,
                },
            ];

            const logbooks = await Logbook.findAll({
                where: whereClause,
                include,
                order: [["date", "DESC"]],
            });

            res.json({
                success: true,
                data: logbooks,
            });
        } catch (error) {
            console.error("Get logbook report error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal membuat laporan logbook",
            });
        }
    }

    // Approve logbook (Supervisor for own division, or Admin for any division)
    async approveLogbook(req, res) {
        try {
            const { id } = req.params;
            const actorId = req.user.id;
            const rawNotes = req.body?.notes ?? req.body?.review_notes ?? req.body?.feedback;
            const cleanNotes =
                typeof rawNotes === "string" && rawNotes.trim() ? rawNotes.trim() : null;

            const logbook = await Logbook.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "email", "division_id"],
                    },
                ],
            });

            if (!logbook) {
                return res.status(404).json({
                    success: false,
                    message: "Logbook tidak ditemukan",
                });
            }

            if (logbook.status === "not_filled" || logbook.is_system_generated) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Record 'Tidak Mengisi' otomatis sistem tidak dapat disetujui",
                });
            }

            const actor = await User.findByPk(actorId);
            if (!canAuditLogbook(actor, logbook)) {
                return res.status(403).json({
                    success: false,
                    message: "Anda tidak memiliki izin untuk menyetujui logbook ini",
                });
            }

            await logbook.update({
                status: "approved",
                reviewed_by: actorId,
                reviewed_at: new Date(),
                review_notes: cleanNotes,
            });

            const refreshed = await Logbook.findByPk(logbook.id, {
                include: [
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role"],
                        required: false,
                    },
                ],
            });

            // Notify user (non-blocking)
            try {
                NotificationService.notifyLogbookProcessed(
                    logbook,
                    logbook.user,
                    actor,
                    "approved",
                );
            } catch (notifyErr) {
                console.error("[LogbookController] Failed to notify user:", notifyErr);
            }

            res.json({
                success: true,
                message: "Logbook berhasil disetujui",
                data: refreshed || logbook,
            });
        } catch (error) {
            console.error("Approve logbook error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal menyetujui logbook",
            });
        }
    }

    // Reject logbook (Supervisor for own division, or Admin for any division)
    async rejectLogbook(req, res) {
        try {
            const { id } = req.params;
            const rawFeedback = req.body?.feedback ?? req.body?.review_notes ?? "";
            const cleanFeedback =
                typeof rawFeedback === "string" ? rawFeedback.trim() : "";
            const actorId = req.user.id;

            if (cleanFeedback.length < 5) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Alasan penolakan wajib diisi minimal 5 karakter agar karyawan tahu bagian yang perlu diperbaiki",
                });
            }

            const logbook = await Logbook.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "email", "division_id"],
                    },
                ],
            });

            if (!logbook) {
                return res.status(404).json({
                    success: false,
                    message: "Logbook tidak ditemukan",
                });
            }

            if (logbook.status === "not_filled" || logbook.is_system_generated) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Record 'Tidak Mengisi' otomatis sistem tidak dapat ditolak",
                });
            }

            const actor = await User.findByPk(actorId);
            if (!canAuditLogbook(actor, logbook)) {
                return res.status(403).json({
                    success: false,
                    message: "Anda tidak memiliki izin untuk menolak logbook ini",
                });
            }

            await logbook.update({
                status: "rejected",
                reviewed_by: actorId,
                reviewed_at: new Date(),
                review_notes: cleanFeedback,
            });

            const refreshed = await Logbook.findByPk(logbook.id, {
                include: [
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role"],
                        required: false,
                    },
                ],
            });

            // Notify user (non-blocking)
            try {
                NotificationService.notifyLogbookProcessed(
                    logbook,
                    logbook.user,
                    actor,
                    "rejected",
                );
            } catch (notifyErr) {
                console.error("[LogbookController] Failed to notify user:", notifyErr);
            }

            res.json({
                success: true,
                message:
                    "Logbook ditolak. Karyawan dapat melihat catatan Anda dan mengajukan perbaikan.",
                data: refreshed || logbook,
            });
        } catch (error) {
            console.error("Reject logbook error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal menolak logbook",
            });
        }
    }

    // Shared filter builder for Admin logbooks & stats
    _buildAdminQuery(query) {
        const {
            start_date,
            end_date,
            date_from,
            date_to,
            status,
            division_id,
            search,
            user_ids,
            periode,
            sumber_magang,
        } = query;

        const whereClause = {};
        const userWhereClause = { role: "user" };

        if (division_id) userWhereClause.division_id = division_id;
        if (periode) userWhereClause.periode = periode;
        if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

        const userIdsList = parseUserIds(user_ids);
        if (userIdsList.length > 0) {
            whereClause.user_id = { [Op.in]: userIdsList };
        }

        if (search && search.trim() !== "") {
            const term = `%${search.trim()}%`;
            whereClause[Op.or] = [
                { activity: { [Op.like]: term } },
                { description: { [Op.like]: term } },
                { review_notes: { [Op.like]: term } },
                { "$user.name$": { [Op.like]: term } },
                { "$user.email$": { [Op.like]: term } },
                { "$user.nip$": { [Op.like]: term } },
            ];
        }

        const { filter: dateFilter } = buildDateRange({
            date_from,
            date_to,
            start_date,
            end_date,
        });
        if (dateFilter) {
            whereClause.date = dateFilter;
        }

        const baseWhere = { ...whereClause };
        if (status && status !== "all") {
            whereClause.status = status;
        }

        return { whereClause, baseWhere, userWhereClause };
    }

    // Get admin logbook stats - accurate counts honoring ALL active filters
    async getAdminLogbookStats(req, res) {
        try {
            const { baseWhere, userWhereClause } = buildAdminLogbookQuery(req.query);
            const hasUserFilter = Object.keys(userWhereClause).length > 0;
            const userInclude = {
                model: User,
                as: "user",
                where: hasUserFilter ? userWhereClause : undefined,
                required: true,
                attributes: [],
            };

            const [total, pending, approved, rejected, not_filled] = await Promise.all([
                Logbook.count({ where: baseWhere, include: [userInclude] }),
                Logbook.count({
                    where: { ...baseWhere, status: "pending" },
                    include: [userInclude],
                }),
                Logbook.count({
                    where: { ...baseWhere, status: "approved" },
                    include: [userInclude],
                }),
                Logbook.count({
                    where: { ...baseWhere, status: "rejected" },
                    include: [userInclude],
                }),
                Logbook.count({
                    where: { ...baseWhere, status: "not_filled" },
                    include: [userInclude],
                }),
            ]);

            res.json({
                success: true,
                data: { total, pending, approved, rejected, not_filled },
            });
        } catch (error) {
            console.error("Get admin logbook stats error:", error);
            res.status(500).json({ success: false, message: "Gagal memuat statistik logbook" });
        }
    }

    // Get all logbooks (Admin) - WITH PAGINATION
    async getAllLogbooks(req, res) {
        try {
            const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limitNum = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
            const offset = (pageNum - 1) * limitNum;

            const { whereClause, userWhereClause } = buildAdminLogbookQuery(req.query);
            const hasUserFilter = Object.keys(userWhereClause).length > 0;

            const countInclude = [
                {
                    model: User,
                    as: "user",
                    where: hasUserFilter ? userWhereClause : undefined,
                    required: true,
                    attributes: [],
                },
            ];

            const includeClause = [
                {
                    model: User,
                    as: "user",
                    where: hasUserFilter ? userWhereClause : undefined,
                    required: true,
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "division_id",
                        "avatar",
                        "nip",
                        "periode",
                        "sumber_magang",
                    ],
                    include: [
                        {
                            association: "division",
                            attributes: ["id", "name"],
                        },
                    ],
                },
                {
                    model: User,
                    as: "reviewer",
                    attributes: ["id", "name", "role"],
                    required: false,
                },
            ];

            const totalRecords = await Logbook.count({
                where: whereClause,
                include: countInclude,
            });

            const logbooks = await Logbook.findAll({
                where: whereClause,
                include: includeClause,
                order: [
                    ["date", "DESC"],
                    ["time", "DESC"],
                    ["id", "DESC"],
                ],
                limit: limitNum,
                offset,
                subQuery: false,
            });

            const totalPages = Math.ceil(totalRecords / limitNum);

            res.json({
                success: true,
                data: logbooks,
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total_records: totalRecords,
                    total_pages: totalPages,
                    has_next: pageNum < totalPages,
                    has_prev: pageNum > 1,
                },
            });
        } catch (error) {
            console.error("[getAllLogbooks] Error:", error.message);
            res.status(500).json({
                success: false,
                message: "Gagal memuat data logbook",
            });
        }
    }
}

export default new LogbookController();
