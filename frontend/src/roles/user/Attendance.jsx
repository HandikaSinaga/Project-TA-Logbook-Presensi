import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import { getImageUrl } from "../../utils/Constant";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import AttendanceDetailModal from "../../components/AttendanceDetailModal";
import LiveCameraCapture from "../../components/attendance/LiveCameraCapture";

const Attendance = () => {
    const [searchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "present",
        "late",
        "absent",
        "holiday",
        "no_checkout",
    ]);
    const openedRecordRef = useRef(null);

    const [loading, setLoading] = useState(true);
    const [todayAttendance, setTodayAttendance] = useState(null);
    const [attendanceHistory, setAttendanceHistory] = useState([]);
    const [isProcessing, setIsProcessing] = useState(false);

    // Workday status state
    const [workdayStatus, setWorkdayStatus] = useState(null);
    const [isWorkday, setIsWorkday] = useState(true); // Default true until checked
    const [workdayChecked, setWorkdayChecked] = useState(false);
    const hasRequestedLocationRef = useRef(false);

    // Pagination & summary state for history
    const [page, setPage] = useState(1);
    const [historyLimit, setHistoryLimit] = useState(10);
    const [pagination, setPagination] = useState(null);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historySummary, setHistorySummary] = useState({
        total: 0,
        present: 0,
        late: 0,
        absent: 0,
        holiday: 0,
        no_checkout: 0,
        onsite: 0,
        offsite: 0,
    });
    const [activePreset, setActivePreset] = useState(
        initialDeepLink.hasDateFilter ? "custom" : "all",
    );
    const [showMobileFilters, setShowMobileFilters] = useState(false);
    const historyReqIdRef = useRef(0);

    // Location & Detection
    const [location, setLocation] = useState(null);
    const [locationError, setLocationError] = useState(null);
    const [workTypeDetection, setWorkTypeDetection] = useState(null); // { workType, isOnsite, reason, office }
    const [isDetectingWorkType, setIsDetectingWorkType] = useState(false);

    // Time validation settings
    const [timeSettings, setTimeSettings] = useState(null);
    const [currentTime, setCurrentTime] = useState(new Date());

    // OFFSITE form (hanya muncul jika OFFSITE detected)
    const [offsiteReason, setOffsiteReason] = useState("");
    const [photoFile, setPhotoFile] = useState(null);
    const [photoPreview, setPhotoPreview] = useState(null);
    const fileInputRef = useRef(null);

    // Filter states
    const [filterWorkType, setFilterWorkType] = useState("all");
    const [filterStatus, setFilterStatus] = useState(
        initialDeepLink.status || "all",
    );
    const [filterDateFrom, setFilterDateFrom] = useState(
        initialDeepLink.dateFrom,
    );
    const [filterDateTo, setFilterDateTo] = useState(initialDeepLink.dateTo);
    const [filteredHistory, setFilteredHistory] = useState([]);

    // Detail modal & right-panel tab state
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [selectedAttendance, setSelectedAttendance] = useState(null);
    const [infoTab, setInfoTab] = useState("schedule");

    // Prevent toast spam
    const [hasShownWorkTypeToast, setHasShownWorkTypeToast] = useState(false);
    const [user, setUser] = useState(null);

    useEffect(() => {
        fetchUserProfile();
        fetchAttendanceData();
        fetchTimeSettings();
        fetchWorkdayStatus(); // Check if today is workday (GPS only requested on workdays)

        // Refresh time settings setiap 5 menit untuk catch perubahan dari admin
        const timeSettingsInterval = setInterval(
            () => {
                fetchTimeSettings();
                fetchWorkdayStatus(); // Also refresh workday status
            },
            5 * 60 * 1000,
        ); // 5 minutes

        // Update current time setiap detik
        const timeInterval = setInterval(() => {
            setCurrentTime(new Date());
        }, 1000);

        return () => {
            clearInterval(timeSettingsInterval);
            clearInterval(timeInterval);
        };
    }, []);

    useEffect(() => {
        fetchAttendanceHistory();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, historyLimit, filterWorkType, filterStatus, filterDateFrom, filterDateTo]);

    useEffect(() => {
        setFilteredHistory(attendanceHistory);
        const dl = parseModuleDeepLink(searchParams);
        if (
            dl.openId &&
            openedRecordRef.current !== dl.openId &&
            attendanceHistory.length > 0
        ) {
            const match = attendanceHistory.find(
                (a) => Number(a.id) === dl.openId,
            );
            if (match) {
                openedRecordRef.current = dl.openId;
                setSelectedAttendance(match);
                setShowDetailModal(true);
            }
        }
    }, [attendanceHistory, searchParams]);

    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams, [
            "present",
            "late",
            "absent",
            "holiday",
            "no_checkout",
        ]);
        if (dl.hasDateFilter) {
            setFilterDateFrom(dl.dateFrom);
            setFilterDateTo(dl.dateTo);
            setActivePreset("custom");
            setPage(1);
        }
        if (dl.status) {
            setFilterStatus(dl.status);
            setPage(1);
        }
    }, [searchParams]);

    // Request GPS otomatis hanya jika hari kerja (hindari deteksi lokasi/OFFSITE saat libur/akhir pekan)
    useEffect(() => {
        if (workdayChecked && isWorkday && !hasRequestedLocationRef.current) {
            hasRequestedLocationRef.current = true;
            getCurrentLocation();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [workdayChecked, isWorkday]);

    // Auto-detect work type setelah location tersedia (khusus hari kerja)
    // Untuk check-in: belum check-in
    // Untuk check-out: sudah check-in tapi belum check-out
    useEffect(() => {
        if (!workdayChecked || !isWorkday) {
            setWorkTypeDetection(null);
            return;
        }
        if (location) {
            // Detect untuk check-in (belum check-in)
            if (!todayAttendance?.check_in_time) {
                detectWorkType();
            }
            // Detect untuk check-out (sudah check-in, belum check-out)
            else if (
                todayAttendance?.check_in_time &&
                !todayAttendance?.check_out_time
            ) {
                detectWorkType();
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location, todayAttendance, workdayChecked, isWorkday]);

    const detectWorkType = async () => {
        if (!isWorkday) return;
        try {
            setIsDetectingWorkType(true);

            // GPS opsional - WiFi/IP sebagai prioritas utama
            const payload = {};
            if (location) {
                payload.latitude = location.latitude;
                payload.longitude = location.longitude;
            }

            const response = await axiosInstance.post(
                "/user/attendance/pre-check",
                payload,
            );

            setWorkTypeDetection(response.data);
            console.log("[Work Type Detected]", response.data);

            // Show notification based on work type (only once)
            if (!hasShownWorkTypeToast) {
                if (response.data.isOnsite) {
                    toast.success(
                        `🏢 ONSITE detected: ${response.data.reason}`,
                        {
                            duration: 4000,
                            id: "work-type-detection",
                        },
                    );
                } else {
                    toast(`📍 OFFSITE detected: ${response.data.reason}`, {
                        icon: "⚠️",
                        duration: 5000,
                        id: "work-type-detection",
                    });
                }
                setHasShownWorkTypeToast(true);
            }
        } catch (error) {
            console.error("Detect work type error:", error);
            const errorMsg =
                error.response?.data?.message || "Gagal mendeteksi tipe absen";
            toast.error(errorMsg, { id: "detect-error" });
        } finally {
            setIsDetectingWorkType(false);
        }
    };

    const fetchUserProfile = async () => {
        try {
            const response = await axiosInstance.get("/user/profile");
            setUser(response.data.data);
        } catch (error) {
            console.error("Error fetching profile:", error);
        }
    };

    const getCurrentLocation = () => {
        if (!navigator.geolocation) {
            setLocationError("Geolocation tidak didukung di browser Anda");
            toast.error("Browser tidak support GPS");
            return;
        }

        toast.loading("Mendeteksi lokasi...", { id: "location" });

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const coords = {
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy: position.coords.accuracy,
                };
                setLocation(coords);
                setLocationError(null);
                toast.success(
                    `Lokasi terdeteksi (±${Math.round(coords.accuracy)}m)`,
                    {
                        id: "location",
                    },
                );
            },
            (error) => {
                let errorMsg = "Gagal mendapatkan lokasi";
                switch (error.code) {
                    case error.PERMISSION_DENIED:
                        errorMsg =
                            "Akses lokasi ditolak. Mohon izinkan akses GPS.";
                        break;
                    case error.POSITION_UNAVAILABLE:
                        errorMsg = "Informasi lokasi tidak tersedia";
                        break;
                    case error.TIMEOUT:
                        errorMsg = "Request lokasi timeout";
                        break;
                }
                setLocationError(errorMsg);
                toast.error(errorMsg, { id: "location" });
                console.error("Geolocation error:", error);
            },
            {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0,
            },
        );
    };

    const fetchAttendanceData = async () => {
        try {
            setLoading(true);
            // Fetch today's attendance (no pagination needed)
            const todayRes = await axiosInstance.get("/user/attendance/today");
            const todayData = todayRes.data.data || todayRes.data;
            setTodayAttendance(todayData);

            // Debug checkout offsite reason
            if (todayData && todayData.check_out_time) {
                console.log("[Today Attendance Debug]", {
                    hasCheckout: !!todayData.check_out_time,
                    checkoutOffsiteReason: todayData.checkout_offsite_reason,
                    checkoutPhoto: todayData.check_out_photo,
                    allData: todayData,
                });
            }
        } catch (error) {
            console.error("Error fetching attendance:", error);
            toast.error("Gagal memuat data presensi");
        } finally {
            setLoading(false);
        }
    };

    const fetchTimeSettings = async () => {
        try {
            const response = await axiosInstance.get(
                "/user/settings/time-validation",
            );
            setTimeSettings(response.data.data);
        } catch (error) {
            console.error("Error fetching time settings:", error);
            // Non-critical, just log it
        }
    };

    const fetchWorkdayStatus = async () => {
        try {
            const response = await axiosInstance.get(
                "/user/attendance/workday-status",
            );
            const status = response.data.data;

            setWorkdayStatus(status);
            setIsWorkday(status.canCheckIn);

            if (!status.canCheckIn) {
                setWorkTypeDetection(null);
                setHasShownWorkTypeToast(false);
            }

            console.log("[Workday Status]", status);

            // Show calm notification if check-in is not required/available today
            if (!status.canCheckIn) {
                if (status.isOnLeave) {
                    toast(
                        status.eligibilityMessage ||
                            "Anda sedang dalam masa izin yang disetujui hari ini.",
                        { duration: 6000, id: "leave-notice" },
                    );
                } else if (status.isHoliday) {
                    toast(
                        `Hari Libur: ${status.holiday?.name || "Tidak ada kewajiban presensi hari ini"}`,
                        { duration: 6000, id: "holiday-notice" },
                    );
                } else if (status.isWeekend) {
                    toast("Akhir Pekan: Tidak ada kewajiban presensi hari ini", {
                        duration: 6000,
                        id: "weekend-notice",
                    });
                } else {
                    toast(
                        status.eligibilityMessage ||
                            status.message ||
                            "Presensi tidak tersedia hari ini",
                        { duration: 6000, id: "workday-notice" },
                    );
                }
            }
        } catch (error) {
            console.error("Error fetching workday status:", error);
            // Default to allow (fail-open for better UX, backend will still validate)
            setIsWorkday(true);
        } finally {
            setWorkdayChecked(true);
        }
    };

    const fetchAttendanceHistory = async () => {
        const reqId = ++historyReqIdRef.current;
        try {
            setHistoryLoading(true);
            const params = {
                page,
                limit: historyLimit,
            };

            // Apply filters
            if (filterWorkType && filterWorkType !== "all")
                params.work_type = filterWorkType;
            if (filterStatus && filterStatus !== "all")
                params.status = filterStatus;
            if (filterDateFrom) params.date_from = filterDateFrom;
            if (filterDateTo) params.date_to = filterDateTo;

            const historyRes = await axiosInstance.get("/user/attendance", {
                params,
            });

            // Ignore out-of-order responses from earlier filter clicks
            if (reqId !== historyReqIdRef.current) return;

            const rows = historyRes.data.data || historyRes.data || [];
            setAttendanceHistory(rows);
            setPagination(historyRes.data.pagination || null);

            if (historyRes.data.summary) {
                setHistorySummary({
                    total: 0,
                    present: 0,
                    late: 0,
                    absent: 0,
                    holiday: 0,
                    no_checkout: 0,
                    onsite: 0,
                    offsite: 0,
                    ...historyRes.data.summary,
                });
            } else {
                // Safe fallback if backend instance hasn't restarted yet
                const fallbackTotal =
                    historyRes.data.pagination?.total_records ?? rows.length;
                setHistorySummary((prev) => ({
                    ...prev,
                    total: fallbackTotal,
                }));
            }
        } catch (error) {
            if (reqId !== historyReqIdRef.current) return;
            console.error("Error fetching attendance history:", error);
            toast.error("Gagal memuat riwayat presensi");
        } finally {
            if (reqId === historyReqIdRef.current) {
                setHistoryLoading(false);
            }
        }
    };

    const toLocalDateStr = (d) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
    };

    const applyDatePreset = (preset) => {
        const now = new Date();
        let from = "";
        let to = "";
        if (preset === "7d") {
            const start = new Date(now);
            start.setDate(now.getDate() - 6);
            from = toLocalDateStr(start);
            to = toLocalDateStr(now);
        } else if (preset === "this_month") {
            from = toLocalDateStr(new Date(now.getFullYear(), now.getMonth(), 1));
            to = toLocalDateStr(now);
        } else if (preset === "last_month") {
            from = toLocalDateStr(new Date(now.getFullYear(), now.getMonth() - 1, 1));
            to = toLocalDateStr(new Date(now.getFullYear(), now.getMonth(), 0));
        }
        setActivePreset(preset);
        setFilterDateFrom(from);
        setFilterDateTo(to);
        setPage(1);
    };

    const resetHistoryFilters = () => {
        setFilterWorkType("all");
        setFilterStatus("all");
        setFilterDateFrom("");
        setFilterDateTo("");
        setActivePreset("all");
        setPage(1);
        toast.success("Filter direset", { id: "history-filter-reset" });
    };

    const formatShortDateParts = (dateStr) => {
        if (!dateStr) return { dayShort: "-", dayFull: "-", dateText: "-" };
        const clean = String(dateStr).slice(0, 10);
        const parts = clean.split("-").map(Number);
        const d =
            parts.length === 3 && !parts.some(Number.isNaN)
                ? new Date(parts[0], parts[1] - 1, parts[2])
                : new Date(dateStr);
        if (Number.isNaN(d.getTime())) {
            return { dayShort: "-", dayFull: "-", dateText: clean };
        }
        return {
            dayShort: d.toLocaleDateString("id-ID", { weekday: "short" }),
            dayFull: d.toLocaleDateString("id-ID", { weekday: "long" }),
            dateText: d.toLocaleDateString("id-ID", {
                day: "2-digit",
                month: "short",
                year: "numeric",
            }),
        };
    };

    const formatShortTime = (timeStr) => {
        if (!timeStr) return "--:--";
        return String(timeStr).slice(0, 5);
    };

    const calculateDuration = (checkIn, checkOut) => {
        if (!checkIn || !checkOut) return null;
        const [inH, inM] = String(checkIn).split(":").map(Number);
        const [outH, outM] = String(checkOut).split(":").map(Number);
        if ([inH, inM, outH, outM].some(Number.isNaN)) return null;
        let diffMins = outH * 60 + outM - (inH * 60 + inM);
        if (diffMins < 0) diffMins += 24 * 60;
        const h = Math.floor(diffMins / 60);
        const m = diffMins % 60;
        if (h === 0) return `${m}m`;
        return m > 0 ? `${h}j ${m}m` : `${h}j`;
    };

    const todayLocalDateStr = toLocalDateStr(currentTime);

    const isRecordNoCheckout = (item) =>
        Boolean(item?.check_in_time) &&
        !item?.check_out_time &&
        String(item?.date || "").slice(0, 10) < todayLocalDateStr;

    const getHistoryNoteSummary = (item) => {
        if (item.status === "holiday") {
            return { text: item.notes || "Hari Libur Nasional", tone: "text-danger" };
        }
        if (item.offsite_reason && item.checkout_offsite_reason) {
            return {
                text: `Masuk: ${item.offsite_reason} · Pulang: ${item.checkout_offsite_reason}`,
                tone: "",
            };
        }
        if (item.offsite_reason) {
            return { text: item.offsite_reason, tone: "" };
        }
        if (item.checkout_offsite_reason) {
            return { text: `Pulang: ${item.checkout_offsite_reason}`, tone: "" };
        }
        if (item.notes) {
            return { text: item.notes, tone: "text-muted" };
        }
        return { text: "", tone: "text-muted" };
    };

    const handlePhotoChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Validate file type
        if (!file.type.startsWith("image/")) {
            toast.error("File harus berupa gambar", { id: "photo-validation" });
            return;
        }

        // Validate file size (max 5MB)
        if (file.size > 5 * 1024 * 1024) {
            toast.error("Ukuran file maksimal 5MB", { id: "photo-validation" });
            return;
        }

        setPhotoFile(file);

        // Create preview
        const reader = new FileReader();
        reader.onloadend = () => {
            setPhotoPreview(reader.result);
        };
        reader.readAsDataURL(file);
    };

    const handleCheckIn = async () => {
        // GPS tidak mandatory - prioritas WiFi/IP
        if (!location && !workTypeDetection) {
            toast("Mengambil lokasi GPS (opsional)...", {
                icon: "📍",
                id: "gps-optional",
            });
            getCurrentLocation();
            // Auto-detect setelah get location
            return;
        }

        if (!workTypeDetection) {
            toast.loading("Mendeteksi tipe absen...", { id: "detecting-type" });
            await detectWorkType();
            return;
        }

        // ========== VALIDATION OFFSITE ==========
        // OFFSITE wajib foto + keterangan
        if (!workTypeDetection.isOnsite) {
            if (!offsiteReason.trim()) {
                toast.error("Keterangan wajib diisi untuk absen OFFSITE", {
                    id: "offsite-validation",
                });
                return;
            }
            if (offsiteReason.length > 1000) {
                toast.error("Keterangan maksimal 1000 karakter", {
                    id: "offsite-validation",
                });
                return;
            }
            if (!photoFile) {
                toast.error("Foto wajib diunggah untuk absen OFFSITE", {
                    id: "offsite-validation",
                });
                return;
            }
        }

        // ========== VALIDATION ONSITE ==========
        // ONSITE tidak perlu foto/keterangan - langsung check-in

        try {
            setIsProcessing(true);

            const formData = new FormData();

            // GPS opsional
            if (location) {
                formData.append("latitude", location.latitude);
                formData.append("longitude", location.longitude);
            }

            // Hanya kirim keterangan dan foto jika OFFSITE
            if (!workTypeDetection.isOnsite) {
                formData.append("offsite_reason", offsiteReason);
                formData.append("photo", photoFile);
            }

            const response = await axiosInstance.post(
                "/user/attendance/check-in",
                formData,
                {
                    headers: {
                        "Content-Type": "multipart/form-data",
                    },
                },
            );

            const workType =
                response.data.data?.work_type || workTypeDetection.workType;

            // Show success with time validation info
            const timeValidation = response.data.data?.time_validation;
            let successMessage = `✅ Check-in berhasil (${workType.toUpperCase()})!`;

            if (timeValidation) {
                if (timeValidation.is_late) {
                    successMessage += `\n⚠️ Terlambat ${timeValidation.late_minutes} menit`;
                } else if (timeValidation.status === "on_time") {
                    successMessage += "\n✅ Tepat waktu";
                }
            }

            toast.success(successMessage, {
                duration: 5000,
                id: "check-in-success",
            });

            // Reset form
            setOffsiteReason("");
            setPhotoFile(null);
            setPhotoPreview(null);
            setWorkTypeDetection(null);
            setHasShownWorkTypeToast(false);

            fetchAttendanceData();
            fetchAttendanceHistory();
        } catch (error) {
            console.error("Check-in error:", error);
            const errorData = error.response?.data;
            const errorMsg = errorData?.message || "Check-in gagal";

            // Handle time validation errors specifically
            if (errorData?.validation) {
                const validation = errorData.validation;

                if (validation.status === "too_early") {
                    toast.error(
                        <div>
                            <strong>⏰ {errorMsg}</strong>
                            <br />
                            <small>
                                Check-in dibuka mulai pukul{" "}
                                {validation.details?.check_in_start} WIB
                            </small>
                        </div>,
                        {
                            id: "check-in-error",
                            duration: 6000,
                        },
                    );
                } else if (validation.status === "too_late") {
                    toast.error(
                        <div>
                            <strong>⏰ {errorMsg}</strong>
                            <br />
                            <small>
                                Waktu check-in sudah ditutup (pukul{" "}
                                {validation.details?.check_in_end} WIB).
                                <br />
                                Silakan hubungi admin atau supervisor Anda.
                            </small>
                        </div>,
                        {
                            id: "check-in-error",
                            duration: 8000,
                        },
                    );
                } else {
                    toast.error(errorMsg, { id: "check-in-error" });
                }
            } else {
                toast.error(errorMsg, { id: "check-in-error" });
            }
        } finally {
            setIsProcessing(false);
        }
    };

    const handleCheckOut = async () => {
        // GPS tidak mandatory - prioritas WiFi/IP
        if (!location && !workTypeDetection) {
            toast("Mengambil lokasi GPS (opsional)...", {
                icon: "📍",
                id: "gps-optional",
            });
            getCurrentLocation();
            return;
        }

        // Detect work type untuk check-out (bisa berbeda dari check-in)
        if (!workTypeDetection) {
            toast.loading("Mendeteksi tipe absen...", { id: "detecting-type" });
            await detectWorkType();
            return;
        }

        // ========== VALIDATION OFFSITE ==========
        // Check-out OFFSITE wajib foto + keterangan (meski check-in ONSITE)
        if (!workTypeDetection.isOnsite) {
            if (!offsiteReason.trim()) {
                toast.error("Keterangan wajib diisi untuk check-out OFFSITE", {
                    id: "offsite-validation",
                });
                return;
            }
            if (offsiteReason.length > 1000) {
                toast.error("Keterangan maksimal 1000 karakter", {
                    id: "offsite-validation",
                });
                return;
            }
            if (!photoFile) {
                toast.error("Foto wajib diunggah untuk check-out OFFSITE", {
                    id: "offsite-validation",
                });
                return;
            }
        }

        // ========== VALIDATION ONSITE ==========
        // Check-out ONSITE tidak perlu foto/keterangan

        try {
            setIsProcessing(true);

            const formData = new FormData();

            // GPS opsional
            if (location) {
                formData.append("latitude", location.latitude);
                formData.append("longitude", location.longitude);
                if (location.address) {
                    formData.append("address", location.address);
                }
            }

            // Hanya kirim keterangan dan foto jika OFFSITE
            if (!workTypeDetection.isOnsite) {
                formData.append("offsite_reason", offsiteReason);
                formData.append("photo", photoFile);
            }

            // Debug FormData
            console.log("[Check-out FormData]", {
                hasLocation: !!location,
                latitude: location?.latitude,
                longitude: location?.longitude,
                address: location?.address,
                isOffsite: !workTypeDetection.isOnsite,
                hasPhoto: !!photoFile,
                hasReason: !!offsiteReason,
            });

            const response = await axiosInstance.post(
                "/user/attendance/check-out",
                formData,
                {
                    headers: {
                        "Content-Type": "multipart/form-data",
                    },
                },
            );

            const workType =
                response.data.data?.work_type || workTypeDetection.workType;
            const workHours = response.data.data?.work_hours || "0";
            const timeValidation = response.data.data?.time_validation;

            // Build success message with time validation info
            let successMessage = `✅ Check-out berhasil (${workType.toUpperCase()})!\nJam kerja: ${workHours} jam`;

            if (timeValidation) {
                if (
                    timeValidation.status === "early" &&
                    timeValidation.early_minutes > 0
                ) {
                    successMessage += `\n⚠️ Pulang ${timeValidation.early_minutes} menit lebih awal`;
                    if (timeValidation.should_work_until) {
                        successMessage += `\n(Seharusnya sampai ${timeValidation.should_work_until} WIB)`;
                    }
                } else if (timeValidation.status === "overtime") {
                    successMessage +=
                        "\n⏰ Lembur (melewati batas waktu normal)";
                } else if (timeValidation.status === "on_time") {
                    successMessage += "\n✅ Tepat waktu";
                }
            }

            toast.success(successMessage, {
                duration: 6000,
                id: "check-out-success",
            });

            // Reset form
            setOffsiteReason("");
            setPhotoFile(null);
            setPhotoPreview(null);
            setWorkTypeDetection(null);
            setHasShownWorkTypeToast(false);

            fetchAttendanceData();
            fetchAttendanceHistory();
        } catch (error) {
            console.error("Check-out error:", error);
            console.error("Error response:", error.response?.data);
            const errorData = error.response?.data;
            const errorMsg = errorData?.message || "Check-out gagal";

            // Handle time validation errors specifically
            if (errorData?.validation) {
                const validation = errorData.validation;

                if (validation.status === "too_early") {
                    toast.error(
                        <div>
                            <strong>⏰ {errorMsg}</strong>
                            <br />
                            <small>
                                Waktu check-out mulai pukul{" "}
                                {validation.can_checkout_at} WIB
                                <br />⏳ Tunggu {validation.wait_minutes} menit
                                lagi
                            </small>
                        </div>,
                        {
                            id: "check-out-error",
                            duration: 8000,
                        },
                    );
                } else {
                    toast.error(errorMsg, { id: "check-out-error" });
                }
            }
            // Special handling for logbook validation
            else if (errorMsg.includes("logbook")) {
                toast.error(
                    <div>
                        <strong>{errorMsg}</strong>
                        <br />
                        <small>
                            Silakan ke menu Logbook untuk mengisi aktivitas hari
                            ini.
                        </small>
                    </div>,
                    {
                        id: "check-out-error",
                        duration: 6000,
                    },
                );
            } else {
                toast.error(errorMsg, { id: "check-out-error" });
            }
        } finally {
            setIsProcessing(false);
        }
    };

    const formatDate = (date) => {
        if (!date) return "-";
        return new Date(date).toLocaleDateString("id-ID", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
        });
    };

    const formatTime = (time) => {
        if (!time) return "-";
        return time;
    };

    const getStatusBadge = (status) => {
        const badges = {
            present: { bg: "success", icon: "check-circle", text: "Hadir" },
            late: { bg: "warning", icon: "clock", text: "Terlambat" },
            absent: { bg: "danger", icon: "x-circle", text: "Tidak Hadir" },
            excused: { bg: "info", icon: "info-circle", text: "Izin" },
            early: { bg: "info", icon: "box-arrow-left", text: "Pulang Cepat" },
            holiday: { bg: "danger", icon: "calendar-event", text: "Hari Libur" },
        };
        return (
            badges[status] || {
                bg: "secondary",
                icon: "question",
                text: status,
            }
        );
    };

    const getWorkTypeBadge = (workType) => {
        return workType === "onsite" ? "primary" : "warning";
    };

    // Calculate late threshold dynamically from settings
    const getLateThreshold = () => {
        if (!timeSettings) return null;

        const workStart = timeSettings.working_hours.start; // e.g., "08:00"
        const tolerance = timeSettings.check_in.late_tolerance_minutes; // e.g., 15

        // Parse working hours start
        const [hours, minutes] = workStart.split(":").map(Number);

        // Add tolerance to get late threshold
        const totalMinutes = hours * 60 + minutes + tolerance;
        const lateHours = Math.floor(totalMinutes / 60);
        const lateMinutes = totalMinutes % 60;

        return `${String(lateHours).padStart(2, "0")}:${String(lateMinutes).padStart(2, "0")}`;
    };

    // Loading state
    if (loading) {
        return (
            <div
                className="d-flex justify-content-center align-items-center"
                style={{ minHeight: "400px" }}
            >
                <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Loading...</span>
                </div>
            </div>
        );
    }

    // Main render
    if (user && !user.division_id) {
        return (
            <div className="user-attendance">
                <div className="mb-4">
                    <nav aria-label="breadcrumb" className="mb-1">
                        <span className="small text-primary fw-medium">
                            Home <span className="mx-1">&raquo;</span> Presensi
                        </span>
                    </nav>
                    <h1 className="page-title mb-0">Presensi Saya</h1>
                </div>
                <div className="card border-0 shadow-sm text-center p-4 p-md-5">
                    <div className="card-body">
                        <div className="mb-3">
                            <i
                                className="bi bi-building-exclamation text-muted"
                                style={{ fontSize: "3.5rem" }}
                                aria-hidden="true"
                            ></i>
                        </div>
                        <h4 className="fw-bold mb-2">Belum Memiliki Divisi</h4>
                        <p className="text-muted mb-0 mx-auto" style={{ maxWidth: "480px" }}>
                            Anda belum ditempatkan di divisi mana pun. Aktivitas
                            presensi hanya dapat dimulai setelah Anda dimasukkan
                            ke dalam sebuah divisi oleh Admin.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    const renderWindowStatusBadge = () => {
        if (workdayChecked && !isWorkday) {
            if (workdayStatus?.isOnLeave) {
                return (
                    <span className="badge bg-primary">
                        <i className="bi bi-calendar-x me-1" aria-hidden="true"></i>
                        Sedang Izin
                    </span>
                );
            }
            return (
                <span
                    className={`badge ${workdayStatus?.isHoliday ? "bg-danger" : "bg-secondary"}`}
                >
                    <i
                        className={`bi ${workdayStatus?.isHoliday ? "bi-calendar-heart" : "bi-calendar2-week"} me-1`}
                        aria-hidden="true"
                    ></i>
                    {workdayStatus?.isHoliday
                        ? "Hari Libur"
                        : workdayStatus?.isWeekend
                          ? "Akhir Pekan"
                          : "Bukan Hari Kerja"}
                </span>
            );
        }
        if (!timeSettings) return null;
        const now = currentTime;
        const currentTimeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

        if (!todayAttendance?.check_in_time) {
            if (currentTimeStr < timeSettings.check_in.start_time) {
                return (
                    <span className="badge bg-warning">
                        <i className="bi bi-hourglass-split me-1" aria-hidden="true"></i>
                        Check-in belum dibuka
                    </span>
                );
            }
            if (
                currentTimeStr >= timeSettings.check_in.start_time &&
                currentTimeStr <= timeSettings.check_in.end_time
            ) {
                return (
                    <span className="badge bg-success">
                        <i className="bi bi-check-circle me-1" aria-hidden="true"></i>
                        Window Check-in BUKA
                    </span>
                );
            }
            return (
                <span className="badge bg-danger">
                    <i className="bi bi-x-circle me-1" aria-hidden="true"></i>
                    Window Check-in TUTUP
                </span>
            );
        }

        if (!todayAttendance?.check_out_time) {
            if (currentTimeStr < timeSettings.check_out.start_time) {
                return (
                    <span className="badge bg-warning">
                        <i className="bi bi-hourglass-split me-1" aria-hidden="true"></i>
                        Check-out dibuka {timeSettings.check_out.start_time}
                    </span>
                );
            }
            return (
                <span className="badge bg-success">
                    <i className="bi bi-check-circle me-1" aria-hidden="true"></i>
                    Bisa Check-out sekarang
                </span>
            );
        }

        return (
            <span className="badge bg-success">
                <i className="bi bi-check-all me-1" aria-hidden="true"></i>
                Presensi Hari Ini Selesai
            </span>
        );
    };

    const todayStatusBadge = todayAttendance?.status
        ? getStatusBadge(todayAttendance.status)
        : null;

    const activeFilterCount = [
        filterWorkType !== "all",
        filterStatus !== "all",
        Boolean(filterDateFrom || filterDateTo),
    ].filter(Boolean).length;

    const hasActiveFilters = activeFilterCount > 0;

    return (
        <div className="user-attendance">
            {/* Breadcrumb & Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
                <div>
                    <nav aria-label="breadcrumb" className="mb-1">
                        <span className="small text-primary fw-medium">
                            Home <span className="mx-1">&raquo;</span> Presensi
                        </span>
                    </nav>
                    <h1 className="page-title mb-1">Presensi Saya</h1>
                    <p className="page-desc mb-0">
                        Check-in, check-out, dan pantau riwayat kehadiran Anda.
                    </p>
                </div>
                {todayAttendance?.check_in_time && (
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        <span
                            className={`badge bg-${getWorkTypeBadge(
                                todayAttendance.work_type,
                            )} px-3 py-2`}
                        >
                            <i className="bi bi-geo-alt-fill me-1" aria-hidden="true"></i>
                            {todayAttendance.work_type?.toUpperCase() || "N/A"}
                        </span>
                        {todayStatusBadge && (
                            <span className={`badge bg-${todayStatusBadge.bg} px-3 py-2`}>
                                <i
                                    className={`bi bi-${todayStatusBadge.icon} me-1`}
                                    aria-hidden="true"
                                ></i>
                                {todayStatusBadge.text}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* Holiday / Weekend / Approved Leave Banner */}
            {!isWorkday && workdayStatus && (
                <div
                    className={`alert ${
                        workdayStatus.isOnLeave
                            ? "alert-primary"
                            : workdayStatus.isHoliday
                              ? "alert-danger"
                              : "alert-secondary"
                    } d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4`}
                    role="status"
                >
                    <div className="d-flex align-items-start gap-3">
                        <i
                            className={`bi ${
                                workdayStatus.isOnLeave
                                    ? "bi-calendar-check-fill"
                                    : workdayStatus.isHoliday
                                      ? "bi-calendar-heart-fill"
                                      : "bi-calendar2-week-fill"
                            } fs-4 mt-1`}
                            aria-hidden="true"
                        ></i>
                        <div>
                            <h6 className="alert-heading fw-bold mb-1">
                                {workdayStatus.isOnLeave
                                    ? "Sedang Dalam Masa Izin"
                                    : workdayStatus.isHoliday
                                      ? workdayStatus.holiday?.name || "Hari Libur"
                                      : workdayStatus.isWeekend
                                        ? "Akhir Pekan"
                                        : "Bukan Hari Kerja"}
                            </h6>
                            <p className="mb-0 small">
                                {workdayStatus.isOnLeave
                                    ? workdayStatus.eligibilityMessage
                                    : workdayStatus.message}
                                {workdayStatus.holiday?.description && (
                                    <span className="d-block text-muted mt-1">
                                        {workdayStatus.holiday.description}
                                    </span>
                                )}
                                {workdayStatus.isOnLeave &&
                                    workdayStatus.leave?.reason && (
                                        <span className="d-block text-muted mt-1">
                                            Keterangan: {workdayStatus.leave.reason}
                                        </span>
                                    )}
                            </p>
                        </div>
                    </div>
                    <span
                        className={`badge ${
                            workdayStatus.isOnLeave
                                ? "bg-primary"
                                : workdayStatus.isHoliday
                                  ? "bg-danger"
                                  : "bg-secondary"
                        }`}
                    >
                        Tidak Wajib Presensi
                    </span>
                </div>
            )}

            {/* Main Action Workspace — Action-First Above the Fold (Zero Layout Shift) */}
            <div className="row g-4 mb-4 align-items-start">
                {/* Left Column (Primary Check-in / Check-out Workspace — First on Mobile) */}
                <div className="col-lg-7">
                    <div className="card border-0 shadow-sm overflow-hidden">
                        {/* Compact Live Date & Clock Bar */}
                        <div className="attendance-hero-clock">
                            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                <div className="d-flex flex-wrap align-items-center gap-2 gap-sm-3">
                                    <span className="clock-date">
                                        <i className="bi bi-calendar3 text-primary me-1" aria-hidden="true"></i>
                                        {new Date().toLocaleDateString("id-ID", {
                                            weekday: "short",
                                            day: "2-digit",
                                            month: "short",
                                            year: "numeric",
                                        })}
                                    </span>
                                    <span className="clock-time d-inline-flex align-items-baseline gap-1">
                                        <i className="bi bi-clock" aria-hidden="true"></i>
                                        {currentTime.toLocaleTimeString("id-ID", {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                            second: "2-digit",
                                            hour12: false,
                                        })}
                                        <small className="fw-semibold text-muted" style={{ fontSize: "0.72rem" }}>
                                            WIB
                                        </small>
                                    </span>
                                </div>
                                <div>{renderWindowStatusBadge()}</div>
                            </div>
                        </div>

                        <div className="card-body p-3 p-md-4 d-flex flex-column gap-3">
                            {/* Compact Masuk & Pulang Cards */}
                            <div className="row g-2">
                                <div className="col-6">
                                    <div className="attendance-card-in py-2 px-3 h-100">
                                        <div className="d-flex align-items-center justify-content-between gap-1 mb-1">
                                            <div className="d-flex align-items-center gap-2">
                                                <span
                                                    className="stat-icon-chip chip-success"
                                                    style={{ width: "26px", height: "26px", fontSize: "0.85rem", borderRadius: "7px" }}
                                                    aria-hidden="true"
                                                >
                                                    <i className="bi bi-box-arrow-in-right"></i>
                                                </span>
                                                <small className="text-secondary fw-semibold">Masuk</small>
                                            </div>
                                            {todayAttendance?.check_in_time && (
                                                <span
                                                    className={`badge bg-${todayAttendance.work_type === "onsite" ? "primary" : "warning"}`}
                                                    style={{ fontSize: "0.66rem", padding: "0.22em 0.55em" }}
                                                >
                                                    {todayAttendance.work_type === "onsite" ? "ONSITE" : "OFFSITE"}
                                                </span>
                                            )}
                                        </div>
                                        <div className="d-flex flex-wrap align-items-baseline justify-content-between gap-1">
                                            <span className="fw-bold fs-5">
                                                {todayAttendance?.check_in_time
                                                    ? formatTime(todayAttendance.check_in_time)
                                                    : "--:--"}
                                            </span>
                                            {!todayAttendance?.check_in_time && (
                                                <small className="text-muted" style={{ fontSize: "0.74rem" }}>
                                                    {timeSettings
                                                        ? `${timeSettings.check_in.start_time}–${timeSettings.check_in.end_time}`
                                                        : "Belum"}
                                                </small>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="col-6">
                                    <div className="attendance-card-out py-2 px-3 h-100">
                                        <div className="d-flex align-items-center justify-content-between gap-1 mb-1">
                                            <div className="d-flex align-items-center gap-2">
                                                <span
                                                    className="stat-icon-chip chip-warning"
                                                    style={{ width: "26px", height: "26px", fontSize: "0.85rem", borderRadius: "7px" }}
                                                    aria-hidden="true"
                                                >
                                                    <i className="bi bi-box-arrow-right"></i>
                                                </span>
                                                <small className="text-secondary fw-semibold">Pulang</small>
                                            </div>
                                            {todayAttendance?.check_out_time && (
                                                <span
                                                    className={`badge bg-${!todayAttendance.checkout_offsite_reason && !todayAttendance.check_out_photo ? "primary" : "warning"}`}
                                                    style={{ fontSize: "0.66rem", padding: "0.22em 0.55em" }}
                                                >
                                                    {!todayAttendance.checkout_offsite_reason && !todayAttendance.check_out_photo
                                                        ? "ONSITE"
                                                        : "OFFSITE"}
                                                </span>
                                            )}
                                        </div>
                                        <div className="d-flex flex-wrap align-items-baseline justify-content-between gap-1">
                                            <span className="fw-bold fs-5">
                                                {todayAttendance?.check_out_time
                                                    ? formatTime(todayAttendance.check_out_time)
                                                    : "--:--"}
                                            </span>
                                            {!todayAttendance?.check_out_time && (
                                                <small className="text-muted" style={{ fontSize: "0.74rem" }}>
                                                    {timeSettings
                                                        ? `Mulai ${timeSettings.check_out.start_time}`
                                                        : "Belum"}
                                                </small>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Stable Zero-Shift Live GPS & Work Type Detection Strip (only on workdays) */}
                            {(!workdayChecked || isWorkday) && (
                                <div className="attendance-status-strip">
                                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                        <div className="d-flex align-items-center gap-2 min-w-0 flex-wrap">
                                            {location ? (
                                                <span className="badge bg-success bg-opacity-10 text-success flex-shrink-0">
                                                    <i className="bi bi-geo-alt-fill me-1" aria-hidden="true"></i>
                                                    GPS Valid
                                                </span>
                                            ) : (
                                                <span className="badge bg-danger bg-opacity-10 text-danger flex-shrink-0">
                                                    <i className="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>
                                                    GPS Off
                                                </span>
                                            )}

                                            {isDetectingWorkType ? (
                                                <span className="badge bg-primary bg-opacity-10 text-primary">
                                                    <span className="spinner-border spinner-border-sm me-1" style={{ width: "0.7rem", height: "0.7rem" }} role="status"></span>
                                                    Memindai lokasi...
                                                </span>
                                            ) : workTypeDetection && location ? (
                                                <span
                                                    className={`badge bg-${workTypeDetection.isOnsite ? "primary" : "warning"}`}
                                                >
                                                    <i
                                                        className={`bi bi-${workTypeDetection.isOnsite ? "building" : "house-door"} me-1`}
                                                        aria-hidden="true"
                                                    ></i>
                                                    {workTypeDetection.workType?.toUpperCase()}
                                                </span>
                                            ) : (
                                                <span className="badge bg-secondary bg-opacity-10 text-secondary">
                                                    Menunggu GPS
                                                </span>
                                            )}
                                        </div>

                                        <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-primary"
                                                onClick={getCurrentLocation}
                                                disabled={isProcessing}
                                                title="Perbarui lokasi GPS"
                                            >
                                                <i className="bi bi-arrow-clockwise" aria-hidden="true"></i>
                                                <span className="d-none d-sm-inline">GPS</span>
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-secondary"
                                                onClick={() => {
                                                    setHasShownWorkTypeToast(false);
                                                    detectWorkType();
                                                }}
                                                disabled={
                                                    !location ||
                                                    isDetectingWorkType ||
                                                    Boolean(todayAttendance?.check_out_time)
                                                }
                                                title="Deteksi ulang ONSITE/OFFSITE"
                                            >
                                                <i className="bi bi-broadcast" aria-hidden="true"></i>
                                                <span className="d-none d-sm-inline">Scan</span>
                                            </button>
                                        </div>
                                    </div>

                                    <div
                                        className={`attendance-status-subline ${
                                            !location ? "text-danger" : "text-muted"
                                        }`}
                                        title={
                                            !location
                                                ? locationError ||
                                                  "Aktifkan izin lokasi browser lalu klik tombol GPS."
                                                : isDetectingWorkType
                                                  ? "Memverifikasi area kantor & jaringan WiFi..."
                                                  : workTypeDetection?.office?.name
                                                    ? `Area Kantor: ${workTypeDetection.office.name}`
                                                    : workTypeDetection?.reason ||
                                                      "Lokasi GPS aktif dan siap digunakan"
                                        }
                                    >
                                        {!location
                                            ? locationError ||
                                              "Aktifkan izin lokasi browser lalu klik tombol GPS."
                                            : isDetectingWorkType
                                              ? "Memverifikasi area kantor & jaringan WiFi..."
                                              : workTypeDetection?.office?.name
                                                ? `Area Kantor: ${workTypeDetection.office.name}`
                                                : workTypeDetection?.reason ||
                                                  "Lokasi GPS aktif dan siap digunakan"}
                                    </div>
                                </div>
                            )}

                            {/* Submitted Check-in / Check-out Details (if any) */}
                            {todayAttendance?.check_in_time &&
                                (todayAttendance.offsite_reason ||
                                    todayAttendance.check_in_photo ||
                                    (todayAttendance.check_out_time &&
                                        (todayAttendance.checkout_offsite_reason ||
                                            todayAttendance.check_out_photo))) && (
                                    <div className="d-flex flex-column gap-2">
                                        {todayAttendance.offsite_reason && (
                                            <div className="alert alert-warning mb-0 py-2 px-3">
                                                <small className="fw-bold d-block mb-1">
                                                    <i className="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>
                                                    Keterangan Check-in OFFSITE:
                                                </small>
                                                <p className="mb-0 small" style={{ whiteSpace: "pre-wrap" }}>
                                                    {todayAttendance.offsite_reason}
                                                </p>
                                            </div>
                                        )}
                                        {todayAttendance.check_in_photo && (
                                            <div className="text-center">
                                                <img
                                                    src={getImageUrl(todayAttendance.check_in_photo)}
                                                    alt="Foto Check-in"
                                                    className="img-fluid rounded border"
                                                    style={{ maxHeight: "180px", cursor: "pointer" }}
                                                    onClick={() =>
                                                        window.open(
                                                            getImageUrl(todayAttendance.check_in_photo),
                                                            "_blank",
                                                        )
                                                    }
                                                    onError={(e) => {
                                                        e.target.style.display = "none";
                                                    }}
                                                />
                                                <div className="text-muted small mt-1">
                                                    <i className="bi bi-camera-fill me-1" aria-hidden="true"></i>
                                                    Foto Check-in {todayAttendance.offsite_reason ? "OFFSITE" : ""}
                                                </div>
                                            </div>
                                        )}
                                        {todayAttendance.check_out_time &&
                                            todayAttendance.checkout_offsite_reason && (
                                                <div className="alert alert-danger mb-0 py-2 px-3">
                                                    <small className="fw-bold d-block mb-1">
                                                        <i className="bi bi-box-arrow-right me-1" aria-hidden="true"></i>
                                                        Keterangan Check-out OFFSITE:
                                                    </small>
                                                    <p className="mb-0 small" style={{ whiteSpace: "pre-wrap" }}>
                                                        {todayAttendance.checkout_offsite_reason}
                                                    </p>
                                                </div>
                                            )}
                                        {todayAttendance.check_out_time &&
                                            todayAttendance.check_out_photo && (
                                                <div className="text-center">
                                                    <img
                                                        src={getImageUrl(todayAttendance.check_out_photo)}
                                                        alt="Foto Check-out"
                                                        className="img-fluid rounded border"
                                                        style={{ maxHeight: "180px", cursor: "pointer" }}
                                                        onClick={() =>
                                                            window.open(
                                                                getImageUrl(todayAttendance.check_out_photo),
                                                                "_blank",
                                                            )
                                                        }
                                                        onError={(e) => {
                                                            e.target.style.display = "none";
                                                        }}
                                                    />
                                                    <div className="text-muted small mt-1">
                                                        <i className="bi bi-camera-fill me-1" aria-hidden="true"></i>
                                                        Foto Check-out {todayAttendance.checkout_offsite_reason ? "OFFSITE" : ""}
                                                    </div>
                                                </div>
                                            )}
                                    </div>
                                )}

                            {/* OFFSITE Form (only shown on workday when action pending AND detected OFFSITE) */}
                            {workdayChecked &&
                                isWorkday &&
                                (!todayAttendance?.check_in_time ||
                                    !todayAttendance?.check_out_time) &&
                                workTypeDetection &&
                                !workTypeDetection.isOnsite && (
                                    <div className="p-3 rounded border bg-warning bg-opacity-10">
                                        <div className="d-flex align-items-center gap-2 mb-3">
                                            <i
                                                className="bi bi-exclamation-triangle-fill text-warning fs-5"
                                                aria-hidden="true"
                                            ></i>
                                            <div>
                                                <strong className="d-block small">
                                                    {todayAttendance?.check_in_time
                                                        ? "Check-out OFFSITE Terdeteksi"
                                                        : "Check-in OFFSITE Terdeteksi"}
                                                </strong>
                                                <small className="text-muted">
                                                    Wajib mengisi keterangan dan mengunggah foto verifikasi.
                                                </small>
                                            </div>
                                        </div>

                                        <div className="mb-3">
                                            <div className="d-flex justify-content-between align-items-center mb-1">
                                                <label className="form-label fw-semibold mb-0">
                                                    {todayAttendance?.check_in_time
                                                        ? "Keterangan Check-out"
                                                        : "Keterangan / Alasan"}{" "}
                                                    <span className="text-danger">*</span>
                                                </label>
                                                <small className="text-muted">
                                                    {offsiteReason.length}/1000
                                                </small>
                                            </div>
                                            <textarea
                                                className="form-control attendance-offsite-textarea"
                                                value={offsiteReason}
                                                onChange={(e) =>
                                                    setOffsiteReason(e.target.value)
                                                }
                                                placeholder={
                                                    todayAttendance?.check_in_time
                                                        ? "Contoh: Selesai meeting dengan klien di lokasi proyek..."
                                                        : "Alasan/keperluan presensi di luar kantor..."
                                                }
                                                maxLength={1000}
                                            ></textarea>
                                        </div>

                                        <LiveCameraCapture
                                            photoPreview={photoPreview}
                                            location={location}
                                            disabled={isProcessing}
                                            label={
                                                todayAttendance?.check_in_time
                                                    ? "Bukti Foto Check-out OFFSITE"
                                                    : "Bukti Foto Check-in OFFSITE"
                                            }
                                            onCapture={(file, previewUrl) => {
                                                setPhotoFile(file);
                                                setPhotoPreview(previewUrl);
                                            }}
                                            onClear={() => {
                                                setPhotoFile(null);
                                                setPhotoPreview(null);
                                            }}
                                        />
                                    </div>
                                )}

                            {/* Primary Action Zone — Centered Horizontally with Stable Vertical Spacing */}
                            <div className="py-3 d-flex flex-column align-items-center justify-content-center">
                                {!todayAttendance?.check_in_time ? (
                                    <button
                                        type="button"
                                        className={`btn attendance-cta-btn w-100 ${
                                            !isWorkday
                                                ? "btn-secondary"
                                                : workTypeDetection &&
                                                    !workTypeDetection.isOnsite
                                                  ? "btn-warning"
                                                  : "btn-primary"
                                        }`}
                                        style={{ maxWidth: "420px" }}
                                        onClick={handleCheckIn}
                                        disabled={
                                            !isWorkday ||
                                            isProcessing ||
                                            !location ||
                                            !workTypeDetection ||
                                            isDetectingWorkType
                                        }
                                    >
                                        {!isWorkday ? (
                                            <>
                                                <i className="bi bi-slash-circle" aria-hidden="true"></i>
                                                Presensi Tidak Tersedia
                                                {workdayStatus?.isHoliday && " (Hari Libur)"}
                                                {workdayStatus?.isWeekend && " (Akhir Pekan)"}
                                            </>
                                        ) : isProcessing ? (
                                            <>
                                                <span className="spinner-border spinner-border-sm"></span>
                                                Memproses...
                                            </>
                                        ) : isDetectingWorkType ? (
                                            <>
                                                <span className="spinner-border spinner-border-sm"></span>
                                                Mendeteksi Lokasi...
                                            </>
                                        ) : !workTypeDetection ? (
                                            <>
                                                <i className="bi bi-hourglass-split" aria-hidden="true"></i>
                                                Menunggu Deteksi Lokasi...
                                            </>
                                        ) : (
                                            <>
                                                <i className="bi bi-box-arrow-in-right" aria-hidden="true"></i>
                                                {workTypeDetection.isOnsite
                                                    ? "Check-in Sekarang (ONSITE)"
                                                    : "Submit Check-in (OFFSITE)"}
                                            </>
                                        )}
                                    </button>
                                ) : !todayAttendance?.check_out_time ? (
                                    <button
                                        type="button"
                                        className={`btn attendance-cta-btn w-100 ${
                                            !isWorkday
                                                ? "btn-secondary"
                                                : workTypeDetection &&
                                                    !workTypeDetection.isOnsite
                                                  ? "btn-warning"
                                                  : "btn-danger"
                                        }`}
                                        style={{ maxWidth: "420px" }}
                                        onClick={handleCheckOut}
                                        disabled={
                                            !isWorkday ||
                                            isProcessing ||
                                            !location ||
                                            !workTypeDetection ||
                                            isDetectingWorkType
                                        }
                                    >
                                        {!isWorkday ? (
                                            <>
                                                <i className="bi bi-slash-circle" aria-hidden="true"></i>
                                                Presensi Tidak Tersedia
                                                {workdayStatus?.isHoliday && " (Hari Libur)"}
                                                {workdayStatus?.isWeekend && " (Akhir Pekan)"}
                                            </>
                                        ) : isProcessing ? (
                                            <>
                                                <span className="spinner-border spinner-border-sm"></span>
                                                Memproses...
                                            </>
                                        ) : isDetectingWorkType ? (
                                            <>
                                                <span className="spinner-border spinner-border-sm"></span>
                                                Mendeteksi Lokasi...
                                            </>
                                        ) : !workTypeDetection ? (
                                            <>
                                                <i className="bi bi-hourglass-split" aria-hidden="true"></i>
                                                Menunggu Deteksi Lokasi...
                                            </>
                                        ) : (
                                            <>
                                                <i className="bi bi-box-arrow-right" aria-hidden="true"></i>
                                                {workTypeDetection.isOnsite
                                                    ? "Check-out Sekarang (ONSITE)"
                                                    : "Submit Check-out (OFFSITE)"}
                                            </>
                                        )}
                                    </button>
                                ) : (
                                    <div
                                        className="alert alert-success d-flex align-items-center justify-content-center gap-2 mb-0 w-100"
                                        style={{ maxWidth: "460px" }}
                                    >
                                        <i className="bi bi-check-circle-fill fs-5" aria-hidden="true"></i>
                                        <span className="small fw-semibold">
                                            Presensi masuk dan pulang hari ini sudah tercatat lengkap.
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Right Column (Unified Tabbed Card: Jadwal | Lokasi — Balanced Height, Zero Empty Space) */}
                <div className="col-lg-5">
                    <div className="card border-0 shadow-sm">
                        <div className="card-header d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 px-3">
                            <div className="d-flex align-items-center gap-2">
                                <i className="bi bi-info-circle text-primary" aria-hidden="true"></i>
                                <h6 className="mb-0 fw-bold">Info Presensi</h6>
                            </div>
                            <div
                                className="nav nav-pills gap-1"
                                role="tablist"
                                aria-label="Tab informasi presensi"
                            >
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={infoTab === "schedule"}
                                    className={`nav-link py-1 px-3 small fw-semibold ${
                                        infoTab === "schedule" ? "active" : ""
                                    }`}
                                    onClick={() => setInfoTab("schedule")}
                                >
                                    <i className="bi bi-clock-history me-1" aria-hidden="true"></i>
                                    Jadwal
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={infoTab === "location"}
                                    className={`nav-link py-1 px-3 small fw-semibold d-inline-flex align-items-center gap-1 ${
                                        infoTab === "location" ? "active" : ""
                                    }`}
                                    onClick={() => setInfoTab("location")}
                                >
                                    <i className="bi bi-geo-alt me-1" aria-hidden="true"></i>
                                    Lokasi
                                    <span
                                        className={`rounded-circle d-inline-block ms-1 ${
                                            location ? "bg-success" : "bg-danger"
                                        }`}
                                        style={{ width: "7px", height: "7px" }}
                                        aria-label={location ? "GPS aktif" : "GPS nonaktif"}
                                    />
                                </button>
                            </div>
                        </div>

                        <div className="card-body">
                            {infoTab === "schedule" ? (
                                timeSettings ? (
                                    <>
                                        <div className="attendance-schedule-row">
                                            <span className="text-secondary">Window Check-in</span>
                                            <div className="d-flex gap-1 flex-wrap justify-content-end">
                                                <span className="badge bg-success">
                                                    Buka {timeSettings.check_in.start_time}
                                                </span>
                                                <span className="badge bg-danger">
                                                    Tutup {timeSettings.check_in.end_time}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="attendance-schedule-row">
                                            <span className="text-secondary">Jam Kerja &amp; Toleransi</span>
                                            <strong>
                                                {timeSettings.working_hours.start} WIB (+
                                                {timeSettings.check_in.late_tolerance_minutes} mnt)
                                            </strong>
                                        </div>
                                        <div className="attendance-schedule-row">
                                            <span className="text-secondary">Batas Tepat Waktu</span>
                                            <strong className="text-warning">
                                                Sebelum {getLateThreshold()} WIB
                                            </strong>
                                        </div>
                                        <div className="attendance-schedule-row">
                                            <span className="text-secondary">Window Check-out</span>
                                            <div className="d-flex gap-1 flex-wrap justify-content-end">
                                                <span className="badge bg-success">
                                                    Mulai {timeSettings.check_out.start_time}
                                                </span>
                                                <span className="badge bg-warning">
                                                    Normal {timeSettings.check_out.end_time}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="attendance-schedule-row">
                                            <span className="text-secondary">Jam Pulang</span>
                                            <strong>{timeSettings.working_hours.end} WIB</strong>
                                        </div>
                                        <div className="alert alert-info py-2 px-3 mt-3 mb-0 small d-flex align-items-start gap-2">
                                            <i className="bi bi-info-circle-fill mt-1 flex-shrink-0" aria-hidden="true"></i>
                                            <span>
                                                Wajib mengisi <strong>logbook harian</strong> sebelum check-out. Diblokir sebelum{" "}
                                                <strong>{timeSettings.check_out.start_time} WIB</strong>.
                                            </span>
                                        </div>
                                    </>
                                ) : (
                                    <p className="text-muted small mb-0">
                                        Jadwal presensi belum dimuat.
                                    </p>
                                )
                            ) : (
                                <>
                                    <div className="attendance-schedule-row">
                                        <span className="text-secondary">Status GPS</span>
                                        <span className={`badge ${location ? "bg-success" : "bg-danger"}`}>
                                            {location ? "Aktif & Valid" : "Tidak Terdeteksi"}
                                        </span>
                                    </div>
                                    <div className="attendance-schedule-row">
                                        <span className="text-secondary">Koordinat GPS</span>
                                        <strong className={location ? "text-success" : "text-danger"}>
                                            {location
                                                ? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`
                                                : "-"}
                                        </strong>
                                    </div>
                                    <div className="attendance-schedule-row">
                                        <span className="text-secondary">Tipe Terdeteksi</span>
                                        <strong>
                                            {workTypeDetection
                                                ? workTypeDetection.workType?.toUpperCase()
                                                : "-"}
                                        </strong>
                                    </div>
                                    <div className="attendance-schedule-row">
                                        <span className="text-secondary">Kantor</span>
                                        <strong>
                                            {workTypeDetection?.office?.name || "-"}
                                        </strong>
                                    </div>
                                    <div className="attendance-schedule-row">
                                        <span className="text-secondary">Keterangan</span>
                                        <span className="text-end small fw-medium">
                                            {workTypeDetection?.reason || "-"}
                                        </span>
                                    </div>

                                    {workTypeDetection && (
                                        <div
                                            className={`alert ${workTypeDetection.isOnsite ? "alert-success" : "alert-warning"} py-2 px-3 mt-3 mb-0 small`}
                                        >
                                            {workTypeDetection.isOnsite ? (
                                                <>
                                                    <i className="bi bi-building-check me-2" aria-hidden="true"></i>
                                                    <strong>Area Kantor (ONSITE):</strong> Tidak perlu
                                                    upload foto atau keterangan tambahan.
                                                </>
                                            ) : (
                                                <>
                                                    <i className="bi bi-house-door me-2" aria-hidden="true"></i>
                                                    <strong>Luar Kantor (OFFSITE):</strong> Wajib
                                                    mengisi keterangan &amp; ambil foto verifikasi.
                                                </>
                                            )}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Riwayat Presensi — Summary Strip, Quick Presets, Responsive Table & Mobile Cards */}
            <div className="card border-0 shadow-sm">
                <div className="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <div className="d-flex align-items-center gap-2">
                        <h5 className="mb-0 fw-bold fs-6">
                            <i className="bi bi-clock-history text-primary me-2" aria-hidden="true"></i>
                            Riwayat Presensi
                        </h5>
                        <span className="badge bg-primary bg-opacity-10 text-primary">
                            {pagination?.total_records ?? filteredHistory.length} data
                        </span>
                    </div>

                    <div className="d-flex align-items-center gap-2">
                        <div className="d-flex align-items-center gap-1">
                            <span className="small text-muted d-none d-sm-inline">Tampil</span>
                            <select
                                className="form-select form-select-sm dashboard-compact-select"
                                aria-label="Jumlah baris riwayat per halaman"
                                value={historyLimit}
                                onChange={(e) => {
                                    setHistoryLimit(Number(e.target.value));
                                    setPage(1);
                                }}
                                style={{ width: "auto", minWidth: "62px" }}
                            >
                                <option value={10}>10</option>
                                <option value={20}>20</option>
                                <option value={50}>50</option>
                            </select>
                        </div>

                        <button
                            type="button"
                            className={`btn btn-sm btn-compact-mobile d-md-none ${
                                showMobileFilters || hasActiveFilters
                                    ? "btn-primary"
                                    : "btn-outline-secondary"
                            }`}
                            onClick={() => setShowMobileFilters((v) => !v)}
                            aria-expanded={showMobileFilters}
                        >
                            <i className="bi bi-funnel" aria-hidden="true"></i>
                            Filter
                            {activeFilterCount > 0 && (
                                <span className="badge bg-light text-primary ms-1">
                                    {activeFilterCount}
                                </span>
                            )}
                        </button>
                    </div>
                </div>

                {/* Quick Period Presets + Interactive Status Summary Strip + Filter Bar */}
                <div className="card-body py-3 border-bottom d-flex flex-column gap-3">
                    {/* Row A: Quick Date Presets */}
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                        <div className="history-preset-group" role="group" aria-label="Filter cepat periode">
                            {[
                                { id: "all", label: "Semua" },
                                { id: "7d", label: "7 Hari" },
                                { id: "this_month", label: "Bulan Ini" },
                                { id: "last_month", label: "Bulan Lalu" },
                            ].map((preset) => (
                                <button
                                    key={preset.id}
                                    type="button"
                                    className={`history-preset-btn ${
                                        activePreset === preset.id ? "is-active" : ""
                                    }`}
                                    onClick={() => applyDatePreset(preset.id)}
                                >
                                    {preset.label}
                                </button>
                            ))}
                        </div>

                        {hasActiveFilters && (
                            <button
                                type="button"
                                className="btn btn-sm btn-link text-danger p-0 text-decoration-none fw-semibold small"
                                onClick={resetHistoryFilters}
                            >
                                <i className="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i>
                                Reset Filter
                            </button>
                        )}
                    </div>

                    {/* Row B: Interactive Status Summary Pills */}
                    <div className="history-summary-bar" role="group" aria-label="Ringkasan dan filter status presensi">
                        {[
                            { key: "all", label: "Semua", count: historySummary.total, dot: "var(--primary)", spanFull: true },
                            { key: "present", label: "Tepat Waktu", count: historySummary.present, dot: "#28A745" },
                            { key: "late", label: "Terlambat", count: historySummary.late, dot: "#F5A623" },
                            { key: "no_checkout", label: "Tdk Checkout", count: historySummary.no_checkout, dot: "#EA580C" },
                            { key: "absent", label: "Tidak Hadir", count: historySummary.absent, dot: "#E53955" },
                            ...(historySummary.holiday > 0
                                ? [{ key: "holiday", label: "Hari Libur", count: historySummary.holiday, dot: "#6366F1" }]
                                : []),
                        ].map((chip) => {
                            const isActive = filterStatus === chip.key;
                            return (
                                <button
                                    key={chip.key}
                                    type="button"
                                    className={`history-summary-pill ${isActive ? "is-active" : ""} ${
                                        chip.spanFull ? "pill-span-full" : ""
                                    }`}
                                    onClick={() => {
                                        setFilterStatus(
                                            isActive && chip.key !== "all" ? "all" : chip.key,
                                        );
                                        setPage(1);
                                    }}
                                    aria-pressed={isActive}
                                >
                                    <span className="d-inline-flex align-items-center gap-2">
                                        <span
                                            className="pill-dot"
                                            style={{ backgroundColor: chip.dot }}
                                            aria-hidden="true"
                                        />
                                        <span>{chip.label}</span>
                                    </span>
                                    <span className="pill-count">{chip.count}</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Row C: Detailed Filters (Always shown on md+, collapsible on mobile) */}
                    <div className={`${showMobileFilters ? "d-block" : "d-none"} d-md-block`}>
                        <div className="row g-2 align-items-end">
                            <div className="col-6 col-md-3">
                                <label className="form-label small fw-semibold mb-1">
                                    Tipe Kerja
                                </label>
                                <select
                                    className="form-select form-select-sm dashboard-compact-select"
                                    value={filterWorkType}
                                    onChange={(e) => {
                                        setFilterWorkType(e.target.value);
                                        setPage(1);
                                    }}
                                >
                                    <option value="all">Semua Tipe</option>
                                    <option value="onsite">
                                        Onsite ({historySummary.onsite})
                                    </option>
                                    <option value="offsite">
                                        Offsite ({historySummary.offsite})
                                    </option>
                                </select>
                            </div>
                            <div className="col-6 col-md-3">
                                <label className="form-label small fw-semibold mb-1">
                                    Status
                                </label>
                                <select
                                    className="form-select form-select-sm dashboard-compact-select"
                                    value={filterStatus}
                                    onChange={(e) => {
                                        setFilterStatus(e.target.value);
                                        setPage(1);
                                    }}
                                >
                                    <option value="all">Semua Status</option>
                                    <option value="present">Tepat Waktu</option>
                                    <option value="late">Terlambat</option>
                                    <option value="no_checkout">Tidak Checkout</option>
                                    <option value="absent">Tidak Hadir</option>
                                    <option value="holiday">Hari Libur</option>
                                </select>
                            </div>
                            <div className="col-6 col-md-3">
                                <label className="form-label small fw-semibold mb-1">
                                    Dari Tanggal
                                </label>
                                <input
                                    type="date"
                                    className="form-control form-control-sm dashboard-compact-input"
                                    value={filterDateFrom}
                                    onChange={(e) => {
                                        setFilterDateFrom(e.target.value);
                                        setActivePreset("custom");
                                        setPage(1);
                                    }}
                                />
                            </div>
                            <div className="col-6 col-md-3">
                                <label className="form-label small fw-semibold mb-1">
                                    Sampai Tanggal
                                </label>
                                <input
                                    type="date"
                                    className="form-control form-control-sm dashboard-compact-input"
                                    value={filterDateTo}
                                    onChange={(e) => {
                                        setFilterDateTo(e.target.value);
                                        setActivePreset("custom");
                                        setPage(1);
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="card-body p-0">
                    {historyLoading ? (
                        <div className="text-center py-5">
                            <div className="spinner-border text-primary" role="status">
                                <span className="visually-hidden">Loading...</span>
                            </div>
                            <div className="mt-2 text-muted small">
                                Memuat riwayat presensi...
                            </div>
                        </div>
                    ) : filteredHistory.length === 0 ? (
                        <div className="text-center text-muted py-5 px-3">
                            <i className="bi bi-inbox fs-1 d-block mb-2 opacity-50" aria-hidden="true"></i>
                            <p className="mb-2 fw-medium">
                                {hasActiveFilters
                                    ? "Tidak ada riwayat presensi yang sesuai dengan filter."
                                    : "Belum ada riwayat presensi tercatat."}
                            </p>
                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary btn-compact-mobile"
                                    onClick={resetHistoryFilters}
                                >
                                    <i className="bi bi-arrow-counterclockwise" aria-hidden="true"></i>
                                    Tampilkan Semua Data
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Desktop & Tablet Zebra Table (6 Crisp Columns — Clickable Rows) */}
                            <div className="table-responsive d-none d-md-block">
                                <table className="table table-hover mb-0 align-middle">
                                    <thead>
                                        <tr>
                                            <th>Tanggal</th>
                                            <th>Masuk</th>
                                            <th>Pulang</th>
                                            <th>Durasi</th>
                                            <th>Status</th>
                                            <th>Catatan</th>
                                            <th className="text-end">Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredHistory.map((item, index) => {
                                            const st = getStatusBadge(item.status);
                                            const dateParts = formatShortDateParts(item.date);
                                            const duration = calculateDuration(
                                                item.check_in_time,
                                                item.check_out_time,
                                            );
                                            const noCheckout = isRecordNoCheckout(item);
                                            const isCheckOutOnsite =
                                                item.check_out_time &&
                                                !item.checkout_offsite_reason &&
                                                !item.check_out_photo;
                                            const noteSummary = getHistoryNoteSummary(item);
                                            const hasPhoto = Boolean(
                                                item.check_in_photo || item.check_out_photo,
                                            );

                                            return (
                                                <tr
                                                    key={item.id || index}
                                                    className="history-clickable-row"
                                                    onClick={() => {
                                                        setSelectedAttendance(item);
                                                        setShowDetailModal(true);
                                                    }}
                                                >
                                                    <td className="text-nowrap">
                                                        <div className="fw-semibold">
                                                            {dateParts.dateText}
                                                        </div>
                                                        <small className="text-muted">
                                                            {dateParts.dayFull}
                                                        </small>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <div
                                                            className="history-time-val"
                                                            title={item.check_in_time || ""}
                                                        >
                                                            {formatShortTime(item.check_in_time)}
                                                        </div>
                                                        {item.check_in_time && (
                                                            <div className="d-flex align-items-center gap-1 mt-1">
                                                                <span
                                                                    className={`badge history-micro-badge bg-${item.work_type === "onsite" ? "primary" : "warning"}`}
                                                                >
                                                                    {item.work_type === "onsite"
                                                                        ? "ONSITE"
                                                                        : "OFFSITE"}
                                                                </span>
                                                                {item.check_in_photo && (
                                                                    <i
                                                                        className="bi bi-camera-fill text-primary small"
                                                                        title="Ada bukti foto check-in"
                                                                        aria-hidden="true"
                                                                    ></i>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        {item.check_out_time ? (
                                                            <>
                                                                <div
                                                                    className="history-time-val"
                                                                    title={item.check_out_time}
                                                                >
                                                                    {formatShortTime(item.check_out_time)}
                                                                </div>
                                                                <div className="d-flex align-items-center gap-1 mt-1">
                                                                    <span
                                                                        className={`badge history-micro-badge bg-${isCheckOutOnsite ? "primary" : "warning"}`}
                                                                    >
                                                                        {isCheckOutOnsite
                                                                            ? "ONSITE"
                                                                            : "OFFSITE"}
                                                                    </span>
                                                                    {item.check_out_photo && (
                                                                        <i
                                                                            className="bi bi-camera-fill text-primary small"
                                                                            title="Ada bukti foto check-out"
                                                                            aria-hidden="true"
                                                                        ></i>
                                                                    )}
                                                                </div>
                                                            </>
                                                        ) : noCheckout ? (
                                                            <span className="badge bg-warning">
                                                                Tdk Checkout
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted">--:--</span>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        {duration ? (
                                                            <span className="history-duration-chip">
                                                                <i
                                                                    className="bi bi-hourglass-split text-primary"
                                                                    aria-hidden="true"
                                                                ></i>
                                                                {duration}
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted">-</span>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <span className={`badge bg-${st.bg}`}>
                                                            <i
                                                                className={`bi bi-${st.icon} me-1`}
                                                                aria-hidden="true"
                                                            ></i>
                                                            {st.text}
                                                        </span>
                                                    </td>
                                                    <td style={{ maxWidth: "280px" }}>
                                                        {noteSummary.text ? (
                                                            <div
                                                                className={`small text-clamp-2 ${noteSummary.tone}`}
                                                                title={noteSummary.text}
                                                            >
                                                                {hasPhoto && (
                                                                    <i
                                                                        className="bi bi-image text-primary me-1"
                                                                        aria-hidden="true"
                                                                    ></i>
                                                                )}
                                                                {noteSummary.text}
                                                            </div>
                                                        ) : item.check_in_time ? (
                                                            <span className="text-muted small">
                                                                Presensi area kantor
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted small">-</span>
                                                        )}
                                                    </td>
                                                    <td className="text-end text-nowrap">
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-primary"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setSelectedAttendance(item);
                                                                setShowDetailModal(true);
                                                            }}
                                                            aria-label="Lihat Detail Presensi"
                                                        >
                                                            <i className="bi bi-eye" aria-hidden="true"></i>
                                                            Detail
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile Card List (Compact Tap-to-Open Zebra Cards) */}
                            <div className="attendance-mobile-list d-md-none">
                                {filteredHistory.map((item, index) => {
                                    const st = getStatusBadge(item.status);
                                    const dateParts = formatShortDateParts(item.date);
                                    const duration = calculateDuration(
                                        item.check_in_time,
                                        item.check_out_time,
                                    );
                                    const noCheckout = isRecordNoCheckout(item);
                                    const isCheckOutOnsite =
                                        item.check_out_time &&
                                        !item.checkout_offsite_reason &&
                                        !item.check_out_photo;
                                    const noteSummary = getHistoryNoteSummary(item);
                                    const hasPhoto = Boolean(
                                        item.check_in_photo || item.check_out_photo,
                                    );

                                    const openDetail = () => {
                                        setSelectedAttendance(item);
                                        setShowDetailModal(true);
                                    };

                                    return (
                                        <div
                                            key={item.id || index}
                                            className="attendance-mobile-card is-clickable py-2 px-3"
                                            role="button"
                                            tabIndex={0}
                                            onClick={openDetail}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    openDetail();
                                                }
                                            }}
                                        >
                                            {/* Card Top: Date + Status */}
                                            <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                                                <div className="min-w-0">
                                                    <span className="fw-bold small">
                                                        {dateParts.dayShort}, {dateParts.dateText}
                                                    </span>
                                                </div>
                                                <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                    <span className={`badge bg-${st.bg}`}>
                                                        <i
                                                            className={`bi bi-${st.icon} me-1`}
                                                            aria-hidden="true"
                                                        ></i>
                                                        {st.text}
                                                    </span>
                                                    <i
                                                        className="bi bi-chevron-right text-muted small"
                                                        aria-hidden="true"
                                                    ></i>
                                                </div>
                                            </div>

                                            {/* Card Middle: Masuk | Pulang | Durasi */}
                                            <div className="row g-2 align-items-center small">
                                                <div className="col-4">
                                                    <span className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                                                        Masuk
                                                    </span>
                                                    <div className="d-flex align-items-center gap-1 flex-wrap">
                                                        <span className="history-time-val">
                                                            {formatShortTime(item.check_in_time)}
                                                        </span>
                                                        {item.check_in_time && (
                                                            <span
                                                                className={`badge history-micro-badge bg-${item.work_type === "onsite" ? "primary" : "warning"}`}
                                                            >
                                                                {item.work_type === "onsite" ? "ON" : "OFF"}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="col-4">
                                                    <span className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                                                        Pulang
                                                    </span>
                                                    <div className="d-flex align-items-center gap-1 flex-wrap">
                                                        {item.check_out_time ? (
                                                            <>
                                                                <span className="history-time-val">
                                                                    {formatShortTime(item.check_out_time)}
                                                                </span>
                                                                <span
                                                                    className={`badge history-micro-badge bg-${isCheckOutOnsite ? "primary" : "warning"}`}
                                                                >
                                                                    {isCheckOutOnsite ? "ON" : "OFF"}
                                                                </span>
                                                            </>
                                                        ) : noCheckout ? (
                                                            <span className="badge history-micro-badge bg-warning">
                                                                Tdk CO
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted fw-semibold">--:--</span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="col-4 text-end">
                                                    <span className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                                                        Durasi
                                                    </span>
                                                    {duration ? (
                                                        <span className="history-duration-chip">
                                                            {duration}
                                                        </span>
                                                    ) : (
                                                        <span className="text-muted">-</span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Optional Note / Photo Preview */}
                                            {(noteSummary.text || hasPhoto) && (
                                                <div
                                                    className="d-flex align-items-center justify-content-between gap-2 mt-2 pt-1 border-top"
                                                    style={{ fontSize: "0.75rem" }}
                                                >
                                                    <span
                                                        className={`text-break ${noteSummary.tone || "text-secondary"}`}
                                                    >
                                                        {noteSummary.text || "Bukti foto terlampir"}
                                                    </span>
                                                    {hasPhoto && (
                                                        <span className="badge history-micro-badge bg-primary bg-opacity-10 text-primary flex-shrink-0">
                                                            <i className="bi bi-camera-fill me-1" aria-hidden="true"></i>
                                                            Foto
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {/* Footer Info & Pagination */}
                    {!historyLoading && pagination && pagination.total_records > 0 && (
                        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 px-3 py-3 border-top">
                            <div className="text-muted small">
                                Menampilkan{" "}
                                <strong>
                                    {(page - 1) * pagination.limit + 1}–
                                    {Math.min(
                                        page * pagination.limit,
                                        pagination.total_records,
                                    )}
                                </strong>{" "}
                                dari <strong>{pagination.total_records}</strong> data
                            </div>
                            {pagination.total_pages > 1 && (
                                <nav aria-label="Navigasi halaman riwayat presensi">
                                    <ul className="pagination pagination-sm mb-0">
                                        <li
                                            className={`page-item ${
                                                !pagination.has_prev ? "disabled" : ""
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                className="page-link"
                                                onClick={() => setPage(page - 1)}
                                                disabled={!pagination.has_prev}
                                                aria-label="Halaman sebelumnya"
                                            >
                                                <i className="bi bi-chevron-left" aria-hidden="true"></i>
                                            </button>
                                        </li>
                                        {Array.from(
                                            {
                                                length: Math.min(
                                                    pagination.total_pages,
                                                    5,
                                                ),
                                            },
                                            (_, i) => {
                                                let pageNum;
                                                if (pagination.total_pages <= 5) {
                                                    pageNum = i + 1;
                                                } else if (page <= 3) {
                                                    pageNum = i + 1;
                                                } else if (
                                                    page >=
                                                    pagination.total_pages - 2
                                                ) {
                                                    pageNum =
                                                        pagination.total_pages -
                                                        4 +
                                                        i;
                                                } else {
                                                    pageNum = page - 2 + i;
                                                }
                                                return (
                                                    <li
                                                        key={pageNum}
                                                        className={`page-item ${
                                                            page === pageNum
                                                                ? "active"
                                                                : ""
                                                        }`}
                                                    >
                                                        <button
                                                            type="button"
                                                            className="page-link"
                                                            onClick={() =>
                                                                setPage(pageNum)
                                                            }
                                                        >
                                                            {pageNum}
                                                        </button>
                                                    </li>
                                                );
                                            },
                                        )}
                                        <li
                                            className={`page-item ${
                                                !pagination.has_next ? "disabled" : ""
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                className="page-link"
                                                onClick={() => setPage(page + 1)}
                                                disabled={!pagination.has_next}
                                                aria-label="Halaman selanjutnya"
                                            >
                                                <i className="bi bi-chevron-right" aria-hidden="true"></i>
                                            </button>
                                        </li>
                                    </ul>
                                </nav>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Detail Modal */}
            <AttendanceDetailModal
                show={showDetailModal}
                onClose={() => {
                    setShowDetailModal(false);
                    setSelectedAttendance(null);
                }}
                attendance={selectedAttendance}
                showUserInfo={false}
            />
        </div>
    );
};

export default Attendance;
