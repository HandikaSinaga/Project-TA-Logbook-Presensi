import models from "../models/index.js";
import { Op, fn, col, where } from "sequelize";
import { getTodayJakarta, formatDateToString } from "../utils/dateHelper.js";
import WorkCalendarService from "../services/WorkCalendarService.js";
import ImportExportDivisionService from "../services/ImportExportDivisionService.js";

const { Division, User, Attendance, Logbook, Leave } = models;

const USER_PROFILE_ATTRS = [
    "id",
    "name",
    "email",
    "role",
    "avatar",
    "bio",
    "phone",
    "nip",
    "position",
    "instagram",
    "linkedin",
    "twitter",
    "facebook",
    "telegram",
    "github",
    "address",
    "sumber_magang",
    "periode",
    "is_active",
    "division_id",
    "supervisor_id",
    "division_assigned_at",
    "created_at",
];

// Public directory attributes for peer User view (excludes private address, attendance, logbook & leave details)
const USER_PUBLIC_DIRECTORY_ATTRS = [
    "id",
    "name",
    "email",
    "role",
    "avatar",
    "bio",
    "phone",
    "nip",
    "position",
    "instagram",
    "linkedin",
    "twitter",
    "facebook",
    "telegram",
    "github",
    "sumber_magang",
    "periode",
    "division_assigned_at",
];

/**
 * Enrich an array of user objects (plain or Sequelize instances) with real
 * attendance, logbook, leave, and holiday/weekend-aware daily status in a single DB batch.
 */
async function enrichUsersWithStats(usersList, preloadedDayCtx = null) {
    if (!Array.isArray(usersList) || usersList.length === 0) return [];

    const plainUsers = usersList.map((u) => (u?.toJSON ? u.toJSON() : { ...u }));
    const userIds = [...new Set(plainUsers.map((u) => u.id).filter(Boolean))];
    if (userIds.length === 0) return plainUsers;

    const todayStr = formatDateToString(getTodayJakarta());

    const [dayCtx, attCounts, lbCounts, todayAtts, todayLeaves, todayLogbooks] =
        await Promise.all([
            preloadedDayCtx
                ? Promise.resolve(preloadedDayCtx)
                : WorkCalendarService.getDayContext(todayStr),
            Attendance.findAll({
                where: {
                    user_id: { [Op.in]: userIds },
                    status: { [Op.in]: ["present", "late"] },
                },
                attributes: [
                    "user_id",
                    "status",
                    [fn("COUNT", col("id")), "cnt"],
                ],
                group: ["user_id", "status"],
                raw: true,
            }),
            Logbook.findAll({
                where: {
                    user_id: { [Op.in]: userIds },
                    status: { [Op.ne]: "not_filled" },
                },
                attributes: [
                    "user_id",
                    "status",
                    [fn("COUNT", col("id")), "cnt"],
                ],
                group: ["user_id", "status"],
                raw: true,
            }),
            Attendance.findAll({
                where: {
                    user_id: { [Op.in]: userIds },
                    date: todayStr,
                    status: { [Op.in]: ["present", "late"] },
                },
                attributes: [
                    "user_id",
                    "status",
                    "check_in_time",
                    "check_out_time",
                    "work_type",
                ],
                raw: true,
            }),
            Leave.findAll({
                where: {
                    user_id: { [Op.in]: userIds },
                    status: "approved",
                    start_date: { [Op.lte]: todayStr },
                    end_date: { [Op.gte]: todayStr },
                },
                attributes: [
                    "id",
                    "user_id",
                    "type",
                    "start_date",
                    "end_date",
                    "reason",
                ],
                raw: true,
            }),
            Logbook.findAll({
                where: {
                    user_id: { [Op.in]: userIds },
                    date: todayStr,
                    status: { [Op.ne]: "not_filled" },
                },
                attributes: ["id", "user_id", "activity", "status", "review_notes"],
                order: [["created_at", "DESC"]],
                raw: true,
            }),
        ]);

    const attMap = new Map();
    for (const row of attCounts) {
        const cur = attMap.get(row.user_id) || { total: 0, onTime: 0, late: 0 };
        const n = Number(row.cnt) || 0;
        cur.total += n;
        if (row.status === "late") cur.late += n;
        else cur.onTime += n;
        attMap.set(row.user_id, cur);
    }

    const lbMap = new Map();
    for (const row of lbCounts) {
        const cur = lbMap.get(row.user_id) || {
            total: 0,
            approved: 0,
            pending: 0,
            rejected: 0,
        };
        const n = Number(row.cnt) || 0;
        cur.total += n;
        if (row.status === "approved") cur.approved += n;
        else if (row.status === "pending") cur.pending += n;
        else if (row.status === "rejected") cur.rejected += n;
        lbMap.set(row.user_id, cur);
    }

    const todayAttMap = new Map();
    for (const row of todayAtts) {
        todayAttMap.set(row.user_id, row);
    }

    const todayLeaveMap = new Map();
    for (const row of todayLeaves) {
        todayLeaveMap.set(row.user_id, row);
    }

    const todayLbMap = new Map();
    for (const row of todayLogbooks) {
        if (!todayLbMap.has(row.user_id)) {
            todayLbMap.set(row.user_id, row);
        }
    }

    return plainUsers.map((u) => {
        const att = attMap.get(u.id) || { total: 0, onTime: 0, late: 0 };
        const lb = lbMap.get(u.id) || {
            total: 0,
            approved: 0,
            pending: 0,
            rejected: 0,
        };
        const tAtt = todayAttMap.get(u.id) || null;
        const tLeave = todayLeaveMap.get(u.id) || null;
        const tLb = todayLbMap.get(u.id) || null;

        // Holiday / Weekend / Leave-aware today attendance status
        let todayStatus = "none";
        if (tAtt) {
            todayStatus = tAtt.status === "late" ? "late" : "present";
        } else if (tLeave) {
            todayStatus = "leave";
        } else if (dayCtx.isHoliday) {
            todayStatus = "holiday";
        } else if (!dayCtx.isWorkday) {
            todayStatus = "weekend";
        }

        // Holiday / Weekend / Leave-aware today logbook status
        let todayLogbookStatus = "none";
        if (tLb) {
            todayLogbookStatus = tLb.status; // approved | pending | rejected
        } else if (tLeave) {
            todayLogbookStatus = "leave";
        } else if (dayCtx.isHoliday) {
            todayLogbookStatus = "holiday";
        } else if (!dayCtx.isWorkday) {
            todayLogbookStatus = "weekend";
        }

        return {
            ...u,
            attendance_count: att.total,
            on_time_count: att.onTime,
            late_count: att.late,
            logbook_count: lb.total,
            approved_logbook_count: lb.approved,
            pending_logbook_count: lb.pending,
            rejected_logbook_count: lb.rejected,
            today_status: todayStatus,
            today_check_in: tAtt?.check_in_time || null,
            today_check_out: tAtt?.check_out_time || null,
            today_work_type: tAtt?.work_type || null,
            today_leave: tLeave
                ? {
                      id: tLeave.id,
                      type: tLeave.type,
                      start_date: tLeave.start_date,
                      end_date: tLeave.end_date,
                      reason: tLeave.reason,
                  }
                : null,
            today_holiday: dayCtx.isHoliday ? dayCtx.holiday : null,
            today_logbook_status: todayLogbookStatus,
            today_logbook: tLb
                ? {
                      id: tLb.id,
                      activity: tLb.activity,
                      status: tLb.status,
                      review_notes: tLb.review_notes,
                  }
                : null,
        };
    });
}

function summarizeTeamToday(enrichedMembers, dayCtx = null) {
    const regularMembers = enrichedMembers.filter((m) => m.role === "user");
    const presentToday = regularMembers.filter(
        (m) => m.today_status === "present" || m.today_status === "late",
    ).length;
    const lateToday = regularMembers.filter(
        (m) => m.today_status === "late",
    ).length;
    const leaveToday = regularMembers.filter(
        (m) => m.today_status === "leave",
    ).length;
    const logbookFilledToday = regularMembers.filter((m) =>
        ["approved", "pending", "rejected"].includes(m.today_logbook_status),
    ).length;
    const totalAttendances = regularMembers.reduce(
        (sum, m) => sum + (m.attendance_count || 0),
        0,
    );
    const totalLogbooks = regularMembers.reduce(
        (sum, m) => sum + (m.logbook_count || 0),
        0,
    );
    const isWorkday = dayCtx ? Boolean(dayCtx.isWorkday) : true;

    return {
        totalMembers: regularMembers.length,
        presentToday,
        lateToday,
        leaveToday,
        logbookFilledToday,
        notCheckedInToday: isWorkday
            ? Math.max(0, regularMembers.length - presentToday - leaveToday)
            : 0,
        totalAttendances,
        totalLogbooks,
        todayContext: dayCtx || null,
    };
}

class DivisionController {
    // USER: Get user's division summary
    static async getUserDivision(req, res) {
        try {
            const userId = req.user.id;

            const user = await User.findByPk(userId, {
                include: [
                    {
                        model: Division,
                        as: "division",
                        include: [
                            {
                                model: User,
                                as: "supervisor",
                                attributes: ["id", "name", "email", "avatar", "role", "phone", "position"],
                            },
                        ],
                    },
                ],
            });

            if (!user?.division) {
                return res.status(200).json({
                    success: true,
                    data: null,
                    message: "No division assigned",
                });
            }

            const membersCount = await User.count({
                where: {
                    division_id: user.division.id,
                    is_active: true,
                    role: "user",
                },
            });

            return res.json({
                success: true,
                data: {
                    ...user.division.toJSON(),
                    members_count: membersCount,
                },
            });
        } catch (error) {
            console.error("Get user division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat data divisi",
            });
        }
    }

    // USER: Get my division with public directory profiles only (no coworker performance/attendance/leave leak)
    static async getMyDivisionWithMembers(req, res) {
        try {
            const userId = req.user.id;
            const user = await User.findByPk(userId);

            if (!user?.division_id) {
                return res.status(200).json({
                    success: true,
                    data: null,
                    message: "Belum ditempatkan ke divisi",
                });
            }

            const [division, dayCtx] = await Promise.all([
                Division.findByPk(user.division_id, {
                    include: [
                        {
                            model: User,
                            as: "members",
                            attributes: USER_PUBLIC_DIRECTORY_ATTRS,
                            where: { is_active: true },
                            required: false,
                        },
                        {
                            model: User,
                            as: "supervisor",
                            attributes: USER_PUBLIC_DIRECTORY_ATTRS,
                        },
                    ],
                }),
                WorkCalendarService.getDayContext(),
            ]);

            if (!division) {
                return res.status(200).json({
                    success: true,
                    data: null,
                    message: "Divisi tidak ditemukan",
                });
            }

            const divJson = division.toJSON();
            const supId = divJson.supervisor?.id || divJson.supervisor_id;
            const regularMemberCount = (divJson.members || []).filter(
                (m) => m.role !== "supervisor" && m.id !== supId,
            ).length;

            return res.json({
                success: true,
                data: {
                    ...divJson,
                    stats: {
                        totalMembers: regularMemberCount,
                        supervisorCount: divJson.supervisor ? 1 : 0,
                        todayContext: dayCtx,
                    },
                },
            });
        } catch (error) {
            console.error("Get my division with members error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat data kelompok divisi",
            });
        }
    }

    // SUPERVISOR: Get supervisor's division with enriched active members & live stats
    static async getSupervisorDivision(req, res) {
        try {
            const supervisorId = req.user.id;

            const user = await User.findByPk(supervisorId, {
                include: [
                    {
                        model: Division,
                        as: "division",
                        include: [
                            {
                                model: User,
                                as: "members",
                                attributes: USER_PROFILE_ATTRS,
                                where: { is_active: true },
                                required: false,
                            },
                            {
                                model: User,
                                as: "supervisor",
                                attributes: USER_PROFILE_ATTRS,
                            },
                        ],
                    },
                ],
            });

            if (!user?.division) {
                return res.status(200).json({
                    success: true,
                    division: null,
                    members: [],
                    stats: null,
                    message: "Belum ditugaskan ke divisi",
                });
            }

            const divJson = user.division.toJSON();
            const dayCtx = await WorkCalendarService.getDayContext();
            const enrichedMembers = await enrichUsersWithStats(
                divJson.members || [],
                dayCtx,
            );
            const enrichedSupervisor = divJson.supervisor
                ? (await enrichUsersWithStats([divJson.supervisor], dayCtx))[0]
                : null;
            const stats = summarizeTeamToday(enrichedMembers, dayCtx);

            return res.json({
                success: true,
                division: {
                    ...divJson,
                    supervisor: enrichedSupervisor,
                    members: enrichedMembers,
                    stats,
                },
                members: enrichedMembers,
                stats,
            });
        } catch (error) {
            console.error("Get supervisor division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat data divisi supervisor",
            });
        }
    }

    // SUPERVISOR: Get active division members (excluding supervisor) with real today_status & stats
    static async getDivisionMembers(req, res) {
        try {
            const supervisorId = req.user.id;
            const supervisor = await User.findByPk(supervisorId);

            if (!supervisor?.division_id) {
                return res.status(200).json({
                    success: true,
                    data: [],
                    stats: {
                        totalMembers: 0,
                        presentToday: 0,
                        lateToday: 0,
                        leaveToday: 0,
                        notCheckedInToday: 0,
                    },
                    message: "Belum ditugaskan ke divisi",
                });
            }

            const members = await User.findAll({
                where: {
                    division_id: supervisor.division_id,
                    is_active: true,
                    role: "user",
                    id: { [Op.ne]: supervisorId },
                },
                attributes: USER_PROFILE_ATTRS,
                order: [["name", "ASC"]],
            });

            const dayCtx = await WorkCalendarService.getDayContext();
            const enriched = await enrichUsersWithStats(members, dayCtx);
            const stats = summarizeTeamToday(enriched, dayCtx);

            return res.json({
                success: true,
                data: enriched,
                stats,
            });
        } catch (error) {
            console.error("Get division members error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat anggota divisi",
            });
        }
    }

    // ADMIN: Get all divisions with enriched supervisor, members, and real stats
    static async getAll(req, res) {
        try {
            const { periode, is_active_periode } = req.query;
            const whereClause = {};

            if (periode !== undefined) {
                whereClause.periode = periode;
            }
            if (is_active_periode !== undefined) {
                whereClause.is_active_periode = is_active_periode === "true";
            }

            const divisions = await Division.findAll({
                where: whereClause,
                include: [
                    {
                        model: User,
                        as: "supervisor",
                        attributes: USER_PROFILE_ATTRS,
                    },
                    {
                        model: User,
                        as: "members",
                        attributes: USER_PROFILE_ATTRS,
                        where: { is_active: true },
                        required: false,
                    },
                ],
                order: [["name", "ASC"]],
            });

            // Collect all unique users across all divisions to enrich in a single DB batch
            const allUsersMap = new Map();
            for (const div of divisions) {
                if (div.supervisor) allUsersMap.set(div.supervisor.id, div.supervisor);
                for (const m of div.members || []) {
                    allUsersMap.set(m.id, m);
                }
            }

            const dayCtx = await WorkCalendarService.getDayContext();
            const enrichedList = await enrichUsersWithStats(
                [...allUsersMap.values()],
                dayCtx,
            );
            const enrichedById = new Map(enrichedList.map((u) => [u.id, u]));

            const payload = divisions.map((div) => {
                const json = div.toJSON();
                const enrichedSup = json.supervisor
                    ? enrichedById.get(json.supervisor.id) || json.supervisor
                    : null;
                const enrichedMembers = (json.members || []).map(
                    (m) => enrichedById.get(m.id) || m,
                );
                return {
                    ...json,
                    supervisor: enrichedSup,
                    members: enrichedMembers,
                    stats: summarizeTeamToday(enrichedMembers, dayCtx),
                };
            });

            return res.json(payload);
        } catch (error) {
            console.error("Get all divisions error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat daftar divisi",
            });
        }
    }

    // ADMIN: Create division
    static async create(req, res) {
        try {
            const { name, description, supervisor_id, periode, is_active } =
                req.body;

            const cleanName = name !== undefined && name !== null ? String(name).trim() : "";
            const cleanPeriode =
                periode !== undefined && periode !== null && String(periode).trim()
                    ? String(periode).trim()
                    : null;
            const cleanDesc =
                description !== undefined &&
                description !== null &&
                String(description).trim()
                    ? String(description).trim()
                    : null;

            if (!cleanName) {
                return res.status(400).json({
                    success: false,
                    message: "Nama divisi wajib diisi",
                });
            }
            if (cleanName.length > 255) {
                return res.status(400).json({
                    success: false,
                    message: "Nama divisi maksimal 255 karakter",
                });
            }
            if (cleanPeriode && cleanPeriode.length > 50) {
                return res.status(400).json({
                    success: false,
                    message: "Periode / Batch maksimal 50 karakter",
                });
            }
            if (cleanDesc && cleanDesc.length > 1000) {
                return res.status(400).json({
                    success: false,
                    message: "Deskripsi divisi maksimal 1000 karakter",
                });
            }

            const duplicateDivision = await Division.findOne({
                where: where(fn("LOWER", col("name")), cleanName.toLowerCase()),
            });
            if (duplicateDivision) {
                return res.status(400).json({
                    success: false,
                    message: `Divisi dengan nama "${duplicateDivision.name}" sudah terdaftar`,
                });
            }

            const resolvedSupervisorId =
                supervisor_id !== undefined &&
                supervisor_id !== null &&
                supervisor_id !== ""
                    ? parseInt(supervisor_id, 10)
                    : null;

            if (
                supervisor_id !== undefined &&
                supervisor_id !== null &&
                supervisor_id !== "" &&
                Number.isNaN(resolvedSupervisorId)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Supervisor tidak valid",
                });
            }

            if (resolvedSupervisorId) {
                const supervisor = await User.findByPk(resolvedSupervisorId);
                if (!supervisor) {
                    return res.status(404).json({
                        success: false,
                        message: "Supervisor tidak ditemukan",
                    });
                }
                if (supervisor.role !== "supervisor") {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Pengguna yang dipilih bukan berperan sebagai supervisor",
                    });
                }
                if (supervisor.is_active === false) {
                    return res.status(400).json({
                        success: false,
                        message: "Supervisor yang dipilih sedang nonaktif",
                    });
                }
                const existingSupervised = await Division.findOne({
                    where: { supervisor_id: resolvedSupervisorId },
                });
                if (existingSupervised) {
                    return res.status(400).json({
                        success: false,
                        message: `Supervisor tersebut sudah membina divisi "${existingSupervised.name}". Satu supervisor hanya dapat membina satu divisi.`,
                    });
                }
            }

            const division = await Division.create({
                name: cleanName,
                description: cleanDesc,
                supervisor_id: resolvedSupervisorId,
                periode: cleanPeriode,
                is_active_periode: true,
                is_active: is_active !== undefined ? Boolean(is_active) : true,
            });

            if (resolvedSupervisorId) {
                await User.update(
                    {
                        division_id: division.id,
                        supervisor_division_assigned_at: new Date(),
                    },
                    { where: { id: resolvedSupervisorId } },
                );
            }

            return res.status(201).json({
                success: true,
                message: "Divisi berhasil ditambahkan",
                data: division,
            });
        } catch (error) {
            console.error("Create division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal membuat divisi",
            });
        }
    }

    // ADMIN: Get division by ID
    static async getById(req, res) {
        try {
            const { id } = req.params;

            const division = await Division.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "supervisor",
                        attributes: USER_PROFILE_ATTRS,
                    },
                    {
                        model: User,
                        as: "members",
                        attributes: USER_PROFILE_ATTRS,
                        where: { is_active: true },
                        required: false,
                    },
                ],
            });

            if (!division) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi tidak ditemukan",
                });
            }

            const json = division.toJSON();
            const enrichedMembers = await enrichUsersWithStats(json.members || []);
            const enrichedSup = json.supervisor
                ? (await enrichUsersWithStats([json.supervisor]))[0]
                : null;

            return res.json({
                success: true,
                data: {
                    ...json,
                    supervisor: enrichedSup,
                    members: enrichedMembers,
                    stats: summarizeTeamToday(enrichedMembers),
                },
            });
        } catch (error) {
            console.error("Get division by ID error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat detail divisi",
            });
        }
    }

    // ADMIN: Update division & sync supervisor/members
    static async update(req, res) {
        try {
            const { id } = req.params;
            const divisionId = parseInt(id, 10);
            const {
                name,
                description,
                supervisor_id,
                periode,
                is_active_periode,
                is_active,
            } = req.body;

            const division = await Division.findByPk(divisionId);

            if (!division) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi tidak ditemukan",
                });
            }

            const nextName =
                name !== undefined ? String(name || "").trim() : division.name;
            if (!nextName) {
                return res.status(400).json({
                    success: false,
                    message: "Nama divisi wajib diisi",
                });
            }
            if (nextName.length > 255) {
                return res.status(400).json({
                    success: false,
                    message: "Nama divisi maksimal 255 karakter",
                });
            }

            const nextPeriode =
                periode !== undefined
                    ? periode && String(periode).trim()
                        ? String(periode).trim()
                        : null
                    : division.periode;
            if (nextPeriode && nextPeriode.length > 50) {
                return res.status(400).json({
                    success: false,
                    message: "Periode / Batch maksimal 50 karakter",
                });
            }

            const nextDesc =
                description !== undefined
                    ? description && String(description).trim()
                        ? String(description).trim()
                        : null
                    : division.description;
            if (nextDesc && nextDesc.length > 1000) {
                return res.status(400).json({
                    success: false,
                    message: "Deskripsi divisi maksimal 1000 karakter",
                });
            }

            const duplicateDivision = await Division.findOne({
                where: {
                    [Op.and]: [
                        where(fn("LOWER", col("name")), nextName.toLowerCase()),
                        { id: { [Op.ne]: divisionId } },
                    ],
                },
            });
            if (duplicateDivision) {
                return res.status(400).json({
                    success: false,
                    message: `Divisi dengan nama "${duplicateDivision.name}" sudah terdaftar`,
                });
            }

            const resolvedSupervisorId =
                supervisor_id === "" || supervisor_id === null
                    ? null
                    : supervisor_id !== undefined
                      ? parseInt(supervisor_id, 10)
                      : division.supervisor_id;

            if (
                supervisor_id !== undefined &&
                supervisor_id !== "" &&
                supervisor_id !== null &&
                Number.isNaN(resolvedSupervisorId)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Supervisor tidak valid",
                });
            }

            if (resolvedSupervisorId) {
                const supervisor = await User.findByPk(resolvedSupervisorId);
                if (!supervisor) {
                    return res.status(404).json({
                        success: false,
                        message: "Supervisor tidak ditemukan",
                    });
                }
                if (supervisor.role !== "supervisor") {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Pengguna yang dipilih bukan berperan sebagai supervisor",
                    });
                }
                if (supervisor.is_active === false) {
                    return res.status(400).json({
                        success: false,
                        message: "Supervisor yang dipilih sedang nonaktif",
                    });
                }
                const existingSupervised = await Division.findOne({
                    where: {
                        supervisor_id: resolvedSupervisorId,
                        id: { [Op.ne]: divisionId },
                    },
                });
                if (existingSupervised) {
                    return res.status(400).json({
                        success: false,
                        message: `Supervisor tersebut sudah membina divisi "${existingSupervised.name}". Satu supervisor hanya dapat membina satu divisi.`,
                    });
                }
            }

            const previousSupervisorId = division.supervisor_id;

            await division.update({
                name: nextName,
                description: nextDesc,
                supervisor_id: resolvedSupervisorId,
                periode: nextPeriode,
                is_active_periode:
                    is_active_periode !== undefined
                        ? Boolean(is_active_periode)
                        : division.is_active_periode,
                is_active:
                    is_active !== undefined ? Boolean(is_active) : division.is_active,
            });

            // Sync supervisor's division_id and sync all division members' supervisor_id
            if (resolvedSupervisorId !== previousSupervisorId) {
                if (previousSupervisorId) {
                    await User.update(
                        {
                            division_id: null,
                            supervisor_division_assigned_at: null,
                        },
                        {
                            where: {
                                id: previousSupervisorId,
                                division_id: divisionId,
                            },
                        },
                    );
                }

                if (resolvedSupervisorId) {
                    await User.update(
                        {
                            division_id: divisionId,
                            supervisor_division_assigned_at: new Date(),
                        },
                        { where: { id: resolvedSupervisorId } },
                    );
                }

                // Keep all regular division members synced to the new supervisor
                await User.update(
                    { supervisor_id: resolvedSupervisorId },
                    { where: { division_id: divisionId, role: "user" } },
                );
            }

            return res.json({
                success: true,
                message: "Divisi berhasil diperbarui",
                data: division,
            });
        } catch (error) {
            console.error("Update division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memperbarui divisi",
            });
        }
    }

    // ADMIN: Delete division (auto-detaches supervisor if 0 active user members remain)
    static async delete(req, res) {
        try {
            const divisionId = parseInt(req.params.id, 10);
            const division = await Division.findByPk(divisionId);

            if (!division) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi tidak ditemukan",
                });
            }

            const activeMembersCount = await User.count({
                where: {
                    division_id: divisionId,
                    role: "user",
                    is_active: true,
                },
            });

            if (activeMembersCount > 0) {
                return res.status(400).json({
                    success: false,
                    message: `Tidak dapat menghapus divisi yang masih memiliki ${activeMembersCount} anggota aktif. Keluarkan atau pindahkan anggota terlebih dahulu.`,
                });
            }

            // Detach supervisor or any inactive leftover users before deleting division
            await User.update(
                {
                    division_id: null,
                    supervisor_id: null,
                    division_assigned_at: null,
                    supervisor_division_assigned_at: null,
                },
                { where: { division_id: divisionId } },
            );

            await division.destroy();

            return res.json({
                success: true,
                message: "Divisi berhasil dihapus",
            });
        } catch (error) {
            console.error("Delete division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal menghapus divisi",
            });
        }
    }

    // ADMIN: Toggle division status
    static async toggleStatus(req, res) {
        try {
            const { id } = req.params;
            const division = await Division.findByPk(id);

            if (!division) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi tidak ditemukan",
                });
            }

            await division.update({
                is_active: !division.is_active,
            });

            return res.json({
                success: true,
                message: `Divisi berhasil ${
                    division.is_active ? "diaktifkan" : "dinonaktifkan"
                }`,
                data: {
                    id: division.id,
                    is_active: division.is_active,
                },
            });
        } catch (error) {
            console.error("Toggle status error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal mengubah status divisi",
            });
        }
    }

    // ADMIN: Get members of specific division
    static async getMembers(req, res) {
        try {
            const { id } = req.params;
            const division = await Division.findByPk(id);

            if (!division) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi tidak ditemukan",
                });
            }

            const members = await User.findAll({
                where: { division_id: id, is_active: true },
                attributes: USER_PROFILE_ATTRS,
                order: [["name", "ASC"]],
            });

            const enriched = await enrichUsersWithStats(members);

            return res.json({
                success: true,
                data: enriched,
            });
        } catch (error) {
            console.error("Get division members error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat anggota divisi",
            });
        }
    }

    // ADMIN: Remove user (or supervisor) from division
    static async adminRemoveUserFromDivision(req, res) {
        try {
            const divisionId = parseInt(req.params.id, 10);
            const targetUserId = parseInt(req.params.user_id, 10);

            const division = await Division.findByPk(divisionId);
            if (!division) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi tidak ditemukan",
                });
            }

            const user = await User.findByPk(targetUserId);
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User tidak ditemukan",
                });
            }

            // If removing the division's supervisor, detach from division too
            if (division.supervisor_id === targetUserId) {
                await division.update({ supervisor_id: null });
                await User.update(
                    { supervisor_id: null },
                    { where: { division_id: divisionId, role: "user" } },
                );
            }

            await user.update({
                division_id: null,
                division_assigned_at: null,
                supervisor_id: null,
                supervisor_division_assigned_at: null,
            });

            return res.json({
                success: true,
                message: `${user.name} berhasil dikeluarkan dari divisi`,
            });
        } catch (error) {
            console.error("Admin remove user from division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal mengeluarkan user dari divisi",
            });
        }
    }

    // SUPERVISOR: Get available users without a division
    static async getAvailableUsers(req, res) {
        try {
            const availableUsers = await User.findAll({
                where: {
                    role: "user",
                    is_active: true,
                    division_id: null,
                },
                attributes: USER_PROFILE_ATTRS,
                order: [["name", "ASC"]],
            });

            return res.json({
                success: true,
                data: availableUsers,
            });
        } catch (error) {
            console.error("Get available users error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat daftar user tersedia",
            });
        }
    }

    // SUPERVISOR: Assign user to division
    static async assignUserToDivision(req, res) {
        try {
            const supervisorId = req.user.id;
            const { user_id } = req.body;

            if (!user_id) {
                return res.status(400).json({
                    success: false,
                    message: "User ID wajib diisi",
                });
            }

            const supervisor = await User.findByPk(supervisorId);

            if (!supervisor?.division_id) {
                return res.status(400).json({
                    success: false,
                    message: "Anda belum ditugaskan ke divisi mana pun",
                });
            }

            const user = await User.findByPk(user_id);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User tidak ditemukan",
                });
            }

            if (user.role !== "user") {
                return res.status(400).json({
                    success: false,
                    message: "Hanya akun anggota (user) yang dapat ditambahkan ke divisi",
                });
            }

            if (user.division_id) {
                return res.status(400).json({
                    success: false,
                    message: "User sudah tergabung di divisi lain",
                });
            }

            await user.update({
                division_id: supervisor.division_id,
                supervisor_id: supervisorId,
                division_assigned_at: new Date(),
            });

            return res.json({
                success: true,
                message: `${user.name} berhasil ditambahkan ke divisi`,
                data: user,
            });
        } catch (error) {
            console.error("Assign user to division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal menambahkan user ke divisi",
            });
        }
    }

    // ADMIN: Bulk assign users to division (also syncs supervisor_id!)
    static async assignUsersToDivision(req, res) {
        try {
            const divisionId = parseInt(req.params.id, 10);
            const { user_ids } = req.body;

            const division = await Division.findByPk(divisionId);
            if (!division) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi tidak ditemukan",
                });
            }

            if (!Array.isArray(user_ids) || user_ids.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "Pilih minimal satu user untuk ditambahkan",
                });
            }

            const users = await User.findAll({
                where: { id: user_ids },
            });

            if (users.length !== user_ids.length) {
                return res.status(400).json({
                    success: false,
                    message: "Sebagian user tidak ditemukan",
                });
            }

            const usersWithDivision = users.filter((u) => u.division_id !== null);
            if (usersWithDivision.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: `${usersWithDivision.length} user sudah memiliki divisi`,
                    users_with_division: usersWithDivision.map((u) => ({
                        id: u.id,
                        name: u.name,
                        email: u.email,
                    })),
                });
            }

            await User.update(
                {
                    division_id: divisionId,
                    supervisor_id: division.supervisor_id || null,
                    division_assigned_at: new Date(),
                },
                { where: { id: user_ids } },
            );

            return res.json({
                success: true,
                message: `${user_ids.length} anggota berhasil ditambahkan ke divisi`,
                data: {
                    division_id: divisionId,
                    assigned_count: user_ids.length,
                },
            });
        } catch (error) {
            console.error("Assign users to division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal menambahkan anggota ke divisi",
            });
        }
    }

    // SUPERVISOR: Remove user from division (checks division membership, not stale supervisor_id)
    static async removeUserFromDivision(req, res) {
        try {
            const supervisorId = req.user.id;
            const { user_id } = req.body;

            if (!user_id) {
                return res.status(400).json({
                    success: false,
                    message: "User ID wajib diisi",
                });
            }

            const targetId = parseInt(user_id, 10);
            if (targetId === supervisorId) {
                return res.status(403).json({
                    success: false,
                    message: "Anda tidak dapat mengeluarkan diri sendiri dari divisi",
                });
            }

            const [supervisor, user] = await Promise.all([
                User.findByPk(supervisorId),
                User.findByPk(targetId),
            ]);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User tidak ditemukan",
                });
            }

            if (
                !supervisor?.division_id ||
                user.division_id !== supervisor.division_id ||
                user.role !== "user"
            ) {
                return res.status(403).json({
                    success: false,
                    message: "Anda hanya dapat mengeluarkan anggota di divisi Anda",
                });
            }

            await user.update({
                division_id: null,
                supervisor_id: null,
                division_assigned_at: null,
            });

            return res.json({
                success: true,
                message: `${user.name} berhasil dikeluarkan dari divisi`,
            });
        } catch (error) {
            console.error("Remove user from division error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal mengeluarkan anggota dari divisi",
            });
        }
    }

    // ADMIN: Download division import template (.xlsx)
    static async downloadImportTemplate(req, res) {
        try {
            const workbook =
                await ImportExportDivisionService.generateDivisionTemplate();

            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                'attachment; filename="Template_Import_Divisi.xlsx"',
            );

            await workbook.xlsx.write(res);
            res.end();
        } catch (error) {
            console.error("Download division template error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mengunduh template Excel divisi.",
                error: error.message,
            });
        }
    }

    // ADMIN: Export divisions to Excel (.xlsx)
    static async exportDivisions(req, res) {
        try {
            const { periode, is_active, has_supervisor, search } = req.query;

            const filters = {};
            if (periode) filters.periode = String(periode).trim();
            if (is_active !== undefined && is_active !== "") {
                filters.is_active = is_active === "1" || is_active === "true";
            }
            if (has_supervisor === "1" || has_supervisor === "yes") {
                filters.has_supervisor = "yes";
            } else if (has_supervisor === "0" || has_supervisor === "no") {
                filters.has_supervisor = "no";
            }
            if (search && String(search).trim()) {
                filters.search = String(search).trim();
            }

            const workbook =
                await ImportExportDivisionService.exportDivisions(filters);

            const sanitizeSlug = (val) =>
                String(val)
                    .trim()
                    .replace(/[^a-zA-Z0-9_-]+/g, "_")
                    .replace(/^_+|_+$/g, "")
                    .slice(0, 32);

            const todayStr = new Date().toISOString().slice(0, 10);
            let filename = "Export_Divisi";
            if (filters.periode) filename += `_${sanitizeSlug(filters.periode)}`;
            filename += `_${todayStr}.xlsx`;

            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename="${filename}"`,
            );

            await workbook.xlsx.write(res);
            res.end();
        } catch (error) {
            console.error("Export divisions error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mengekspor data divisi ke Excel.",
                error: error.message,
            });
        }
    }

    // ADMIN: Import divisions from Excel (.xlsx) with dry-run preview support
    static async importDivisions(req, res) {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: "File Excel (.xlsx) wajib diunggah.",
                });
            }

            const originalName = String(req.file.originalname || "").toLowerCase();
            if (originalName.endsWith(".xls") && !originalName.endsWith(".xlsx")) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Format lama (.xls) tidak didukung. Simpan ulang file sebagai Excel Workbook (.xlsx) lalu unggah kembali.",
                });
            }
            if (!originalName.endsWith(".xlsx")) {
                return res.status(400).json({
                    success: false,
                    message: "Format file tidak didukung. Gunakan file Excel (.xlsx).",
                });
            }
            if (req.file.size > 5 * 1024 * 1024) {
                return res.status(400).json({
                    success: false,
                    message: "Ukuran file terlalu besar (maksimal 5 MB).",
                });
            }

            const dryRun =
                req.body?.dry_run === true ||
                req.body?.dry_run === "true" ||
                req.body?.dry_run === "1";

            const result =
                await ImportExportDivisionService.importDivisionsFromExcel(
                    req.file.buffer,
                    { dryRun },
                );

            if (dryRun) {
                return res.json(result);
            }

            if (!result.success) {
                return res.status(400).json(result);
            }

            res.json(result);
        } catch (error) {
            console.error("Import divisions error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mengimpor data divisi dari Excel.",
            });
        }
    }
}

export default DivisionController;
