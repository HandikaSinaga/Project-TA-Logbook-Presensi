import models from "../models/index.js";
import { Op } from "sequelize";
import { getPublicPath } from "../utils/uploadHelper.js";
import { getJakartaDate } from "../utils/dateHelper.js";
import NotificationService from "../services/NotificationService.js";

const { Leave, User, AppSetting, Division, Attendance, Logbook } = models;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const normalizeDateStr = (val) => {
    if (!val) return null;
    const str = String(val).trim().slice(0, 10);
    return DATE_RE.test(str) ? str : null;
};

const normalizeLeaveType = (type) => {
    if (!type || type === "all") return null;
    const map = {
        sick: "izin_sakit",
        sakit: "izin_sakit",
        izin_sakit: "izin_sakit",
        permission: "izin_keperluan",
        izin: "izin_keperluan",
        leave: "izin_keperluan",
        izin_keperluan: "izin_keperluan",
    };
    return map[type] || type;
};

const applyOverlapDateFilter = (whereClause, dateFromRaw, dateToRaw) => {
    let fromStr = normalizeDateStr(dateFromRaw);
    let toStr = normalizeDateStr(dateToRaw);
    if (fromStr && toStr && fromStr > toStr) {
        [fromStr, toStr] = [toStr, fromStr];
    }
    if (fromStr && toStr) {
        whereClause[Op.and] = [
            ...(whereClause[Op.and] || []),
            { start_date: { [Op.lte]: toStr } },
            { end_date: { [Op.gte]: fromStr } },
        ];
    } else if (fromStr) {
        whereClause.end_date = { [Op.gte]: fromStr };
    } else if (toStr) {
        whereClause.start_date = { [Op.lte]: toStr };
    }
};

const MONTH_NAMES_ID = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
];

const formatMonthLabelID = (ym) => {
    const [y, m] = String(ym || "").split("-").map(Number);
    if (!y || !m || m < 1 || m > 12) return ym;
    return `${MONTH_NAMES_ID[m - 1]} ${y}`;
};

const getMonthBounds = (ym) => {
    const [y, m] = ym.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
        first: `${ym}-01`,
        last: `${ym}-${String(lastDay).padStart(2, "0")}`,
    };
};

// Split a YYYY-MM-DD date range into exact day counts per calendar month ("YYYY-MM")
const countDaysByMonth = (startStr, endStr) => {
    const counts = {};
    const [sy, sm, sd] = String(startStr).slice(0, 10).split("-").map(Number);
    const [ey, em, ed] = String(endStr).slice(0, 10).split("-").map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return counts;
    const cur = new Date(Date.UTC(sy, sm - 1, sd));
    const end = new Date(Date.UTC(ey, em - 1, ed));
    while (cur <= end) {
        const ym = `${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, "0")}`;
        counts[ym] = (counts[ym] || 0) + 1;
        cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return counts;
};

const getMonthlyQuotaLimit = async () => {
    const setting = await AppSetting.findOne({
        where: { key: "max_leave_days_per_month" },
        raw: true,
    });
    if (!setting) return 3;
    const parsed = parseInt(setting.value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 3;
};

const validateMonthlyLeaveQuota = async (
    userId,
    startStr,
    endStr,
    excludeLeaveId = null,
) => {
    const maxQuota = await getMonthlyQuotaLimit();
    const requestedByMonth = countDaysByMonth(startStr, endStr);

    for (const [ym, reqDays] of Object.entries(requestedByMonth)) {
        const { first, last } = getMonthBounds(ym);
        const where = {
            user_id: userId,
            status: { [Op.in]: ["approved", "pending"] },
            start_date: { [Op.lte]: last },
            end_date: { [Op.gte]: first },
        };
        if (excludeLeaveId) {
            where.id = { [Op.ne]: excludeLeaveId };
        }

        const overlapping = await Leave.findAll({
            where,
            attributes: ["start_date", "end_date"],
            raw: true,
        });

        const usedInMonth = overlapping.reduce((sum, item) => {
            const perMonth = countDaysByMonth(item.start_date, item.end_date);
            return sum + (perMonth[ym] || 0);
        }, 0);

        const remaining = Math.max(0, maxQuota - usedInMonth);
        if (reqDays > remaining) {
            return {
                ok: false,
                message: `Kuota izin bulan ${formatMonthLabelID(ym)} tidak mencukupi (tersisa ${remaining} hari dari ${maxQuota} hari/bulan, pengajuan ${reqDays} hari).`,
            };
        }
    }

    return { ok: true };
};

class LeaveController {
    // Get monthly leave quota & live usage for user
    async getQuota(req, res) {
        try {
            const userId = req.user.id;
            const maxQuota = await getMonthlyQuotaLimit();

            const jakartaNow = getJakartaDate();
            const defaultYm = `${jakartaNow.getFullYear()}-${String(
                jakartaNow.getMonth() + 1,
            ).padStart(2, "0")}`;
            const targetYm =
                typeof req.query.month === "string" &&
                /^\d{4}-\d{2}$/.test(req.query.month)
                    ? req.query.month
                    : defaultYm;

            const { first, last } = getMonthBounds(targetYm);
            const leavesInMonth = await Leave.findAll({
                where: {
                    user_id: userId,
                    status: { [Op.in]: ["approved", "pending"] },
                    start_date: { [Op.lte]: last },
                    end_date: { [Op.gte]: first },
                },
                attributes: ["status", "start_date", "end_date"],
                raw: true,
            });

            let approvedDays = 0;
            let pendingDays = 0;
            for (const item of leavesInMonth) {
                const days = countDaysByMonth(item.start_date, item.end_date)[targetYm] || 0;
                if (item.status === "approved") approvedDays += days;
                else if (item.status === "pending") pendingDays += days;
            }

            const totalCommitted = approvedDays + pendingDays;
            const remaining = Math.max(0, maxQuota - totalCommitted);

            res.json({
                success: true,
                data: {
                    quota: maxQuota,
                    used: approvedDays,
                    pending_days: pendingDays,
                    remaining,
                    period: "month",
                    month: targetYm,
                    month_label: formatMonthLabelID(targetYm),
                    description: "Kuota izin bulanan untuk karyawan",
                },
            });
        } catch (error) {
            console.error(
                "[LeaveController.getQuota] Error:",
                error.name,
                "-",
                error.message,
            );
            res.status(500).json({
                success: false,
                message: "Failed to get leave quota",
            });
        }
    }

    // Get user's leaves (with stats, search, and pagination)
    async getUserLeaves(req, res) {
        try {
            const userId = req.user.id;
            const { status, type, date_from, date_to, search, page = 1, limit = 20 } = req.query;

            const baseWhere = { user_id: userId };
            applyOverlapDateFilter(baseWhere, date_from, date_to);

            const whereClause = { ...baseWhere };
            if (status && status !== "all") {
                whereClause.status = status;
            }
            const normalizedType = normalizeLeaveType(type);
            if (normalizedType) {
                whereClause.type = normalizedType;
            }
            if (search && search.trim() !== "") {
                const term = `%${search.trim()}%`;
                whereClause[Op.or] = [
                    { reason: { [Op.like]: term } },
                    { review_notes: { [Op.like]: term } },
                ];
            }

            const pageNum = Math.max(1, parseInt(page, 10) || 1);
            const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
            const offset = (pageNum - 1) * limitNum;

            const [leaves, totalRecords, allUserLeaves] = await Promise.all([
                Leave.findAll({
                    where: whereClause,
                    include: [
                        {
                            model: User,
                            as: "reviewer",
                            attributes: ["id", "name", "role", "avatar"],
                            required: false,
                        },
                    ],
                    order: [
                        ["created_at", "DESC"],
                        ["id", "DESC"],
                    ],
                    limit: limitNum,
                    offset,
                }),
                Leave.count({ where: whereClause }),
                Leave.findAll({
                    where: { user_id: userId },
                    attributes: ["status", "duration", "start_date", "end_date"],
                    raw: true,
                }),
            ]);

            let approved = 0;
            let pending = 0;
            let rejected = 0;
            let usedDays = 0;
            for (const l of allUserLeaves) {
                if (l.status === "approved") {
                    approved++;
                    if (l.duration) {
                        usedDays += Number(l.duration) || 0;
                    } else if (l.start_date && l.end_date) {
                        const diff = Math.abs(new Date(l.end_date) - new Date(l.start_date));
                        usedDays += Math.ceil(diff / (1000 * 60 * 60 * 24)) + 1;
                    }
                } else if (l.status === "pending") {
                    pending++;
                } else if (l.status === "rejected") {
                    rejected++;
                }
            }

            const serializedLeaves = leaves.map((l) => {
                const json = l.toJSON();
                if (json.status === "rejected" && json.rejection_reason === undefined) {
                    json.rejection_reason = json.review_notes || null;
                }
                return json;
            });

            const totalPages = Math.ceil(totalRecords / limitNum);

            res.json({
                success: true,
                data: serializedLeaves,
                stats: {
                    total: allUserLeaves.length,
                    approved,
                    pending,
                    rejected,
                    used: usedDays,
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
            console.error(
                "[LeaveController.getUserLeaves] Error:",
                error.name,
                "-",
                error.message,
            );
            res.status(500).json({
                success: false,
                message: "Failed to get leave requests",
            });
        }
    }

    // Get user's pending leaves
    async getUserPendingLeaves(req, res) {
        try {
            const userId = req.user.id;

            const leaves = await Leave.findAll({
                where: {
                    user_id: userId,
                    status: "pending",
                },
                order: [["created_at", "DESC"]],
            });

            res.json({
                success: true,
                data: leaves,
            });
        } catch (error) {
            console.error("Get user pending leaves error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get pending leave requests",
            });
        }
    }

    // Create leave request
    async create(req, res) {
        try {
            const userId = req.user.id;
            const { type, start_date, end_date, reason } = req.body;

            // Check if user has division
            const user = await User.findByPk(userId);
            if (!user.division_id) {
                return res.status(403).json({
                    success: false,
                    message: "Anda belum ditempatkan di divisi mana pun. Silakan hubungi admin.",
                });
            }

            // Check if division is active
            const division = await Division.findByPk(user.division_id);
            if (!division || !division.is_active) {
                return res.status(403).json({
                    success: false,
                    message: "Divisi Anda sedang dinonaktifkan atau Anda telah dikeluarkan dari divisi. Silakan hubungi admin.",
                });
            }

            const startStr = normalizeDateStr(start_date);
            const endStr = normalizeDateStr(end_date);
            if (!type || !startStr || !endStr || !reason || !String(reason).trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Jenis izin, tanggal mulai/selesai, dan alasan wajib diisi",
                });
            }

            if (endStr < startStr) {
                return res.status(400).json({
                    success: false,
                    message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai",
                });
            }

            const mappedType = normalizeLeaveType(type) || "izin_keperluan";

            // Prevent overlapping pending/approved leave requests for the same dates
            const overlapping = await Leave.findOne({
                where: {
                    user_id: userId,
                    status: { [Op.in]: ["pending", "approved"] },
                    start_date: { [Op.lte]: endStr },
                    end_date: { [Op.gte]: startStr },
                },
                attributes: ["id", "start_date", "end_date", "status"],
                raw: true,
            });
            if (overlapping) {
                return res.status(409).json({
                    success: false,
                    message: `Sudah terdapat pengajuan izin pada rentang tanggal tersebut (${overlapping.start_date} s/d ${overlapping.end_date}).`,
                });
            }

            // Calculate total days (DATEONLY local-safe)
            const [sy, sm, sd] = startStr.split("-").map(Number);
            const [ey, em, ed] = endStr.split("-").map(Number);
            const totalDays =
                Math.round(
                    (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) /
                        (1000 * 60 * 60 * 24),
                ) + 1;

            // Validate monthly leave quota (supports cross-month spans & counts pending + approved)
            const quotaCheck = await validateMonthlyLeaveQuota(
                userId,
                startStr,
                endStr,
            );
            if (!quotaCheck.ok) {
                return res.status(400).json({
                    success: false,
                    message: quotaCheck.message,
                });
            }

            // Get attachment from uploaded file with organized path
            const attachmentPath = req.file
                ? getPublicPath(req.file.path)
                : null;

            const leave = await Leave.create({
                user_id: userId,
                type: mappedType,
                start_date: startStr,
                end_date: endStr,
                duration: totalDays,
                reason: String(reason).trim(),
                attachment: attachmentPath,
                status: "pending",
            });

            // Notify all active division supervisors and admins (non-blocking)
            NotificationService.notifyLeaveSubmitted(leave, user).catch(
                (notifyErr) => {
                    console.error(
                        "[LeaveController] Failed to notify supervisor/admin:",
                        notifyErr,
                    );
                },
            );

            res.status(201).json({
                success: true,
                message: "Leave request submitted successfully",
                data: leave,
            });
        } catch (error) {
            console.error("Create leave error:", error);
            console.error("Error details:", error.message);
            res.status(500).json({
                success: false,
                message: "Failed to create leave request",
                error: error.message,
            });
        }
    }

    // Get leave by ID
    async getById(req, res) {
        try {
            const { id } = req.params;

            const leave = await Leave.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "email", "avatar", "nip", "division_id"],
                    },
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role"],
                    },
                ],
            });

            if (!leave) {
                return res.status(404).json({
                    success: false,
                    message: "Leave request not found",
                });
            }

            // Check permission (prevent IDOR across users and across supervisor divisions)
            if (req.user.role === "user" && leave.user_id !== req.user.id) {
                return res.status(403).json({
                    success: false,
                    message: "Access denied",
                });
            }

            if (req.user.role === "supervisor") {
                const isOwnLeave = leave.user_id === req.user.id;
                const isSameDivision =
                    req.user.division_id &&
                    leave.user?.division_id &&
                    Number(leave.user.division_id) === Number(req.user.division_id);
                if (!isOwnLeave && !isSameDivision) {
                    return res.status(403).json({
                        success: false,
                        message: "Akses ditolak untuk divisi lain",
                    });
                }
            }

            res.json({
                success: true,
                data: leave,
            });
        } catch (error) {
            console.error("Get leave by ID error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get leave request",
            });
        }
    }

    // Update leave request
    async update(req, res) {
        try {
            const { id } = req.params;
            const userId = req.user.id;
            const { type, start_date, end_date, reason, attachment } = req.body;

            const leave = await Leave.findByPk(id);

            if (!leave) {
                return res.status(404).json({
                    success: false,
                    message: "Leave request not found",
                });
            }

            if (leave.user_id !== userId) {
                return res.status(403).json({
                    success: false,
                    message: "Access denied",
                });
            }

            // Cannot update if not pending
            if (leave.status !== "pending") {
                return res.status(400).json({
                    success: false,
                    message: "Can only update pending requests",
                });
            }

            // Recalculate total days and validate monthly quota if dates changed
            const nextStart = start_date || leave.start_date;
            const nextEnd = end_date || leave.end_date;
            if (String(nextEnd) < String(nextStart)) {
                return res.status(400).json({
                    success: false,
                    message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai",
                });
            }

            const [sy, sm, sd] = String(nextStart).slice(0, 10).split("-").map(Number);
            const [ey, em, ed] = String(nextEnd).slice(0, 10).split("-").map(Number);
            const totalDays =
                Math.round(
                    (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) /
                        (1000 * 60 * 60 * 24),
                ) + 1;

            const quotaCheck = await validateMonthlyLeaveQuota(
                userId,
                nextStart,
                nextEnd,
                leave.id,
            );
            if (!quotaCheck.ok) {
                return res.status(400).json({
                    success: false,
                    message: quotaCheck.message,
                });
            }

            await leave.update({
                type: type || leave.type,
                start_date: nextStart,
                end_date: nextEnd,
                duration: totalDays,
                reason: reason || leave.reason,
                attachment: attachment || leave.attachment,
            });

            const owner = await User.findByPk(userId, {
                attributes: ["id", "name", "email", "division_id"],
            });
            if (owner) {
                NotificationService.notifyLeaveUpdated(leave, owner).catch(
                    (err) =>
                        console.error(
                            "[LeaveController.update] Notif error:",
                            err.message,
                        ),
                );
            }

            res.json({
                success: true,
                message: "Leave request updated successfully",
                data: leave,
            });
        } catch (error) {
            console.error("Update leave error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to update leave request",
            });
        }
    }

    // Delete leave request
    async delete(req, res) {
        try {
            const { id } = req.params;
            const userId = req.user.id;

            const leave = await Leave.findByPk(id);

            if (!leave) {
                return res.status(404).json({
                    success: false,
                    message: "Leave request not found",
                });
            }

            if (leave.user_id !== userId) {
                return res.status(403).json({
                    success: false,
                    message: "Access denied",
                });
            }

            if (leave.status !== "pending") {
                return res.status(400).json({
                    success: false,
                    message: "Can only delete pending requests",
                });
            }

            await leave.destroy();

            res.json({
                success: true,
                message: "Leave request deleted successfully",
            });
        } catch (error) {
            console.error("Delete leave error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to delete leave request",
            });
        }
    }

    // Get team leaves (Supervisor) - WITH PAGINATION
    async getTeamLeaves(req, res) {
        try {
            const supervisorId = req.user.id;
            const supervisor = await User.findByPk(supervisorId);

            if (!supervisor.division_id) {
                return res.status(400).json({
                    success: false,
                    message: "No division assigned",
                });
            }

            const {
                status,
                type,
                date_from,
                date_to,
                search,
                user_ids,
                periode,
                sumber_magang,
                page = 1,
                limit = 20,
            } = req.query;

            // Parse pagination
            const pageNum = parseInt(page) || 1;
            const limitNum = parseInt(limit) || 20;
            const offset = (pageNum - 1) * limitNum;

            const whereClause = {};
            const userWhereClause = {
                division_id: supervisor.division_id,
                role: "user",
            };

            if (periode) userWhereClause.periode = periode;
            if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

            // Support single user_id or multi user_ids[]
            const userIdsRaw = user_ids;
            const userIdsList = userIdsRaw
                ? (Array.isArray(userIdsRaw) 
                    ? userIdsRaw 
                    : typeof userIdsRaw === "string" 
                        ? userIdsRaw.split(",") 
                        : [userIdsRaw]
                  ).map(Number).filter(Boolean)
                : [];

            if (userIdsList.length > 0) {
                whereClause.user_id = { [Op.in]: userIdsList };
            }
            if (search && search.trim() !== "") {
                // Server-side search across user identity & leave reason/notes
                const searchTerm = `%${search.trim()}%`;
                whereClause[Op.or] = [
                    { reason: { [Op.like]: searchTerm } },
                    { review_notes: { [Op.like]: searchTerm } },
                    { "$user.name$": { [Op.like]: searchTerm } },
                    { "$user.email$": { [Op.like]: searchTerm } },
                    { "$user.nip$": { [Op.like]: searchTerm } },
                ];
            }

            applyOverlapDateFilter(whereClause, date_from, date_to);

            const statsBaseWhere = { ...whereClause };

            if (status && status !== "all") {
                whereClause.status = status;
            }

            const normalizedType = normalizeLeaveType(type);
            if (normalizedType) {
                whereClause.type = normalizedType;
            }

            const userIncludeCount = {
                model: User,
                as: "user",
                where: userWhereClause,
                attributes: [],
            };

            // Get total count + aggregated stats in parallel
            const [totalRecords, statTotal, statPending, statApproved, statRejected, statSick, statPermission] =
                await Promise.all([
                    Leave.count({ where: whereClause, include: [userIncludeCount] }),
                    Leave.count({ where: statsBaseWhere, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, status: "pending" }, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, status: "approved" }, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, status: "rejected" }, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, type: "izin_sakit" }, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, type: "izin_keperluan" }, include: [userIncludeCount] }),
                ]);

            // Get paginated data
            const leaves = await Leave.findAll({
                where: whereClause,
                include: [
                    {
                        model: User,
                        as: "user",
                        where: userWhereClause,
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
                        attributes: ["id", "name", "role", "avatar"],
                        required: false,
                    },
                ],
                order: [
                    ["created_at", "DESC"],
                    ["id", "DESC"],
                ],
                limit: limitNum,
                offset: offset,
                subQuery: false,
            });

            const serializedLeaves = leaves.map((l) => {
                const json = l.toJSON();
                if (json.status === "rejected" && json.rejection_reason === undefined) {
                    json.rejection_reason = json.review_notes || null;
                }
                return json;
            });

            const totalPages = Math.ceil(totalRecords / limitNum);

            res.json({
                success: true,
                data: serializedLeaves,
                stats: {
                    total: statTotal,
                    pending: statPending,
                    approved: statApproved,
                    rejected: statRejected,
                    sick: statSick,
                    permission: statPermission,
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
            console.error(
                "[LeaveController.getTeamLeaves] Error:",
                error.name,
                "-",
                error.message,
            );
            res.status(500).json({
                success: false,
                message: "Failed to get team leaves",
            });
        }
    }

    // Get pending leaves
    async getPendingLeaves(req, res) {
        try {
            const supervisorId = req.user.id;
            const supervisor = await User.findByPk(supervisorId);

            const leaves = await Leave.findAll({
                where: { status: "pending" },
                include: [
                    {
                        model: User,
                        as: "user",
                        where: {
                            division_id: supervisor.division_id,
                            role: "user",
                        },
                        attributes: ["id", "name", "email"],
                    },
                ],
                order: [["created_at", "ASC"]],
            });

            res.json({
                success: true,
                data: leaves,
            });
        } catch (error) {
            console.error("Get pending leaves error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get pending leaves",
            });
        }
    }

    // Approve leave (Supervisor)
    async approve(req, res) {
        try {
            const { id } = req.params;
            const supervisorId = req.user.id;

            const leave = await Leave.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "email", "division_id"],
                    },
                ],
            });

            if (!leave) {
                return res.status(404).json({
                    success: false,
                    message: "Leave request not found",
                });
            }

            if (leave.status !== "pending") {
                return res.status(400).json({
                    success: false,
                    message: "Leave request already processed",
                });
            }

            // Check if supervisor manages this user (Admin allowed for any division)
            const supervisor = await User.findByPk(supervisorId);
            if (
                supervisor.role !== "admin" &&
                leave.user.division_id !== supervisor.division_id
            ) {
                return res.status(403).json({
                    success: false,
                    message: "Access denied",
                });
            }

            await leave.update({
                status: "approved",
                reviewed_by: supervisorId,
                reviewed_at: new Date(),
                review_notes:
                    req.body?.review_notes && String(req.body.review_notes).trim()
                        ? String(req.body.review_notes).trim()
                        : leave.review_notes || null,
            });

            // Clean up any auto-backfilled absent attendance / not_filled logbooks within approved leave dates
            try {
                const startStr = normalizeDateStr(leave.start_date);
                const endStr = normalizeDateStr(leave.end_date);
                if (startStr && endStr) {
                    await Promise.all([
                        Attendance.destroy({
                            where: {
                                user_id: leave.user_id,
                                date: { [Op.between]: [startStr, endStr] },
                                status: "absent",
                                check_in_time: null,
                            },
                        }),
                        Logbook.destroy({
                            where: {
                                user_id: leave.user_id,
                                date: { [Op.between]: [startStr, endStr] },
                                status: "not_filled",
                                is_system_generated: true,
                            },
                        }),
                    ]);
                }
            } catch (cleanupErr) {
                console.error("[LeaveController] Backfill cleanup warning:", cleanupErr.message);
            }

            // Notify user
            try {
                NotificationService.notifyLeaveProcessed(
                    leave, 
                    leave.user, 
                    supervisor, 
                    "approved"
                );
            } catch (notifyErr) {
                console.error("[LeaveController] Failed to notify user:", notifyErr);
            }

            res.json({
                success: true,
                message: "Leave request approved",
                data: leave,
            });
        } catch (error) {
            console.error("Approve leave error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to approve leave",
            });
        }
    }

    // Reject leave (Supervisor)
    async reject(req, res) {
        try {
            const { id } = req.params;
            const supervisorId = req.user.id;
            const { rejection_reason, review_notes, reason } = req.body || {};
            const cleanRejectionReason = String(
                rejection_reason ?? review_notes ?? reason ?? "",
            ).trim();

            if (!cleanRejectionReason) {
                return res.status(400).json({
                    success: false,
                    message: "Alasan penolakan wajib diisi",
                });
            }

            const leave = await Leave.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "email", "division_id"],
                    },
                ],
            });

            if (!leave) {
                return res.status(404).json({
                    success: false,
                    message: "Leave request not found",
                });
            }

            if (leave.status !== "pending") {
                return res.status(400).json({
                    success: false,
                    message: "Leave request already processed",
                });
            }

            const supervisor = await User.findByPk(supervisorId);
            if (
                supervisor.role !== "admin" &&
                leave.user.division_id !== supervisor.division_id
            ) {
                return res.status(403).json({
                    success: false,
                    message: "Access denied",
                });
            }

            await leave.update({
                status: "rejected",
                reviewed_by: supervisorId,
                reviewed_at: new Date(),
                review_notes: cleanRejectionReason,
            });

            const refreshedLeave = await Leave.findByPk(leave.id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "email", "division_id"],
                    },
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role", "avatar"],
                        required: false,
                    },
                ],
            });

            // Notify user
            try {
                NotificationService.notifyLeaveProcessed(
                    leave, 
                    leave.user, 
                    supervisor, 
                    "rejected"
                );
            } catch (notifyErr) {
                console.error("[LeaveController] Failed to notify user:", notifyErr);
            }

            const leavePayload = refreshedLeave
                ? {
                      ...refreshedLeave.toJSON(),
                      rejection_reason: refreshedLeave.review_notes,
                  }
                : {
                      ...leave.toJSON(),
                      rejection_reason: leave.review_notes,
                  };

            res.json({
                success: true,
                message: "Pengajuan izin berhasil ditolak",
                data: leavePayload,
            });
        } catch (error) {
            console.error("Reject leave error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to reject leave",
            });
        }
    }

    // Get leave report
    async getLeaveReport(req, res) {
        try {
            const { start_date, end_date, division_id, status, periode, sumber_magang } = req.query;

            const whereClause = {};
            applyOverlapDateFilter(whereClause, start_date, end_date);

            if (status) {
                whereClause.status = status;
            }

            const include = [
                {
                    model: User,
                    as: "user",
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "division_id",
                        "avatar",
                        "nip",
                    ],
                },
            ];

            const userWhereClause = { role: "user" };
            if (division_id) userWhereClause.division_id = division_id;
            if (periode) userWhereClause.periode = periode;
            if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

            include[0].where = userWhereClause;
            include[0].required = true;

            const leaves = await Leave.findAll({
                where: whereClause,
                include,
                order: [["created_at", "DESC"]],
            });

            res.json({
                success: true,
                data: leaves,
            });
        } catch (error) {
            console.error("Get leave report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to generate report",
            });
        }
    }

    // Get all leaves (Admin) - WITH PAGINATION
    async getAllLeaves(req, res) {
        try {
            const {
                start_date,
                end_date,
                date_from,
                date_to,
                status,
                division_id,
                type,
                search,
                user_ids,
                periode,
                sumber_magang,
                page = 1,
                limit = 20,
            } = req.query;

            // Parse pagination
            const pageNum = parseInt(page) || 1;
            const limitNum = parseInt(limit) || 20;
            const offset = (pageNum - 1) * limitNum;

            const whereClause = {};
            const userWhereClause = { role: "user" };

            if (periode) userWhereClause.periode = periode;
            if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

            // Support single user_id or multi user_ids[]
            const userIdsRaw = user_ids;
            const userIdsList = userIdsRaw
                ? (Array.isArray(userIdsRaw) 
                    ? userIdsRaw 
                    : typeof userIdsRaw === "string" 
                        ? userIdsRaw.split(",") 
                        : [userIdsRaw]
                  ).map(Number).filter(Boolean)
                : [];

            if (userIdsList.length > 0) {
                whereClause.user_id = { [Op.in]: userIdsList };
            }
            if (search && search.trim() !== "") {
                // Server-side search across user identity & leave reason/notes
                const searchTerm = `%${search.trim()}%`;
                whereClause[Op.or] = [
                    { reason: { [Op.like]: searchTerm } },
                    { review_notes: { [Op.like]: searchTerm } },
                    { "$user.name$": { [Op.like]: searchTerm } },
                    { "$user.email$": { [Op.like]: searchTerm } },
                    { "$user.nip$": { [Op.like]: searchTerm } },
                ];
            }

            // Standardize to date_from/date_to (support old start_date/end_date for backward compatibility)
            const dateFrom = date_from || start_date;
            const dateTo = date_to || end_date;
            applyOverlapDateFilter(whereClause, dateFrom, dateTo);

            // Filter by division if provided
            if (division_id) {
                userWhereClause.division_id = division_id;
            }

            const statsBaseWhere = { ...whereClause };

            // Filter by status if provided
            if (status && status !== "all") {
                whereClause.status = status;
            }

            // Filter by type if provided (normalize frontend values to DB ENUM)
            const normalizedType = normalizeLeaveType(type);
            if (normalizedType) {
                whereClause.type = normalizedType;
            }

            const hasSearch = Boolean(search && search.trim() !== "");
            const hasUserFilter = Object.keys(userWhereClause).length > 0;
            const requireUserJoin = hasUserFilter || hasSearch;

            const userIncludeCount = {
                model: User,
                as: "user",
                where: hasUserFilter ? userWhereClause : undefined,
                required: requireUserJoin,
                attributes: [],
            };

            const includeClause = [
                {
                    model: User,
                    as: "user",
                    where: hasUserFilter ? userWhereClause : undefined,
                    required: requireUserJoin,
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "division_id",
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
                    attributes: ["id", "name", "role", "avatar"],
                    required: false,
                },
            ];

            const [totalRecords, statTotal, statPending, statApproved, statRejected, statSick, statPermission] =
                await Promise.all([
                    Leave.count({ where: whereClause, include: [userIncludeCount] }),
                    Leave.count({ where: statsBaseWhere, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, status: "pending" }, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, status: "approved" }, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, status: "rejected" }, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, type: "izin_sakit" }, include: [userIncludeCount] }),
                    Leave.count({ where: { ...statsBaseWhere, type: "izin_keperluan" }, include: [userIncludeCount] }),
                ]);

            // Get paginated data
            const leaves = await Leave.findAll({
                where: whereClause,
                include: includeClause,
                order: [
                    ["created_at", "DESC"],
                    ["id", "DESC"],
                ],
                limit: limitNum,
                offset: offset,
                subQuery: false,
            });

            const serializedLeaves = leaves.map((l) => {
                const json = l.toJSON();
                if (json.status === "rejected" && json.rejection_reason === undefined) {
                    json.rejection_reason = json.review_notes || null;
                }
                return json;
            });

            const totalPages = Math.ceil(totalRecords / limitNum);

            res.json({
                success: true,
                data: serializedLeaves,
                stats: {
                    total: statTotal,
                    pending: statPending,
                    approved: statApproved,
                    rejected: statRejected,
                    sick: statSick,
                    permission: statPermission,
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
            console.error(
                "[LeaveController.getAllLeaves] Error:",
                error.name,
                "-",
                error.message,
            );
            res.status(500).json({
                success: false,
                message: "Failed to get leave requests",
            });
        }
    }
}

export default new LeaveController();
