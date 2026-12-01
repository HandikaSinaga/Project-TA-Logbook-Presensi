import { Op } from "sequelize";
import models from "../models/index.js";
import {
    isFutureDate,
    getTodayJakarta,
    formatDateToString,
} from "../utils/dateHelper.js";
import AlphaCalculationService from "../services/AlphaCalculationService.js";
import AttendanceService from "../services/AttendanceService.js";

const { Holiday, Attendance, Logbook, Leave, User, Division, AppSetting } =
    models;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const formatLocalYMD = (date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
};

const parseYMD = (str) => {
    const [y, m, d] = String(str).slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d);
};

const getWorkingDaysConfig = async () => {
    try {
        const setting = await AppSetting.findOne({
            where: { key: "working_days" },
            attributes: ["value"],
            raw: true,
        });
        return setting?.value ? JSON.parse(setting.value) : [1, 2, 3, 4, 5];
    } catch (error) {
        console.error("Error parsing working_days:", error);
        return [1, 2, 3, 4, 5];
    }
};

const getMonthDateRange = (year, month) => {
    const nowJkt = getTodayJakarta();
    const targetYear = year ? parseInt(year, 10) : nowJkt.getFullYear();
    const targetMonth = month ? parseInt(month, 10) - 1 : nowJkt.getMonth();
    const firstDay = new Date(targetYear, targetMonth, 1);
    const lastDay = new Date(targetYear, targetMonth + 1, 0);

    return {
        year: targetYear,
        month: targetMonth + 1,
        firstDay: formatLocalYMD(firstDay),
        lastDay: formatLocalYMD(lastDay),
    };
};

const isMemberActiveOnDate = (member, dateStr) => {
    const rawJoin = member?.division_assigned_at || member?.created_at;
    if (!rawJoin) return true;
    const joinStr = formatDateToString(new Date(rawJoin));
    return dateStr >= joinStr;
};

const isAttendanceInDivisionScope = (att, divisionId, memberMap) => {
    if (!divisionId) return true;
    const targetDivId = Number(divisionId);
    if (att.division_id !== null && att.division_id !== undefined) {
        return Number(att.division_id) === targetDivId;
    }
    const member = memberMap.get(Number(att.user_id));
    return isMemberActiveOnDate(member, String(att.date).slice(0, 10));
};

const isMemberRecordInDivisionScope = (userId, dateStr, memberMap) => {
    const member = memberMap.get(Number(userId));
    return isMemberActiveOnDate(member, dateStr);
};

class CalendarController {
    static async getWorkingDaysConfig() {
        return getWorkingDaysConfig();
    }

    static getMonthDateRange(year, month) {
        return getMonthDateRange(year, month);
    }

    /**
     * USER ROLE: Get calendar data for current user
     * @route GET /api/user/calendar
     */
    static async getUserCalendar(req, res) {
        try {
            const userId = req.user.id;
            const { year, month } = req.query;

            const period = getMonthDateRange(year, month);
            const { firstDay, lastDay } = period;

            const user = await User.findByPk(userId, {
                attributes: [
                    "id",
                    "name",
                    "email",
                    "created_at",
                    "division_id",
                    "division_assigned_at",
                ],
                raw: true,
            });

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User tidak ditemukan",
                });
            }

            if (user.division_id) {
                await AttendanceService.ensureAttendanceRecords(
                    userId,
                    firstDay,
                    lastDay,
                );
            }

            const [
                workingDays,
                holidays,
                attendances,
                rawLogbooks,
                leaves,
                alphaStats,
            ] = await Promise.all([
                getWorkingDaysConfig(),
                Holiday.findAll({
                    where: {
                        date: { [Op.between]: [firstDay, lastDay] },
                        is_active: true,
                    },
                    attributes: [
                        "id",
                        "date",
                        "name",
                        "description",
                        "type",
                        "is_national",
                    ],
                    order: [["date", "ASC"]],
                    raw: true,
                }),
                Attendance.findAll({
                    where: {
                        user_id: userId,
                        date: { [Op.between]: [firstDay, lastDay] },
                    },
                    attributes: [
                        "id",
                        "date",
                        "check_in_time",
                        "check_out_time",
                        "status",
                        "work_type",
                        "check_in_address",
                        "notes",
                    ],
                    order: [["date", "ASC"]],
                    raw: true,
                }),
                Logbook.findAll({
                    where: {
                        user_id: userId,
                        date: { [Op.between]: [firstDay, lastDay] },
                        status: { [Op.ne]: "not_filled" },
                    },
                    attributes: [
                        "id",
                        "date",
                        "activity",
                        "description",
                        "status",
                        "review_notes",
                        "created_at",
                    ],
                    order: [["date", "ASC"]],
                    raw: true,
                }),
                Leave.findAll({
                    where: {
                        user_id: userId,
                        status: { [Op.in]: ["approved", "pending"] },
                        start_date: { [Op.lte]: lastDay },
                        end_date: { [Op.gte]: firstDay },
                    },
                    attributes: [
                        "id",
                        "start_date",
                        "end_date",
                        "type",
                        "reason",
                        "status",
                        "reviewed_by",
                        "reviewed_at",
                    ],
                    order: [["start_date", "ASC"]],
                    raw: true,
                }),
                AlphaCalculationService.calculateMonthlyAlpha(
                    userId,
                    period.year,
                    period.month,
                ),
            ]);

            const holidayDates = new Set(holidays.map((h) => String(h.date).slice(0, 10)));
            const normalizedAttendances = attendances.map((att) => {
                const dKey = String(att.date).slice(0, 10);
                if (att.status === "absent" && holidayDates.has(dKey)) {
                    return { ...att, status: "holiday" };
                }
                return att;
            });

            const presentOrLate = normalizedAttendances.filter(
                (att) => att.status !== "absent" && att.status !== "holiday",
            );

            const summary = {
                totalAttendances: presentOrLate.length,
                onTimeCount: presentOrLate.filter((att) => att.status === "present").length,
                lateCount: presentOrLate.filter((att) => att.status === "late").length,
                offsiteCount: presentOrLate.filter((att) => att.work_type === "offsite").length,
                totalLogbooks: rawLogbooks.length,
                totalLeaves: leaves.filter((l) => l.status === "approved").length,
                pendingLeaves: leaves.filter((l) => l.status === "pending").length,
                leaveCount: alphaStats.leaveDays || 0,
                leaveDays: alphaStats.leaveDays || 0,
                absentCount: alphaStats.alphaCount || 0,
                expectedWorkingDays: alphaStats.expectedWorkingDays || 0,
                attendanceDays: alphaStats.attendanceDays || 0,
            };

            return res.status(200).json({
                success: true,
                message: "Data kalender berhasil dimuat",
                data: {
                    period,
                    user,
                    workingDays,
                    holidays,
                    attendances: normalizedAttendances,
                    logbooks: rawLogbooks,
                    leaves,
                    summary,
                    alphaDetails: alphaStats.details,
                },
            });
        } catch (error) {
            console.error("Error in getUserCalendar:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat data kalender",
            });
        }
    }

    /**
     * USER ROLE: Get detail data for specific date
     * @route GET /api/user/calendar/date/:date
     */
    static async getUserDateDetail(req, res) {
        try {
            const userId = req.user.id;
            const { date } = req.params;

            if (!DATE_RE.test(date)) {
                return res.status(400).json({
                    success: false,
                    message: "Format tanggal tidak valid. Gunakan YYYY-MM-DD",
                });
            }

            const targetDate = parseYMD(date);
            const dayOfWeek = targetDate.getDay();
            const workingDays = await getWorkingDaysConfig();
            const isWorkingDay = workingDays.includes(dayOfWeek);
            const future = isFutureDate(date);

            const holiday = await Holiday.findOne({
                where: { date, is_active: true },
                attributes: ["id", "date", "name", "description", "type", "is_national"],
                raw: true,
            });

            if (future) {
                const futureLeave = await Leave.findOne({
                    where: {
                        user_id: userId,
                        start_date: { [Op.lte]: date },
                        end_date: { [Op.gte]: date },
                    },
                    include: [
                        {
                            model: User,
                            as: "reviewer",
                            attributes: ["id", "name", "role"],
                            required: false,
                        },
                    ],
                    attributes: [
                        "id",
                        "start_date",
                        "end_date",
                        "type",
                        "reason",
                        "status",
                        "reviewed_by",
                        "reviewed_at",
                        "review_notes",
                        "created_at",
                    ],
                    order: [["created_at", "DESC"]],
                });

                return res.status(200).json({
                    success: true,
                    message: "Info tanggal mendatang berhasil dimuat",
                    data: {
                        date,
                        dayOfWeek,
                        isWorkingDay,
                        isFuture: true,
                        holiday,
                        attendance: null,
                        logbook: null,
                        leave: futureLeave,
                    },
                });
            }

            const [attendanceRaw, logbook, leave] = await Promise.all([
                Attendance.findOne({
                    where: { user_id: userId, date },
                    attributes: [
                        "id",
                        "date",
                        "check_in_time",
                        "check_out_time",
                        "status",
                        "work_type",
                        "check_in_address",
                        "check_in_photo",
                        "check_out_photo",
                        "notes",
                        "created_at",
                        "updated_at",
                    ],
                    raw: true,
                }),
                Logbook.findOne({
                    where: {
                        user_id: userId,
                        date,
                        status: { [Op.ne]: "not_filled" },
                    },
                    include: [
                        {
                            model: User,
                            as: "reviewer",
                            attributes: ["id", "name", "role"],
                            required: false,
                        },
                    ],
                    attributes: [
                        "id",
                        "date",
                        "activity",
                        "description",
                        "status",
                        "review_notes",
                        "reviewed_at",
                        "created_at",
                        "updated_at",
                    ],
                }),
                Leave.findOne({
                    where: {
                        user_id: userId,
                        start_date: { [Op.lte]: date },
                        end_date: { [Op.gte]: date },
                    },
                    include: [
                        {
                            model: User,
                            as: "reviewer",
                            attributes: ["id", "name", "role"],
                            required: false,
                        },
                    ],
                    attributes: [
                        "id",
                        "start_date",
                        "end_date",
                        "type",
                        "reason",
                        "status",
                        "reviewed_by",
                        "reviewed_at",
                        "review_notes",
                        "created_at",
                    ],
                }),
            ]);

            const attendance =
                attendanceRaw && attendanceRaw.status === "absent" && holiday
                    ? null
                    : attendanceRaw;

            return res.status(200).json({
                success: true,
                message: "Detail tanggal berhasil dimuat",
                data: {
                    date,
                    dayOfWeek,
                    isWorkingDay,
                    isFuture: false,
                    holiday,
                    attendance,
                    logbook,
                    leave,
                },
            });
        } catch (error) {
            console.error("Error in getUserDateDetail:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat detail tanggal",
            });
        }
    }

    /**
     * SUPERVISOR ROLE: Get calendar data for team (or specific member)
     * @route GET /api/supervisor/calendar
     */
    static async getSupervisorCalendar(req, res) {
        try {
            const supervisorId = req.user.id;
            const { year, month, user_id } = req.query;

            const period = getMonthDateRange(year, month);
            const { firstDay, lastDay } = period;
            const todayStr = formatDateToString(getTodayJakarta());

            const supervisor = await User.findByPk(supervisorId, {
                attributes: [
                    "id",
                    "division_id",
                    "supervisor_division_assigned_at",
                ],
                raw: true,
            });

            if (!supervisor || !supervisor.division_id) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi supervisor tidak ditemukan",
                });
            }

            // Always fetch ALL division members for dropdown stability
            const allTeamMembers = await User.findAll({
                where: {
                    division_id: supervisor.division_id,
                    role: "user",
                    is_active: true,
                },
                attributes: [
                    "id",
                    "name",
                    "email",
                    "avatar",
                    "nip",
                    "created_at",
                    "division_assigned_at",
                ],
                include: [
                    {
                        model: Division,
                        as: "division",
                        attributes: ["id", "name"],
                    },
                ],
                order: [["name", "ASC"]],
            });

            const workingDays = await getWorkingDaysConfig();

            // Always fetch full-month holidays (including upcoming holidays!)
            const holidays = await Holiday.findAll({
                where: {
                    date: { [Op.between]: [firstDay, lastDay] },
                    is_active: true,
                },
                attributes: [
                    "id",
                    "date",
                    "name",
                    "description",
                    "type",
                    "is_national",
                ],
                order: [["date", "ASC"]],
                raw: true,
            });

            const targetMemberList = user_id
                ? allTeamMembers.filter((m) => m.id === parseInt(user_id, 10))
                : allTeamMembers;
            const targetMemberIds = targetMemberList.map((m) => m.id);

            const effectiveLastDay = lastDay > todayStr ? todayStr : lastDay;
            // Do NOT clip by supervisor_division_assigned_at: when a division changes
            // supervisor, the incoming supervisor must retain full visibility of the
            // division's historical attendance, logbook, and leave records.
            const effectiveFirstDay = firstDay;

            if (targetMemberIds.length === 0 || effectiveFirstDay > effectiveLastDay) {
                return res.status(200).json({
                    success: true,
                    message: "Data kalender tim berhasil dimuat",
                    data: {
                        period,
                        supervisorAssignedAt:
                            supervisor.supervisor_division_assigned_at,
                        workingDays,
                        holidays,
                        teamMembers: allTeamMembers,
                        attendances: [],
                        logbooks: [],
                        leaves: [],
                        validationHistory: [],
                        memberStats: [],
                        summary: {
                            totalTeamMembers: allTeamMembers.length,
                            attendance: { total: 0, onTime: 0, late: 0 },
                            logbook: { total: 0, pending: 0, approved: 0, rejected: 0 },
                            leave: { total: 0, approved: 0, pending: 0, rejected: 0 },
                            holidays: {
                                national: holidays.filter((h) => h.is_national).length,
                                custom: holidays.filter((h) => !h.is_national).length,
                            },
                            totalAttendances: 0,
                            totalLogbooks: 0,
                            totalLeaves: 0,
                        },
                    },
                });
            }

            await Promise.all(
                targetMemberIds.map((id) =>
                    AttendanceService.ensureAttendanceRecords(
                        id,
                        effectiveFirstDay,
                        effectiveLastDay,
                    ),
                ),
            );

            const [attendancesRaw, leavesRaw, logbooksRaw] = await Promise.all([
                Attendance.findAll({
                    where: {
                        user_id: { [Op.in]: targetMemberIds },
                        date: { [Op.between]: [effectiveFirstDay, effectiveLastDay] },
                    },
                    include: [
                        {
                            model: User,
                            as: "user",
                            attributes: ["id", "name"],
                        },
                    ],
                    attributes: [
                        "id",
                        "user_id",
                        "division_id",
                        "date",
                        "check_in_time",
                        "check_out_time",
                        "status",
                        "work_type",
                    ],
                    order: [["date", "ASC"]],
                }),
                Leave.findAll({
                    where: {
                        user_id: { [Op.in]: targetMemberIds },
                        start_date: { [Op.lte]: lastDay },
                        end_date: { [Op.gte]: firstDay },
                    },
                    include: [
                        {
                            model: User,
                            as: "user",
                            attributes: ["id", "name"],
                        },
                    ],
                    attributes: [
                        "id",
                        "user_id",
                        "start_date",
                        "end_date",
                        "type",
                        "reason",
                        "status",
                    ],
                    order: [["start_date", "ASC"]],
                }),
                Logbook.findAll({
                    where: {
                        user_id: { [Op.in]: targetMemberIds },
                        date: { [Op.between]: [effectiveFirstDay, effectiveLastDay] },
                        status: { [Op.ne]: "not_filled" },
                    },
                    include: [
                        {
                            model: User,
                            as: "user",
                            attributes: ["id", "name"],
                        },
                    ],
                    attributes: [
                        "id",
                        "user_id",
                        "date",
                        "activity",
                        "description",
                        "status",
                        "created_at",
                    ],
                    order: [["date", "ASC"]],
                }),
            ]);

            const memberMap = new Map(
                targetMemberList.map((m) => [Number(m.id), m]),
            );
            const leaves = leavesRaw.filter((l) =>
                isMemberRecordInDivisionScope(
                    l.user_id,
                    String(l.end_date).slice(0, 10),
                    memberMap,
                ),
            );
            const logbooks = logbooksRaw.filter((l) =>
                isMemberRecordInDivisionScope(
                    l.user_id,
                    String(l.date).slice(0, 10),
                    memberMap,
                ),
            );

            const holidayDates = new Set(holidays.map((h) => String(h.date).slice(0, 10)));
            const attendances = attendancesRaw
                .map((a) => {
                    const json = a.toJSON();
                    const dKey = String(json.date).slice(0, 10);
                    if (json.status === "absent" && holidayDates.has(dKey)) {
                        json.status = "holiday";
                    }
                    return json;
                })
                .filter((a) =>
                    isAttendanceInDivisionScope(
                        a,
                        supervisor.division_id,
                        memberMap,
                    ),
                );

            const realAttendances = attendances.filter(
                (a) => a.status !== "absent" && a.status !== "holiday",
            );

            // USER-SPECIFIC VIEW (when user_id filter is selected)
            if (user_id) {
                const targetUserId = parseInt(user_id, 10);
                const selectedUser = targetMemberList[0]?.toJSON
                    ? targetMemberList[0].toJSON()
                    : targetMemberList[0];

                const alphaStats =
                    await AlphaCalculationService.calculateMonthlyAlpha(
                        targetUserId,
                        period.year,
                        period.month,
                    );

                const userSummary = {
                    totalAttendances: realAttendances.length,
                    onTimeCount: realAttendances.filter((a) => a.status === "present").length,
                    lateCount: realAttendances.filter((a) => a.status === "late").length,
                    offsiteCount: realAttendances.filter((a) => a.work_type === "offsite").length,
                    totalLogbooks: logbooks.length,
                    totalLeaves: leaves.filter((l) => l.status === "approved").length,
                    absentCount: alphaStats.alphaCount || 0,
                    expectedWorkingDays: alphaStats.expectedWorkingDays || 0,
                    attendanceDays: alphaStats.attendanceDays || 0,
                    leaveDays: alphaStats.leaveDays || 0,
                    leaveCount: alphaStats.leaveDays || 0,
                };

                return res.status(200).json({
                    success: true,
                    message: "Data kalender anggota berhasil dimuat",
                    data: {
                        period,
                        user: selectedUser,
                        supervisorAssignedAt:
                            supervisor.supervisor_division_assigned_at,
                        workingDays,
                        holidays,
                        teamMembers: allTeamMembers,
                        attendances,
                        logbooks,
                        leaves: leaves.filter(
                            (l) => l.status === "approved" || l.status === "pending",
                        ),
                        summary: userSummary,
                        alphaDetails: alphaStats.details,
                    },
                });
            }

            // TEAM VIEW summary & member scorecard
            const attendanceStats = {
                total: realAttendances.length,
                onTime: realAttendances.filter((a) => a.status === "present").length,
                late: realAttendances.filter((a) => a.status === "late").length,
            };

            const logbookStats = {
                total: logbooks.length,
                pending: logbooks.filter((l) => l.status === "pending").length,
                approved: logbooks.filter((l) => l.status === "approved").length,
                rejected: logbooks.filter((l) => l.status === "rejected").length,
            };

            const leaveStats = {
                total: leaves.length,
                approved: leaves.filter((l) => l.status === "approved").length,
                pending: leaves.filter((l) => l.status === "pending").length,
                rejected: leaves.filter((l) => l.status === "rejected").length,
            };

            const memberStats = await Promise.all(
                allTeamMembers.map(async (member) => {
                    try {
                        const alphaStats =
                            await AlphaCalculationService.calculateMonthlyAlpha(
                                member.id,
                                period.year,
                                period.month,
                            );
                        const memberRealAtts = realAttendances.filter(
                            (a) => a.user_id === member.id,
                        );
                        const lateDays = memberRealAtts.filter(
                            (a) => a.status === "late",
                        ).length;
                        const expected = alphaStats.expectedWorkingDays || 0;
                        const attendanceDays = alphaStats.attendanceDays || 0;
                        const rate =
                            expected > 0
                                ? Math.min(100, Math.round((attendanceDays / expected) * 100))
                                : 0;

                        return {
                            id: member.id,
                            name: member.name,
                            attendanceDays,
                            lateDays,
                            absentDays: alphaStats.alphaCount || 0,
                            leaveDays: alphaStats.leaveDays || 0,
                            logbookDays: logbooks.filter((l) => l.user_id === member.id).length,
                            attendanceRate: rate,
                        };
                    } catch {
                        return {
                            id: member.id,
                            name: member.name,
                            attendanceDays: 0,
                            lateDays: 0,
                            absentDays: 0,
                            leaveDays: 0,
                            logbookDays: 0,
                            attendanceRate: 0,
                        };
                    }
                }),
            );

            const summary = {
                totalTeamMembers: allTeamMembers.length,
                attendance: attendanceStats,
                logbook: logbookStats,
                leave: leaveStats,
                holidays: {
                    national: holidays.filter((h) => h.is_national).length,
                    custom: holidays.filter((h) => !h.is_national).length,
                },
                totalAttendances: attendanceStats.total,
                totalLogbooks: logbookStats.total,
                totalLeaves: leaveStats.approved,
            };

            return res.status(200).json({
                success: true,
                message: "Data kalender tim berhasil dimuat",
                data: {
                    period,
                    supervisorAssignedAt:
                        supervisor.supervisor_division_assigned_at,
                    workingDays,
                    holidays,
                    teamMembers: allTeamMembers,
                    attendances,
                    logbooks,
                    leaves,
                    summary,
                    memberStats,
                },
            });
        } catch (error) {
            console.error("Error in getSupervisorCalendar:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat data kalender tim",
            });
        }
    }

    /**
     * SUPERVISOR ROLE: Get date detail for team or specific user
     * @route GET /api/supervisor/calendar/date/:date
     */
    static async getSupervisorDateDetail(req, res) {
        try {
            const supervisorId = req.user.id;
            const { date } = req.params;
            const { user_id } = req.query;

            if (!DATE_RE.test(date)) {
                return res.status(400).json({
                    success: false,
                    message: "Format tanggal tidak valid. Gunakan YYYY-MM-DD",
                });
            }

            const supervisor = await User.findByPk(supervisorId, {
                attributes: ["division_id"],
                raw: true,
            });

            if (!supervisor || !supervisor.division_id) {
                return res.status(404).json({
                    success: false,
                    message: "Divisi supervisor tidak ditemukan",
                });
            }

            const workingDays = await getWorkingDaysConfig();
            const targetDate = parseYMD(date);
            const dayOfWeek = targetDate.getDay();
            const isWorkingDay = workingDays.includes(dayOfWeek);
            const future = isFutureDate(date);

            const holiday = await Holiday.findOne({
                where: { date, is_active: true },
                attributes: ["id", "date", "name", "description", "type", "is_national"],
                raw: true,
            });

            if (future) {
                if (user_id) {
                    const targetUserId = parseInt(user_id, 10);
                    const targetUser = await User.findOne({
                        where: {
                            id: targetUserId,
                            division_id: supervisor.division_id,
                            role: "user",
                        },
                        attributes: ["id", "name", "email", "created_at", "division_id"],
                        raw: true,
                    });
                    const futureLeave = targetUser
                        ? await Leave.findOne({
                              where: {
                                  user_id: targetUserId,
                                  start_date: { [Op.lte]: date },
                                  end_date: { [Op.gte]: date },
                              },
                              include: [
                                  { model: User, as: "reviewer", attributes: ["id", "name", "role"], required: false },
                              ],
                              order: [["created_at", "DESC"]],
                          })
                        : null;

                    return res.status(200).json({
                        success: true,
                        message: "Info tanggal mendatang berhasil dimuat",
                        data: {
                            date,
                            dayOfWeek,
                            isWorkingDay,
                            isFuture: true,
                            holiday,
                            viewMode: "user",
                            user: targetUser,
                            attendance: null,
                            logbook: null,
                            leave: futureLeave,
                        },
                    });
                }

                const teamMembers = await User.findAll({
                    where: {
                        division_id: supervisor.division_id,
                        role: "user",
                        is_active: true,
                    },
                    attributes: ["id", "name", "email"],
                    raw: true,
                });
                const teamIds = teamMembers.map((m) => m.id);
                const futureLeaves =
                    teamIds.length > 0
                        ? await Leave.findAll({
                              where: {
                                  user_id: { [Op.in]: teamIds },
                                  start_date: { [Op.lte]: date },
                                  end_date: { [Op.gte]: date },
                              },
                              include: [
                                  { model: User, as: "user", attributes: ["id", "name"] },
                              ],
                              order: [["created_at", "DESC"]],
                          })
                        : [];

                return res.status(200).json({
                    success: true,
                    message: "Info tanggal mendatang berhasil dimuat",
                    data: {
                        date,
                        dayOfWeek,
                        isWorkingDay,
                        isFuture: true,
                        holiday,
                        viewMode: "team",
                        summary: {
                            date,
                            dayOfWeek,
                            isWorkingDay,
                            totalTeamMembers: teamMembers.length,
                            attendance: { total: 0, onTime: 0, late: 0, absent: 0 },
                            logbook: { total: 0, pending: 0, approved: 0, rejected: 0 },
                            leave: {
                                approved: futureLeaves.filter((l) => l.status === "approved").length,
                                pending: futureLeaves.filter((l) => l.status === "pending").length,
                                rejected: futureLeaves.filter((l) => l.status === "rejected").length,
                            },
                        },
                        _details: { attendances: [], logbooks: [], leaves: futureLeaves, absentMembers: [] },
                    },
                });
            }

            if (user_id) {
                const targetUserId = parseInt(user_id, 10);
                const targetUser = await User.findOne({
                    where: {
                        id: targetUserId,
                        division_id: supervisor.division_id,
                        role: "user",
                    },
                    attributes: ["id", "name", "email", "created_at", "division_id"],
                    raw: true,
                });

                if (!targetUser) {
                    return res.status(404).json({
                        success: false,
                        message: "User tidak ditemukan di divisi Anda",
                    });
                }

                const [attendanceRaw, logbook, leave] = await Promise.all([
                    Attendance.findOne({
                        where: { user_id: targetUserId, date },
                        attributes: [
                            "id", "date", "check_in_time", "check_out_time",
                            "status", "work_type", "check_in_address",
                            "notes", "created_at", "updated_at",
                        ],
                        raw: true,
                    }),
                    Logbook.findOne({
                        where: {
                            user_id: targetUserId,
                            date,
                            status: { [Op.ne]: "not_filled" },
                        },
                        include: [
                            { model: User, as: "reviewer", attributes: ["id", "name", "role"], required: false },
                        ],
                        attributes: [
                            "id", "date", "activity", "description",
                            "status", "review_notes", "reviewed_at", "created_at",
                        ],
                    }),
                    Leave.findOne({
                        where: {
                            user_id: targetUserId,
                            start_date: { [Op.lte]: date },
                            end_date: { [Op.gte]: date },
                        },
                        include: [
                            { model: User, as: "reviewer", attributes: ["id", "name", "role"], required: false },
                        ],
                        attributes: [
                            "id", "start_date", "end_date", "type",
                            "reason", "status", "reviewed_by", "reviewed_at",
                            "review_notes", "created_at",
                        ],
                    }),
                ]);

                const attendance =
                    attendanceRaw && attendanceRaw.status === "absent" && holiday
                        ? null
                        : attendanceRaw;

                return res.status(200).json({
                    success: true,
                    message: "Detail tanggal user berhasil dimuat",
                    data: {
                        date,
                        dayOfWeek,
                        isWorkingDay,
                        isFuture: false,
                        holiday,
                        attendance,
                        logbook,
                        leave,
                        viewMode: "user",
                        user: targetUser,
                    },
                });
            }

            // TEAM VIEW MODE
            const teamMembers = await User.findAll({
                where: {
                    division_id: supervisor.division_id,
                    role: "user",
                    is_active: true,
                },
                attributes: ["id", "name", "email", "created_at", "division_assigned_at"],
                raw: true,
            });
            const activeMembers = teamMembers.filter((m) => isMemberActiveOnDate(m, date));
            const allMemberIds = teamMembers.map((m) => m.id);
            const memberMap = new Map(teamMembers.map((m) => [Number(m.id), m]));

            // Query division-scoped records so moving to a new division starts clean
            // for the new supervisor, while preserving same-division attendance history.
            const [attendancesQuery, logbooksQuery, leavesQuery] =
                allMemberIds.length > 0
                    ? await Promise.all([
                          Attendance.findAll({
                              where: {
                                  user_id: { [Op.in]: allMemberIds },
                                  date,
                              },
                              include: [
                                  {
                                      model: User,
                                      as: "user",
                                      attributes: ["id", "name", "email"],
                                  },
                              ],
                              order: [["check_in_time", "ASC"]],
                          }),
                          Logbook.findAll({
                              where: {
                                  user_id: { [Op.in]: allMemberIds },
                                  date,
                                  status: { [Op.ne]: "not_filled" },
                              },
                              include: [
                                  { model: User, as: "user", attributes: ["id", "name"] },
                              ],
                              order: [["created_at", "DESC"]],
                          }),
                          Leave.findAll({
                              where: {
                                  user_id: { [Op.in]: allMemberIds },
                                  start_date: { [Op.lte]: date },
                                  end_date: { [Op.gte]: date },
                              },
                              include: [
                                  { model: User, as: "user", attributes: ["id", "name"] },
                              ],
                          }),
                      ])
                    : [[], [], []];

            const attendancesRaw = attendancesQuery.filter((a) =>
                isAttendanceInDivisionScope(a, supervisor.division_id, memberMap),
            );
            const logbooks = logbooksQuery.filter((l) =>
                isMemberRecordInDivisionScope(l.user_id, date, memberMap),
            );
            const leaves = leavesQuery.filter((l) =>
                isMemberRecordInDivisionScope(l.user_id, date, memberMap),
            );

            const realAttendances = attendancesRaw.filter(
                (a) => a.status !== "absent" && a.status !== "holiday",
            );
            const presentIds = new Set(realAttendances.map((a) => a.user_id));
            const approvedLeaves = leaves.filter((l) => l.status === "approved");
            const leaveIds = new Set(approvedLeaves.map((l) => l.user_id));
            const logbookUserIds = new Set(logbooks.map((l) => l.user_id));

            const effectiveMemberIds = new Set([
                ...activeMembers.map((m) => m.id),
                ...presentIds,
                ...leaveIds,
                ...logbookUserIds,
            ]);

            const absentMembers =
                isWorkingDay && !holiday
                    ? activeMembers.filter(
                          (m) => !presentIds.has(m.id) && !leaveIds.has(m.id),
                      )
                    : [];

            const summary = {
                date,
                dayOfWeek,
                isWorkingDay,
                totalTeamMembers: effectiveMemberIds.size,
                attendance: {
                    total: realAttendances.length,
                    onTime: realAttendances.filter((a) => a.status === "present").length,
                    late: realAttendances.filter((a) => a.status === "late").length,
                    absent: absentMembers.length,
                },
                logbook: {
                    total: logbooks.length,
                    pending: logbooks.filter((l) => l.status === "pending").length,
                    approved: logbooks.filter((l) => l.status === "approved").length,
                    rejected: logbooks.filter((l) => l.status === "rejected").length,
                },
                leave: {
                    approved: approvedLeaves.length,
                    pending: leaves.filter((l) => l.status === "pending").length,
                    rejected: leaves.filter((l) => l.status === "rejected").length,
                },
            };

            return res.status(200).json({
                success: true,
                message: "Detail tanggal tim berhasil dimuat",
                data: {
                    date,
                    dayOfWeek,
                    isWorkingDay,
                    isFuture: false,
                    holiday,
                    summary,
                    viewMode: "team",
                    _details: {
                        teamMembers: activeMembers,
                        attendances: realAttendances,
                        logbooks,
                        leaves,
                        absentMembers,
                    },
                },
            });
        } catch (error) {
            console.error("Error in getSupervisorDateDetail:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat detail tanggal tim",
            });
        }
    }

    /**
     * ADMIN ROLE: Get system-wide calendar data (or division / user scoped)
     * @route GET /api/admin/calendar
     */
    static async getAdminCalendar(req, res) {
        try {
            const { year, month, division_id, user_id } = req.query;

            const period = getMonthDateRange(year, month);
            const { firstDay, lastDay } = period;
            const todayStr = formatDateToString(getTodayJakarta());

            const [allDivisions, workingDays, holidays] = await Promise.all([
                Division.findAll({
                    attributes: ["id", "name"],
                    order: [["name", "ASC"]],
                    raw: true,
                }),
                getWorkingDaysConfig(),
                Holiday.findAll({
                    where: { date: { [Op.between]: [firstDay, lastDay] }, is_active: true },
                    attributes: ["id", "date", "name", "description", "is_national"],
                    order: [["date", "ASC"]],
                    raw: true,
                }),
            ]);

            // Fetch all active users (optionally by division) so dropdown stays populated even when user_id is selected
            const scopeUserWhere = { role: "user", is_active: true };
            if (division_id) scopeUserWhere.division_id = parseInt(division_id, 10);

            const allScopedUsers = await User.findAll({
                where: scopeUserWhere,
                attributes: [
                    "id",
                    "name",
                    "email",
                    "role",
                    "division_id",
                    "created_at",
                    "division_assigned_at",
                ],
                include: [
                    { model: Division, as: "division", attributes: ["id", "name"] },
                ],
                order: [["name", "ASC"]],
            });

            const targetUsers = user_id
                ? allScopedUsers.filter((u) => u.id === parseInt(user_id, 10))
                : allScopedUsers;
            const targetUserIds = targetUsers.map((u) => u.id);

            const scopedUsersFlat = allScopedUsers.map((u) => ({
                id: u.id,
                name: u.name,
                email: u.email,
                role: u.role,
                division_id: u.division_id,
                created_at: u.created_at,
                division_assigned_at: u.division_assigned_at,
                division: u.division?.dataValues || u.division || null,
            }));

            if (targetUserIds.length === 0) {
                return res.status(200).json({
                    success: true,
                    message: "Data kalender sistem berhasil dimuat",
                    data: {
                        period,
                        workingDays,
                        holidays,
                        allDivisions,
                        users: scopedUsersFlat,
                        attendances: [],
                        logbooks: [],
                        leaves: [],
                        summary: {
                            totalUsers: 0,
                            totalAttendances: 0,
                            onTimeCount: 0,
                            lateCount: 0,
                            totalHolidays: holidays.length,
                            totalLogbooks: 0,
                            leaveStats: { approved: 0, pending: 0, rejected: 0 },
                            workingDaysElapsed: 0,
                        },
                        divisionStats: [],
                        memberStats: [],
                    },
                });
            }

            const effectiveLastDay = lastDay > todayStr ? todayStr : lastDay;
            if (firstDay <= effectiveLastDay) {
                await Promise.all(
                    targetUserIds.map((id) =>
                        AttendanceService.ensureAttendanceRecords(
                            id,
                            firstDay,
                            effectiveLastDay,
                        ),
                    ),
                );
            }

            const [attendances, logbooks, leaves] = await Promise.all([
                Attendance.findAll({
                    where: {
                        user_id: { [Op.in]: targetUserIds },
                        date: { [Op.between]: [firstDay, lastDay] },
                    },
                    include: [
                        {
                            model: User,
                            as: "user",
                            attributes: ["id", "name", "division_id"],
                            include: [
                                { model: Division, as: "division", attributes: ["id", "name"] },
                            ],
                        },
                    ],
                    attributes: [
                        "id", "user_id", "date", "check_in_time",
                        "check_out_time", "status", "work_type",
                    ],
                    order: [["date", "ASC"]],
                }),
                Logbook.findAll({
                    where: {
                        user_id: { [Op.in]: targetUserIds },
                        date: { [Op.between]: [firstDay, lastDay] },
                        status: { [Op.ne]: "not_filled" },
                    },
                    include: [
                        { model: User, as: "user", attributes: ["id", "name", "division_id"] },
                    ],
                    attributes: ["id", "user_id", "date", "activity", "status", "created_at"],
                    order: [["date", "ASC"]],
                }),
                Leave.findAll({
                    where: {
                        user_id: { [Op.in]: targetUserIds },
                        start_date: { [Op.lte]: lastDay },
                        end_date: { [Op.gte]: firstDay },
                    },
                    include: [
                        { model: User, as: "user", attributes: ["id", "name", "division_id"] },
                    ],
                    attributes: [
                        "id", "user_id", "start_date", "end_date",
                        "type", "status", "reason",
                    ],
                    order: [["start_date", "ASC"]],
                }),
            ]);

            const holidayDates = new Set(holidays.map((h) => String(h.date).slice(0, 10)));

            const attendancesRaw = attendances.map((a) => {
                const dKey = String(a.date).slice(0, 10);
                const status = a.status === "absent" && holidayDates.has(dKey) ? "holiday" : a.status;
                return {
                    id: a.id,
                    user_id: a.user_id,
                    date: dKey,
                    check_in_time: a.check_in_time,
                    check_out_time: a.check_out_time,
                    status,
                    work_type: a.work_type,
                    user: a.user
                        ? {
                              id: a.user.id,
                              name: a.user.name,
                              division_id: a.user.division_id,
                              division: a.user.division?.dataValues || a.user.division || null,
                          }
                        : null,
                };
            });

            const logbooksRaw = logbooks.map((l) => ({
                id: l.id,
                user_id: l.user_id,
                date: String(l.date).slice(0, 10),
                activity: l.activity,
                status: l.status,
                created_at: l.created_at,
                user: l.user
                    ? { id: l.user.id, name: l.user.name, division_id: l.user.division_id }
                    : null,
            }));

            const leavesRaw = leaves.map((l) => ({
                id: l.id,
                user_id: l.user_id,
                start_date: String(l.start_date).slice(0, 10),
                end_date: String(l.end_date).slice(0, 10),
                type: l.type,
                status: l.status,
                reason: l.reason,
                user: l.user
                    ? { id: l.user.id, name: l.user.name, division_id: l.user.division_id }
                    : null,
            }));

            const realAttendances = attendancesRaw.filter(
                (a) => a.status !== "absent" && a.status !== "holiday",
            );

            // If filtered to a single user, include `user` & user-specific summary
            if (user_id) {
                const targetUserId = parseInt(user_id, 10);
                const selectedUser = scopedUsersFlat.find((u) => u.id === targetUserId) || null;
                const alphaStats = await AlphaCalculationService.calculateMonthlyAlpha(
                    targetUserId,
                    period.year,
                    period.month,
                );

                return res.status(200).json({
                    success: true,
                    message: "Data kalender user berhasil dimuat",
                    data: {
                        period,
                        user: selectedUser,
                        workingDays,
                        holidays,
                        allDivisions,
                        users: scopedUsersFlat,
                        attendances: attendancesRaw,
                        logbooks: logbooksRaw,
                        leaves: leavesRaw.filter(
                            (l) => l.status === "approved" || l.status === "pending",
                        ),
                        summary: {
                            totalUsers: 1,
                            totalAttendances: realAttendances.length,
                            onTimeCount: realAttendances.filter((a) => a.status === "present").length,
                            lateCount: realAttendances.filter((a) => a.status === "late").length,
                            offsiteCount: realAttendances.filter((a) => a.work_type === "offsite").length,
                            absentCount: alphaStats.alphaCount || 0,
                            leaveCount: alphaStats.leaveDays || 0,
                            leaveDays: alphaStats.leaveDays || 0,
                            totalLogbooks: logbooksRaw.length,
                            totalHolidays: holidays.length,
                            expectedWorkingDays: alphaStats.expectedWorkingDays || 0,
                            leaveStats: {
                                approved: leavesRaw.filter((l) => l.status === "approved").length,
                                pending: leavesRaw.filter((l) => l.status === "pending").length,
                                rejected: leavesRaw.filter((l) => l.status === "rejected").length,
                            },
                        },
                        divisionStats: [],
                        memberStats: [],
                    },
                });
            }

            // Working days elapsed (Jakarta local dates — zero UTC bug!)
            const startObj = parseYMD(firstDay);
            const endObj = parseYMD(effectiveLastDay);
            let workingDaysElapsed = 0;
            if (startObj <= endObj) {
                for (let d = new Date(startObj); d <= endObj; d.setDate(d.getDate() + 1)) {
                    const ds = formatLocalYMD(d);
                    if (workingDays.includes(d.getDay()) && !holidayDates.has(ds)) {
                        workingDaysElapsed++;
                    }
                }
            }

            const approvedLeaves = leavesRaw.filter((l) => l.status === "approved");
            const summary = {
                totalUsers: targetUsers.length,
                totalAttendances: realAttendances.length,
                onTimeCount: realAttendances.filter((a) => a.status === "present").length,
                lateCount: realAttendances.filter((a) => a.status === "late").length,
                totalHolidays: holidays.length,
                totalLogbooks: logbooksRaw.length,
                leaveStats: {
                    approved: approvedLeaves.length,
                    pending: leavesRaw.filter((l) => l.status === "pending").length,
                    rejected: leavesRaw.filter((l) => l.status === "rejected").length,
                },
                workingDaysElapsed,
            };

            // Per-member stats (accurate via AlphaCalculationService)
            const memberStats = await Promise.all(
                targetUsers.map(async (u) => {
                    try {
                        const alphaStats =
                            await AlphaCalculationService.calculateMonthlyAlpha(
                                u.id,
                                period.year,
                                period.month,
                            );
                        const userRealAtts = realAttendances.filter(
                            (a) => a.user_id === u.id,
                        );
                        const expected = alphaStats.expectedWorkingDays || 0;
                        const attendanceDays = alphaStats.attendanceDays || 0;
                        return {
                            id: u.id,
                            name: u.name,
                            role: u.role,
                            divisionId: u.division_id,
                            divisionName:
                                u.division?.dataValues?.name || u.division?.name || "-",
                            attendanceDays,
                            lateDays: userRealAtts.filter((a) => a.status === "late").length,
                            absentDays: alphaStats.alphaCount || 0,
                            leaveDays: alphaStats.leaveDays || 0,
                            logbookDays: logbooksRaw.filter((l) => l.user_id === u.id).length,
                            expectedWorkingDays: expected,
                            attendanceRate:
                                expected > 0
                                    ? Math.min(100, Math.round((attendanceDays / expected) * 100))
                                    : 0,
                        };
                    } catch {
                        return {
                            id: u.id,
                            name: u.name,
                            role: u.role,
                            divisionId: u.division_id,
                            divisionName: "-",
                            attendanceDays: 0,
                            lateDays: 0,
                            absentDays: 0,
                            leaveDays: 0,
                            logbookDays: 0,
                            expectedWorkingDays: 0,
                            attendanceRate: 0,
                        };
                    }
                }),
            );

            // Aggregate division stats cleanly from accurate memberStats (never counts absent as present!)
            const divisionMap = {};
            allDivisions.forEach((div) => {
                divisionMap[div.id] = {
                    id: div.id,
                    name: div.name,
                    memberCount: 0,
                    attendanceDays: 0,
                    lateDays: 0,
                    absentDays: 0,
                    leaveDays: 0,
                    logbookCount: 0,
                    expectedTotal: 0,
                    attendanceRate: 0,
                };
            });

            memberStats.forEach((m) => {
                if (m.divisionId && divisionMap[m.divisionId]) {
                    const div = divisionMap[m.divisionId];
                    div.memberCount++;
                    div.attendanceDays += m.attendanceDays;
                    div.lateDays += m.lateDays;
                    div.absentDays += m.absentDays;
                    div.leaveDays += m.leaveDays;
                    div.logbookCount += m.logbookDays;
                    div.expectedTotal += m.expectedWorkingDays;
                }
            });

            const divisionStats = Object.values(divisionMap)
                .filter((d) => d.memberCount > 0)
                .map((d) => ({
                    ...d,
                    attendanceRate:
                        d.expectedTotal > 0
                            ? Math.min(100, Math.round((d.attendanceDays / d.expectedTotal) * 100))
                            : 0,
                }));

            return res.status(200).json({
                success: true,
                message: "Data kalender sistem berhasil dimuat",
                data: {
                    period,
                    workingDays,
                    holidays,
                    allDivisions,
                    users: scopedUsersFlat,
                    attendances: attendancesRaw,
                    logbooks: logbooksRaw,
                    leaves: leavesRaw,
                    summary,
                    divisionStats,
                    memberStats,
                },
            });
        } catch (error) {
            console.error("Error in getAdminCalendar:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat data kalender sistem",
            });
        }
    }

    /**
     * ADMIN ROLE: Get comprehensive date detail (org/division or specific user)
     * @route GET /api/admin/calendar/date/:date
     */
    static async getAdminDateDetail(req, res) {
        try {
            const { date } = req.params;
            const { division_id, user_id } = req.query;

            if (!DATE_RE.test(date)) {
                return res.status(400).json({
                    success: false,
                    message: "Format tanggal tidak valid. Gunakan YYYY-MM-DD",
                });
            }

            const workingDays = await getWorkingDaysConfig();
            const targetDate = parseYMD(date);
            const dayOfWeek = targetDate.getDay();
            const isWorkingDay = workingDays.includes(dayOfWeek);
            const future = isFutureDate(date);

            const holiday = await Holiday.findOne({
                where: { date, is_active: true },
                attributes: ["id", "date", "name", "description", "type", "is_national"],
                raw: true,
            });

            if (future) {
                if (user_id) {
                    const targetUserId = parseInt(user_id, 10);
                    const targetUser = await User.findByPk(targetUserId, {
                        attributes: ["id", "name", "email", "division_id", "created_at"],
                        include: [{ model: Division, as: "division", attributes: ["id", "name"] }],
                    });
                    const futureLeave = targetUser
                        ? await Leave.findOne({
                              where: {
                                  user_id: targetUserId,
                                  start_date: { [Op.lte]: date },
                                  end_date: { [Op.gte]: date },
                              },
                              include: [
                                  { model: User, as: "reviewer", attributes: ["id", "name", "role"], required: false },
                              ],
                              order: [["created_at", "DESC"]],
                          })
                        : null;

                    return res.status(200).json({
                        success: true,
                        message: "Info tanggal mendatang berhasil dimuat",
                        data: {
                            date,
                            dayOfWeek,
                            isWorkingDay,
                            isFuture: true,
                            holiday,
                            viewMode: "user",
                            user: targetUser,
                            attendance: null,
                            logbook: null,
                            leave: futureLeave,
                        },
                    });
                }

                const userWhereClause = { role: "user", is_active: true };
                if (division_id) userWhereClause.division_id = parseInt(division_id, 10);
                const scopedUsers = await User.findAll({
                    where: userWhereClause,
                    attributes: ["id", "name"],
                    raw: true,
                });
                const scopedIds = scopedUsers.map((u) => u.id);
                const futureLeaves =
                    scopedIds.length > 0
                        ? await Leave.findAll({
                              where: {
                                  user_id: { [Op.in]: scopedIds },
                                  start_date: { [Op.lte]: date },
                                  end_date: { [Op.gte]: date },
                              },
                              include: [
                                  { model: User, as: "user", attributes: ["id", "name"] },
                                  { model: User, as: "reviewer", attributes: ["id", "name", "role"], required: false },
                              ],
                              order: [["created_at", "DESC"]],
                          })
                        : [];

                return res.status(200).json({
                    success: true,
                    message: "Info tanggal mendatang berhasil dimuat",
                    data: {
                        date,
                        dayOfWeek,
                        isWorkingDay,
                        isFuture: true,
                        holiday,
                        viewMode: "org",
                        users: scopedUsers,
                        attendances: [],
                        logbooks: [],
                        leaves: futureLeaves,
                        absentUsers: [],
                        summary: {
                            totalUsers: scopedUsers.length,
                            presentCount: 0,
                            onTimeCount: 0,
                            lateCount: 0,
                            leaveCount: futureLeaves.filter((l) => l.status === "approved").length,
                            absentCount: 0,
                            logbookCount: 0,
                        },
                    },
                });
            }

            // Single user detail mode for Admin
            if (user_id) {
                const targetUserId = parseInt(user_id, 10);
                const targetUser = await User.findByPk(targetUserId, {
                    attributes: ["id", "name", "email", "division_id", "created_at"],
                    include: [
                        { model: Division, as: "division", attributes: ["id", "name"] },
                    ],
                });

                if (!targetUser) {
                    return res.status(404).json({
                        success: false,
                        message: "User tidak ditemukan",
                    });
                }

                const [attendanceRaw, logbook, leave] = await Promise.all([
                    Attendance.findOne({
                        where: { user_id: targetUserId, date },
                        attributes: [
                            "id", "date", "check_in_time", "check_out_time",
                            "status", "work_type", "check_in_address", "notes",
                        ],
                        raw: true,
                    }),
                    Logbook.findOne({
                        where: {
                            user_id: targetUserId,
                            date,
                            status: { [Op.ne]: "not_filled" },
                        },
                        include: [
                            { model: User, as: "reviewer", attributes: ["id", "name", "role"], required: false },
                        ],
                    }),
                    Leave.findOne({
                        where: {
                            user_id: targetUserId,
                            start_date: { [Op.lte]: date },
                            end_date: { [Op.gte]: date },
                        },
                        include: [
                            { model: User, as: "reviewer", attributes: ["id", "name", "role"], required: false },
                        ],
                    }),
                ]);

                const attendance =
                    attendanceRaw && attendanceRaw.status === "absent" && holiday
                        ? null
                        : attendanceRaw;

                return res.status(200).json({
                    success: true,
                    message: "Detail tanggal user berhasil dimuat",
                    data: {
                        date,
                        dayOfWeek,
                        isWorkingDay,
                        isFuture: false,
                        holiday,
                        viewMode: "user",
                        user: targetUser,
                        attendance,
                        logbook,
                        leave,
                    },
                });
            }

            // Org / Division mode
            const userWhereClause = { role: "user", is_active: true };
            if (division_id) {
                userWhereClause.division_id = parseInt(division_id, 10);
            }

            const users = await User.findAll({
                where: userWhereClause,
                attributes: ["id", "name", "email", "role", "created_at", "division_assigned_at"],
                include: [
                    { model: Division, as: "division", attributes: ["id", "name"] },
                ],
            });

            const activeUsers = users.filter((u) => isMemberActiveOnDate(u, date));
            const allUserIds = users.map((u) => u.id);
            const userMap = new Map(users.map((u) => [Number(u.id), u]));
            const targetDivisionId = division_id ? parseInt(division_id, 10) : null;

            // Global Admin view preserves all historical records across divisions.
            // When filtered by a specific division_id, scope attendances to that division.
            const [attendancesQuery, logbooksQuery, leavesQuery] =
                allUserIds.length > 0
                    ? await Promise.all([
                          Attendance.findAll({
                              where: { user_id: { [Op.in]: allUserIds }, date },
                              include: [
                                  {
                                      model: User,
                                      as: "user",
                                      attributes: ["id", "name", "email"],
                                      include: [
                                          { model: Division, as: "division", attributes: ["id", "name"] },
                                      ],
                                  },
                              ],
                              order: [["check_in_time", "ASC"]],
                          }),
                          Logbook.findAll({
                              where: {
                                  user_id: { [Op.in]: allUserIds },
                                  date,
                                  status: { [Op.ne]: "not_filled" },
                              },
                              include: [
                                  { model: User, as: "user", attributes: ["id", "name"] },
                              ],
                              order: [["created_at", "DESC"]],
                          }),
                          Leave.findAll({
                              where: {
                                  user_id: { [Op.in]: allUserIds },
                                  start_date: { [Op.lte]: date },
                                  end_date: { [Op.gte]: date },
                              },
                              include: [
                                  { model: User, as: "user", attributes: ["id", "name"] },
                                  { model: User, as: "reviewer", attributes: ["id", "name", "role"], required: false },
                              ],
                          }),
                      ])
                    : [[], [], []];

            const attendancesRaw = targetDivisionId
                ? attendancesQuery.filter((a) =>
                      isAttendanceInDivisionScope(a, targetDivisionId, userMap),
                  )
                : attendancesQuery;
            const logbooks = targetDivisionId
                ? logbooksQuery.filter((l) =>
                      isMemberRecordInDivisionScope(l.user_id, date, userMap),
                  )
                : logbooksQuery;
            const leaves = targetDivisionId
                ? leavesQuery.filter((l) =>
                      isMemberRecordInDivisionScope(l.user_id, date, userMap),
                  )
                : leavesQuery;

            const realAttendances = attendancesRaw.filter(
                (a) => a.status !== "absent" && a.status !== "holiday",
            );
            const presentIds = new Set(realAttendances.map((a) => a.user_id));
            const approvedLeaves = leaves.filter((l) => l.status === "approved");
            const leaveIds = new Set(approvedLeaves.map((l) => l.user_id));
            const logbookUserIds = new Set(logbooks.map((l) => l.user_id));

            const effectiveUserIds = new Set([
                ...activeUsers.map((u) => u.id),
                ...presentIds,
                ...leaveIds,
                ...logbookUserIds,
            ]);

            const absentUsers =
                isWorkingDay && !holiday
                    ? activeUsers
                          .filter((u) => !presentIds.has(u.id) && !leaveIds.has(u.id))
                          .map((u) => ({
                              id: u.id,
                              name: u.name,
                              division: u.division?.name || "-",
                          }))
                    : [];

            const summary = {
                totalUsers: effectiveUserIds.size,
                presentCount: realAttendances.length,
                onTimeCount: realAttendances.filter((a) => a.status === "present").length,
                lateCount: realAttendances.filter((a) => a.status === "late").length,
                leaveCount: approvedLeaves.length,
                absentCount: absentUsers.length,
                logbookCount: logbooks.length,
            };

            return res.status(200).json({
                success: true,
                message: "Detail tanggal sistem berhasil dimuat",
                data: {
                    date,
                    dayOfWeek,
                    isWorkingDay,
                    isFuture: false,
                    holiday,
                    viewMode: "org",
                    users: activeUsers,
                    attendances: realAttendances,
                    logbooks,
                    leaves,
                    absentUsers,
                    summary,
                },
            });
        } catch (error) {
            console.error("Error in getAdminDateDetail:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat detail tanggal sistem",
            });
        }
    }
}

export default CalendarController;
