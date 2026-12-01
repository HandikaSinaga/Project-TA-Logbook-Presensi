import models from "../models/index.js";
import AttendanceService from "../services/AttendanceService.js";
import { Op, fn, col, literal } from "sequelize";
import {
    getJakartaDate,
    getTodayJakarta,
    getStartOfMonthJakarta,
    getEndOfMonthJakarta,
} from "../utils/dateHelper.js";

const { User, Attendance, Logbook, Leave, Division } = models;

const MAX_RECENT_ATTENDANCES = 50;
const MAX_TOP_ON_TIME = 5;

const MONTH_LABELS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
];

class DashboardController {
    static parseYear(queryYear, fallbackYear) {
        const parsed = parseInt(queryYear, 10);
        if (!Number.isNaN(parsed) && parsed >= 2000 && parsed <= 2100) {
            return parsed;
        }
        return fallbackYear;
    }

    static formatDateOnlyJakarta(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    static async buildAttendanceAnalytics({
        year,
        userId = null,
        divisionId = null,
        leaderboardDivisionId = null,
    }) {
        const yearStart = `${year}-01-01`;
        const yearEnd = `${year}-12-31`;
        const todayStr = DashboardController.formatDateOnlyJakarta(
            getJakartaDate(),
        );

        const baseWhere = {
            date: { [Op.between]: [yearStart, yearEnd] },
        };
        if (userId) {
            baseWhere.user_id = userId;
        }

        // Strictly include only role = "user" on attendance dashboard (exclude admin & supervisor)
        const attendanceUserWhere = {
            role: "user",
            ...(divisionId ? { division_id: divisionId } : {}),
        };

        const divisionInclude = [
            {
                model: User,
                as: "user",
                attributes: [],
                where: attendanceUserWhere,
                required: true,
            },
        ];

        const recentUserInclude = {
            model: User,
            as: "user",
            attributes: ["id", "name"],
            where: attendanceUserWhere,
            required: true,
        };

        // Leaderboard scope:
        // - Admin: Top 5 active role="user" across ALL divisions
        // - Supervisor: Top 5 active role="user" in supervisor's division ONLY
        // - User: NO other users' leaderboard (user sees only their own data)
        const shouldQueryLeaderboard = !userId;

        const leaderboardUserWhere = {
            is_active: true,
            role: "user",
            ...(divisionId ? { division_id: divisionId } : {}),
        };

        // Mutually exclusive SQL category:
        // absent | no_checkout (checked in, no checkout, past date) | late | present
        const categoryExpr = literal(
            `CASE
                WHEN attendances.status = 'absent' THEN 'absent'
                WHEN attendances.check_in_time IS NOT NULL AND attendances.check_out_time IS NULL AND attendances.date < '${todayStr}' THEN 'no_checkout'
                WHEN attendances.status = 'late' THEN 'late'
                ELSE 'present'
            END`,
        );

        const [groupedRows, recentRows, leaderboardRows, distinctYearRows] =
            await Promise.all([
                // 1. SQL GROUP BY MONTH(date), category -> max ~48 rows instead of full table scan
                Attendance.findAll({
                    where: baseWhere,
                    include: divisionInclude,
                    attributes: [
                        [fn("MONTH", col("attendances.date")), "month"],
                        [categoryExpr, "category"],
                        [fn("COUNT", col("attendances.id")), "cnt"],
                    ],
                    group: [
                        fn("MONTH", col("attendances.date")),
                        categoryExpr,
                    ],
                    raw: true,
                }),

                // 2. Bounded recent attendances (SQL LIMIT 50)
                Attendance.findAll({
                    where: baseWhere,
                    include: [recentUserInclude],
                    attributes: [
                        "id",
                        "user_id",
                        "date",
                        "check_in_time",
                        "check_out_time",
                        "work_type",
                        "status",
                        "created_at",
                    ],
                    order: [
                        ["date", "DESC"],
                        ["created_at", "DESC"],
                    ],
                    limit: MAX_RECENT_ATTENDANCES,
                }),

                // 3. Top 5 on-time leaderboard via LEFT JOIN on active non-admin users (SQL LIMIT 5)
                shouldQueryLeaderboard
                    ? User.findAll({
                          where: leaderboardUserWhere,
                          include: [
                              {
                                  model: Attendance,
                                  as: "attendances",
                                  attributes: [],
                                  required: false,
                                  where: {
                                      date: { [Op.between]: [yearStart, yearEnd] },
                                      status: "present",
                                  },
                              },
                          ],
                          attributes: [
                              "id",
                              "name",
                              [fn("COUNT", col("attendances.id")), "on_time_count"],
                          ],
                          group: [col("users.id"), col("users.name")],
                          order: [
                              [literal("on_time_count"), "DESC"],
                              ["name", "ASC"],
                          ],
                          limit: MAX_TOP_ON_TIME,
                          subQuery: false,
                          raw: true,
                      })
                    : Promise.resolve([]),

                // 4. Distinct available years (SQL DISTINCT YEAR(date))
                Attendance.findAll({
                    where: userId ? { user_id: userId } : {},
                    include: divisionInclude,
                    attributes: [
                        [fn("DISTINCT", fn("YEAR", col("attendances.date"))), "year"],
                    ],
                    raw: true,
                }),
            ]);

        // Assemble 12-month series and KPI totals from SQL aggregation
        const monthly = MONTH_LABELS.map((label, idx) => ({
            month: idx + 1,
            label,
            present: 0,
            late: 0,
            absent: 0,
            no_checkout: 0,
            total: 0,
        }));

        let present = 0;
        let late = 0;
        let absent = 0;
        let noCheckout = 0;

        for (const row of groupedRows) {
            const monthIdx = parseInt(row.month, 10) - 1;
            const count = parseInt(row.cnt, 10) || 0;
            const cat = row.category || "present";

            if (cat === "present") present += count;
            else if (cat === "late") late += count;
            else if (cat === "absent") absent += count;
            else if (cat === "no_checkout") noCheckout += count;

            if (monthIdx >= 0 && monthIdx < 12) {
                if (cat === "present") monthly[monthIdx].present += count;
                else if (cat === "late") monthly[monthIdx].late += count;
                else if (cat === "absent") monthly[monthIdx].absent += count;
                else if (cat === "no_checkout") monthly[monthIdx].no_checkout += count;
                monthly[monthIdx].total += count;
            }
        }

        const total = present + late + absent + noCheckout;
        const pct = (n) => (total > 0 ? Number(((n / total) * 100).toFixed(1)) : 0);

        const recentAttendances = recentRows.map((rec) => {
            const rawStatus = rec.status || "present";
            const isNoCheckout =
                rawStatus !== "absent" &&
                Boolean(rec.check_in_time) &&
                !rec.check_out_time &&
                String(rec.date || "") < todayStr;
            return {
                id: rec.id,
                user_name: rec.user?.name || "Pengguna",
                date: rec.date,
                check_in_time: rec.check_in_time || null,
                check_out_time: rec.check_out_time || null,
                work_type: rec.work_type || null,
                status: isNoCheckout ? "no_checkout" : rawStatus,
            };
        });

        const topOnTime = leaderboardRows.map((row) => ({
            user_id: row.id,
            name: row.name || "Pengguna",
            on_time_count: parseInt(row.on_time_count, 10) || 0,
        }));

        const currentYear = getJakartaDate().getFullYear();
        const yearSet = new Set([currentYear, year]);
        for (const row of distinctYearRows) {
            const y = parseInt(row.year, 10);
            if (!Number.isNaN(y) && y >= 2000 && y <= 2100) {
                yearSet.add(y);
            }
        }
        const availableYears = Array.from(yearSet).sort((a, b) => b - a);

        return {
            year,
            available_years: availableYears,
            limits: {
                recent_max: MAX_RECENT_ATTENDANCES,
                leaderboard_max: MAX_TOP_ON_TIME,
            },
            attendance_summary: {
                total,
                present,
                late,
                absent,
                no_checkout: noCheckout,
                present_pct: pct(present),
                late_pct: pct(late),
                absent_pct: pct(absent),
                no_checkout_pct: pct(noCheckout),
            },
            monthly_attendance: monthly,
            top_on_time: topOnTime,
            recent_attendances: recentAttendances,
        };
    }

    // User Dashboard
    async getUserDashboard(req, res) {
        try {
            const userId = req.user.id;
            const now = getJakartaDate();
            const selectedYear = DashboardController.parseYear(
                req.query?.year,
                now.getFullYear(),
            );
            const startOfMonth = getStartOfMonthJakarta(
                now.getFullYear(),
                now.getMonth() + 1,
            );
            const endOfMonth = getEndOfMonthJakarta(
                now.getFullYear(),
                now.getMonth() + 1,
            );

            // Backfill missing absences for current month
            try {
                await AttendanceService.ensureAttendanceRecords(
                    userId,
                    startOfMonth,
                    endOfMonth,
                );
            } catch {
                // Continue loading dashboard even if backfill fails
            }

            const user = await User.findByPk(userId, {
                include: [
                    { association: "division", attributes: ["id", "name"] },
                ],
            });

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User not found",
                });
            }

            const todayStart = getTodayJakarta();
            const todayEnd = getTodayJakarta();
            todayEnd.setHours(23, 59, 59, 999);

            const [
                todayAttendance,
                todayLogbook,
                totalAttendance,
                monthlyLogbooks,
                pendingLeaves,
                divisionMembers,
                analytics,
            ] = await Promise.all([
                Attendance.findOne({
                    where: {
                        user_id: userId,
                        date: { [Op.between]: [todayStart, todayEnd] },
                    },
                }),
                Logbook.findOne({
                    where: {
                        user_id: userId,
                        date: { [Op.between]: [todayStart, todayEnd] },
                    },
                }),
                Attendance.count({
                    where: {
                        user_id: userId,
                        date: { [Op.between]: [startOfMonth, endOfMonth] },
                        status: { [Op.ne]: "absent" },
                    },
                }),
                Logbook.count({
                    where: {
                        user_id: userId,
                        date: { [Op.between]: [startOfMonth, endOfMonth] },
                    },
                }),
                Leave.count({
                    where: {
                        user_id: userId,
                        status: "pending",
                    },
                }),
                user.division_id
                    ? User.count({
                          where: {
                              division_id: user.division_id,
                              is_active: true,
                              role: "user",
                          },
                      })
                    : Promise.resolve(0),
                DashboardController.buildAttendanceAnalytics({
                    year: selectedYear,
                    userId,
                }),
            ]);

            const workDays = DashboardController.getWorkDaysInMonth(now);
            const attendanceRate =
                workDays > 0
                    ? ((totalAttendance / workDays) * 100).toFixed(1)
                    : 0;

            let attendanceStatus = "Belum Presensi";
            if (todayAttendance) {
                if (todayAttendance.check_out_time) {
                    attendanceStatus = "Sudah Check Out";
                } else if (todayAttendance.check_in_time) {
                    attendanceStatus = "Sudah Check In";
                }
            }

            const logbookStatus = todayLogbook
                ? "Sudah Mengisi"
                : "Belum Mengisi";

            res.json({
                success: true,
                data: {
                    user: {
                        name: user.name,
                        email: user.email,
                        role: user.role,
                        avatar: user.avatar,
                    },
                    stats: {
                        attendance_status: attendanceStatus,
                        logbook_status: logbookStatus,
                        leave_pending: pendingLeaves,
                        total_attendance: totalAttendance,
                        monthly_logbooks: monthlyLogbooks,
                        attendance_rate: attendanceRate,
                        division_name: user.division?.name || "Belum Ada Divisi",
                        division_members: divisionMembers,
                    },
                    today_detail: {
                        check_in_time: todayAttendance?.check_in_time || null,
                        check_out_time: todayAttendance?.check_out_time || null,
                        work_type: todayAttendance?.work_type || null,
                        status: todayAttendance?.status || null,
                    },
                    ...analytics,
                },
            });
        } catch (error) {
            console.error("Get user dashboard error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get dashboard data",
            });
        }
    }

    // Supervisor Dashboard
    async getSupervisorDashboard(req, res) {
        try {
            const userId = req.user.id;
            const now = getJakartaDate();
            const selectedYear = DashboardController.parseYear(
                req.query?.year,
                now.getFullYear(),
            );

            const supervisor = await User.findByPk(userId, {
                include: [{ association: "division" }],
            });

            // Support division via user.division_id OR divisions.supervisor_id
            let targetDivisionId = supervisor?.division_id || null;
            let targetDivisionName = supervisor?.division?.name || "Divisi";
            if (!targetDivisionId) {
                const supervisedDiv = await Division.findOne({
                    where: { supervisor_id: userId, is_active: true },
                    attributes: ["id", "name"],
                });
                if (supervisedDiv) {
                    targetDivisionId = supervisedDiv.id;
                    targetDivisionName = supervisedDiv.name;
                }
            }

            if (!supervisor || !targetDivisionId) {
                return res.status(400).json({
                    success: false,
                    message: "No division assigned to supervisor",
                });
            }

            const todayStart = getTodayJakarta();
            const todayEnd = getTodayJakarta();
            todayEnd.setHours(23, 59, 59, 999);

            const [
                teamMembers,
                pendingApprovals,
                todayAttendance,
                pendingList,
                pendingLogbooks,
                analytics,
            ] = await Promise.all([
                User.count({
                    where: {
                        division_id: targetDivisionId,
                        is_active: true,
                        role: "user",
                    },
                }),
                Leave.count({
                    where: { status: "pending" },
                    include: [
                        {
                            model: User,
                            as: "user",
                            where: {
                                division_id: targetDivisionId,
                                role: "user",
                            },
                        },
                    ],
                }),
                Attendance.count({
                    where: {
                        date: { [Op.between]: [todayStart, todayEnd] },
                        status: { [Op.ne]: "absent" },
                    },
                    include: [
                        {
                            model: User,
                            as: "user",
                            where: {
                                division_id: targetDivisionId,
                                role: "user",
                            },
                        },
                    ],
                }),
                Leave.findAll({
                    where: { status: "pending" },
                    include: [
                        {
                            model: User,
                            as: "user",
                            where: {
                                division_id: targetDivisionId,
                                role: "user",
                            },
                            attributes: ["id", "name", "email", "avatar"],
                        },
                    ],
                    limit: 5,
                    order: [["created_at", "DESC"]],
                }),
                Logbook.count({
                    where: { status: "pending" },
                    include: [
                        {
                            model: User,
                            as: "user",
                            where: {
                                division_id: targetDivisionId,
                                role: "user",
                            },
                        },
                    ],
                }),
                DashboardController.buildAttendanceAnalytics({
                    year: selectedYear,
                    divisionId: targetDivisionId,
                }),
            ]);

            res.json({
                success: true,
                data: {
                    division_name: targetDivisionName,
                    stats: {
                        team_members: teamMembers,
                        present_today: todayAttendance,
                        pending_approvals: pendingApprovals,
                        active_tasks: pendingLogbooks,
                    },
                    pending_approvals: pendingList.map((leave) => ({
                        user_id: leave.user.id,
                        user_name: leave.user.name,
                        user_email: leave.user.email,
                        user_avatar: leave.user.avatar,
                        type: leave.type,
                        date: leave.start_date,
                        status: leave.status,
                    })),
                    ...analytics,
                },
            });
        } catch (error) {
            console.error("Get supervisor dashboard error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get dashboard data",
            });
        }
    }

    // Admin Dashboard
    async getAdminDashboard(req, res) {
        try {
            const now = getJakartaDate();
            const selectedYear = DashboardController.parseYear(
                req.query?.year,
                now.getFullYear(),
            );
            const startOfMonth = getStartOfMonthJakarta(
                now.getFullYear(),
                now.getMonth() + 1,
            );

            const todayStart = getTodayJakarta();
            const todayEnd = getTodayJakarta();
            todayEnd.setHours(23, 59, 59, 999);

            const OfficeNetwork = models.OfficeNetwork;

            const [
                totalUsers,
                activeUsers,
                activeUserAccounts,
                activeAdminAccounts,
                activeSupervisorAccounts,
                newUsersThisMonth,
                totalDivisions,
                totalLocations,
                todayAttendance,
                pendingLeaves,
                pendingLogbooks,
                todayRecent,
                analytics,
            ] = await Promise.all([
                User.count(),
                User.count({ where: { is_active: true } }),
                User.count({ where: { is_active: true, role: "user" } }),
                User.count({ where: { is_active: true, role: "admin" } }),
                User.count({ where: { is_active: true, role: "supervisor" } }),
                User.count({
                    where: {
                        created_at: { [Op.gte]: startOfMonth },
                        is_active: true,
                    },
                }),
                Division.count(),
                OfficeNetwork.count(),
                Attendance.count({
                    where: {
                        date: { [Op.between]: [todayStart, todayEnd] },
                        status: { [Op.ne]: "absent" },
                    },
                    include: [
                        {
                            model: User,
                            as: "user",
                            attributes: [],
                            where: { role: "user" },
                            required: true,
                        },
                    ],
                }),
                Leave.count({
                    where: { status: "pending" },
                    include: [
                        {
                            model: User,
                            as: "user",
                            attributes: [],
                            where: { role: "user" },
                            required: true,
                        },
                    ],
                }),
                Logbook.count({
                    where: { status: "pending" },
                    include: [
                        {
                            model: User,
                            as: "user",
                            attributes: [],
                            where: { role: "user" },
                            required: true,
                        },
                    ],
                }),
                Attendance.findAll({
                    where: {
                        date: { [Op.between]: [todayStart, todayEnd] },
                    },
                    include: [
                        {
                            model: User,
                            as: "user",
                            attributes: ["name"],
                            where: { role: "user" },
                            required: true,
                        },
                    ],
                    order: [["created_at", "DESC"]],
                    limit: 5,
                }),
                DashboardController.buildAttendanceAnalytics({
                    year: selectedYear,
                }),
            ]);

            const avgAttendanceRate =
                activeUserAccounts > 0
                    ? ((todayAttendance / activeUserAccounts) * 100).toFixed(1)
                    : 0;

            const recentActivities = todayRecent.map((att) => ({
                type: "attendance",
                icon: "calendar-check",
                description: `${att.user?.name || "User"} recorded attendance`,
                time: new Date(att.created_at).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                }),
            }));

            res.json({
                success: true,
                data: {
                    stats: {
                        total_users: totalUsers,
                        active_users: activeUsers,
                        active_user_accounts: activeUserAccounts,
                        active_admin_accounts: activeAdminAccounts,
                        active_supervisor_accounts: activeSupervisorAccounts,
                        new_users_this_month: newUsersThisMonth,
                        total_divisions: totalDivisions,
                        total_locations: totalLocations,
                        attendance_today: todayAttendance,
                        pending_leaves: pendingLeaves,
                        pending_logbooks: pendingLogbooks,
                        avg_attendance_rate: avgAttendanceRate,
                    },
                    recent_activities: recentActivities,
                    ...analytics,
                },
            });
        } catch (error) {
            console.error("Get admin dashboard error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get dashboard data",
            });
        }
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

export default new DashboardController();
