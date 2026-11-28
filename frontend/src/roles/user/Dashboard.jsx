import { useState, useEffect, useCallback } from "react";
import { Row, Col, Spinner, Form } from "react-bootstrap";
import { NavLink } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import { getStorageUser } from "../../utils/storageHelper";
import MonthlyAttendanceChart from "../../components/dashboard/MonthlyAttendanceChart";
import RecentAttendanceTable from "../../components/dashboard/RecentAttendanceTable";

function validName(text) {
    if (!text) return "User";
    const words = text.trim().split(" ");
    return words.slice(0, 2).join(" ");
}

const formatTime = (t) => (t ? String(t).slice(0, 8) : "--:--:--");

const UserDashboard = () => {
    const currentYear = new Date().getFullYear();
    const [selectedYear, setSelectedYear] = useState(currentYear);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [dashboard, setDashboard] = useState({
        stats: {
            attendance_status: "Belum Presensi",
            logbook_status: "Belum Mengisi",
            leave_pending: 0,
            total_attendance: 0,
            monthly_logbooks: 0,
            attendance_rate: 0,
            division_name: "-",
            division_members: 0,
        },
        today_detail: {
            check_in_time: null,
            check_out_time: null,
            work_type: null,
            status: null,
        },
        year: currentYear,
        available_years: [currentYear],
        attendance_summary: {
            total: 0,
            present: 0,
            late: 0,
            absent: 0,
            no_checkout: 0,
            present_pct: 0,
            late_pct: 0,
            absent_pct: 0,
            no_checkout_pct: 0,
        },
        monthly_attendance: [],
        top_on_time: [],
        recent_attendances: [],
    });

    const userData = getStorageUser() || { name: "User" };

    const fetchDashboardData = useCallback(async (yearToLoad) => {
        try {
            setLoading(true);
            setError(null);
            const response = await axiosInstance.get("/user/dashboard", {
                params: { year: yearToLoad },
            });
            const data = response.data?.data || response.data || {};
            setDashboard((prev) => ({
                ...prev,
                ...data,
                stats: { ...prev.stats, ...(data.stats || {}) },
                today_detail: {
                    ...prev.today_detail,
                    ...(data.today_detail || {}),
                },
                attendance_summary: {
                    ...prev.attendance_summary,
                    ...(data.attendance_summary || {}),
                },
                monthly_attendance: data.monthly_attendance || [],
                top_on_time: data.top_on_time || [],
                recent_attendances: data.recent_attendances || [],
                available_years:
                    data.available_years?.length > 0
                        ? data.available_years
                        : [yearToLoad],
                year: data.year || yearToLoad,
            }));
        } catch (err) {
            console.error("Error fetching dashboard:", err);
            setError("Gagal memuat data dashboard.");
            toast.error(
                err.response?.data?.message || "Gagal memuat dashboard",
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchDashboardData(selectedYear);
    }, [selectedYear, fetchDashboardData]);

    if (loading) {
        return (
            <div className="admin-dashboard">
                <div
                    className="d-flex flex-column justify-content-center align-items-center gap-2"
                    style={{ minHeight: "360px" }}
                >
                    <Spinner animation="border" variant="primary" role="status" />
                    <span className="text-secondary small">
                        Memuat dashboard presensi...
                    </span>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="admin-dashboard">
                <div
                    className="alert alert-danger d-flex flex-wrap align-items-center justify-content-between gap-2"
                    role="alert"
                >
                    <div className="d-flex align-items-center gap-2">
                        <i
                            className="bi bi-exclamation-triangle-fill"
                            aria-hidden="true"
                        ></i>
                        <span>{error}</span>
                    </div>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        onClick={() => fetchDashboardData(selectedYear)}
                    >
                        <i
                            className="bi bi-arrow-clockwise"
                            aria-hidden="true"
                        ></i>
                        Coba Lagi
                    </button>
                </div>
            </div>
        );
    }

    const { stats, today_detail: todayDetail, attendance_summary: summary } =
        dashboard;
    const attendanceDone =
        stats.attendance_status === "Sudah Check In" ||
        stats.attendance_status === "Sudah Check Out" ||
        stats.attendance_status === "Sudah Check-in" ||
        stats.attendance_status === "Sudah Check-out";
    const logbookDone = stats.logbook_status === "Sudah Mengisi";

    return (
        <div className="admin-dashboard">
            {/* Breadcrumb & Header */}
            <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2 gap-md-3 mb-3 mb-md-4">
                <div>
                    <nav aria-label="breadcrumb" className="mb-1">
                        <span className="small text-primary fw-medium">
                            Home <span className="mx-1">&raquo;</span> Dashboard
                        </span>
                    </nav>
                    <h1 className="page-title mb-1">
                        Halo, {validName(userData.name)}
                    </h1>
                    <p className="page-desc mb-0">
                        Ringkasan presensi, logbook harian, dan kehadiran Anda ·{" "}
                        <strong>{stats.division_name}</strong>
                    </p>
                </div>
                <div className="dashboard-header-actions">
                    <Form.Select
                        size="sm"
                        aria-label="Filter tahun dashboard"
                        value={selectedYear}
                        onChange={(e) =>
                            setSelectedYear(Number(e.target.value))
                        }
                        style={{ width: "auto", minWidth: "100px" }}
                    >
                        {dashboard.available_years.map((y) => (
                            <option key={y} value={y}>
                                Tahun {y}
                            </option>
                        ))}
                    </Form.Select>
                    <NavLink
                        to="/user/attendance"
                        className="btn btn-sm btn-primary btn-compact-mobile text-nowrap"
                    >
                        <i
                            className="bi bi-fingerprint"
                            aria-hidden="true"
                        ></i>
                        <span className="d-none d-sm-inline">
                            Presensi Sekarang
                        </span>
                        <span className="d-sm-none">Presensi</span>
                    </NavLink>
                </div>
            </div>

            {/* Pengingat Ringkas Hari Ini (jika belum presensi / logbook) */}
            {(!attendanceDone || !logbookDone) && (
                <div
                    className="dashboard-reminder-strip mb-3 mb-md-4"
                    role="status"
                >
                    <div className="d-flex align-items-center gap-2">
                        <i
                            className="bi bi-info-circle-fill flex-shrink-0"
                            aria-hidden="true"
                        ></i>
                        <span>
                            <strong>Belum selesai hari ini:</strong>{" "}
                            {!attendanceDone && !logbookDone
                                ? "Presensi & Logbook"
                                : !attendanceDone
                                  ? "Presensi harian"
                                  : "Logbook harian"}
                        </span>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                        {!attendanceDone && (
                            <NavLink
                                to="/user/attendance"
                                className="reminder-link"
                            >
                                <i
                                    className="bi bi-fingerprint"
                                    aria-hidden="true"
                                ></i>
                                Presensi
                            </NavLink>
                        )}
                        {!logbookDone && (
                            <NavLink
                                to="/user/logbook"
                                className="reminder-link reminder-link-outline"
                            >
                                <i
                                    className="bi bi-pencil-square"
                                    aria-hidden="true"
                                ></i>
                                Isi Logbook
                            </NavLink>
                        )}
                    </div>
                </div>
            )}

            {/* Row 1: 4 Solid Vivid Interactive KPI Cards */}
            <Row className="g-2 g-md-3 mb-3 mb-md-4">
                <Col xs={6} xl={3}>
                    <NavLink
                        to="/user/attendance"
                        className="kpi-card kpi-blue h-100"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h2 className="kpi-card-value">
                                    {summary.present}/{summary.total}
                                </h2>
                                <p className="kpi-card-label">
                                    Presensi Tepat Waktu {summary.present_pct}%
                                </p>
                                <div className="kpi-card-meta">
                                    Bulan ini: {stats.total_attendance || 0}{" "}
                                    hari ({stats.attendance_rate || 0}%)
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-calendar-check-fill"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>{stats.attendance_status}</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/user/logbook"
                        className="kpi-card kpi-green h-100"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h2 className="kpi-card-value">
                                    {summary.late}/{summary.total}
                                </h2>
                                <p className="kpi-card-label">
                                    Terlambat Masuk {summary.late_pct}%
                                </p>
                                <div className="kpi-card-meta">
                                    Logbook bulan ini:{" "}
                                    {stats.monthly_logbooks || 0} entri
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-clock-history"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Logbook: {stats.logbook_status}</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/user/leave"
                        className="kpi-card kpi-orange h-100"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h2 className="kpi-card-value">
                                    {summary.no_checkout}/{summary.total}
                                </h2>
                                <p className="kpi-card-label">
                                    Tidak Checkout {summary.no_checkout_pct}%
                                </p>
                                <div className="kpi-card-meta">
                                    Izin menunggu: {stats.leave_pending || 0}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-box-arrow-right"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Ajukan / Lihat Izin</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/user/work-calendar"
                        className="kpi-card kpi-rose h-100"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h2 className="kpi-card-value">
                                    {summary.absent}/{summary.total}
                                </h2>
                                <p className="kpi-card-label">
                                    Tidak Absen {summary.absent_pct}%
                                </p>
                                <div className="kpi-card-meta">
                                    Divisi: {stats.division_name}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-person-x-fill"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Lihat Kalender Kerja</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>
            </Row>

            {/* Row 2: Full-Width Presensi Perbulan Stacked Bar Chart (Tanpa Presensi Pertahun) */}
            <div className="mb-3 mb-md-4">
                <MonthlyAttendanceChart
                    data={dashboard.monthly_attendance}
                    year={dashboard.year}
                    title="Presensi Perbulan"
                    subtitle="Distribusi kehadiran Anda per bulan"
                />
            </div>

            {/* Row 3: Left (Aktivitas Hari Ini — Khusus Data User Sendiri) & Right (Presensi Terbaru Pribadi) */}
            <Row className="g-3 g-md-4">
                <Col lg={5} xl={4}>
                    <div className="cards h-100">
                        <div className="cards-title d-flex justify-content-between align-items-center">
                            <h3 className="h6 fw-bold mb-0">
                                Aktivitas Hari Ini
                            </h3>
                            <span
                                className={`badge ${
                                    attendanceDone ? "bg-success" : "bg-danger"
                                }`}
                            >
                                {stats.attendance_status}
                            </span>
                        </div>
                        <div className="cards-body d-flex flex-column justify-content-between gap-3">
                            <div>
                                <Row className="g-2 mb-3">
                                    <Col xs={6}>
                                        <div className="attendance-card-in py-2 px-3 h-100">
                                            <div className="d-flex align-items-center gap-1 mb-1">
                                                <i
                                                    className="bi bi-box-arrow-in-right text-success"
                                                    aria-hidden="true"
                                                ></i>
                                                <small className="fw-semibold text-secondary">
                                                    Masuk
                                                </small>
                                            </div>
                                            <div className="fw-bold fs-6">
                                                {formatTime(
                                                    todayDetail.check_in_time,
                                                )}
                                            </div>
                                        </div>
                                    </Col>
                                    <Col xs={6}>
                                        <div className="attendance-card-out py-2 px-3 h-100">
                                            <div className="d-flex align-items-center gap-1 mb-1">
                                                <i
                                                    className="bi bi-box-arrow-right text-warning"
                                                    aria-hidden="true"
                                                ></i>
                                                <small className="fw-semibold text-secondary">
                                                    Pulang
                                                </small>
                                            </div>
                                            <div className="fw-bold fs-6">
                                                {formatTime(
                                                    todayDetail.check_out_time,
                                                )}
                                            </div>
                                        </div>
                                    </Col>
                                </Row>

                                <div className="d-flex flex-column gap-2">
                                    <div className="info-pill d-flex justify-content-between align-items-center">
                                        <span className="text-secondary">
                                            <i
                                                className="bi bi-journal-text me-2 text-primary"
                                                aria-hidden="true"
                                            ></i>
                                            Logbook Hari Ini
                                        </span>
                                        <span
                                            className={`badge ${
                                                logbookDone
                                                    ? "bg-success"
                                                    : "bg-danger"
                                            }`}
                                        >
                                            {stats.logbook_status}
                                        </span>
                                    </div>
                                    <div className="info-pill d-flex justify-content-between align-items-center">
                                        <span className="text-secondary">
                                            <i
                                                className="bi bi-calendar-check me-2 text-primary"
                                                aria-hidden="true"
                                            ></i>
                                            Kehadiran Bulan Ini
                                        </span>
                                        <strong>
                                            {stats.total_attendance || 0} hari (
                                            {stats.attendance_rate || 0}%)
                                        </strong>
                                    </div>
                                    <div className="info-pill d-flex justify-content-between align-items-center">
                                        <span className="text-secondary">
                                            <i
                                                className="bi bi-calendar-x me-2 text-primary"
                                                aria-hidden="true"
                                            ></i>
                                            Izin Menunggu
                                        </span>
                                        <strong>
                                            {stats.leave_pending || 0} pengajuan
                                        </strong>
                                    </div>
                                </div>
                            </div>

                            {(!attendanceDone || !logbookDone) && (
                                <div className="d-flex gap-2 pt-2 border-top">
                                    {!attendanceDone && (
                                        <NavLink
                                            to="/user/attendance"
                                            className="btn btn-primary btn-sm btn-compact-mobile flex-grow-1"
                                        >
                                            <i
                                                className="bi bi-fingerprint"
                                                aria-hidden="true"
                                            ></i>
                                            Check-in
                                        </NavLink>
                                    )}
                                    {!logbookDone && (
                                        <NavLink
                                            to="/user/logbook"
                                            className="btn btn-outline-primary btn-sm btn-compact-mobile flex-grow-1"
                                        >
                                            <i
                                                className="bi bi-pencil-square"
                                                aria-hidden="true"
                                            ></i>
                                            Isi Logbook
                                        </NavLink>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </Col>

                <Col lg={7} xl={8}>
                    <RecentAttendanceTable
                        records={dashboard.recent_attendances}
                        year={dashboard.year}
                        availableYears={dashboard.available_years}
                        onYearChange={setSelectedYear}
                        showEmployeeName={false}
                        viewAllLink="/user/attendance"
                        viewAllLabel="Riwayat Lengkap"
                        pageSize={5}
                    />
                </Col>
            </Row>
        </div>
    );
};

export default UserDashboard;
