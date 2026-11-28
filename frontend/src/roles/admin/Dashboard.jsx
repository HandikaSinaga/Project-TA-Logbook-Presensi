import { useState, useEffect, useCallback } from "react";
import { Table, Row, Col, Spinner, Form } from "react-bootstrap";
import { NavLink } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import { getStorageUser } from "../../utils/storageHelper";
import MonthlyAttendanceChart from "../../components/dashboard/MonthlyAttendanceChart";
import RecentAttendanceTable from "../../components/dashboard/RecentAttendanceTable";

function validName(text) {
    if (!text) return "Admin";
    const words = text.trim().split(" ");
    return words.slice(0, 2).join(" ");
}

const AdminDashboard = () => {
    const currentYear = new Date().getFullYear();
    const [selectedYear, setSelectedYear] = useState(currentYear);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [dashboard, setDashboard] = useState({
        stats: {
            total_users: 0,
            active_users: 0,
            active_user_accounts: 0,
            active_admin_accounts: 0,
            active_supervisor_accounts: 0,
            total_divisions: 0,
            total_locations: 0,
            attendance_today: 0,
            pending_leaves: 0,
            pending_logbooks: 0,
            avg_attendance_rate: 0,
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

    const userData = getStorageUser() || { name: "Admin" };

    const fetchDashboardData = useCallback(async (yearToLoad) => {
        try {
            setLoading(true);
            setError(null);
            const response = await axiosInstance.get("/admin/dashboard", {
                params: { year: yearToLoad },
            });
            const data = response.data?.data || response.data || {};
            setDashboard((prev) => ({
                ...prev,
                ...data,
                stats: { ...prev.stats, ...(data.stats || {}) },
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
                        Memuat ringkasan dashboard...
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

    const { stats, attendance_summary: summary } = dashboard;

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
                        Ringkasan operasional presensi, pengguna, divisi, dan
                        logbook.
                    </p>
                </div>
                <div className="dashboard-header-actions">
                    <Form.Select
                        size="sm"
                        aria-label="Filter tahun dashboard admin"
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
                        to="/admin/reports"
                        className="btn btn-sm btn-primary btn-compact-mobile text-nowrap"
                    >
                        <i
                            className="bi bi-file-earmark-excel"
                            aria-hidden="true"
                        ></i>
                        <span className="d-none d-sm-inline">
                            Ekspor Laporan
                        </span>
                        <span className="d-sm-none">Laporan</span>
                    </NavLink>
                </div>
            </div>

            {/* Row 1: 4 Vivid Solid Interactive KPI Cards */}
            <Row className="g-2 g-md-3 mb-3 mb-md-4">
                <Col xs={6} xl={3}>
                    <NavLink
                        to="/admin/users"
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
                                    Pengguna: {stats.total_users || 0} (
                                    {stats.active_users || 0} aktif)
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-people-fill"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Kelola Pengguna</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/admin/attendance"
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
                                    Presensi hari ini:{" "}
                                    {stats.attendance_today || 0} · Divisi:{" "}
                                    {stats.total_divisions || 0}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-calendar-check-fill"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Lihat Presensi</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/admin/leave"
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
                                    Izin pending: {stats.pending_leaves || 0} ·
                                    Logbook: {stats.pending_logbooks || 0}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-box-arrow-right"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Kelola Pengajuan Izin</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/admin/office-locations"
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
                                    Lokasi kantor: {stats.total_locations || 0}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-person-x-fill"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Kelola Lokasi Kantor</span>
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
                    subtitle="Distribusi kehadiran seluruh karyawan per bulan"
                />
            </div>

            {/* Row 3: Left (Presensi Tepat Waktu) & Right (Presensi Terbaru) */}
            <Row className="g-3 g-md-4">
                <Col lg={5} xl={4}>
                    <div className="cards h-100">
                        <div className="cards-title">
                            <h3 className="h6 fw-bold mb-0">
                                Presensi Tepat Waktu
                            </h3>
                        </div>
                        <div className="cards-body d-flex flex-column justify-content-between">
                            <div className="table-responsive">
                                <Table hover className="mb-0 align-middle">
                                    <thead>
                                        <tr>
                                            <th style={{ width: "44px" }}>No</th>
                                            <th>Nama</th>
                                            <th className="text-end">
                                                Tepat Waktu
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {dashboard.top_on_time.length === 0 ? (
                                            <tr>
                                                <td
                                                    colSpan={3}
                                                    className="text-center text-muted py-3"
                                                >
                                                    Belum ada data tepat waktu.
                                                </td>
                                            </tr>
                                        ) : (
                                            dashboard.top_on_time.map(
                                                (row, i) => (
                                                    <tr
                                                        key={
                                                            row.user_id || i
                                                        }
                                                    >
                                                        <td>{i + 1}</td>
                                                        <td className="fw-medium">
                                                            {row.name}
                                                        </td>
                                                        <td className="text-end fw-bold">
                                                            {row.on_time_count}
                                                        </td>
                                                    </tr>
                                                ),
                                            )
                                        )}
                                    </tbody>
                                </Table>
                            </div>
                            <p className="small text-muted fst-italic mb-0 mt-3">
                                *) Top 5 pengguna di semua divisi dengan
                                presensi tepat waktu terbanyak tahun{" "}
                                {dashboard.year}
                            </p>
                        </div>
                    </div>
                </Col>

                <Col lg={7} xl={8}>
                    <RecentAttendanceTable
                        records={dashboard.recent_attendances}
                        year={dashboard.year}
                        availableYears={dashboard.available_years}
                        onYearChange={setSelectedYear}
                        showEmployeeName={true}
                        viewAllLink="/admin/attendance"
                        viewAllLabel="Lihat Semua"
                        pageSize={5}
                    />
                </Col>
            </Row>
        </div>
    );
};

export default AdminDashboard;
