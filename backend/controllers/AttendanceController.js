import models from "../models/index.js";
import { Op } from "sequelize";
import LocationHelper from "../utils/locationHelper.js";
import WorkCalendarService from "../services/WorkCalendarService.js";
import {
    createUploadMiddleware,
    getPublicPath,
} from "../utils/uploadHelper.js";
import {
    getJakartaDate,
    getTodayJakarta,
    formatDateToString,
} from "../utils/dateHelper.js";
import {
    validateCheckInTime,
    validateCheckOutTime,
} from "../utils/timeValidationHelper.js";
import AttendanceService from "../services/AttendanceService.js";
import NotificationService from "../services/NotificationService.js";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Attendance, User, Logbook, Division, Holiday, AppSetting } = models;

const ATT_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const normalizeAttDateStr = (val) => {
    if (!val) return null;
    const str = String(val).trim().slice(0, 10);
    return ATT_DATE_RE.test(str) ? str : null;
};

const buildAttDateWhere = ({ date_from, date_to, start_date, end_date, date, month, year }) => {
    let fromStr = normalizeAttDateStr(date_from || start_date);
    let toStr = normalizeAttDateStr(date_to || end_date);
    if (fromStr && toStr && fromStr > toStr) {
        [fromStr, toStr] = [toStr, fromStr];
    }
    if (fromStr || toStr) {
        const filter = {};
        if (fromStr) filter[Op.gte] = fromStr;
        if (toStr) filter[Op.lte] = toStr;
        return filter;
    }
    const singleStr = normalizeAttDateStr(date);
    if (singleStr) {
        return singleStr;
    }
    if (month && year) {
        const y = Number(year);
        const m = Number(month);
        if (y && m >= 1 && m <= 12) {
            const mm = String(m).padStart(2, "0");
            const lastDay = String(new Date(y, m, 0).getDate()).padStart(2, "0");
            return { [Op.between]: [`${y}-${mm}-01`, `${y}-${mm}-${lastDay}`] };
        }
    }
    return null;
};

class AttendanceController {
    // Get user's attendance records
    async getUserAttendance(req, res) {
        try {
            const userId = req.user.id;
            const {
                month,
                year,
                date_from,
                date_to,
                work_type,
                status,
                page = 1,
                limit = 20,
            } = req.query;

            const pageNum = Math.max(1, parseInt(page, 10) || 1);
            const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
            const offset = (pageNum - 1) * limitNum;
            const todayStr = formatDateToString(getTodayJakarta());

            const baseWhere = { user_id: userId };

            // Priority: date_from/date_to over month/year (DATEONLY string-safe)
            let backfillStart = null;
            let backfillEnd = null;
            let normFrom = normalizeAttDateStr(date_from);
            let normTo = normalizeAttDateStr(date_to);
            if (normFrom && normTo && normFrom > normTo) {
                [normFrom, normTo] = [normTo, normFrom];
            }
            if (normFrom || normTo) {
                baseWhere.date = {};
                if (normFrom) {
                    baseWhere.date[Op.gte] = normFrom;
                    backfillStart = new Date(`${normFrom}T00:00:00`);
                }
                if (normTo) {
                    baseWhere.date[Op.lte] = normTo;
                    backfillEnd = new Date(`${normTo}T23:59:59`);
                } else {
                    backfillEnd = new Date();
                }
            } else if (month && year) {
                const m = String(parseInt(month, 10)).padStart(2, "0");
                const lastDay = new Date(year, month, 0).getDate();
                const startStr = `${year}-${m}-01`;
                const endStr = `${year}-${m}-${String(lastDay).padStart(2, "0")}`;
                baseWhere.date = { [Op.between]: [startStr, endStr] };
                backfillStart = new Date(year, month - 1, 1);
                backfillEnd = new Date(year, month, 0, 23, 59, 59, 999);
            }

            // Backfill missing absences for the requested range (before querying)
            if (backfillStart && !Number.isNaN(backfillStart.getTime())) {
                await AttendanceService.ensureAttendanceRecords(
                    userId,
                    backfillStart,
                    backfillEnd && !Number.isNaN(backfillEnd.getTime())
                        ? backfillEnd
                        : new Date(),
                );
            }

            // Load active holidays & all user rows in the date scope in parallel
            // (Per-user attendance is naturally bounded to ~250 rows/year, so classifying
            //  in memory guarantees 100% consistency between summary pills, holiday mapping,
            //  no_checkout detection, and paginated rows!)
            const holidayWhere = { is_active: true };
            if (baseWhere.date) {
                holidayWhere.date = baseWhere.date;
            }

            const [allRows, activeHolidays] = await Promise.all([
                Attendance.findAll({
                    where: baseWhere,
                    order: [
                        ["date", "DESC"],
                        ["id", "DESC"],
                    ],
                    raw: true,
                }),
                Holiday.findAll({
                    where: holidayWhere,
                    attributes: ["date", "name"],
                    raw: true,
                }),
            ]);

            const holidayMap = new Map(
                activeHolidays.map((h) => [String(h.date).slice(0, 10), h.name]),
            );

            // Normalize every record with holiday mapping + mutually exclusive category
            const classifyRow = (row) => {
                const dateStr = String(row.date || "").slice(0, 10);
                const holidayName = holidayMap.get(dateStr);

                if (row.status === "absent" && holidayName) {
                    return {
                        ...row,
                        date: dateStr,
                        status: "holiday",
                        notes: holidayName,
                        effective_category: "holiday",
                    };
                }

                const isNoCheckout =
                    row.status !== "absent" &&
                    Boolean(row.check_in_time) &&
                    !row.check_out_time &&
                    dateStr < todayStr;

                let effectiveCategory = "present";
                if (row.status === "absent") {
                    effectiveCategory = "absent";
                } else if (isNoCheckout) {
                    effectiveCategory = "no_checkout";
                } else if (row.status === "late") {
                    effectiveCategory = "late";
                } else {
                    effectiveCategory = "present";
                }

                return {
                    ...row,
                    date: dateStr,
                    is_no_checkout: isNoCheckout,
                    effective_category: effectiveCategory,
                };
            };

            const normalizedAll = allRows.map(classifyRow);

            // Count onsite/offsite across full date scope (so dropdown counts stay accurate)
            let onsiteCount = 0;
            let offsiteCount = 0;
            for (const r of normalizedAll) {
                if (r.work_type === "onsite") onsiteCount += 1;
                else if (r.work_type === "offsite") offsiteCount += 1;
            }

            // Apply work_type filter
            const workTypeFiltered =
                work_type && work_type !== "all"
                    ? normalizedAll.filter((r) => r.work_type === work_type)
                    : normalizedAll;

            // Compute mutually exclusive summary matching clickable status pills
            const summary = {
                total: workTypeFiltered.length,
                present: 0,
                late: 0,
                no_checkout: 0,
                absent: 0,
                holiday: 0,
                onsite: onsiteCount,
                offsite: offsiteCount,
            };

            for (const r of workTypeFiltered) {
                if (r.effective_category === "present") summary.present += 1;
                else if (r.effective_category === "late") summary.late += 1;
                else if (r.effective_category === "no_checkout") summary.no_checkout += 1;
                else if (r.effective_category === "absent") summary.absent += 1;
                else if (r.effective_category === "holiday") summary.holiday += 1;
            }

            // Apply status filter (100% matching summary categories)
            const finalFiltered =
                status && status !== "all"
                    ? workTypeFiltered.filter(
                          (r) =>
                              r.effective_category === status ||
                              (status === "early" && r.status === "early"),
                      )
                    : workTypeFiltered;

            const totalRecords = finalFiltered.length;
            const totalPages = Math.ceil(totalRecords / limitNum);
            const paginatedRows = finalFiltered.slice(offset, offset + limitNum);

            res.json({
                success: true,
                data: paginatedRows,
                summary,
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
            console.error("Get user attendance error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get attendance records",
            });
        }
    }

    // Get today's attendance
    async getTodayAttendance(req, res) {
        try {
            const userId = req.user.id;
            const todayStr = formatDateToString(getTodayJakarta());

            const attendance = await Attendance.findOne({
                where: {
                    user_id: userId,
                    date: todayStr,
                },
            });

            res.json({
                success: true,
                data: attendance,
            });
        } catch (error) {
            console.error("Get today attendance error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get today's attendance",
            });
        }
    }

    // Pre-check work type (ONSITE/OFFSITE) sebelum check-in/check-out
    async preCheckWorkType(req, res) {
        try {
            const { latitude, longitude, test_mode } = req.body;

            // GPS opsional - WiFi/IP sebagai prioritas utama
            // Untuk admin testing, bisa tanpa GPS

            // Get client IP
            let clientIp = LocationHelper.getClientIp(req);
            
            // Bypass IP check for GPS testing
            if (test_mode === 'gps') {
                clientIp = null;
            }

            console.log(
                `[Pre-check] IP: ${clientIp || "ignored (gps mode)"} | GPS: ${latitude || "none"},${longitude || "none"
                }`,
            );

            // Validate location (GPS opsional)
            const locationValidation =
                await LocationHelper.validateAttendanceLocation(
                    clientIp,
                    latitude || null,
                    longitude || null,
                );

            const workType = locationValidation.isOnsite ? "onsite" : "offsite";

            res.json({
                success: true,
                workType: workType,
                isOnsite: locationValidation.isOnsite,
                reason: locationValidation.reason,
                office: locationValidation.office
                    ? {
                        id: locationValidation.office.id,
                        name: locationValidation.office.name,
                    }
                    : null,
                distance: locationValidation.distance,
                detectionMethod: locationValidation.detectionMethod,
                requiresPhoto: !locationValidation.isOnsite,
                requiresReason: !locationValidation.isOnsite,
            });
        } catch (error) {
            console.error(
                "[AttendanceController.preCheckWorkType] Error:",
                error,
            );
            res.status(500).json({
                success: false,
                message: "Gagal mendeteksi work type",
                error: error.message,
            });
        }
    }

    /**
     * Get today's workday status
     * Used by frontend to check if attendance is allowed today
     *
     * @route GET /api/user/attendance/workday-status
     * @access Private
     */
    async getWorkdayStatus(req, res) {
        try {
            const user = req.user;

            // Get comprehensive workday status
            const status = await WorkCalendarService.getTodayWorkdayStatus();

            // Get user-specific check-in eligibility (including approved leave)
            const eligibility = await WorkCalendarService.canUserCheckIn(user);
            const isOnLeave = eligibility.reason === "on_leave";

            res.json({
                success: true,
                data: {
                    ...status,
                    isOnLeave,
                    leave: eligibility.leave || null,
                    canCheckIn: eligibility.canCheckIn,
                    eligibilityReason: eligibility.reason,
                    eligibilityMessage: eligibility.message,
                },
            });
        } catch (error) {
            console.error(
                "[AttendanceController.getWorkdayStatus] Error:",
                error,
            );
            res.status(500).json({
                success: false,
                message: "Gagal mendapatkan status hari kerja",
                error: error.message,
            });
        }
    }

    // Check-in with ONSITE/OFFSITE detection
    async checkIn(req, res) {
        try {
            const userId = req.user.id;
            const user = req.user; // Full user object from auth middleware
            const { latitude, longitude, address, offsite_reason } = req.body;
            const todayStr = formatDateToString(getTodayJakarta());
            const now = getJakartaDate();

            // ========== VALIDATE WORKING DAY & HOLIDAY (Using WorkCalendarService) ==========
            // Comprehensive validation: future date, before join date, holiday, weekend, approved leave
            const workdayValidation =
                await WorkCalendarService.canUserCheckIn(user);

            if (!workdayValidation.canCheckIn) {
                return res.status(403).json({
                    success: false,
                    message: workdayValidation.message,
                    error: {
                        code: "WORKDAY_VALIDATION_FAILED",
                        reason: workdayValidation.reason,
                        holiday: workdayValidation.holiday || null,
                        leave: workdayValidation.leave || null,
                    },
                });
            }

            // ========== VALIDATE CHECK-IN TIME ==========
            const timeValidation = await validateCheckInTime();
            if (!timeValidation.allowed) {
                return res.status(400).json({
                    success: false,
                    message: timeValidation.message,
                    validation: {
                        status: timeValidation.status,
                        details: timeValidation.details,
                    },
                });
            }

            // Check if already checked in (DATEONLY string-safe)
            const existing = await Attendance.findOne({
                where: {
                    user_id: userId,
                    date: todayStr,
                },
            });

            if (existing && existing.check_in_time) {
                return res.status(400).json({
                    success: false,
                    message: "Anda sudah melakukan check-in hari ini",
                });
            }

            // Get client IP (WiFi detection adalah prioritas utama)
            const clientIp = LocationHelper.getClientIp(req);
            console.log(
                `[Check-in] User ${userId} | IP: ${clientIp} | GPS: ${latitude || "none"
                },${longitude || "none"}`,
            );

            // Validate location (ONSITE vs OFFSITE)
            // Priority: WiFi kantor (IP) → ONSITE, jika bukan → cek GPS (optional) → jika diluar/tidak ada → OFFSITE
            // GPS tidak mandatory, hanya sebagai validator kedua
            const locationValidation =
                await LocationHelper.validateAttendanceLocation(
                    clientIp,
                    latitude || null,
                    longitude || null,
                );

            const workType = locationValidation.isOnsite ? "onsite" : "offsite";

            // ========== VALIDATION OFFSITE ==========
            // Jika OFFSITE, WAJIB ada keterangan dan foto
            if (workType === "offsite") {
                if (!offsite_reason || offsite_reason.trim() === "") {
                    return res.status(400).json({
                        success: false,
                        message: "Keterangan wajib diisi untuk absen OFFSITE",
                        workType: "offsite",
                    });
                }

                if (!req.file) {
                    return res.status(400).json({
                        success: false,
                        message: "Foto wajib diunggah untuk absen OFFSITE",
                        workType: "offsite",
                    });
                }
            }

            // ========== VALIDATION ONSITE ==========
            // Jika ONSITE, tidak perlu keterangan/foto - langsung check-in saja
            // GPS opsional, WiFi/IP sebagai prioritas utama

            const checkInTime = `${now
                .getHours()
                .toString()
                .padStart(2, "0")}:${now
                    .getMinutes()
                    .toString()
                    .padStart(2, "0")}:${now
                        .getSeconds()
                        .toString()
                        .padStart(2, "0")}`;

            // Determine status from time validation
            const isLate = timeValidation.is_late || false;

            const finalAddress = workType === "onsite" && locationValidation.office
                ? locationValidation.office.name
                : (address || null);

            const attendanceData = {
                user_id: userId,
                division_id: user.division_id,
                date: todayStr,
                check_in_time: checkInTime,
                check_in_latitude: latitude,
                check_in_longitude: longitude,
                check_in_address: finalAddress,
                check_in_ip: clientIp,
                work_type: workType,
                offsite_reason: workType === "offsite" ? offsite_reason : null,
                check_in_photo: req.file ? getPublicPath(req.file.path) : null,
                status: isLate ? "late" : "present",
            };

            let attendance;
            if (existing) {
                await existing.update(attendanceData);
                attendance = existing;
            } else {
                attendance = await Attendance.create(attendanceData);
            }

            console.log(
                `[Check-in Success] User ${userId} | Type: ${workType.toUpperCase()} | Status: ${attendance.status
                }`,
            );

            // Notify Supervisor & Admin when user checks in Offsite
            if (workType === "offsite") {
                NotificationService.notifyAttendanceOffsitePending(
                    attendance,
                    user,
                ).catch((err) =>
                    console.error(
                        "[AttendanceController.checkIn] Offsite notif error:",
                        err.message,
                    ),
                );
            }

            res.json({
                success: true,
                message:
                    timeValidation.message ||
                    `Check-in berhasil (${workType.toUpperCase()})`,
                data: {
                    ...attendance.toJSON(),
                    location_validation: locationValidation,
                    time_validation: {
                        status: timeValidation.status,
                        is_late: timeValidation.is_late,
                        late_minutes: timeValidation.late_minutes || 0,
                    },
                },
            });
        } catch (error) {
            console.error(
                "[AttendanceController.checkIn] Error:",
                error.message,
            );
            res.status(500).json({
                success: false,
                message: "Check-in gagal",
                error: error.message,
            });
        }
    }

    // Check-out with ONSITE/OFFSITE detection
    async checkOut(req, res) {
        try {
            const userId = req.user.id;
            const { latitude, longitude, address, offsite_reason } = req.body;

            console.log("[Check-out Request]", {
                userId,
                latitude,
                longitude,
                address,
                offsite_reason,
                hasFile: !!req.file,
            });

            const todayStr = formatDateToString(getTodayJakarta());

            const attendance = await Attendance.findOne({
                where: {
                    user_id: userId,
                    date: todayStr,
                },
            });

            if (!attendance || !attendance.check_in_time) {
                return res.status(400).json({
                    success: false,
                    message: "Anda belum melakukan check-in hari ini",
                });
            }

            if (attendance.check_out_time) {
                return res.status(400).json({
                    success: false,
                    message: "Anda sudah melakukan check-out",
                });
            }

            // Validate logbook - user must have a real (non-system) logbook entry today before checkout
            const todayLogbook = await Logbook.findOne({
                where: {
                    user_id: userId,
                    date: todayStr,
                    status: { [Op.ne]: "not_filled" },
                },
            });

            if (!todayLogbook) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Anda harus mengisi logbook terlebih dahulu sebelum check-out",
                });
            }

            // ========== VALIDATE CHECK-OUT TIME ==========
            const timeValidation = await validateCheckOutTime(
                attendance.check_in_time,
            );

            // If checkout is too early (before allowed time), block it
            if (!timeValidation.allowed) {
                return res.status(400).json({
                    success: false,
                    message: timeValidation.message,
                    validation: {
                        status: timeValidation.status,
                        wait_minutes: timeValidation.wait_minutes,
                        can_checkout_at: timeValidation.can_checkout_at,
                        details: timeValidation.details,
                    },
                });
            }

            // Get client IP (WiFi detection adalah prioritas utama)
            const clientIp = LocationHelper.getClientIp(req);
            console.log(
                `[Check-out] User ${userId} | IP: ${clientIp} | GPS: ${latitude || "none"
                },${longitude || "none"}`,
            );

            // Validate location untuk check-out (bisa berbeda dari check-in)
            // GPS tidak mandatory, WiFi/IP sebagai prioritas
            const locationValidation =
                await LocationHelper.validateAttendanceLocation(
                    clientIp,
                    latitude || null,
                    longitude || null,
                );

            const workType = locationValidation.isOnsite ? "onsite" : "offsite";

            // ========== VALIDATION OFFSITE ==========
            // Jika check-out OFFSITE, wajib foto dan keterangan
            if (workType === "offsite") {
                if (!offsite_reason || offsite_reason.trim() === "") {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Keterangan wajib diisi untuk check-out OFFSITE",
                        workType: "offsite",
                    });
                }

                if (!req.file) {
                    return res.status(400).json({
                        success: false,
                        message: "Foto wajib diunggah untuk check-out OFFSITE",
                        workType: "offsite",
                    });
                }
            }

            const now = getJakartaDate();
            const checkOutTime = `${now
                .getHours()
                .toString()
                .padStart(2, "0")}:${now
                    .getMinutes()
                    .toString()
                    .padStart(2, "0")}:${now
                        .getSeconds()
                        .toString()
                        .padStart(2, "0")}`;

            // Calculate work hours
            const checkIn = new Date(`2000-01-01 ${attendance.check_in_time}`);
            const checkOut = new Date(`2000-01-01 ${checkOutTime}`);
            const diffMs = checkOut - checkIn;
            const workHours = (diffMs / (1000 * 60 * 60)).toFixed(2);

            const finalCheckOutAddress = workType === "onsite" && locationValidation.office
                ? locationValidation.office.name
                : (address || null);

            await attendance.update({
                check_out_time: checkOutTime,
                check_out_latitude: latitude,
                check_out_longitude: longitude,
                check_out_address: finalCheckOutAddress,
                check_out_ip: clientIp,
                check_out_photo: req.file ? getPublicPath(req.file.path) : null,
                checkout_offsite_reason:
                    workType === "offsite" ? offsite_reason : null,
                work_hours: workHours,
            });

            console.log(
                `[Check-out Success] User ${userId} | Type: ${workType.toUpperCase()} | Hours: ${workHours} | Checkout Reason: ${workType === "offsite" ? offsite_reason : "N/A"
                }`,
            );

            // Debug: Log updated attendance data
            const updatedAttendance = await Attendance.findOne({
                where: { user_id: userId, date: today },
            });
            console.log("[Updated Attendance]", {
                checkout_offsite_reason:
                    updatedAttendance.checkout_offsite_reason,
                check_out_photo: updatedAttendance.check_out_photo,
            });

            res.json({
                success: true,
                message:
                    timeValidation.message ||
                    `Check-out berhasil (${workType.toUpperCase()})`,
                data: {
                    ...attendance.toJSON(),
                    work_hours: workHours,
                    location_validation: locationValidation,
                    time_validation: {
                        status: timeValidation.status,
                        early_minutes: timeValidation.early_minutes || 0,
                        should_work_until: timeValidation.should_work_until,
                    },
                },
            });
        } catch (error) {
            console.error(
                "[AttendanceController.checkOut] Error:",
                error.message,
            );
            res.status(500).json({
                success: false,
                message: "Check-out gagal",
                error: error.message,
            });
        }
    }

    // Get team attendance (Supervisor) - WITH PAGINATION
    async getTeamAttendance(req, res) {
        try {
            const supervisorId = req.user.id;

            // Get supervisor's division
            const supervisor = await User.findByPk(supervisorId);
            if (!supervisor.division_id) {
                return res.status(400).json({
                    success: false,
                    message: "No division assigned",
                });
            }

            const {
                month,
                year,
                date_from,
                date_to,
                approval_status,
                work_type,
                status,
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

            const whereClause = {
                division_id: { [Op.or]: [supervisor.division_id, null] },
            };
            const userWhereClause = {
                division_id: supervisor.division_id,
                role: "user",
            };

            // Apply user filters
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
                // Server-side search for user name, email, NIP (works alongside user_ids)
                const searchTerm = `%${search.trim()}%`;
                userWhereClause[Op.or] = [
                    { name: { [Op.like]: searchTerm } },
                    { email: { [Op.like]: searchTerm } },
                    { nip: { [Op.like]: searchTerm } },
                ];
            }

            // Priority: date_from/date_to over month/year (safe YYYY-MM-DD strings)
            const dateWhere = buildAttDateWhere({ date_from, date_to, month, year });
            if (dateWhere) {
                whereClause.date = dateWhere;
            }

            // Preload active holidays in range for accurate holiday vs absent stats & display
            const holidayQuery = { is_active: true };
            if (dateWhere) holidayQuery.date = dateWhere;
            const activeHolidays = await Holiday.findAll({
                where: holidayQuery,
                attributes: ["date", "name"],
                raw: true,
            });
            const holidayMap = new Map(activeHolidays.map((h) => [String(h.date).slice(0, 10), h.name]));
            const holidayDates = [...holidayMap.keys()];

            // Base where (for accurate aggregated stats across ALL pages)
            const statsBaseWhere = { ...whereClause };

            // Filter by work type (only actual check-ins, matching stats.onsite/offsite)
            if (work_type && work_type !== "all") {
                whereClause.work_type = work_type;
                whereClause.check_in_time = { [Op.ne]: null };
            }

            // Filter by status
            if (status && status !== "all") {
                if (status === "holiday") {
                    if (holidayDates.length > 0) {
                        whereClause.status = "absent";
                        whereClause.date = whereClause.date
                            ? { [Op.and]: [whereClause.date, { [Op.in]: holidayDates }] }
                            : { [Op.in]: holidayDates };
                    } else {
                        whereClause.status = "impossible_status_no_holiday_found";
                    }
                } else if (status === "absent") {
                    whereClause.status = "absent";
                    if (holidayDates.length > 0) {
                        whereClause.date = whereClause.date
                            ? { [Op.and]: [whereClause.date, { [Op.notIn]: holidayDates }] }
                            : { [Op.notIn]: holidayDates };
                    }
                } else if (status === "no_checkout") {
                    const todayStr = formatDateToString(getTodayJakarta());
                    whereClause.check_in_time = { [Op.ne]: null };
                    whereClause.check_out_time = { [Op.is]: null };
                    whereClause.status = { [Op.in]: ["present", "late"] };
                    whereClause.date = whereClause.date
                        ? { [Op.and]: [whereClause.date, { [Op.lt]: todayStr }] }
                        : { [Op.lt]: todayStr };
                } else {
                    whereClause.status = status;
                }
            }

            // Filter by approval status if provided
            if (approval_status) {
                whereClause.approval_status = approval_status;
            }

            const userIncludeCount = {
                model: User,
                as: "user",
                where: userWhereClause,
                attributes: [],
            };

            const absentNonHolidayWhere =
                holidayDates.length > 0
                    ? {
                          ...statsBaseWhere,
                          status: "absent",
                          date: statsBaseWhere.date
                              ? { [Op.and]: [statsBaseWhere.date, { [Op.notIn]: holidayDates }] }
                              : { [Op.notIn]: holidayDates },
                      }
                    : { ...statsBaseWhere, status: "absent" };

            const [totalRecords, statTotal, statPresent, statLate, statAbsent, statOnsite, statOffsite] =
                await Promise.all([
                    Attendance.count({ where: whereClause, include: [userIncludeCount] }),
                    Attendance.count({ where: statsBaseWhere, include: [userIncludeCount] }),
                    Attendance.count({ where: { ...statsBaseWhere, status: "present" }, include: [userIncludeCount] }),
                    Attendance.count({ where: { ...statsBaseWhere, status: "late" }, include: [userIncludeCount] }),
                    Attendance.count({ where: absentNonHolidayWhere, include: [userIncludeCount] }),
                    Attendance.count({ where: { ...statsBaseWhere, work_type: "onsite", check_in_time: { [Op.ne]: null } }, include: [userIncludeCount] }),
                    Attendance.count({ where: { ...statsBaseWhere, work_type: "offsite", check_in_time: { [Op.ne]: null } }, include: [userIncludeCount] }),
                ]);

            // Get paginated data
            const attendancesRaw = await Attendance.findAll({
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
                            "role",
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
                        as: "approver",
                        attributes: ["id", "name", "email", "avatar"],
                        required: false,
                    },
                    {
                        model: User,
                        as: "rejector",
                        attributes: ["id", "name", "email", "avatar"],
                        required: false,
                    },
                ],
                order: [
                    ["date", "DESC"],
                    ["check_in_time", "DESC"],
                    ["id", "DESC"],
                ],
                limit: limitNum,
                offset: offset,
                subQuery: false,
            });

            const attendances = attendancesRaw.map((a) => {
                const json = a.toJSON();
                const dKey = String(json.date || "").slice(0, 10);
                if (json.status === "absent" && holidayMap.has(dKey)) {
                    json.status = "holiday";
                    json.holiday_name = holidayMap.get(dKey);
                }
                return json;
            });

            const totalPages = Math.ceil(totalRecords / limitNum);

            res.json({
                success: true,
                data: attendances,
                stats: {
                    total: statTotal,
                    present: statPresent,
                    late: statLate,
                    absent: statAbsent,
                    onsite: statOnsite,
                    offsite: statOffsite,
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
                "[AttendanceController.getTeamAttendance] Error:",
                error.name,
                "-",
                error.message,
            );
            res.status(500).json({
                success: false,
                message: "Failed to get team attendance",
            });
        }
    }

    // Get team today attendance
    async getTeamTodayAttendance(req, res) {
        try {
            const supervisorId = req.user.id;

            const supervisor = await User.findByPk(supervisorId);
            const today = formatDateToString(getTodayJakarta());

            // 1. Get all active members in division
            const members = await User.findAll({
                where: {
                    division_id: supervisor.division_id,
                    is_active: true,
                    role: 'user'
                },
                attributes: ["id", "name", "email", "avatar", "nip", "position", "periode", "sumber_magang", "role"],
                include: [
                    {
                        association: "division",
                        attributes: ["id", "name"],
                    },
                ],
            });

            // 2. Get attendance records for today
            const attendances = await Attendance.findAll({
                where: { date: today },
                raw: true
            });

            // 3. Map attendance to members
            const attendanceMap = new Map(attendances.map(a => [a.user_id, a]));

            const data = members.map(member => {
                const attendance = attendanceMap.get(member.id);
                if (attendance) {
                    return {
                        ...attendance,
                        user: member
                    };
                } else {
                    // Synthesize "Belum Absen" status for today
                    return {
                        user_id: member.id,
                        user: member,
                        date: today,
                        status: 'absent', // Visual status for today
                        is_not_checked_in: true, // Flag for UI
                        notes: 'Belum melakukan presensi hari ini'
                    };
                }
            });

            res.json({
                success: true,
                data: data,
            });
        } catch (error) {
            console.error("Get team today attendance error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get team attendance",
            });
        }
    }

    // Get all attendance (Admin) - WITH PAGINATION
    async getAllAttendance(req, res) {
        try {
            const {
                month,
                year,
                user_id,
                user_ids,
                periode,
                sumber_magang,
                date,
                date_from,
                date_to,
                division_id,
                status,
                work_type,
                search,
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
                // Server-side search for user name, email, NIP (works alongside user_ids)
                const searchTerm = `%${search.trim()}%`;
                userWhereClause[Op.or] = [
                    { name: { [Op.like]: searchTerm } },
                    { email: { [Op.like]: searchTerm } },
                    { nip: { [Op.like]: searchTerm } },
                ];
            }

            // Priority: date_from/date_to > date > month/year (safe YYYY-MM-DD strings)
            const dateWhere = buildAttDateWhere({ date_from, date_to, date, month, year });
            if (dateWhere) {
                whereClause.date = dateWhere;
            }

            if (user_id) {
                whereClause.user_id = user_id;
            }

            // Filter by division if provided
            if (division_id) {
                userWhereClause.division_id = division_id;
            }

            const holidayQuery = { is_active: true };
            if (dateWhere) holidayQuery.date = dateWhere;
            const activeHolidays = await Holiday.findAll({
                where: holidayQuery,
                attributes: ["date", "name"],
                raw: true,
            });
            const holidayMap = new Map(activeHolidays.map((h) => [String(h.date).slice(0, 10), h.name]));
            const holidayDates = [...holidayMap.keys()];

            const statsBaseWhere = { ...whereClause };

            if (status && status !== "all") {
                if (status === "holiday") {
                    if (holidayDates.length > 0) {
                        whereClause.status = "absent";
                        whereClause.date = whereClause.date
                            ? { [Op.and]: [whereClause.date, { [Op.in]: holidayDates }] }
                            : { [Op.in]: holidayDates };
                    } else {
                        whereClause.status = "impossible_status_no_holiday_found";
                    }
                } else if (status === "absent") {
                    whereClause.status = "absent";
                    if (holidayDates.length > 0) {
                        whereClause.date = whereClause.date
                            ? { [Op.and]: [whereClause.date, { [Op.notIn]: holidayDates }] }
                            : { [Op.notIn]: holidayDates };
                    }
                } else if (status === "no_checkout") {
                    const todayStr = formatDateToString(getTodayJakarta());
                    whereClause.check_in_time = { [Op.ne]: null };
                    whereClause.check_out_time = { [Op.is]: null };
                    whereClause.status = { [Op.in]: ["present", "late"] };
                    whereClause.date = whereClause.date
                        ? { [Op.and]: [whereClause.date, { [Op.lt]: todayStr }] }
                        : { [Op.lt]: todayStr };
                } else {
                    whereClause.status = status;
                }
            }

            if (work_type && work_type !== "all") {
                whereClause.work_type = work_type;
                whereClause.check_in_time = { [Op.ne]: null };
            }

            const userIncludeCount = {
                model: User,
                as: "user",
                where: userWhereClause,
                required: true,
                attributes: [],
            };

            const includeClause = [
                {
                    model: User,
                    as: "user",
                    where: userWhereClause,
                    required: true,
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "division_id",
                        "avatar",
                        "nip",
                        "role",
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
            ];

            const absentNonHolidayWhere =
                holidayDates.length > 0
                    ? {
                          ...statsBaseWhere,
                          status: "absent",
                          date: statsBaseWhere.date
                              ? { [Op.and]: [statsBaseWhere.date, { [Op.notIn]: holidayDates }] }
                              : { [Op.notIn]: holidayDates },
                      }
                    : { ...statsBaseWhere, status: "absent" };

            const [totalRecords, statTotal, statPresent, statLate, statAbsent, statOnsite, statOffsite] =
                await Promise.all([
                    Attendance.count({ where: whereClause, include: [userIncludeCount] }),
                    Attendance.count({ where: statsBaseWhere, include: [userIncludeCount] }),
                    Attendance.count({ where: { ...statsBaseWhere, status: "present" }, include: [userIncludeCount] }),
                    Attendance.count({ where: { ...statsBaseWhere, status: "late" }, include: [userIncludeCount] }),
                    Attendance.count({ where: absentNonHolidayWhere, include: [userIncludeCount] }),
                    Attendance.count({ where: { ...statsBaseWhere, work_type: "onsite", check_in_time: { [Op.ne]: null } }, include: [userIncludeCount] }),
                    Attendance.count({ where: { ...statsBaseWhere, work_type: "offsite", check_in_time: { [Op.ne]: null } }, include: [userIncludeCount] }),
                ]);

            // Get paginated data
            const attendancesRaw = await Attendance.findAll({
                where: whereClause,
                include: includeClause,
                order: [
                    ["date", "DESC"],
                    ["check_in_time", "DESC"],
                    ["id", "DESC"],
                ],
                limit: limitNum,
                offset: offset,
                subQuery: false,
            });

            const attendances = attendancesRaw.map((a) => {
                const json = a.toJSON();
                const dKey = String(json.date || "").slice(0, 10);
                if (json.status === "absent" && holidayMap.has(dKey)) {
                    json.status = "holiday";
                    json.holiday_name = holidayMap.get(dKey);
                }
                return json;
            });

            const totalPages = Math.ceil(totalRecords / limitNum);

            res.json({
                success: true,
                data: attendances,
                stats: {
                    total: statTotal,
                    present: statPresent,
                    late: statLate,
                    absent: statAbsent,
                    onsite: statOnsite,
                    offsite: statOffsite,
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
            console.error("Get all attendance error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get attendance records",
            });
        }
    }

    // Get today all attendance (Admin)
    async getTodayAllAttendance(req, res) {
        try {
            const today = formatDateToString(getTodayJakarta());

            const attendances = await Attendance.findAll({
                where: { date: today },
                include: [
                    {
                        model: User,
                        as: "user",
                        where: { role: "user" },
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
                            "role",
                        ],
                        include: [
                            {
                                model: Division,
                                as: "division",
                                attributes: ["id", "name"],
                            },
                        ],
                    },
                ],
            });

            res.json({
                success: true,
                data: attendances,
            });
        } catch (error) {
            console.error("Get today all attendance error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get attendance",
            });
        }
    }

    // Get attendance report
    async getAttendanceReport(req, res) {
        try {
            const { start_date, end_date, division_id, periode, sumber_magang } = req.query;

            const whereClause = {};
            const dateWhere = buildAttDateWhere({ date_from: start_date, date_to: end_date });
            if (dateWhere) {
                whereClause.date = dateWhere;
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
                        "role",
                    ],
                    include: [
                        {
                            model: Division,
                            as: "division",
                            attributes: ["id", "name"],
                        },
                    ],
                },
            ];

            const userWhereClause = { role: "user" };
            if (division_id) userWhereClause.division_id = division_id;
            if (periode) userWhereClause.periode = periode;
            if (sumber_magang) userWhereClause.sumber_magang = sumber_magang;

            include[0].where = userWhereClause;
            include[0].required = true;

            const attendances = await Attendance.findAll({
                where: whereClause,
                include,
                order: [
                    ["date", "DESC"],
                    ["id", "DESC"],
                ],
            });

            res.json({
                success: true,
                data: attendances,
            });
        } catch (error) {
            console.error("Get attendance report error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to generate report",
            });
        }
    }

    // Get recent attendance
    async getRecentAttendance(req, res) {
        try {
            const userId = req.user.id;
            const limit = parseInt(req.query.limit) || 10;

            const attendances = await Attendance.findAll({
                where: { user_id: userId },
                order: [["date", "DESC"]],
                limit: limit,
            });

            res.json({
                success: true,
                data: attendances,
            });
        } catch (error) {
            console.error("Get recent attendance error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get recent attendance",
            });
        }
    }

    // Export attendance
    async exportAttendance(req, res) {
        try {
            // Placeholder for CSV/Excel export
            res.json({
                success: true,
                message: "Export feature coming soon",
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                message: "Export failed",
            });
        }
    }

    // Approve attendance (Supervisor)
    async approveAttendance(req, res) {
        try {
            const { id } = req.params;
            const supervisorId = req.user.id;

            // Get attendance with user
            const attendance = await Attendance.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "division_id"],
                    },
                ],
            });

            if (!attendance) {
                return res.status(404).json({
                    success: false,
                    message: "Attendance not found",
                });
            }

            // Verify supervisor has authority
            const supervisor = await User.findByPk(supervisorId);
            if (attendance.user.division_id !== supervisor.division_id) {
                return res.status(403).json({
                    success: false,
                    message: "Not authorized to approve this attendance",
                });
            }

            // Check if already approved or rejected
            if (attendance.approval_status === "approved") {
                return res.status(400).json({
                    success: false,
                    message: "Attendance already approved",
                });
            }

            // Update attendance approval status
            await attendance.update({
                approval_status: "approved",
                approved_by: supervisorId,
                approved_at: new Date(),
                rejected_by: null,
                rejected_at: null,
                rejection_reason: null,
            });

            NotificationService.notifyAttendanceProcessed(
                attendance,
                attendance.user,
                supervisor,
                "approved",
            ).catch((err) =>
                console.error(
                    "[AttendanceController.approve] Notif error:",
                    err.message,
                ),
            );

            res.json({
                success: true,
                message: "Attendance approved successfully",
                data: attendance,
            });
        } catch (error) {
            console.error("Approve attendance error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to approve attendance",
            });
        }
    }

    // Reject attendance (Supervisor)
    async rejectAttendance(req, res) {
        try {
            const { id } = req.params;
            const { reason } = req.body;
            const supervisorId = req.user.id;

            if (!reason) {
                return res.status(400).json({
                    success: false,
                    message: "Rejection reason is required",
                });
            }

            // Get attendance with user
            const attendance = await Attendance.findByPk(id, {
                include: [
                    {
                        model: User,
                        as: "user",
                        attributes: ["id", "name", "division_id"],
                    },
                ],
            });

            if (!attendance) {
                return res.status(404).json({
                    success: false,
                    message: "Attendance not found",
                });
            }

            // Verify supervisor has authority
            const supervisor = await User.findByPk(supervisorId);
            if (attendance.user.division_id !== supervisor.division_id) {
                return res.status(403).json({
                    success: false,
                    message: "Not authorized to reject this attendance",
                });
            }

            // Check if already rejected
            if (attendance.approval_status === "rejected") {
                return res.status(400).json({
                    success: false,
                    message: "Attendance already rejected",
                });
            }

            // Update attendance rejection status
            await attendance.update({
                approval_status: "rejected",
                rejected_by: supervisorId,
                rejected_at: new Date(),
                rejection_reason: reason,
                approved_by: null,
                approved_at: null,
            });

            NotificationService.notifyAttendanceProcessed(
                attendance,
                attendance.user,
                supervisor,
                "rejected",
            ).catch((err) =>
                console.error(
                    "[AttendanceController.reject] Notif error:",
                    err.message,
                ),
            );

            res.json({
                success: true,
                message: "Attendance rejected successfully",
                data: attendance,
            });
        } catch (error) {
            console.error("Reject attendance error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to reject attendance",
            });
        }
    }
}

// Export organized upload middleware for attendance photos
// Structure: public/uploads/attendance/{year}/{month}/{division-id}/user-{id}-{timestamp}.jpg
export const uploadAttendancePhoto = createUploadMiddleware(
    "attendance",
    "photo",
    {
        limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
    },
);

export default new AttendanceController();
