import { useState, useEffect, useCallback } from "react";
import { Table, Row, Col, Spinner, Form } from "react-bootstrap";
import { NavLink } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import { getStorageUser } from "../../utils/storageHelper";
import MonthlyAttendanceChart from "../../components/dashboard/MonthlyAttendanceChart";
import RecentAttendanceTable from "../../components/dashboard/RecentAttendanceTable";

function validName(text) {
    if (!text) return "Supervisor";
    const words = text.trim().split(" ");
    return words.slice(0, 2).join(" ");
}

const SupervisorDashboard = () => {
    const currentYear = new Date().getFullYear();
    const [selectedYear, setSelectedYear] = useState(currentYear);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [dashboard, setDashboard] = useState({
        division_name: "Divisi",
        stats: {
            team_members: 0,
            present_today: 0,
            pending_approvals: 0,
            active_tasks: 0,
        },
        pending_approvals: [],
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

    const userData = getStorageUser() || { name: "Supervisor" };

    const fetchDashboardData = useCallback(async (yearToLoad) => {
        try {
            setLoading(true);
            setError(null);
            const response = await axiosInstance.get("/supervisor/dashboard", {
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
                pending_approvals: data.pending_approvals || [],
                available_years:
                    data.available_years?.length > 0
                        ? data.available_years
                        : [yearToLoad],
                year: data.year || yearToLoad,
            }));
        } catch (err) {
            console.error("Error fetching dashboard:", err);
            setError("Gagal memuat data dashboard tim.");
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
            <div className="admin-dashboard supervisor-dashboard">
                <div
                    className="d-flex flex-column justify-content-center align-items-center gap-2"
                    style={{ minHeight: "360px" }}
                >
                    <Spinner animation="border" variant="primary" role="status" />
                    <span className="text-secondary small">
                        Memuat ringkasan tim...
                    </span>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="admin-dashboard supervisor-dashboard">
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
        <div className="admin-dashboard supervisor-dashboard">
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
                        Monitoring presensi, izin, dan logbook tim{" "}
                        <strong>{dashboard.division_name}</strong>
                    </p>
                </div>
                <div className="dashboard-header-actions">
                    <Form.Select
                        size="sm"
                        aria-label="Filter tahun dashboard tim"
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
                        to="/supervisor/leaves"
                        className="btn btn-sm btn-primary btn-compact-mobile text-nowrap"
                    >
                        <i
                            className="bi bi-check2-square"
                            aria-hidden="true"
                        ></i>
                        Approval ({stats.pending_approvals || 0})
                    </NavLink>
                </div>
            </div>

            {/* Row 1: 4 Vivid Solid Interactive KPI Cards */}
            <Row className="g-2 g-md-3 mb-3 mb-md-4">
                <Col xs={6} xl={3}>
                    <NavLink
                        to="/supervisor/manage-division"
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
                                    Anggota tim: {stats.team_members || 0} ·
                                    Hadir hari ini: {stats.present_today || 0}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-people-fill"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Kelola Tim</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/supervisor/attendance"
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
                                    Hadir hari ini: {stats.present_today || 0}{" "}
                                    orang
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-calendar-check-fill"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Lihat Presensi Tim</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/supervisor/leaves"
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
                                    Izin menunggu:{" "}
                                    {stats.pending_approvals || 0}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-box-arrow-right"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Tinjau Pengajuan Izin</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>

                <Col xs={6} xl={3}>
                    <NavLink
                        to="/supervisor/logbooks"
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
                                    Logbook pending: {stats.active_tasks || 0}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-person-x-fill"></i>
                            </span>
                        </div>
                        <div className="kpi-card-footer">
                            <span>Tinjau Logbook Tim</span>
                            <span>{dashboard.year}</span>
                        </div>
                    </NavLink>
                </Col>
            </Row>

            {/* Row 2: Full-Width Presensi Perbulan Chart (Tanpa Presensi Pertahun) */}
            <div className="mb-3 mb-md-4">
                <MonthlyAttendanceChart
                    data={dashboard.monthly_attendance}
                    year={dashboard.year}
                    title="Presensi Perbulan Tim"
                    subtitle={`Rekap kehadiran bulanan divisi ${dashboard.division_name}`}
                />
            </div>

            {/* Row 3: Left (Presensi Tepat Waktu Tim) & Right (Presensi Terbaru Tim) */}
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
                                *) Top 5 anggota divisi {dashboard.division_name}{" "}
                                dengan presensi tepat waktu terbanyak tahun{" "}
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
                        viewAllLink="/supervisor/attendance"
                        viewAllLabel="Lihat Semua"
                        pageSize={5}
                    />
                </Col>
            </Row>
        </div>
    );
};

export default SupervisorDashboard;
