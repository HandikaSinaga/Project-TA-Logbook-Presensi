/**
 * WorkCalendarService
 *
 * Centralized service untuk business logic kalender kerja dan validasi presensi/logbook.
 * Menangani pengecekan hari kerja, hari libur, akhir pekan, dan izin yang disetujui.
 */

import Holiday from "../models/settingsModels/Holiday.js";
import models from "../models/index.js";
import { Op } from "sequelize";
import moment from "moment-timezone";

const { AppSetting, Division, Leave } = models;

const TIMEZONE = "Asia/Jakarta";
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

const cache = {
    workingDays: null,
    workingDaysExpiry: 0,
};

const formatLeaveTypeLabel = (type) => {
    const map = {
        izin_sakit: "Sakit",
        sakit: "Sakit",
        sick: "Sakit",
        izin_keperluan: "Izin Keperluan",
        izin: "Izin Keperluan",
        permission: "Izin Keperluan",
    };
    return map[type] || "Izin";
};

class WorkCalendarService {
    static formatLocalDate(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    static isBeforeJoinDate(user, date) {
        if (!user || !user.created_at) return false;
        const joinDate = new Date(user.created_at);
        joinDate.setHours(0, 0, 0, 0);
        const checkDate = new Date(date);
        checkDate.setHours(0, 0, 0, 0);
        return checkDate < joinDate;
    }

    static isAfterToday(date) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const checkDate = new Date(date);
        checkDate.setHours(0, 0, 0, 0);
        return checkDate > today;
    }

    static isValidWorkDate(user, date) {
        return !this.isBeforeJoinDate(user, date) && !this.isAfterToday(date);
    }

    static isBeforeSupervisorAssigned(supervisor, date) {
        if (!supervisor || !supervisor.supervisor_division_assigned_at) {
            return false;
        }
        const assignedDate = new Date(supervisor.supervisor_division_assigned_at);
        assignedDate.setHours(0, 0, 0, 0);
        const checkDate = new Date(date);
        checkDate.setHours(0, 0, 0, 0);
        return checkDate < assignedDate;
    }

    static isValidSupervisorDate(supervisor, date) {
        return (
            !this.isBeforeSupervisorAssigned(supervisor, date) &&
            !this.isAfterToday(date)
        );
    }

    static async getWorkingDays() {
        try {
            if (cache.workingDays && Date.now() < cache.workingDaysExpiry) {
                return cache.workingDays;
            }

            const setting = await AppSetting.findOne({
                where: { key: "working_days" },
                attributes: ["value"],
                raw: true,
            });

            const parsed = setting?.value ? JSON.parse(setting.value) : null;
            const workingDays =
                Array.isArray(parsed) && parsed.length > 0
                    ? parsed.map(Number)
                    : [1, 2, 3, 4, 5];

            cache.workingDays = workingDays;
            cache.workingDaysExpiry = Date.now() + CACHE_TTL;
            return workingDays;
        } catch (error) {
            console.error("Error getting working days config:", error);
            return [1, 2, 3, 4, 5];
        }
    }

    static async getHolidays(startDate, endDate = null) {
        try {
            const start = moment(startDate).tz(TIMEZONE).format("YYYY-MM-DD");
            const end = endDate
                ? moment(endDate).tz(TIMEZONE).format("YYYY-MM-DD")
                : start;

            return await Holiday.findAll({
                where: {
                    date: endDate ? { [Op.between]: [start, end] } : start,
                    is_active: true,
                },
                attributes: ["id", "date", "name", "type", "is_national"],
                raw: true,
            });
        } catch (error) {
            console.error("Error fetching holidays:", error);
            return [];
        }
    }

    static async isHoliday(date) {
        try {
            const dateStr =
                typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
                    ? date
                    : moment(date).tz(TIMEZONE).format("YYYY-MM-DD");

            const holiday = await Holiday.findOne({
                where: {
                    date: dateStr,
                    is_active: true,
                },
                attributes: [
                    "id",
                    "date",
                    "name",
                    "type",
                    "is_national",
                    "description",
                ],
                raw: true,
            });

            return {
                isHoliday: holiday !== null,
                holiday,
            };
        } catch (error) {
            console.error("Error checking holiday:", error);
            return { isHoliday: false, holiday: null };
        }
    }

    static isWeekend(date) {
        const dayOfWeek =
            typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
                ? moment.tz(date, "YYYY-MM-DD", TIMEZONE).day()
                : moment(date).tz(TIMEZONE).day();
        return dayOfWeek === 0 || dayOfWeek === 6;
    }

    /**
     * Check if a specific date is a working day.
     * Priority: Holiday first -> Working days config (respects custom Saturday work) -> Workday.
     */
    static async isWorkday(date) {
        try {
            const mDate =
                typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
                    ? moment.tz(date, "YYYY-MM-DD", TIMEZONE)
                    : moment(date).tz(TIMEZONE);
            const dateStr = mDate.format("YYYY-MM-DD");
            const dayOfWeek = mDate.day();

            // 1. Check active holiday first (so holidays falling on weekends still report holiday info)
            const { isHoliday, holiday } = await this.isHoliday(dateStr);
            if (isHoliday) {
                return {
                    isWorkday: false,
                    reason: "holiday",
                    holiday,
                };
            }

            // 2. Check configured working days (defaults to Mon-Fri [1,2,3,4,5])
            const workingDays = await this.getWorkingDays();
            if (!workingDays.includes(dayOfWeek)) {
                const isWknd = dayOfWeek === 0 || dayOfWeek === 6;
                return {
                    isWorkday: false,
                    reason: isWknd ? "weekend" : "not_configured_workday",
                    holiday: null,
                };
            }

            return {
                isWorkday: true,
                reason: null,
                holiday: null,
            };
        } catch (error) {
            console.error("Error checking workday:", error);
            return {
                isWorkday: false,
                reason: "error",
                holiday: null,
            };
        }
    }

    /**
     * Check if a specific user has an approved leave covering dateStr (YYYY-MM-DD).
     */
    static async getApprovedLeaveForDate(userId, dateStr) {
        if (!userId || !dateStr) return null;
        try {
            const leave = await Leave.findOne({
                where: {
                    user_id: userId,
                    status: "approved",
                    start_date: { [Op.lte]: dateStr },
                    end_date: { [Op.gte]: dateStr },
                },
                attributes: ["id", "type", "start_date", "end_date", "reason", "status"],
                raw: true,
            });
            return leave || null;
        } catch (error) {
            console.error("Error checking approved leave:", error);
            return null;
        }
    }

    /**
     * Check if weekend/holiday work override is enabled in AppSetting.
     */
    static async isNonWorkdayOverrideAllowed(reason) {
        try {
            if (reason === "weekend") {
                const setting = await AppSetting.findOne({
                    where: { key: "allow_weekend_work" },
                    attributes: ["value"],
                    raw: true,
                });
                return setting?.value === "true";
            }
            if (reason === "holiday") {
                const setting = await AppSetting.findOne({
                    where: { key: "allow_holiday_work" },
                    attributes: ["value"],
                    raw: true,
                });
                return setting?.value === "true";
            }
            return false;
        } catch {
            return false;
        }
    }

    /**
     * Unified day context for any date (defaults to today Jakarta).
     */
    static async getDayContext(date = null) {
        const dateStr = date
            ? typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
                ? date
                : moment(date).tz(TIMEZONE).format("YYYY-MM-DD")
            : this.getTodayString();

        const { isWorkday, reason, holiday } = await this.isWorkday(dateStr);
        const isHolidayFlag = reason === "holiday";
        const isWeekendFlag =
            reason === "weekend" ||
            (!isHolidayFlag && !isWorkday && this.isWeekend(dateStr));

        let message = "Hari kerja normal";
        if (isHolidayFlag) {
            message = `Hari libur: ${holiday?.name || "Hari Libur"}`;
        } else if (isWeekendFlag) {
            message = "Akhir pekan — tidak ada kewajiban presensi dan logbook";
        } else if (!isWorkday) {
            message = "Bukan hari kerja — tidak ada kewajiban presensi dan logbook";
        }

        return {
            date: dateStr,
            isWorkday,
            isHoliday: isHolidayFlag,
            isWeekend: isWeekendFlag,
            reason,
            holiday: holiday || null,
            message,
        };
    }

    static getTodayDate() {
        return moment().tz(TIMEZONE).toDate();
    }

    static getTodayString() {
        return moment().tz(TIMEZONE).format("YYYY-MM-DD");
    }

    static isFutureDate(date) {
        const today = moment().tz(TIMEZONE).startOf("day");
        const checkDate = moment(date).tz(TIMEZONE).startOf("day");
        return checkDate.isAfter(today);
    }

    static isToday(date) {
        const today = moment().tz(TIMEZONE).format("YYYY-MM-DD");
        const checkDate = moment(date).tz(TIMEZONE).format("YYYY-MM-DD");
        return today === checkDate;
    }

    /**
     * Comprehensive validation for user check-in eligibility (including Approved Leave).
     */
    static async canUserCheckIn(user, date = null) {
        try {
            const checkDate = date
                ? moment(date).tz(TIMEZONE)
                : moment().tz(TIMEZONE);
            const dateStr = checkDate.format("YYYY-MM-DD");
            const today = this.getTodayString();

            if (this.isFutureDate(checkDate)) {
                return {
                    canCheckIn: false,
                    reason: "future_date",
                    message:
                        "Tidak dapat melakukan presensi untuk tanggal yang akan datang.",
                    holiday: null,
                    leave: null,
                };
            }

            if (user && user.created_at) {
                const userJoinDate = moment(user.created_at)
                    .tz(TIMEZONE)
                    .format("YYYY-MM-DD");
                if (checkDate.isBefore(userJoinDate, "day")) {
                    return {
                        canCheckIn: false,
                        reason: "before_join_date",
                        message: `Tidak dapat melakukan presensi sebelum tanggal bergabung (${userJoinDate}).`,
                        holiday: null,
                        leave: null,
                    };
                }
            }

            if (!user?.division_id) {
                return {
                    canCheckIn: false,
                    reason: "no_division",
                    message:
                        "Anda belum ditempatkan di divisi mana pun. Silakan hubungi admin.",
                    holiday: null,
                    leave: null,
                };
            }

            const division = await Division.findByPk(user.division_id);
            if (!division || !division.is_active) {
                return {
                    canCheckIn: false,
                    reason: "inactive_division",
                    message:
                        "Divisi Anda sedang dinonaktifkan atau Anda telah dikeluarkan dari divisi. Silakan hubungi admin.",
                    holiday: null,
                    leave: null,
                };
            }

            if (dateStr !== today) {
                return {
                    canCheckIn: false,
                    reason: "not_today",
                    message: "Presensi hanya dapat dilakukan pada hari ini.",
                    holiday: null,
                    leave: null,
                };
            }

            // Check workday (holiday / weekend / non-working day)
            const { isWorkday, reason, holiday } = await this.isWorkday(dateStr);
            if (!isWorkday) {
                const isAllowedOverride =
                    await this.isNonWorkdayOverrideAllowed(reason);

                if (!isAllowedOverride) {
                    let message =
                        "Hari ini bukan hari kerja, presensi tidak tersedia.";
                    if (reason === "weekend") {
                        message =
                            "Hari ini adalah akhir pekan, presensi tidak tersedia.";
                    } else if (reason === "holiday") {
                        message = `Hari ini adalah hari libur (${holiday?.name || "Hari Libur"}), presensi tidak tersedia.`;
                    }
                    return {
                        canCheckIn: false,
                        reason,
                        message,
                        holiday,
                        leave: null,
                    };
                }
            }

            // Check approved leave for today (best practice: users on approved leave don't clock in)
            const approvedLeave = await this.getApprovedLeaveForDate(
                user.id,
                dateStr,
            );
            if (approvedLeave) {
                const typeLabel = formatLeaveTypeLabel(approvedLeave.type);
                return {
                    canCheckIn: false,
                    reason: "on_leave",
                    message: `Anda sedang dalam masa izin yang disetujui (${typeLabel}: ${approvedLeave.start_date} s/d ${approvedLeave.end_date}). Presensi tidak diperlukan.`,
                    holiday: null,
                    leave: approvedLeave,
                };
            }

            return {
                canCheckIn: true,
                reason: null,
                message: "Presensi dapat dilakukan.",
                holiday: null,
                leave: null,
            };
        } catch (error) {
            console.error("Error checking user check-in eligibility:", error);
            return {
                canCheckIn: false,
                reason: "system_error",
                message: "Terjadi kesalahan sistem. Silakan coba lagi.",
                holiday: null,
                leave: null,
            };
        }
    }

    static async getTodayWorkdayStatus() {
        return this.getDayContext(this.getTodayString());
    }

    static clearCache() {
        cache.workingDays = null;
        cache.workingDaysExpiry = 0;
    }
}

export default WorkCalendarService;
