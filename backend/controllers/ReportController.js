import models from "../models/index.js";
import { Op } from "sequelize";
import ExportService from "../services/ExportService.js";
import {
    getTodayJakarta,
    getJakartaDate,
    getStartOfMonthJakarta,
    getEndOfMonthJakarta,
} from "../utils/dateHelper.js";

const { Attendance, Logbook, Leave, User, Division } = models;

const parseUserIdsQuery = (query) => {
    const raw = query?.user_ids;
    if (!raw) return [];
    return (
        Array.isArray(raw)
            ? raw
            : typeof raw === "string"
              ? raw.split(",")
              : [raw]
    )
        .map(Number)
        .filter(Boolean);
};

const buildDateRangeFilter = (start_date, end_date) => {
    if (start_date && end_date) {
        return { [Op.between]: [String(start_date).slice(0, 10), String(end_date).slice(0, 10)] };
    }
    if (start_date) {
        return { [Op.gte]: String(start_date).slice(0, 10) };
    }
    if (end_date) {
        return { [Op.lte]: String(end_date).slice(0, 10) };
    }
    return null;
};

const buildLeaveOverlapFilter = (start_date, end_date) => {
    const start = start_date ? String(start_date).slice(0, 10) : null;
    const end = end_date ? String(end_date).slice(0, 10) : null;
    if (start && end) {
        return {
            start_date: { [Op.lte]: end },
            end_date: { [Op.gte]: start },
        };
    }
    if (start) {
        return { end_date: { [Op.gte]: start } };
    }
    if (end) {
        return { start_date: { [Op.lte]: end } };
    }
    return {};
};

const computeSupervisorReport = async ({
    start_date,
    end_date,
    division_id,
    supervisor_id,
} = {}) => {
    const supWhere = { role: "supervisor" };
    if (division_id) supWhere.division_id = parseInt(division_id, 10);
    if (supervisor_id) supWhere.id = parseInt(supervisor_id, 10);

    const supervisors = await User.findAll({
        where: supWhere,
        attributes: [
            "id",
            "name",
            "email",
            "nip",
            "avatar",
            "is_active",
            "division_id",
            "supervisor_division_assigned_at",
        ],
        include: [
            {
                model: Division,
                as: "division",
                attributes: ["id", "name", "periode", "is_active"],
                required: false,
            },
        ],
        order: [["name", "ASC"]],
    });

    const dateFilter = buildDateRangeFilter(start_date, end_date);
    const attWhere = {};
    if (dateFilter) attWhere.date = dateFilter;
    const logWhere = { status: { [Op.ne]: "not_filled" } };
    if (dateFilter) logWhere.date = dateFilter;
    const leaveWhere = buildLeaveOverlapFilter(start_date, end_date);

    const userWhere = { role: "user" };
    if (division_id) userWhere.division_id = parseInt(division_id, 10);

    const [attendances, logbooks, leaves, activeMembers] = await Promise.all([
        Attendance.findAll({
            where: attWhere,
            attributes: [
                "id",
                "user_id",
                "division_id",
                "date",
                "status",
                "work_type",
                "approval_status",
                "approved_by",
                "approved_at",
                "rejection_reason",
                "notes",
            ],
            include: [
                {
                    model: User,
                    as: "user",
                    attributes: ["id", "name", "division_id"],
                    where: userWhere,
                    include: [
                        { model: Division, as: "division", attributes: ["id", "name"] },
                    ],
                },
                {
                    model: Division,
                    as: "division",
                    attributes: ["id", "name"],
                    required: false,
                },
                {
                    model: User,
                    as: "approver",
                    attributes: ["id", "name", "role"],
                    required: false,
                },
            ],
            order: [["date", "DESC"]],
        }),
        Logbook.findAll({
            where: logWhere,
            attributes: [
                "id",
                "user_id",
                "date",
                "activity",
                "status",
                "reviewed_by",
                "reviewed_at",
                "review_notes",
            ],
            include: [
                {
                    model: User,
                    as: "user",
                    attributes: ["id", "name", "division_id"],
                    where: userWhere,
                    include: [
                        { model: Division, as: "division", attributes: ["id", "name"] },
                    ],
                },
                {
                    model: User,
                    as: "reviewer",
                    attributes: ["id", "name", "role"],
                    required: false,
                },
            ],
            order: [["date", "DESC"]],
        }),
        Leave.findAll({
            where: leaveWhere,
            attributes: [
                "id",
                "user_id",
                "type",
                "start_date",
                "end_date",
                "duration",
                "reason",
                "status",
                "reviewed_by",
                "reviewed_at",
                "review_notes",
            ],
            include: [
                {
                    model: User,
                    as: "user",
                    attributes: ["id", "name", "division_id"],
                    where: userWhere,
                    include: [
                        { model: Division, as: "division", attributes: ["id", "name"] },
                    ],
                },
                {
                    model: User,
                    as: "reviewer",
                    attributes: ["id", "name", "role"],
                    required: false,
                },
            ],
            order: [["created_at", "DESC"]],
        }),
        User.findAll({
            where: { role: "user", is_active: true },
            attributes: ["id", "division_id"],
            raw: true,
        }),
    ]);

    const memberCountByDiv = new Map();
    activeMembers.forEach((m) => {
        if (!m.division_id) return;
        memberCountByDiv.set(
            m.division_id,
            (memberCountByDiv.get(m.division_id) || 0) + 1,
        );
    });

    const supervisorStats = supervisors.map((sup) => {
        const divId = sup.division_id || null;
        const attBySup = attendances.filter((a) => Number(a.approved_by) === Number(sup.id));
        const logBySup = logbooks.filter((l) => Number(l.reviewed_by) === Number(sup.id));
        const leaveBySup = leaves.filter((lv) => Number(lv.reviewed_by) === Number(sup.id));

        const attendance_approved = attBySup.filter((a) => a.approval_status === "approved").length;
        const attendance_rejected = attBySup.filter((a) => a.approval_status === "rejected").length;
        const logbook_approved = logBySup.filter((l) => l.status === "approved").length;
        const logbook_rejected = logBySup.filter((l) => l.status === "rejected").length;
        const leave_approved = leaveBySup.filter((lv) => lv.status === "approved").length;
        const leave_rejected = leaveBySup.filter((lv) => lv.status === "rejected").length;

        const attendance_pending_team = divId
            ? attendances.filter(
                  (a) =>
                      a.approval_status === "pending" &&
                      Number(a.user?.division_id) === Number(divId),
              ).length
            : 0;
        const logbook_pending_team = divId
            ? logbooks.filter(
                  (l) =>
                      l.status === "pending" &&
                      Number(l.user?.division_id) === Number(divId),
              ).length
            : 0;
        const leave_pending_team = divId
            ? leaves.filter(
                  (lv) =>
                      lv.status === "pending" &&
                      Number(lv.user?.division_id) === Number(divId),
              ).length
            : 0;

        const total_reviewed =
            logbook_approved +
            logbook_rejected +
            leave_approved +
            leave_rejected;
        const total_pending = logbook_pending_team + leave_pending_team;
        const denominator = total_reviewed + total_pending;
        const completion_rate =
            denominator > 0
                ? Number(((total_reviewed / denominator) * 100).toFixed(1))
                : null;

        return {
            supervisor_id: sup.id,
            name: sup.name,
            email: sup.email,
            nip: sup.nip,
            avatar: sup.avatar,
            is_active: sup.is_active,
            division_id: divId,
            division_name: sup.division?.name || null,
            division_periode: sup.division?.periode || null,
            team_members_count: divId ? memberCountByDiv.get(divId) || 0 : 0,
            attendance_approved,
            attendance_rejected,
            attendance_pending_team,
            logbook_approved,
            logbook_rejected,
            logbook_pending_team,
            leave_approved,
            leave_rejected,
            leave_pending_team,
            total_reviewed,
            total_pending,
            completion_rate,
        };
    });

    const supervisorIdSet = new Set(supervisors.map((s) => Number(s.id)));
    const activities = [];

    attendances.forEach((a) => {
        if (!a.approved_by || !a.approver) return;
        if (supervisor_id && !supervisorIdSet.has(Number(a.approved_by))) return;
        activities.push({
            id: `att-${a.id}`,
            module: "attendance",
            module_label: "Presensi",
            date: a.date,
            reviewed_at: a.approved_at || a.date,
            reviewer_id: a.approved_by,
            reviewer_name: a.approver.name,
            reviewer_role: a.approver.role || "supervisor",
            target_user_name: a.user?.name || "-",
            division_name: a.user?.division?.name || "-",
            decision: a.approval_status,
            summary: `Presensi ${a.work_type === "offsite" ? "Offsite" : "Onsite"} (${a.date})`,
            notes: a.rejection_reason || a.notes || "-",
        });
    });

    logbooks.forEach((l) => {
        if (!l.reviewed_by || !l.reviewer) return;
        if (supervisor_id && !supervisorIdSet.has(Number(l.reviewed_by))) return;
        activities.push({
            id: `log-${l.id}`,
            module: "logbook",
            module_label: "Logbook",
            date: l.date,
            reviewed_at: l.reviewed_at || l.date,
            reviewer_id: l.reviewed_by,
            reviewer_name: l.reviewer.name,
            reviewer_role: l.reviewer.role || "supervisor",
            target_user_name: l.user?.name || "-",
            division_name: l.user?.division?.name || "-",
            decision: l.status,
            summary: l.activity || "Logbook Harian",
            notes: l.review_notes || "-",
        });
    });

    leaves.forEach((lv) => {
        if (!lv.reviewed_by || !lv.reviewer) return;
        if (supervisor_id && !supervisorIdSet.has(Number(lv.reviewed_by))) return;
        activities.push({
            id: `leave-${lv.id}`,
            module: "leave",
            module_label: "Izin / Cuti",
            date: lv.start_date,
            reviewed_at: lv.reviewed_at || lv.start_date,
            reviewer_id: lv.reviewed_by,
            reviewer_name: lv.reviewer.name,
            reviewer_role: lv.reviewer.role || "supervisor",
            target_user_name: lv.user?.name || "-",
            division_name: lv.user?.division?.name || "-",
            decision: lv.status,
            summary: `${lv.type === "izin_sakit" ? "Izin Sakit" : "Izin Keperluan"} (${lv.duration || 1} hari)`,
            notes: lv.review_notes || lv.reason || "-",
        });
    });

    activities.sort(
        (a, b) => new Date(b.reviewed_at || b.date) - new Date(a.reviewed_at || a.date),
    );

    const supervisorsWithWorkload = supervisorStats.filter(
        (s) => s.completion_rate !== null,
    );

    const summary = {
        total_supervisors: supervisorStats.length,
        active_supervisors: supervisorStats.filter((s) => s.is_active !== false).length,
        assigned_supervisors: supervisorStats.filter((s) => Boolean(s.division_id)).length,
        total_reviewed: supervisorStats.reduce((sum, s) => sum + s.total_reviewed, 0),
        total_pending: supervisorStats.reduce((sum, s) => sum + s.total_pending, 0),
        total_activities: activities.length,
        avg_completion_rate:
            supervisorsWithWorkload.length > 0
                ? Number(
                      (
                          supervisorsWithWorkload.reduce(
                              (sum, s) => sum + s.completion_rate,
                              0,
                          ) / supervisorsWithWorkload.length
                      ).toFixed(1),
                  )
                : 0,
    };

    return { summary, supervisorStats, activities };
};

class ReportController {
    // Attendance Report
    async getAttendanceReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                division_id,
                user_id,
                status,
                work_type,
                approval_status,
                periode,
                sumber_magang,
            } = req.query;

            const whereClause = {};

            const dateFilter = buildDateRangeFilter(start_date, end_date);
            if (dateFilter) {
                whereClause.date = dateFilter;
            }

            // Support single user_id or multi user_ids[]
            const userIdsList = parseUserIdsQuery(req.query);

            if (userIdsList.length > 0) {
                whereClause.user_id = { [Op.in]: userIdsList };
            } else if (user_id) {
                whereClause.user_id = user_id;
            }

            if (status) {
                whereClause.status = status;
            }

            if (approval_status) {
                whereClause.approval_status = approval_status;
            }

            if (work_type) {
                whereClause.work_type = work_type;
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
                        "periode",
                        "sumber_magang",
                    ],
                    include: [
                        {
                            model: Division,
                            as: "division",
                            attributes: ["id", "name"],
                        },
                    ],
                },
                {
                    model: Division,
                    as: "division",
                    attributes: ["id", "name"],
                    required: false,
                },
                {
                    model: User,
                    as: "approver",
                    attributes: ["id", "name", "role"],
                    required: false,
                },
            ];

            // Build user where clause for filters
            const userWhere = { role: "user" };
            if (division_id) userWhere.division_id = division_id;
            if (periode) userWhere.periode = periode;
            if (sumber_magang) userWhere.sumber_magang = sumber_magang;

            if (Object.keys(userWhere).length > 0) {
                include[0].where = userWhere;
            }

            const attendances = await Attendance.findAll({
                where: whereClause,
                include,
                order: [["date", "DESC"]],
            });

            // Calculate statistics
            const stats = {
                total_records: attendances.length,
                present: attendances.filter((a) => a.status === "present")
                    .length,
                late: attendances.filter((a) => a.status === "late").length,
                early: attendances.filter((a) => a.status === "early").length,
                absent: attendances.filter((a) => a.status === "absent").length,
                leave: attendances.filter((a) => a.status === "leave").length,
                approved: attendances.filter(
                    (a) => a.approval_status === "approved",
                ).length,
                pending: attendances.filter(
                    (a) => a.approval_status === "pending",
                ).length,
                rejected: attendances.filter(
                    (a) => a.approval_status === "rejected",
                ).length,
            };

            res.json({
                success: true,
                summary: {
                    total: stats.total_records,
                    present: stats.present,
                    late: stats.late,
                    early: stats.early,
                    absent: stats.absent,
                    leave: stats.leave,
                    approved: stats.approved,
                    pending: stats.pending,
                    rejected: stats.rejected,
                },
                data: attendances,
            });
        } catch (error) {
            console.error("Get attendance report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to generate attendance report",
            });
        }
    }

    // Logbook Report
    async getLogbookReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                division_id,
                user_id,
                status,
                periode,
                sumber_magang,
            } = req.query;

            const whereClause = {};

            const dateFilter = buildDateRangeFilter(start_date, end_date);
            if (dateFilter) {
                whereClause.date = dateFilter;
            }

            // Support single user_id or multi user_ids[]
            const userIdsList = parseUserIdsQuery(req.query);

            if (userIdsList.length > 0) {
                whereClause.user_id = { [Op.in]: userIdsList };
            } else if (user_id) {
                whereClause.user_id = user_id;
            }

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
                        "nip",
                        "division_id",
                        "periode",
                        "sumber_magang",
                    ],
                    include: [
                        {
                            model: Division,
                            as: "division",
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

            // Build user where clause for filters (logbook)
            const userWhere = { role: "user" };
            if (division_id) userWhere.division_id = division_id;
            if (periode) userWhere.periode = periode;
            if (sumber_magang) userWhere.sumber_magang = sumber_magang;

            if (Object.keys(userWhere).length > 0) {
                include[0].where = userWhere;
            }

            const logbooks = await Logbook.findAll({
                where: whereClause,
                include,
                order: [["date", "DESC"]],
            });

            const stats = {
                total_records: logbooks.length,
                pending: logbooks.filter((l) => l.status === "pending").length,
                approved: logbooks.filter((l) => l.status === "approved")
                    .length,
                rejected: logbooks.filter((l) => l.status === "rejected")
                    .length,
                not_filled: logbooks.filter((l) => l.status === "not_filled")
                    .length,
            };

            res.json({
                success: true,
                summary: {
                    total: stats.total_records,
                    approved: stats.approved,
                    pending: stats.pending,
                    rejected: stats.rejected,
                    not_filled: stats.not_filled,
                },
                data: logbooks,
            });
        } catch (error) {
            console.error("Get logbook report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to generate logbook report",
            });
        }
    }

    // Leave Report
    async getLeaveReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                division_id,
                user_id,
                status,
                type,
                periode,
                sumber_magang,
            } = req.query;

            const whereClause = {
                ...buildLeaveOverlapFilter(start_date, end_date),
            };

            // Support single user_id or multi user_ids[]
            const userIdsList = parseUserIdsQuery(req.query);

            if (userIdsList.length > 0) {
                whereClause.user_id = { [Op.in]: userIdsList };
            } else if (user_id) {
                whereClause.user_id = user_id;
            }

            if (status) {
                whereClause.status = status;
            }

            if (type) {
                whereClause.type = type;
            }

            const include = [
                {
                    model: User,
                    as: "user",
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "nip",
                        "division_id",
                        "periode",
                        "sumber_magang",
                    ],
                    include: [
                        {
                            model: Division,
                            as: "division",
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

            // Build user where clause for filters (leave)
            const userWhere = { role: "user" };
            if (division_id) userWhere.division_id = division_id;
            if (periode) userWhere.periode = periode;
            if (sumber_magang) userWhere.sumber_magang = sumber_magang;

            if (Object.keys(userWhere).length > 0) {
                include[0].where = userWhere;
            }

            const leaves = await Leave.findAll({
                where: whereClause,
                include,
                order: [["created_at", "DESC"]],
            });

            const stats = {
                total_records: leaves.length,
                pending: leaves.filter((l) => l.status === "pending").length,
                approved: leaves.filter((l) => l.status === "approved").length,
                rejected: leaves.filter((l) => l.status === "rejected").length,
                total_days: leaves.reduce(
                    (sum, l) => sum + (l.duration || 0),
                    0,
                ),
                by_type: {
                    izin_sakit: leaves.filter((l) => l.type === "izin_sakit")
                        .length,
                    izin_keperluan: leaves.filter(
                        (l) => l.type === "izin_keperluan",
                    ).length,
                },
            };

            res.json({
                success: true,
                summary: {
                    total: stats.total_records,
                    approved: stats.approved,
                    pending: stats.pending,
                    rejected: stats.rejected,
                    total_days: stats.total_days,
                    izin_sakit: stats.by_type.izin_sakit,
                    izin_keperluan: stats.by_type.izin_keperluan,
                },
                data: leaves,
            });
        } catch (error) {
            console.error("Get leave report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to generate leave report",
            });
        }
    }

    // Summary Report - Overall statistics
    async getSummaryReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                division_id,
                periode,
                sumber_magang,
            } = req.query;

            // Build user where clause for filters
            const userWhere = { role: "user" };
            if (division_id) userWhere.division_id = division_id;
            if (periode) userWhere.periode = periode;
            if (sumber_magang) userWhere.sumber_magang = sumber_magang;

            // Build attendance where clause
            const dateFilter = buildDateRangeFilter(start_date, end_date);
            const attendanceWhere = {};
            if (dateFilter) {
                attendanceWhere.date = dateFilter;
            }

            // Build logbook where clause (complete: includes not_filled)
            const logbookWhere = {};
            if (dateFilter) {
                logbookWhere.date = dateFilter;
            }

            // Build leave where clause (overlap)
            const leaveWhere = buildLeaveOverlapFilter(start_date, end_date);

            // Get attendance data
            const attendances = await Attendance.findAll({
                where: attendanceWhere,
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: [
                            "id",
                            "name",
                            "nip",
                            "periode",
                            "sumber_magang",
                        ],
                        include: [
                            {
                                model: Division,
                                as: "division",
                                attributes: ["id", "name"],
                            },
                        ],
                        where:
                            Object.keys(userWhere).length > 0
                                ? userWhere
                                : undefined,
                        required: Object.keys(userWhere).length > 0,
                    },
                ],
                order: [["date", "DESC"]],
            });

            // Get logbook data
            const logbooks = await Logbook.findAll({
                where: logbookWhere,
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: [
                            "id",
                            "name",
                            "nip",
                            "periode",
                            "sumber_magang",
                        ],
                        include: [
                            {
                                model: Division,
                                as: "division",
                                attributes: ["id", "name"],
                            },
                        ],
                        where:
                            Object.keys(userWhere).length > 0
                                ? userWhere
                                : undefined,
                        required: Object.keys(userWhere).length > 0,
                    },
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role"],
                        required: false,
                    },
                ],
                order: [["date", "DESC"]],
            });

            // Get leave data
            const leaves = await Leave.findAll({
                where: leaveWhere,
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: [
                            "id",
                            "name",
                            "nip",
                            "periode",
                            "sumber_magang",
                        ],
                        include: [
                            {
                                model: Division,
                                as: "division",
                                attributes: ["id", "name"],
                            },
                        ],
                        where:
                            Object.keys(userWhere).length > 0
                                ? userWhere
                                : undefined,
                        required: Object.keys(userWhere).length > 0,
                    },
                    {
                        model: User,
                        as: "reviewer",
                        attributes: ["id", "name", "role"],
                        required: false,
                    },
                ],
                order: [["start_date", "DESC"]],
            });

            const supervisorReport = await computeSupervisorReport({
                start_date,
                end_date,
                division_id,
            });

            // Calculate statistics
            const summary = {
                total: {
                    attendance: attendances.length,
                    logbook: logbooks.length,
                    leave: leaves.length,
                    supervisor_activities: supervisorReport.activities.length,
                },
                attendance: {
                    total: attendances.length,
                    present: attendances.filter((a) => a.status === "present")
                        .length,
                    late: attendances.filter((a) => a.status === "late").length,
                    early: attendances.filter((a) => a.status === "early")
                        .length,
                    absent: attendances.filter((a) => a.status === "absent")
                        .length,
                    leave: attendances.filter((a) => a.status === "leave")
                        .length,
                    approved: attendances.filter(
                        (a) => a.approval_status === "approved",
                    ).length,
                    pending: attendances.filter(
                        (a) => a.approval_status === "pending",
                    ).length,
                    rejected: attendances.filter(
                        (a) => a.approval_status === "rejected",
                    ).length,
                },
                logbook: {
                    total: logbooks.length,
                    approved: logbooks.filter((l) => l.status === "approved")
                        .length,
                    pending: logbooks.filter((l) => l.status === "pending")
                        .length,
                    rejected: logbooks.filter((l) => l.status === "rejected")
                        .length,
                    not_filled: logbooks.filter((l) => l.status === "not_filled")
                        .length,
                },
                leave: {
                    total: leaves.length,
                    approved: leaves.filter((l) => l.status === "approved")
                        .length,
                    pending: leaves.filter((l) => l.status === "pending")
                        .length,
                    rejected: leaves.filter((l) => l.status === "rejected")
                        .length,
                    total_days: leaves.reduce(
                        (sum, l) => sum + (l.duration || 0),
                        0,
                    ),
                },
                supervisor: supervisorReport.summary,
            };

            res.json({
                success: true,
                summary,
                data: {
                    attendances,
                    logbooks,
                    leaves,
                    supervisor_stats: supervisorReport.supervisorStats,
                    supervisor_activities: supervisorReport.activities,
                },
            });
        } catch (error) {
            console.error("Get summary report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to generate summary report",
            });
        }
    }

    // Export Summary Report
    async exportSummaryReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                division_id,
                periode,
                sumber_magang,
            } = req.query;

            // Build user where clause for filters
            const userWhere = { role: "user" };
            if (division_id) userWhere.division_id = division_id;
            if (periode) userWhere.periode = periode;
            if (sumber_magang) userWhere.sumber_magang = sumber_magang;

            // Build attendance where clause
            const dateFilter = buildDateRangeFilter(start_date, end_date);
            const attendanceWhere = {};
            if (dateFilter) {
                attendanceWhere.date = dateFilter;
            }

            // Build logbook where clause (complete: includes not_filled)
            const logbookWhere = {};
            if (dateFilter) {
                logbookWhere.date = dateFilter;
            }

            // Build leave where clause (overlap)
            const leaveWhere = buildLeaveOverlapFilter(start_date, end_date);

            // Get attendance data
            const attendances = await Attendance.findAll({
                where: attendanceWhere,
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: [
                            "id",
                            "name",
                            "email",
                            "nip",
                            "division_id",
                            "periode",
                            "sumber_magang",
                        ],
                        where:
                            Object.keys(userWhere).length > 0
                                ? userWhere
                                : undefined,
                        required: Object.keys(userWhere).length > 0,
                        include: [
                            {
                                model: Division,
                                as: "division",
                                attributes: ["id", "name"],
                            },
                        ],
                    },
                    {
                        model: User,
                        as: "approver",
                        attributes: ["id", "name"],
                        required: false,
                    },
                ],
                order: [["date", "DESC"]],
            });

            // Get logbook data
            const logbooks = await Logbook.findAll({
                where: logbookWhere,
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: [
                            "id",
                            "name",
                            "email",
                            "nip",
                            "division_id",
                            "periode",
                            "sumber_magang",
                        ],
                        where:
                            Object.keys(userWhere).length > 0
                                ? userWhere
                                : undefined,
                        required: Object.keys(userWhere).length > 0,
                        include: [
                            {
                                model: Division,
                                as: "division",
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
                order: [["date", "DESC"]],
            });

            // Get leave data
            const leaves = await Leave.findAll({
                where: leaveWhere,
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: [
                            "id",
                            "name",
                            "email",
                            "nip",
                            "division_id",
                            "periode",
                            "sumber_magang",
                        ],
                        where:
                            Object.keys(userWhere).length > 0
                                ? userWhere
                                : undefined,
                        required: Object.keys(userWhere).length > 0,
                        include: [
                            {
                                model: Division,
                                as: "division",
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
                order: [["created_at", "DESC"]],
            });


            const supervisorReport = await computeSupervisorReport({
                start_date,
                end_date,
                division_id,
            });

            // Generate Excel file with all data (User + Supervisor)
            const dateRange = {
                start_date: start_date || "Semua Data",
                end_date: end_date || new Date().toISOString().split("T")[0],
            };
            const buffer = await ExportService.exportSummaryToExcel(
                {
                    attendances,
                    logbooks,
                    leaves,
                    supervisor_stats: supervisorReport.supervisorStats,
                    supervisor_activities: supervisorReport.activities,
                },
                dateRange,
            );

            // Set response headers
            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename=Laporan_Summary_${start_date}_${end_date}.xlsx`,
            );

            res.send(buffer);
        } catch (error) {
            console.error("Export summary report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to export summary report",
            });
        }
    }

    // Supervisor Activity & Performance Report
    async getSupervisorReport(req, res) {
        try {
            const { start_date, end_date, division_id, supervisor_id } = req.query;
            const { summary, supervisorStats, activities } =
                await computeSupervisorReport({
                    start_date,
                    end_date,
                    division_id,
                    supervisor_id,
                });

            res.json({
                success: true,
                summary,
                data: supervisorStats,
                activities,
            });
        } catch (error) {
            console.error("Get supervisor report error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal menghasilkan laporan aktivitas supervisor",
            });
        }
    }

    // Export Supervisor Activity & Performance Report to Excel
    async exportSupervisorReport(req, res) {
        try {
            const { start_date, end_date, division_id, supervisor_id } = req.query;
            const { supervisorStats, activities } = await computeSupervisorReport({
                start_date,
                end_date,
                division_id,
                supervisor_id,
            });

            const buffer = await ExportService.exportSupervisorToExcel(
                supervisorStats,
                activities,
                {
                    start_date: start_date || "Semua Data",
                    end_date: end_date || new Date().toISOString().split("T")[0],
                },
            );

            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename=Laporan_Supervisor_${start_date || "all"}_${end_date || "all"}.xlsx`,
            );

            res.send(buffer);
        } catch (error) {
            console.error("Export supervisor report error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mengekspor laporan aktivitas supervisor",
            });
        }
    }

    // Division Report (Upgraded: includes Supervisor, role=user member count, date range, logbooks & leaves)
    async getDivisionReport(req, res) {
        try {
            const { start_date, end_date, division_id, periode } = req.query;
            const divWhere = {};
            if (division_id) divWhere.id = parseInt(division_id, 10);
            if (periode) divWhere.periode = periode;

            const divisions = await Division.findAll({
                where: divWhere,
                include: [
                    {
                        model: User,
                        as: "supervisor",
                        attributes: ["id", "name", "email"],
                        required: false,
                    },
                ],
                order: [["name", "ASC"]],
            });

            const today = getTodayJakarta();
            const todayStr = today.toISOString().slice(0, 10);
            const fallbackStart = getStartOfMonthJakarta(
                today.getFullYear(),
                today.getMonth() + 1,
            )
                .toISOString()
                .slice(0, 10);
            const fallbackEnd = getEndOfMonthJakarta(
                today.getFullYear(),
                today.getMonth() + 1,
            )
                .toISOString()
                .slice(0, 10);

            const rangeStart = start_date ? String(start_date).slice(0, 10) : fallbackStart;
            const rangeEnd = end_date ? String(end_date).slice(0, 10) : fallbackEnd;
            const workDays = ReportController.getWorkDaysInRange(rangeStart, rangeEnd);

            const divisionStats = await Promise.all(
                divisions.map(async (division) => {
                    const membersCount = await User.count({
                        where: {
                            division_id: division.id,
                            role: "user",
                            is_active: true,
                        },
                    });

                    const [periodAttendances, todayAttendance, logbookCount, leaveCount] =
                        await Promise.all([
                            Attendance.findAll({
                                where: {
                                    date: { [Op.between]: [rangeStart, rangeEnd] },
                                },
                                attributes: ["status"],
                                include: [
                                    {
                                        model: User,
                                        as: "user",
                                        attributes: [],
                                        where: {
                                            division_id: division.id,
                                            role: "user",
                                        },
                                    },
                                ],
                                raw: true,
                            }),
                            Attendance.count({
                                where: {
                                    date: todayStr,
                                    status: { [Op.in]: ["present", "late", "early"] },
                                },
                                include: [
                                    {
                                        model: User,
                                        as: "user",
                                        attributes: [],
                                        where: {
                                            division_id: division.id,
                                            role: "user",
                                        },
                                    },
                                ],
                            }),
                            Logbook.count({
                                where: {
                                    date: { [Op.between]: [rangeStart, rangeEnd] },
                                    status: { [Op.ne]: "not_filled" },
                                },
                                include: [
                                    {
                                        model: User,
                                        as: "user",
                                        attributes: [],
                                        where: {
                                            division_id: division.id,
                                            role: "user",
                                        },
                                    },
                                ],
                            }),
                            Leave.count({
                                where: {
                                    start_date: { [Op.between]: [rangeStart, rangeEnd] },
                                },
                                include: [
                                    {
                                        model: User,
                                        as: "user",
                                        attributes: [],
                                        where: {
                                            division_id: division.id,
                                            role: "user",
                                        },
                                    },
                                ],
                            }),
                        ]);

                    const presentCount = periodAttendances.filter(
                        (a) => a.status === "present",
                    ).length;
                    const lateCount = periodAttendances.filter(
                        (a) => a.status === "late",
                    ).length;
                    const absentCount = periodAttendances.filter(
                        (a) => a.status === "absent",
                    ).length;
                    const attendedCount = presentCount + lateCount;
                    const attendanceRate =
                        membersCount > 0 && workDays > 0
                            ? Math.min(
                                  100,
                                  Number(
                                      (
                                          (attendedCount / (membersCount * workDays)) *
                                          100
                                      ).toFixed(1),
                                  ),
                              )
                            : 0;

                    return {
                        division_id: division.id,
                        division_name: division.name,
                        periode: division.periode || null,
                        is_active: division.is_active,
                        supervisor_name: division.supervisor?.name || null,
                        supervisor_email: division.supervisor?.email || null,
                        total_members: membersCount,
                        today_attendance: todayAttendance,
                        monthly_attendance: attendedCount,
                        present_count: presentCount,
                        late_count: lateCount,
                        absent_count: absentCount,
                        logbook_count: logbookCount,
                        leave_count: leaveCount,
                        attendance_rate: attendanceRate,
                    };
                }),
            );

            const summary = {
                total_divisions: divisionStats.length,
                active_divisions: divisionStats.filter((d) => d.is_active).length,
                total_members: divisionStats.reduce((s, d) => s + d.total_members, 0),
                total_attended: divisionStats.reduce(
                    (s, d) => s + d.monthly_attendance,
                    0,
                ),
                total_logbooks: divisionStats.reduce((s, d) => s + d.logbook_count, 0),
                total_leaves: divisionStats.reduce((s, d) => s + d.leave_count, 0),
                avg_attendance_rate:
                    divisionStats.length > 0
                        ? Number(
                              (
                                  divisionStats.reduce(
                                      (s, d) => s + Number(d.attendance_rate || 0),
                                      0,
                                  ) / divisionStats.length
                              ).toFixed(1),
                          )
                        : 0,
            };

            res.json({
                success: true,
                summary,
                data: divisionStats,
            });
        } catch (error) {
            console.error("Get division report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to generate division report",
            });
        }
    }

    // Export report (CSV/Excel placeholder)
    async exportReport(req, res) {
        try {
            const { type, format } = req.query;

            // TODO: Implement CSV/Excel export

            res.json({
                success: true,
                message: "Export feature coming soon",
                data: {
                    type,
                    format,
                },
            });
        } catch (error) {
            console.error("Export report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to export report",
            });
        }
    }

    // Export Attendance Report to Excel
    async exportAttendanceReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                division_id,
                user_id,
                status,
                work_type,
                approval_status,
                periode,
                sumber_magang,
                format = "xlsx",
            } = req.query;

            // Get attendance data (reuse logic from getAttendanceReport)
            const whereClause = {};
            const dateFilter = buildDateRangeFilter(start_date, end_date);
            if (dateFilter) {
                whereClause.date = dateFilter;
            }
            const userIdsList = parseUserIdsQuery(req.query);
            if (userIdsList.length > 0) {
                whereClause.user_id = { [Op.in]: userIdsList };
            } else if (user_id) {
                whereClause.user_id = user_id;
            }
            if (status) {
                whereClause.status = status;
            }
            if (approval_status) {
                whereClause.approval_status = approval_status;
            }
            if (work_type) {
                whereClause.work_type = work_type;
            }

            const include = [
                {
                    model: User,
                    as: "user",
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "nip",
                        "division_id",
                        "periode",
                        "sumber_magang",
                    ],
                    include: [
                        {
                            model: Division,
                            as: "division",
                            attributes: ["id", "name"],
                        },
                    ],
                },
                {
                    model: Division,
                    as: "division",
                    attributes: ["id", "name"],
                    required: false,
                },
                {
                    model: User,
                    as: "approver",
                    attributes: ["id", "name", "role"],
                    required: false,
                },
            ];

            // Build user where clause for filters
            const userWhere = { role: "user" };
            if (division_id) userWhere.division_id = division_id;
            if (periode) userWhere.periode = periode;
            if (sumber_magang) userWhere.sumber_magang = sumber_magang;

            if (Object.keys(userWhere).length > 0) {
                include[0].where = userWhere;
            }

            const attendances = await Attendance.findAll({
                where: whereClause,
                include,
                order: [["date", "DESC"]],
            });

            // Generate Excel file
            const buffer = await ExportService.exportAttendanceToExcel(
                attendances,
                { start_date, end_date },
            );

            // Set response headers
            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename=Laporan_Presensi_${start_date}_${end_date}.xlsx`,
            );

            res.send(buffer);
        } catch (error) {
            console.error("Export attendance report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to export attendance report",
            });
        }
    }

    // Export Logbook Report to Excel
    async exportLogbookReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                division_id,
                user_id,
                status,
                periode,
                sumber_magang,
                format = "xlsx",
            } = req.query;

            // Get logbook data (complete: includes not_filled unless filtered)
            const whereClause = {};
            const dateFilter = buildDateRangeFilter(start_date, end_date);
            if (dateFilter) {
                whereClause.date = dateFilter;
            }
            const userIdsList = parseUserIdsQuery(req.query);
            if (userIdsList.length > 0) {
                whereClause.user_id = { [Op.in]: userIdsList };
            } else if (user_id) {
                whereClause.user_id = user_id;
            }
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
                        "nip",
                        "division_id",
                        "periode",
                        "sumber_magang",
                    ],
                    include: [
                        {
                            model: Division,
                            as: "division",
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

            // Build user where clause for filters
            const userWhere = { role: "user" };
            if (division_id) userWhere.division_id = division_id;
            if (periode) userWhere.periode = periode;
            if (sumber_magang) userWhere.sumber_magang = sumber_magang;

            if (Object.keys(userWhere).length > 0) {
                include[0].where = userWhere;
            }

            const logbooks = await Logbook.findAll({
                where: whereClause,
                include,
                order: [["date", "DESC"]],
            });

            // Generate Excel file
            const buffer = await ExportService.exportLogbookToExcel(logbooks, {
                start_date,
                end_date,
            });

            // Set response headers
            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename=Laporan_Logbook_${start_date}_${end_date}.xlsx`,
            );

            res.send(buffer);
        } catch (error) {
            console.error("Export logbook report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to export logbook report",
            });
        }
    }

    // Export Leave Report to Excel
    async exportLeaveReport(req, res) {
        try {
            const {
                start_date,
                end_date,
                division_id,
                user_id,
                status,
                type,
                periode,
                sumber_magang,
                format = "xlsx",
            } = req.query;

            // Get leave data (overlap)
            const whereClause = {
                ...buildLeaveOverlapFilter(start_date, end_date),
            };
            const userIdsList = parseUserIdsQuery(req.query);
            if (userIdsList.length > 0) {
                whereClause.user_id = { [Op.in]: userIdsList };
            } else if (user_id) {
                whereClause.user_id = user_id;
            }
            if (status) {
                whereClause.status = status;
            }
            if (type) {
                whereClause.type = type;
            }

            const include = [
                {
                    model: User,
                    as: "user",
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "nip",
                        "division_id",
                        "periode",
                        "sumber_magang",
                    ],
                    include: [
                        {
                            model: Division,
                            as: "division",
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

            // Build user where clause for filters
            const userWhere = { role: "user" };
            if (division_id) userWhere.division_id = division_id;
            if (periode) userWhere.periode = periode;
            if (sumber_magang) userWhere.sumber_magang = sumber_magang;

            if (Object.keys(userWhere).length > 0) {
                include[0].where = userWhere;
            }

            const leaves = await Leave.findAll({
                where: whereClause,
                include,
                order: [["created_at", "DESC"]],
            });

            // Generate Excel file
            const buffer = await ExportService.exportLeaveToExcel(leaves, {
                start_date: start_date || "Semua Data",
                end_date: end_date || new Date().toISOString().split('T')[0],
            });

            // Set response headers
            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename=Laporan_Izin_Cuti_${start_date}_${end_date}.xlsx`,
            );

            res.send(buffer);
        } catch (error) {
            console.error("Export leave report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to export leave report",
            });
        }
    }

    // Export Division Report to Excel (shares upgraded logic with getDivisionReport)
    async exportDivisionReport(req, res) {
        try {
            const { start_date, end_date, division_id, periode } = req.query;
            const divWhere = {};
            if (division_id) divWhere.id = parseInt(division_id, 10);
            if (periode) divWhere.periode = periode;

            const divisions = await Division.findAll({
                where: divWhere,
                include: [
                    {
                        model: User,
                        as: "supervisor",
                        attributes: ["id", "name", "email"],
                        required: false,
                    },
                ],
                order: [["name", "ASC"]],
            });

            const today = getTodayJakarta();
            const todayStr = today.toISOString().slice(0, 10);
            const fallbackStart = getStartOfMonthJakarta(
                today.getFullYear(),
                today.getMonth() + 1,
            )
                .toISOString()
                .slice(0, 10);
            const fallbackEnd = getEndOfMonthJakarta(
                today.getFullYear(),
                today.getMonth() + 1,
            )
                .toISOString()
                .slice(0, 10);

            const rangeStart = start_date ? String(start_date).slice(0, 10) : fallbackStart;
            const rangeEnd = end_date ? String(end_date).slice(0, 10) : fallbackEnd;
            const workDays = ReportController.getWorkDaysInRange(rangeStart, rangeEnd);

            const divisionStats = await Promise.all(
                divisions.map(async (division) => {
                    const membersCount = await User.count({
                        where: {
                            division_id: division.id,
                            role: "user",
                            is_active: true,
                        },
                    });

                    const [periodAttendances, todayAttendance, logbookCount, leaveCount] =
                        await Promise.all([
                            Attendance.findAll({
                                where: {
                                    date: { [Op.between]: [rangeStart, rangeEnd] },
                                },
                                attributes: ["status"],
                                include: [
                                    {
                                        model: User,
                                        as: "user",
                                        attributes: [],
                                        where: {
                                            division_id: division.id,
                                            role: "user",
                                        },
                                    },
                                ],
                                raw: true,
                            }),
                            Attendance.count({
                                where: {
                                    date: todayStr,
                                    status: { [Op.in]: ["present", "late", "early"] },
                                },
                                include: [
                                    {
                                        model: User,
                                        as: "user",
                                        attributes: [],
                                        where: {
                                            division_id: division.id,
                                            role: "user",
                                        },
                                    },
                                ],
                            }),
                            Logbook.count({
                                where: {
                                    date: { [Op.between]: [rangeStart, rangeEnd] },
                                    status: { [Op.ne]: "not_filled" },
                                },
                                include: [
                                    {
                                        model: User,
                                        as: "user",
                                        attributes: [],
                                        where: {
                                            division_id: division.id,
                                            role: "user",
                                        },
                                    },
                                ],
                            }),
                            Leave.count({
                                where: {
                                    start_date: { [Op.between]: [rangeStart, rangeEnd] },
                                },
                                include: [
                                    {
                                        model: User,
                                        as: "user",
                                        attributes: [],
                                        where: {
                                            division_id: division.id,
                                            role: "user",
                                        },
                                    },
                                ],
                            }),
                        ]);

                    const presentCount = periodAttendances.filter(
                        (a) => a.status === "present",
                    ).length;
                    const lateCount = periodAttendances.filter(
                        (a) => a.status === "late",
                    ).length;
                    const absentCount = periodAttendances.filter(
                        (a) => a.status === "absent",
                    ).length;
                    const attendedCount = presentCount + lateCount;
                    const attendanceRate =
                        membersCount > 0 && workDays > 0
                            ? Math.min(
                                  100,
                                  Number(
                                      (
                                          (attendedCount / (membersCount * workDays)) *
                                          100
                                      ).toFixed(1),
                                  ),
                              )
                            : 0;

                    return {
                        division_id: division.id,
                        division_name: division.name,
                        periode: division.periode || null,
                        is_active: division.is_active,
                        supervisor_name: division.supervisor?.name || null,
                        supervisor_email: division.supervisor?.email || null,
                        total_members: membersCount,
                        today_attendance: todayAttendance,
                        monthly_attendance: attendedCount,
                        present_count: presentCount,
                        late_count: lateCount,
                        absent_count: absentCount,
                        logbook_count: logbookCount,
                        leave_count: leaveCount,
                        attendance_rate: attendanceRate,
                    };
                }),
            );

            const buffer = await ExportService.exportDivisionToExcel(
                divisionStats,
                { start_date: rangeStart, end_date: rangeEnd },
            );

            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename=Laporan_Performa_Divisi_${rangeStart}_${rangeEnd}.xlsx`,
            );

            res.send(buffer);
        } catch (error) {
            console.error("Export division report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to export division report",
            });
        }
    }

    // Helper: Get work days in date range (YYYY-MM-DD)
    static getWorkDaysInRange(startStr, endStr) {
        const start = new Date(`${startStr}T00:00:00`);
        const end = new Date(`${endStr}T00:00:00`);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
            return 0;
        }
        let workDays = 0;
        const cur = new Date(start);
        while (cur <= end) {
            const dow = cur.getDay();
            if (dow !== 0 && dow !== 6) workDays++;
            cur.setDate(cur.getDate() + 1);
        }
        return workDays;
    }

    // Helper: Get work days in month
    static getWorkDaysInMonth(date) {
        const year = date.getFullYear();
        const month = date.getMonth();
        let workDays = 0;

        const daysInMonth = new Date(year, month + 1, 0).getDate();

        for (let day = 1; day <= daysInMonth; day++) {
            const currentDate = new Date(year, month, day);
            const dayOfWeek = currentDate.getDay();

            if (dayOfWeek !== 0 && dayOfWeek !== 6) {
                workDays++;
            }
        }

        return workDays;
    }
}

export default new ReportController();
