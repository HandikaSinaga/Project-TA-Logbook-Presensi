import { useState, useEffect } from "react";
import { Tabs, Tab } from "react-bootstrap";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import StatusBadge from "../../components/common/StatusBadge";

// Constants untuk default values dan constraints
const DEFAULT_SETTINGS = {
    check_in_start_time: "06:00",
    check_in_end_time: "08:30",
    check_out_start_time: "16:00",
    check_out_end_time: "20:00",
    working_hours_start: "08:00",
    working_hours_end: "17:00",
    late_tolerance_minutes: "15",
    auto_checkout_enabled: false,
    auto_checkout_time: "17:30",
    max_leave_days_per_month: "3", // Kuota izin bulanan untuk karyawan
    leave_submission_deadline_hours: "24",
    leave_min_notice_days: "3",
    leave_min_reason_chars: "10",
    leave_require_approval: true,
    notification_enabled: true,
    notification_late_checkout: true,
    // Working Days & Holiday Settings
    working_days: [1, 2, 3, 4, 5], // 0=Minggu, 1=Senin, ..., 6=Sabtu
    check_holiday_enabled: true,
    allow_weekend_work: false,
    allow_holiday_work: false,
};

const CONSTRAINTS = {
    MIN_LEAVE_DAYS: 1,
    MAX_LEAVE_DAYS: 31,
    MIN_TOLERANCE: 0,
};

const AdminSettings = () => {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [settings, setSettings] = useState(DEFAULT_SETTINGS);
    const [notifStatus, setNotifStatus] = useState(null);

    useEffect(() => {
        fetchSettings();
    }, []);

    const fetchSettings = async () => {
        try {
            setLoading(true);
            const response = await axiosInstance.get("/admin/settings");
            const data = response.data.data || response.data;

            // Parse working_days if it's a string
            if (data.working_days && typeof data.working_days === "string") {
                try {
                    data.working_days = JSON.parse(data.working_days);
                } catch (e) {
                    console.error("Error parsing working_days:", e);
                    data.working_days = [1, 2, 3, 4, 5]; // Default to weekdays
                }
            }

            // Merge with default settings to ensure all fields exist
            setSettings((prevSettings) => ({
                ...prevSettings,
                ...data,
            }));
            if (response.data?.meta?.notification) {
                setNotifStatus(response.data.meta.notification);
            }
        } catch (error) {
            console.error("Error fetching settings:", error);
            toast.error(
                error.response?.data?.message || "Gagal memuat pengaturan",
            );
        } finally {
            setLoading(false);
        }
    };

    // Helper function untuk update settings secara clean
    const updateSetting = (key, value) => {
        setSettings((prev) => ({
            ...prev,
            [key]: value,
        }));
    };

    // Reusable input field component
    const TimeInput = ({
        label,
        icon,
        iconColor,
        value,
        settingKey,
        helpText,
    }) => (
        <div className="col-md-4">
            <label className="form-label">
                <i className={`bi ${icon} me-2 ${iconColor}`}></i>
                <strong>{label}</strong>
            </label>
            <input
                type="time"
                className="form-control form-control-lg"
                value={value}
                onChange={(e) => updateSetting(settingKey, e.target.value)}
            />
            <small className="text-muted">
                <i className="bi bi-info-circle me-1"></i>
                {helpText}
            </small>
        </div>
    );

    const NumberInput = ({
        label,
        icon,
        iconColor,
        value,
        settingKey,
        helpText,
        min,
        max,
        unit,
        colClass = "col-md-4",
        inputMaxWidth,
    }) => (
        <div className={colClass}>
            <label className="form-label">
                <i className={`bi ${icon} me-2 ${iconColor}`}></i>
                <strong>{label}</strong>
            </label>
            <div
                className="input-group input-group-lg"
                style={inputMaxWidth ? { maxWidth: inputMaxWidth } : undefined}
            >
                <input
                    type="number"
                    className="form-control"
                    style={{ minWidth: "88px" }}
                    value={value}
                    onChange={(e) => updateSetting(settingKey, e.target.value)}
                    min={min}
                    max={max}
                />
                {unit && (
                    <span className="input-group-text text-nowrap">{unit}</span>
                )}
            </div>
            <small className="text-muted">
                <i className="bi bi-info-circle me-1"></i>
                {helpText}
            </small>
        </div>
    );

    const SwitchInput = ({
        label,
        description,
        value,
        settingKey,
        size = "normal",
    }) => (
        <div className="form-check form-switch">
            <input
                className="form-check-input"
                type="checkbox"
                style={
                    size === "large" ? { width: "3rem", height: "1.5rem" } : {}
                }
                checked={value}
                onChange={(e) => updateSetting(settingKey, e.target.checked)}
            />
            <label className="form-check-label ms-2">
                <strong className={size === "large" ? "fs-5" : ""}>
                    {label}
                </strong>
                {description && (
                    <>
                        <br />
                        <small className="text-muted">{description}</small>
                    </>
                )}
            </label>
        </div>
    );

    const handleSave = async () => {
        // Validasi komprehensif
        const validations = [
            {
                condition:
                    parseInt(settings.late_tolerance_minutes) <
                    CONSTRAINTS.MIN_TOLERANCE,
                message: "Toleransi keterlambatan tidak boleh negatif",
            },
            {
                condition:
                    parseInt(settings.max_leave_days_per_month) <
                        CONSTRAINTS.MIN_LEAVE_DAYS ||
                    parseInt(settings.max_leave_days_per_month) >
                        CONSTRAINTS.MAX_LEAVE_DAYS,
                message: `Kuota izin harus antara ${CONSTRAINTS.MIN_LEAVE_DAYS} hingga ${CONSTRAINTS.MAX_LEAVE_DAYS} hari per bulan`,
            },
            {
                condition:
                    settings.working_hours_start >= settings.working_hours_end,
                message: "Jam masuk harus lebih awal dari jam pulang",
            },
            {
                condition:
                    settings.check_in_start_time >= settings.check_in_end_time,
                message:
                    "Waktu mulai check-in harus lebih awal dari waktu akhir check-in",
            },
            {
                condition:
                    settings.check_out_start_time >=
                    settings.check_out_end_time,
                message:
                    "Waktu mulai check-out harus lebih awal dari waktu akhir check-out",
            },
            {
                condition:
                    settings.auto_checkout_enabled &&
                    !settings.auto_checkout_time,
                message:
                    "Waktu auto checkout harus diisi jika fitur diaktifkan",
            },
        ];

        // Cek semua validasi
        for (const validation of validations) {
            if (validation.condition) {
                toast.error(validation.message);
                return;
            }
        }

        try {
            setSaving(true);
            const response = await axiosInstance.put(
                "/admin/settings",
                settings,
            );
            if (response.data?.warning) {
                toast(response.data.warning, { duration: 6000 });
            } else {
                toast.success(
                    response.data.message || "Pengaturan berhasil disimpan",
                );
            }
            if (response.data?.meta?.notification) {
                setNotifStatus(response.data.meta.notification);
            }
            fetchSettings(); // Refresh data
        } catch (error) {
            console.error("Error saving settings:", error);
            toast.error(
                error.response?.data?.message || "Gagal menyimpan pengaturan",
            );
        } finally {
            setSaving(false);
        }
    };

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

    return (
        <div className="admin-settings p-4">
            {/* Header with Enhanced Styling */}
            <div className="mb-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <div>
                        <h1 className="page-title mb-1">
                            <i className="bi bi-gear-fill me-2 text-primary"></i>
                            Pengaturan Sistem
                        </h1>
                        <p className="text-muted mb-0">
                            <i className="bi bi-info-circle me-1"></i>
                            Kelola konfigurasi sistem dan pengaturan global
                            aplikasi
                        </p>
                    </div>
                    <button
                        className="btn btn-primary px-4"
                        onClick={handleSave}
                        disabled={saving}
                    >
                        {saving ? (
                            <>
                                <span className="spinner-border spinner-border-sm me-2"></span>
                                Menyimpan...
                            </>
                        ) : (
                            <>
                                <i className="bi bi-save me-2"></i>
                                Simpan Perubahan
                            </>
                        )}
                    </button>
                </div>
                <hr className="mt-3" />
            </div>

            {/* Quick Stats Overview */}
            <div className="row g-3 mb-4">
                <div className="col-6 col-md-3">
                    <div className="stat-card stat-highlight-blue h-100">
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip" aria-hidden="true">
                                <i className="bi bi-clock-history"></i>
                            </span>
                            <div>
                                <small className="d-block">Jam Kerja</small>
                                <strong className="fs-6">
                                    {settings.working_hours_start} -{" "}
                                    {settings.working_hours_end}
                                </strong>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="col-6 col-md-3">
                    <div className="stat-card stat-highlight-green h-100">
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip" aria-hidden="true">
                                <i className="bi bi-door-open"></i>
                            </span>
                            <div>
                                <small className="d-block">Check-in Window</small>
                                <strong className="fs-6">
                                    {settings.check_in_start_time} -{" "}
                                    {settings.check_in_end_time}
                                </strong>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="col-6 col-md-3">
                    <div className="stat-card stat-highlight-orange h-100">
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip" aria-hidden="true">
                                <i className="bi bi-door-closed"></i>
                            </span>
                            <div>
                                <small className="d-block">Check-out Window</small>
                                <strong className="fs-6">
                                    {settings.check_out_start_time} -{" "}
                                    {settings.check_out_end_time}
                                </strong>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="col-6 col-md-3">
                    <div className="stat-card stat-highlight-rose h-100">
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip" aria-hidden="true">
                                <i className="bi bi-hourglass-split"></i>
                            </span>
                            <div>
                                <small className="d-block">Toleransi</small>
                                <strong className="fs-6">
                                    {settings.late_tolerance_minutes} menit
                                </strong>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Settings Content with Tabs */}
            <Tabs
                defaultActiveKey="time-validation"
                id="settings-tabs"
                className="mb-4"
            >
                {/* Tab 0: Time Validation (NEW - HIGH PRIORITY) */}
                <Tab
                    eventKey="time-validation"
                    title={
                        <span>
                            <i className="bi bi-alarm me-2"></i>Validasi Waktu
                        </span>
                    }
                >
                    <div className="row g-4 mt-2">
                        {/* Check-in Time Window Card */}
                        <div className="col-12">
                            <div className="cards">
                                <div className="cards-title bg-success bg-opacity-10">
                                    <h5 className="mb-0 text-success">
                                        <i className="bi bi-door-open me-2"></i>
                                        Window Check-in
                                    </h5>
                                </div>
                                <div className="cards-body">
                                    <div className="alert alert-success border-success d-flex align-items-start mb-4">
                                        <i className="bi bi-info-circle fs-5 me-3 mt-1"></i>
                                        <div>
                                            <strong className="d-block mb-2">
                                                Apa itu Window Check-in?
                                            </strong>
                                            <p className="mb-3">
                                                Window check-in adalah rentang
                                                waktu dimana karyawan{" "}
                                                <strong>diizinkan</strong>{" "}
                                                melakukan check-in. Di luar
                                                rentang waktu ini, sistem akan{" "}
                                                <strong>memblokir</strong>{" "}
                                                check-in dan menampilkan pesan
                                                error.
                                            </p>
                                            <ul className="mb-0 ps-3">
                                                <li className="mb-3">
                                                    Sebelum{" "}
                                                    <strong>
                                                        {
                                                            settings.check_in_start_time
                                                        }
                                                    </strong>
                                                    : Check-in{" "}
                                                    <span className="badge bg-danger">
                                                        DITOLAK
                                                    </span>{" "}
                                                    - "Check-in belum dibuka"
                                                </li>
                                                <li className="mb-3">
                                                    Antara{" "}
                                                    <strong>
                                                        {
                                                            settings.check_in_start_time
                                                        }{" "}
                                                        -{" "}
                                                        {
                                                            settings.check_in_end_time
                                                        }
                                                    </strong>
                                                    : Check-in{" "}
                                                    <span className="badge bg-success">
                                                        DIIZINKAN
                                                    </span>{" "}
                                                    (bisa on-time atau late)
                                                </li>
                                                <li className="mb-2">
                                                    Setelah{" "}
                                                    <strong>
                                                        {
                                                            settings.check_in_end_time
                                                        }
                                                    </strong>
                                                    : Check-in{" "}
                                                    <span className="badge bg-danger">
                                                        DITOLAK
                                                    </span>{" "}
                                                    - "Hubungi admin/supervisor"
                                                </li>
                                            </ul>
                                        </div>
                                    </div>
                                    <div className="row g-4">
                                        <TimeInput
                                            label="Waktu Buka Check-in"
                                            icon="bi-door-open"
                                            iconColor="text-success"
                                            value={settings.check_in_start_time}
                                            settingKey="check_in_start_time"
                                            helpText="Karyawan bisa mulai check-in dari jam ini (contoh: 06:00 untuk early bird)"
                                        />
                                        <TimeInput
                                            label="Waktu Tutup Check-in"
                                            icon="bi-door-closed"
                                            iconColor="text-danger"
                                            value={settings.check_in_end_time}
                                            settingKey="check_in_end_time"
                                            helpText="Batas terakhir check-in, setelah ini akan ditolak (contoh: 08:30)"
                                        />
                                        <div className="col-md-4">
                                            <div className="card bg-light h-100">
                                                <div className="card-body">
                                                    <div className="mb-2">
                                                        <i className="bi bi-lightbulb text-warning me-2"></i>
                                                        <strong>
                                                            Rekomendasi
                                                        </strong>
                                                    </div>
                                                    <small className="text-muted">
                                                        • Buka check-in 1-2 jam
                                                        sebelum jam kerja
                                                        <br />
                                                        • Tutup check-in 30
                                                        menit setelah jam kerja
                                                        + toleransi
                                                        <br />• Contoh: Jam
                                                        kerja 08:00, toleransi
                                                        15 menit → tutup 08:30
                                                    </small>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Check-out Time Window Card */}
                        <div className="col-12">
                            <div className="cards">
                                <div className="cards-title bg-warning bg-opacity-10">
                                    <h5 className="mb-0 text-warning">
                                        <i className="bi bi-door-closed me-2"></i>
                                        Window Check-out
                                    </h5>
                                </div>
                                <div className="cards-body">
                                    <div className="alert alert-warning border-warning d-flex align-items-start mb-4">
                                        <i className="bi bi-exclamation-triangle fs-5 me-3 mt-1"></i>
                                        <div>
                                            <strong className="d-block mb-2">
                                                Apa itu Window Check-out?
                                            </strong>
                                            <p className="mb-3">
                                                Window check-out adalah rentang
                                                waktu dimana karyawan{" "}
                                                <strong>diizinkan</strong>{" "}
                                                melakukan check-out. Berbeda
                                                dengan check-in, check-out
                                                memiliki validasi lebih ketat:
                                            </p>
                                            <ul className="mb-0 ps-3">
                                                <li className="mb-3">
                                                    Sebelum{" "}
                                                    <strong>
                                                        {
                                                            settings.check_out_start_time
                                                        }
                                                    </strong>
                                                    : Check-out{" "}
                                                    <span className="badge bg-danger">
                                                        DIBLOKIR
                                                    </span>{" "}
                                                    - "Belum waktunya, bisa
                                                    dalam X menit lagi"
                                                </li>
                                                <li className="mb-3">
                                                    Antara{" "}
                                                    <strong>
                                                        {
                                                            settings.check_out_start_time
                                                        }{" "}
                                                        -{" "}
                                                        {
                                                            settings.check_out_end_time
                                                        }
                                                    </strong>
                                                    : Check-out{" "}
                                                    <span className="badge bg-success">
                                                        DIIZINKAN
                                                    </span>{" "}
                                                    (bisa on-time atau early
                                                    dengan warning)
                                                </li>
                                                <li className="mb-2">
                                                    Setelah{" "}
                                                    <strong>
                                                        {
                                                            settings.check_out_end_time
                                                        }
                                                    </strong>
                                                    : Check-out{" "}
                                                    <span className="badge bg-warning text-dark">
                                                        DIIZINKAN
                                                    </span>{" "}
                                                    tapi dengan warning
                                                    "overtime"
                                                </li>
                                            </ul>
                                        </div>
                                    </div>
                                    <div className="row g-4">
                                        <TimeInput
                                            label="Waktu Buka Check-out"
                                            icon="bi-clock"
                                            iconColor="text-warning"
                                            value={
                                                settings.check_out_start_time
                                            }
                                            settingKey="check_out_start_time"
                                            helpText="Karyawan bisa mulai check-out dari jam ini (contoh: 16:00)"
                                        />
                                        <TimeInput
                                            label="Waktu Tutup Check-out"
                                            icon="bi-clock-history"
                                            iconColor="text-danger"
                                            value={settings.check_out_end_time}
                                            settingKey="check_out_end_time"
                                            helpText="Batas normal check-out, setelah ini dianggap overtime (contoh: 20:00)"
                                        />
                                        <div className="col-md-4">
                                            <div className="card bg-light h-100">
                                                <div className="card-body">
                                                    <div className="mb-2">
                                                        <i className="bi bi-lightbulb text-warning me-2"></i>
                                                        <strong>
                                                            Rekomendasi
                                                        </strong>
                                                    </div>
                                                    <small className="text-muted">
                                                        • Buka check-out 1 jam
                                                        sebelum jam pulang
                                                        <br />
                                                        • Tutup check-out 3-4
                                                        jam setelah jam pulang
                                                        <br />• Contoh: Jam
                                                        pulang 17:00 → buka
                                                        16:00, tutup 20:00
                                                    </small>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Visual Timeline */}
                                    <div className="card bg-primary bg-opacity-10 border-primary mt-4">
                                        <div className="card-body">
                                            <h6 className="mb-3">
                                                <i className="bi bi-diagram-3 me-2"></i>
                                                Timeline Visualisasi
                                            </h6>
                                            <div className="d-flex align-items-center gap-2 flex-wrap">
                                                <div className="badge bg-danger p-2">
                                                    &lt;{" "}
                                                    {
                                                        settings.check_out_start_time
                                                    }{" "}
                                                    : BLOCKED
                                                </div>
                                                <i className="bi bi-arrow-right"></i>
                                                <div className="badge bg-success p-2">
                                                    {
                                                        settings.check_out_start_time
                                                    }{" "}
                                                    -{" "}
                                                    {
                                                        settings.check_out_end_time
                                                    }{" "}
                                                    : ALLOWED
                                                </div>
                                                <i className="bi bi-arrow-right"></i>
                                                <div className="badge bg-warning text-dark p-2">
                                                    &gt;{" "}
                                                    {
                                                        settings.check_out_end_time
                                                    }{" "}
                                                    : OVERTIME
                                                </div>
                                            </div>
                                            <small className="text-muted mt-2 d-block">
                                                <i className="bi bi-info-circle me-1"></i>
                                                User akan melihat countdown
                                                timer dan pesan yang jelas untuk
                                                setiap status
                                            </small>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Real-world Example */}
                        <div className="col-12">
                            <div className="card border-info">
                                <div className="card-header bg-info bg-opacity-10">
                                    <h6 className="mb-0">
                                        <i className="bi bi-book me-2"></i>
                                        Contoh Skenario (Setting Saat Ini)
                                    </h6>
                                </div>
                                <div className="card-body">
                                    <div className="row g-3">
                                        <div className="col-md-6">
                                            <div className="card h-100">
                                                <div className="card-body">
                                                    <h6 className="text-success mb-3">
                                                        <i className="bi bi-check-circle me-2"></i>
                                                        Scenario 1: Normal Day
                                                    </h6>
                                                    <ul className="small mb-0 ps-3">
                                                        <li className="mb-2">
                                                            <strong>
                                                                07:30
                                                            </strong>{" "}
                                                            - User check-in{" "}
                                                            <span className="badge bg-success">
                                                                ✓
                                                            </span>{" "}
                                                            "Tepat waktu"
                                                        </li>
                                                        <li className="mb-2">
                                                            <strong>
                                                                15:00
                                                            </strong>{" "}
                                                            - User isi logbook{" "}
                                                            <span className="badge bg-success">
                                                                ✓
                                                            </span>
                                                        </li>
                                                        <li className="mb-2">
                                                            <strong>
                                                                17:00
                                                            </strong>{" "}
                                                            - User check-out{" "}
                                                            <span className="badge bg-success">
                                                                ✓
                                                            </span>{" "}
                                                            "Selesai jam kerja"
                                                        </li>
                                                    </ul>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="col-md-6">
                                            <div className="card h-100">
                                                <div className="card-body">
                                                    <h6 className="text-danger mb-3">
                                                        <i className="bi bi-x-circle me-2"></i>
                                                        Scenario 2: Too Early
                                                        Check-out
                                                    </h6>
                                                    <ul className="small mb-0 ps-3">
                                                        <li className="mb-2">
                                                            <strong>
                                                                07:45
                                                            </strong>{" "}
                                                            - User check-in{" "}
                                                            <span className="badge bg-success">
                                                                ✓
                                                            </span>
                                                        </li>
                                                        <li className="mb-2">
                                                            <strong>
                                                                14:00
                                                            </strong>{" "}
                                                            - User isi logbook{" "}
                                                            <span className="badge bg-success">
                                                                ✓
                                                            </span>
                                                        </li>
                                                        <li className="mb-2">
                                                            <strong>
                                                                14:30
                                                            </strong>{" "}
                                                            - User coba
                                                            check-out{" "}
                                                            <span className="badge bg-danger">
                                                                ✗
                                                            </span>{" "}
                                                            "Belum waktunya,
                                                            bisa dalam 90 menit
                                                            lagi"
                                                        </li>
                                                    </ul>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </Tab>

                {/* Tab 1: Working Hours */}
                <Tab
                    eventKey="working-hours"
                    title={
                        <span>
                            <i className="bi bi-clock me-2"></i>Jam Kerja
                        </span>
                    }
                >
                    <div className="row g-4 mt-2">
                        {/* Working Hours Card */}
                        <div className="col-12">
                            <div className="cards">
                                <div className="cards-title">
                                    <h5 className="mb-0">
                                        <i className="bi bi-clock-history me-2"></i>
                                        Pengaturan Jam Kerja
                                    </h5>
                                </div>
                                <div className="cards-body">
                                    <div className="row g-4">
                                        <TimeInput
                                            label="Jam Masuk"
                                            icon="bi-sunrise"
                                            iconColor="text-primary"
                                            value={settings.working_hours_start}
                                            settingKey="working_hours_start"
                                            helpText="Jam mulai kerja karyawan"
                                        />
                                        <TimeInput
                                            label="Jam Pulang"
                                            icon="bi-sunset"
                                            iconColor="text-primary"
                                            value={settings.working_hours_end}
                                            settingKey="working_hours_end"
                                            helpText="Jam selesai kerja karyawan"
                                        />
                                        <NumberInput
                                            label="Toleransi Keterlambatan"
                                            icon="bi-hourglass-split"
                                            iconColor="text-primary"
                                            value={
                                                settings.late_tolerance_minutes
                                            }
                                            settingKey="late_tolerance_minutes"
                                            helpText="Batas toleransi keterlambatan"
                                            min={CONSTRAINTS.MIN_TOLERANCE}
                                            unit="menit"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </Tab>

                {/* Tab 2: Auto Checkout */}
                <Tab
                    eventKey="auto-checkout"
                    title={
                        <span>
                            <i className="bi bi-clock-history me-2"></i>Auto
                            Checkout
                        </span>
                    }
                >
                    <div className="mt-3">
                        <div className="cards">
                            <div className="cards-title">
                                <h5 className="mb-0">
                                    <i className="bi bi-clock-history me-2"></i>
                                    Auto Checkout System
                                </h5>
                            </div>
                            <div className="cards-body">
                                {/* Force Checkout Info */}
                                <div className="alert alert-info border border-primary d-flex align-items-start mb-4">
                                    <i className="bi bi-info-circle fs-4 text-primary me-3 mt-1"></i>
                                    <div>
                                        <h6 className="alert-heading mb-2">
                                            <strong>
                                                Force Checkout Otomatis
                                            </strong>
                                        </h6>
                                        <p className="mb-0">
                                            Sistem akan otomatis melakukan
                                            checkout untuk semua user yang lupa
                                            checkout pada pukul{" "}
                                            <span className="badge bg-dark">
                                                23:59:59
                                            </span>{" "}
                                            setiap hari. Fitur ini memastikan
                                            tidak ada data presensi yang terbuka
                                            hingga hari berikutnya.
                                        </p>
                                    </div>
                                </div>

                                {/* Auto Checkout Toggle */}
                                <div className="card bg-light border-0 mb-4">
                                    <div className="card-body">
                                        <SwitchInput
                                            label="Aktifkan Auto Checkout Terjadwal"
                                            description="Checkout otomatis user pada waktu yang telah ditentukan (sebelum force checkout)"
                                            value={
                                                settings.auto_checkout_enabled
                                            }
                                            settingKey="auto_checkout_enabled"
                                            size="large"
                                        />
                                    </div>
                                </div>

                                {/* Auto Checkout Time Configuration */}
                                {settings.auto_checkout_enabled && (
                                    <div className="card border-primary">
                                        <div className="card-body">
                                            <div className="row">
                                                <div className="col-md-6">
                                                    <TimeInput
                                                        label="Waktu Auto Checkout"
                                                        icon="bi-alarm"
                                                        iconColor="text-dark"
                                                        value={
                                                            settings.auto_checkout_time
                                                        }
                                                        settingKey="auto_checkout_time"
                                                        helpText="Sistem akan otomatis checkout user yang belum checkout pada waktu ini"
                                                    />
                                                </div>
                                                <div className="col-md-6">
                                                    <div className="alert alert-warning mb-0 h-100 d-flex align-items-center">
                                                        <i className="bi bi-exclamation-triangle-fill me-2"></i>
                                                        <small>
                                                            Pastikan waktu auto
                                                            checkout{" "}
                                                            <strong>
                                                                sebelum 23:59:59
                                                            </strong>{" "}
                                                            (waktu force
                                                            checkout)
                                                        </small>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </Tab>

                {/* Tab 3: Working Days & Holiday */}
                <Tab
                    eventKey="working-days"
                    title={
                        <span>
                            <i className="bi bi-calendar-week me-2"></i>Hari
                            Kerja & Libur
                        </span>
                    }
                >
                    <div className="row g-4 mt-2">
                        {/* Working Days Configuration */}
                        <div className="col-12">
                            <div className="cards">
                                <div className="cards-title">
                                    <h5 className="mb-0">
                                        <i className="bi bi-calendar-week me-2"></i>
                                        Konfigurasi Hari Kerja
                                    </h5>
                                </div>
                                <div className="cards-body">
                                    <div className="alert alert-info border-primary mb-4">
                                        <i className="bi bi-info-circle me-2"></i>
                                        <strong>Info:</strong> Pilih hari-hari
                                        kerja yang berlaku di perusahaan. User
                                        hanya dapat check-in pada hari kerja
                                        yang dipilih (kecuali jika allow weekend
                                        work diaktifkan).
                                    </div>

                                    <div className="row">
                                        <div className="col-12">
                                            <label className="form-label">
                                                <i className="bi bi-calendar-check me-2 text-primary"></i>
                                                <strong>
                                                    Pilih Hari Kerja
                                                </strong>
                                            </label>
                                            <div className="d-flex flex-wrap gap-3 mt-3">
                                                {[
                                                    {
                                                        value: 0,
                                                        label: "Minggu",
                                                        color: "danger",
                                                    },
                                                    {
                                                        value: 1,
                                                        label: "Senin",
                                                        color: "primary",
                                                    },
                                                    {
                                                        value: 2,
                                                        label: "Selasa",
                                                        color: "primary",
                                                    },
                                                    {
                                                        value: 3,
                                                        label: "Rabu",
                                                        color: "primary",
                                                    },
                                                    {
                                                        value: 4,
                                                        label: "Kamis",
                                                        color: "primary",
                                                    },
                                                    {
                                                        value: 5,
                                                        label: "Jumat",
                                                        color: "primary",
                                                    },
                                                    {
                                                        value: 6,
                                                        label: "Sabtu",
                                                        color: "warning",
                                                    },
                                                ].map((day) => {
                                                    const isChecked = (
                                                        settings.working_days ||
                                                        []
                                                    ).includes(day.value);
                                                    return (
                                                        <div
                                                            key={day.value}
                                                            className={`form-check form-check-lg border rounded-3 p-3 ${
                                                                isChecked
                                                                    ? `bg-${day.color} bg-opacity-10 border-${day.color}`
                                                                    : ""
                                                            }`}
                                                            style={{
                                                                minWidth:
                                                                    "120px",
                                                            }}
                                                        >
                                                            <input
                                                                className="form-check-input"
                                                                type="checkbox"
                                                                id={`day-${day.value}`}
                                                                checked={
                                                                    isChecked
                                                                }
                                                                onChange={(
                                                                    e,
                                                                ) => {
                                                                    const workingDays =
                                                                        [
                                                                            ...(settings.working_days ||
                                                                                []),
                                                                        ];
                                                                    if (
                                                                        e.target
                                                                            .checked
                                                                    ) {
                                                                        if (
                                                                            !workingDays.includes(
                                                                                day.value,
                                                                            )
                                                                        ) {
                                                                            workingDays.push(
                                                                                day.value,
                                                                            );
                                                                        }
                                                                    } else {
                                                                        const index =
                                                                            workingDays.indexOf(
                                                                                day.value,
                                                                            );
                                                                        if (
                                                                            index >
                                                                            -1
                                                                        ) {
                                                                            workingDays.splice(
                                                                                index,
                                                                                1,
                                                                            );
                                                                        }
                                                                    }
                                                                    // Validasi minimal 1 hari
                                                                    if (
                                                                        workingDays.length ===
                                                                        0
                                                                    ) {
                                                                        toast.error(
                                                                            "Minimal harus ada 1 hari kerja",
                                                                        );
                                                                        return;
                                                                    }
                                                                    workingDays.sort(
                                                                        (
                                                                            a,
                                                                            b,
                                                                        ) =>
                                                                            a -
                                                                            b,
                                                                    );
                                                                    updateSetting(
                                                                        "working_days",
                                                                        workingDays,
                                                                    );
                                                                }}
                                                            />
                                                            <label
                                                                className="form-check-label ms-2"
                                                                htmlFor={`day-${day.value}`}
                                                            >
                                                                <strong
                                                                    className={`text-${day.color}`}
                                                                >
                                                                    {day.label}
                                                                </strong>
                                                            </label>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            <small className="text-muted mt-3 d-block">
                                                <i className="bi bi-lightbulb me-1"></i>
                                                Default: Senin - Jumat (standar
                                                kerja 5 hari)
                                            </small>
                                        </div>
                                    </div>

                                    {/* Working Days Preview */}
                                    <div className="card bg-success bg-opacity-10 border-success mt-4">
                                        <div className="card-body">
                                            <h6 className="mb-2">
                                                <i className="bi bi-eye me-2"></i>
                                                Preview Hari Kerja
                                            </h6>
                                            <div className="d-flex flex-wrap gap-2">
                                                {(settings.working_days || [])
                                                    .sort((a, b) => a - b)
                                                    .map((day) => {
                                                        const dayNames = [
                                                            "Minggu",
                                                            "Senin",
                                                            "Selasa",
                                                            "Rabu",
                                                            "Kamis",
                                                            "Jumat",
                                                            "Sabtu",
                                                        ];
                                                        return (
                                                            <span
                                                                key={day}
                                                                className="badge bg-success p-2"
                                                            >
                                                                {dayNames[day]}
                                                            </span>
                                                        );
                                                    })}
                                            </div>
                                            <small className="text-muted mt-2 d-block">
                                                Total:{" "}
                                                <strong>
                                                    {
                                                        (
                                                            settings.working_days ||
                                                            []
                                                        ).length
                                                    }{" "}
                                                    hari kerja
                                                </strong>{" "}
                                                per minggu
                                            </small>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Holiday Settings */}
                        <div className="col-12">
                            <div className="cards">
                                <div className="cards-title">
                                    <h5 className="mb-0">
                                        <i className="bi bi-calendar-x me-2"></i>
                                        Pengaturan Hari Libur
                                    </h5>
                                </div>
                                <div className="cards-body">
                                    <div className="row g-3">
                                        <div className="col-12">
                                            <div className="card bg-primary bg-opacity-10 border-0">
                                                <div className="card-body">
                                                    <SwitchInput
                                                        label="Aktifkan Validasi Hari Libur"
                                                        description="Sistem akan memblokir check-in pada hari libur nasional yang terdaftar"
                                                        value={
                                                            settings.check_holiday_enabled
                                                        }
                                                        settingKey="check_holiday_enabled"
                                                        size="large"
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        <div className="col-12">
                                            <div className="card bg-warning bg-opacity-10 border-0">
                                                <div className="card-body">
                                                    <SwitchInput
                                                        label="Izinkan Kerja di Akhir Pekan"
                                                        description="Jika diaktifkan, user tetap dapat check-in di hari Sabtu/Minggu meskipun bukan hari kerja"
                                                        value={
                                                            settings.allow_weekend_work
                                                        }
                                                        settingKey="allow_weekend_work"
                                                        size="large"
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        <div className="col-12">
                                            <div className="card bg-info bg-opacity-10 border-0">
                                                <div className="card-body">
                                                    <SwitchInput
                                                        label="Izinkan Kerja di Hari Libur"
                                                        description="Jika diaktifkan, user tetap dapat check-in (sebagai lembur) di Hari Libur yang terdaftar"
                                                        value={
                                                            settings.allow_holiday_work
                                                        }
                                                        settingKey="allow_holiday_work"
                                                        size="large"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Info Card */}
                                    <div className="alert alert-light border mt-4 mb-0">
                                        <h6 className="mb-3">
                                            <i className="bi bi-question-circle me-2"></i>
                                            Cara Kerja Sistem
                                        </h6>
                                        <div className="row g-3">
                                            <div className="col-md-6">
                                                <div className="card h-100">
                                                    <div className="card-body">
                                                        <h6 className="text-success mb-2">
                                                            <i className="bi bi-check-circle me-2"></i>
                                                            Check-in Diizinkan
                                                            Jika:
                                                        </h6>
                                                        <ul className="small mb-0 ps-3">
                                                            <li>
                                                                Hari ini adalah
                                                                hari kerja
                                                            </li>
                                                            <li>
                                                                Bukan hari libur
                                                                nasional (jika
                                                                validasi aktif)
                                                            </li>
                                                            <li>
                                                                ATAU
                                                                allow_weekend_work
                                                                = true (untuk
                                                                non-hari kerja)
                                                            </li>
                                                        </ul>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="col-md-6">
                                                <div className="card h-100">
                                                    <div className="card-body">
                                                        <h6 className="text-danger mb-2">
                                                            <i className="bi bi-x-circle me-2"></i>
                                                            Check-in Diblokir
                                                            Jika:
                                                        </h6>
                                                        <ul className="small mb-0 ps-3">
                                                            <li>
                                                                Hari libur
                                                                nasional
                                                                (status: aktif)
                                                            </li>
                                                            <li>
                                                                Bukan hari kerja
                                                                DAN
                                                                allow_weekend_work
                                                                = false
                                                            </li>
                                                            <li>
                                                                Di luar jam
                                                                check-in yang
                                                                ditentukan
                                                            </li>
                                                        </ul>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="mt-3 pt-3 border-top">
                                            <small className="text-muted">
                                                <i className="bi bi-gear me-1"></i>
                                                <strong>Catatan:</strong> Daftar
                                                hari libur nasional dapat
                                                dikelola di menu
                                                <strong className="text-primary">
                                                    {" "}
                                                    Admin → Hari Libur
                                                </strong>
                                                . Default mengikuti kalender
                                                nasional Indonesia.
                                            </small>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </Tab>

                {/* Tab 4: Leave & Notifications */}
                <Tab
                    eventKey="leave-notification"
                    title={
                        <span>
                            <i className="bi bi-calendar-event me-2"></i>Izin &
                            Notifikasi
                        </span>
                    }
                >
                    <div className="row g-4 mt-2">
                        {/* Leave Settings Card */}
                        <div className="col-12">
                            <div className="cards">
                                <div className="cards-title">
                                    <h5 className="mb-0">
                                        <i className="bi bi-calendar-x me-2"></i>
                                        Pengaturan Izin
                                    </h5>
                                </div>
                                <div className="cards-body">
                                    <div className="row">
                                        <div className="col-md-6">
                                            <NumberInput
                                                label="Maksimal Izin per Bulan"
                                                icon="bi-calendar-event"
                                                iconColor="text-primary"
                                                value={
                                                    settings.max_leave_days_per_month
                                                }
                                                settingKey="max_leave_days_per_month"
                                                helpText="Kuota izin bulanan untuk setiap karyawan (reset otomatis setiap awal bulan)"
                                                min={CONSTRAINTS.MIN_LEAVE_DAYS}
                                                max={CONSTRAINTS.MAX_LEAVE_DAYS}
                                                unit="hari/bulan"
                                                colClass="col-12"
                                                inputMaxWidth="240px"
                                            />
                                        </div>
                                        <div className="col-md-6">
                                            <div className="alert alert-light border border-secondary mb-0 h-100 d-flex align-items-center">
                                                <i className="bi bi-info-circle text-secondary me-2"></i>
                                                <small>
                                                    <strong>Catatan:</strong>{" "}
                                                    Untuk karyawan magang,
                                                    sistem hanya menyediakan
                                                    izin (tidak ada cuti). Kuota
                                                    dapat disesuaikan dengan
                                                    kebijakan perusahaan.
                                                </small>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Notifications Card */}
                        <div className="col-12">
                            <div className="cards">
                                <div className="cards-title">
                                    <h5 className="mb-0">
                                        <i className="bi bi-bell me-2" aria-hidden="true"></i>
                                        Pengaturan Notifikasi
                                    </h5>
                                </div>
                                <div className="cards-body d-flex flex-column gap-3">
                                    {/* Kanal 1: In-App Notification (Always-On) */}
                                    <div
                                        className="rounded-3 p-3 d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2"
                                        style={{
                                            backgroundColor: "var(--success-soft)",
                                            border: "1px solid var(--success-soft-border)",
                                        }}
                                    >
                                        <div className="d-flex align-items-start gap-2">
                                            <i
                                                className="bi bi-bell-fill mt-1 flex-shrink-0"
                                                style={{ color: "var(--success-soft-text)" }}
                                                aria-hidden="true"
                                            />
                                            <div>
                                                <div
                                                    className="fw-bold small"
                                                    style={{ color: "var(--success-soft-text)" }}
                                                >
                                                    Notifikasi In-App (Ikon Lonceng)
                                                </div>
                                                <div className="small text-secondary">
                                                    Selalu aktif untuk semua role (User, Supervisor, dan Admin) tanpa bergantung pada konfigurasi SMTP.
                                                </div>
                                            </div>
                                        </div>
                                        <StatusBadge
                                            active
                                            activeLabel="Selalu Aktif"
                                            className="align-self-start align-self-sm-center"
                                        />
                                    </div>

                                    {/* Kanal 2: Email (SMTP) Toggle */}
                                    <div className="card bg-primary bg-opacity-10 border-0">
                                        <div className="card-body">
                                            <SwitchInput
                                                label="Aktifkan Notifikasi Email (SMTP)"
                                                description="Kirim email otomatis untuk pengajuan izin, penolakan logbook, digest harian supervisor, dan eskalasi admin."
                                                value={settings.notification_enabled}
                                                settingKey="notification_enabled"
                                                size="large"
                                            />
                                        </div>
                                    </div>

                                    {/* Status Jujur Koneksi SMTP */}
                                    {!settings.notification_enabled ? (
                                        <div className="small text-secondary d-flex align-items-center gap-2 px-1">
                                            <i className="bi bi-info-circle" aria-hidden="true" />
                                            <span>
                                                Notifikasi email sedang nonaktif. Sistem tetap mengirim notifikasi In-App secara normal.
                                            </span>
                                        </div>
                                    ) : notifStatus && !notifStatus.smtp_configured ? (
                                        <div
                                            className="rounded-3 p-3 small d-flex align-items-start gap-2"
                                            style={{
                                                backgroundColor: "var(--warning-soft)",
                                                border: "1px solid var(--warning-soft-border)",
                                                color: "var(--warning-soft-text)",
                                            }}
                                            role="alert"
                                        >
                                            <i
                                                className="bi bi-exclamation-triangle-fill fs-5 flex-shrink-0"
                                                aria-hidden="true"
                                            />
                                            <div>
                                                <div className="fw-bold mb-1">
                                                    SMTP Belum Dikonfigurasi di Server (<code>.env</code>)
                                                </div>
                                                <div className="text-secondary">
                                                    Toggle email aktif, tetapi variabel <code>EMAIL_USER</code> dan <code>EMAIL_PASS</code> belum diisi di <code>backend/.env</code>. Pengiriman email akan dilewati secara aman tanpa error, sementara <strong>Notifikasi In-App tetap berjalan normal</strong>.
                                                </div>
                                            </div>
                                        </div>
                                    ) : notifStatus && !notifStatus.smtp_ready ? (
                                        <div
                                            className="rounded-3 p-3 small d-flex align-items-start gap-2"
                                            style={{
                                                backgroundColor: "var(--danger-soft)",
                                                border: "1px solid var(--danger-soft-border)",
                                                color: "var(--danger-soft-text)",
                                            }}
                                            role="alert"
                                        >
                                            <i
                                                className="bi bi-x-circle-fill fs-5 flex-shrink-0"
                                                aria-hidden="true"
                                            />
                                            <div>
                                                <div className="fw-bold mb-1">
                                                    Koneksi SMTP Gagal
                                                </div>
                                                <div className="text-secondary">
                                                    {notifStatus.smtp_error ||
                                                        "Server gagal terhubung ke SMTP. Periksa EMAIL_HOST, EMAIL_PORT, EMAIL_USER, dan EMAIL_PASS di backend/.env."}
                                                </div>
                                            </div>
                                        </div>
                                    ) : notifStatus?.smtp_ready ? (
                                        <div
                                            className="rounded-3 p-3 small d-flex align-items-start gap-2"
                                            style={{
                                                backgroundColor: "var(--success-soft)",
                                                border: "1px solid var(--success-soft-border)",
                                                color: "var(--success-soft-text)",
                                            }}
                                        >
                                            <i
                                                className="bi bi-check-circle-fill flex-shrink-0 mt-1"
                                                aria-hidden="true"
                                            />
                                            <div>
                                                <strong>SMTP Terhubung &amp; Aktif.</strong>{" "}
                                                {notifStatus?.smtp_user_masked && (
                                                    <span>
                                                        Pengirim: <code>{notifStatus.smtp_user_masked}</code> ({notifStatus.smtp_host}:{notifStatus.smtp_port}).
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    </div>
                </Tab>
            </Tabs>
        </div>
    );
};

export default AdminSettings;
