import React, { useState, useMemo } from "react";
import { Form, Table } from "react-bootstrap";
import { NavLink } from "react-router-dom";
import { formatDateDMY, getWeekdayLabel } from "../../utils/dateUtils";

const STATUS_META = {
    present: { label: "Tepat Waktu", cls: "bg-success" },
    late: { label: "Terlambat", cls: "bg-warning" },
    absent: { label: "Tidak Absen", cls: "bg-danger" },
    no_checkout: { label: "Tidak Checkout", cls: "bg-warning" },
};

const formatTime = (timeStr) => {
    if (!timeStr) return "-";
    return String(timeStr).slice(0, 8);
};

const PAGE_SIZE_OPTIONS = [5, 10, 25];

const RecentAttendanceTable = ({
    records = [],
    year,
    availableYears = [],
    onYearChange,
    showEmployeeName = true,
    viewAllLink = "",
    viewAllLabel = "Lihat Semua",
    pageSize: initialPageSize = 5,
    maxRecords = 50,
}) => {
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(initialPageSize);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return records;
        return records.filter((item) => {
            const statusText = (
                STATUS_META[item.status]?.label ||
                item.status ||
                ""
            ).toLowerCase();
            const dmy = formatDateDMY(item.date).toLowerCase();
            return (
                String(item.user_name || "")
                    .toLowerCase()
                    .includes(q) ||
                String(item.date || "")
                    .toLowerCase()
                    .includes(q) ||
                dmy.includes(q) ||
                String(item.work_type || "")
                    .toLowerCase()
                    .includes(q) ||
                statusText.includes(q)
            );
        });
    }, [records, search]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + pageSize);

    const handleSearchChange = (e) => {
        setSearch(e.target.value);
        setPage(1);
    };

    const pageNumbers = [];
    const maxVisible = 5;
    let startPage = Math.max(1, safePage - 2);
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    if (endPage - startPage + 1 < maxVisible) {
        startPage = Math.max(1, endPage - maxVisible + 1);
    }
    for (let i = startPage; i <= endPage; i++) {
        pageNumbers.push(i);
    }

    return (
        <div className="cards h-100">
            <div className="cards-title d-flex flex-wrap justify-content-between align-items-center gap-2">
                <h3 className="h6 fw-bold mb-0">Presensi Terbaru</h3>
                <div className="d-flex align-items-center gap-2">
                    {availableYears.length > 0 && onYearChange && (
                        <Form.Select
                            size="sm"
                            aria-label="Pilih tahun presensi"
                            value={year}
                            onChange={(e) => {
                                setPage(1);
                                onYearChange(Number(e.target.value));
                            }}
                            className="dashboard-compact-select"
                            style={{ width: "auto", minWidth: "78px" }}
                        >
                            {availableYears.map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </Form.Select>
                    )}
                    {viewAllLink && (
                        <NavLink
                            to={viewAllLink}
                            className="btn btn-sm btn-outline-primary btn-compact-mobile text-nowrap"
                        >
                            {viewAllLabel}{" "}
                            <i
                                className="bi bi-arrow-right"
                                aria-hidden="true"
                            ></i>
                        </NavLink>
                    )}
                </div>
            </div>

            <div className="cards-body d-flex flex-column justify-content-between gap-3">
                {/* Controls: rows per page + search */}
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <div className="d-flex align-items-center gap-2 small text-muted">
                        <span className="d-none d-sm-inline">Tampilkan</span>
                        <Form.Select
                            size="sm"
                            aria-label="Jumlah baris per halaman"
                            value={pageSize}
                            onChange={(e) => {
                                setPageSize(Number(e.target.value));
                                setPage(1);
                            }}
                            className="dashboard-compact-select"
                            style={{ width: "auto", minWidth: "62px" }}
                        >
                            {PAGE_SIZE_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                    {opt}
                                </option>
                            ))}
                        </Form.Select>
                        <span className="d-none d-sm-inline">
                            baris · maks. <strong>{maxRecords}</strong> terbaru
                        </span>
                    </div>
                    <div
                        className="d-flex align-items-center flex-grow-1 flex-sm-grow-0"
                        style={{ maxWidth: "260px" }}
                    >
                        <Form.Control
                            type="search"
                            size="sm"
                            className="dashboard-compact-input"
                            placeholder={
                                showEmployeeName
                                    ? "Cari nama, tanggal, status..."
                                    : "Cari tanggal atau status..."
                            }
                            value={search}
                            onChange={handleSearchChange}
                            aria-label="Cari presensi terbaru"
                        />
                    </div>
                </div>

                {/* Desktop & Tablet Zebra-Striped Table */}
                <div className="table-responsive d-none d-md-block">
                    <Table hover className="mb-0 align-middle">
                        <thead>
                            <tr>
                                <th style={{ width: "48px" }}>No</th>
                                {showEmployeeName && <th>Nama Karyawan</th>}
                                <th>Tanggal</th>
                                <th>Masuk</th>
                                <th>Pulang</th>
                                <th className="text-center">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pageRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={showEmployeeName ? 6 : 5}
                                        className="text-center text-muted py-4"
                                    >
                                        Tidak ada data presensi ditemukan.
                                    </td>
                                </tr>
                            ) : (
                                pageRows.map((item, idx) => {
                                    const meta = STATUS_META[item.status] || {
                                        label: item.status || "-",
                                        cls: "bg-secondary",
                                    };
                                    return (
                                        <tr key={item.id || idx}>
                                            <td className="text-center">
                                                <span className="history-row-num">
                                                    {startIdx + idx + 1}
                                                </span>
                                            </td>
                                            {showEmployeeName && (
                                                <td className="fw-medium">
                                                    {item.user_name}
                                                </td>
                                            )}
                                            <td className="text-nowrap">
                                                <div className="history-date-dmy">
                                                    {formatDateDMY(item.date)}
                                                </div>
                                                {item.date && (
                                                    <div className="history-date-day">
                                                        {getWeekdayLabel(item.date)}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="text-nowrap tabular-nums">
                                                {formatTime(item.check_in_time)}
                                            </td>
                                            <td className="text-nowrap tabular-nums">
                                                {formatTime(
                                                    item.check_out_time,
                                                )}
                                            </td>
                                            <td className="text-center">
                                                <span
                                                    className={`badge ${meta.cls}`}
                                                >
                                                    {meta.label}
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </Table>
                </div>

                {/* Mobile Card List (No Horizontal Scroll on Phone) */}
                <div className="attendance-mobile-list d-md-none border rounded overflow-hidden">
                    {pageRows.length === 0 ? (
                        <div className="text-center text-muted py-4 small">
                            Tidak ada data presensi ditemukan.
                        </div>
                    ) : (
                        pageRows.map((item, idx) => {
                            const meta = STATUS_META[item.status] || {
                                label: item.status || "-",
                                cls: "bg-secondary",
                            };
                            return (
                                <div
                                    key={item.id || idx}
                                    className="attendance-mobile-card py-2 px-3"
                                >
                                    <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
                                        <div className="d-flex align-items-start gap-2 min-w-0">
                                            <span className="history-row-num mt-1">
                                                #{startIdx + idx + 1}
                                            </span>
                                            <div className="min-w-0">
                                                {showEmployeeName ? (
                                                    <div className="fw-semibold small text-truncate">
                                                        {item.user_name}
                                                    </div>
                                                ) : (
                                                    <div className="history-date-dmy small">
                                                        <i
                                                            className="bi bi-calendar3 me-1 text-primary"
                                                            aria-hidden="true"
                                                        ></i>
                                                        {formatDateDMY(item.date)}
                                                        {item.date && (
                                                            <span className="text-muted fw-normal ms-1">
                                                                ({getWeekdayLabel(item.date, true)})
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                                {showEmployeeName && (
                                                    <div
                                                        className="history-date-dmy text-muted"
                                                        style={{
                                                            fontSize: "0.75rem",
                                                        }}
                                                    >
                                                        {formatDateDMY(item.date)}
                                                        {item.date && ` · ${getWeekdayLabel(item.date, true)}`}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <span
                                            className={`badge ${meta.cls} flex-shrink-0`}
                                        >
                                            {meta.label}
                                        </span>
                                    </div>
                                    <div
                                        className="d-flex align-items-center gap-3 text-secondary"
                                        style={{ fontSize: "0.78rem" }}
                                    >
                                        <span>
                                            <i
                                                className="bi bi-box-arrow-in-right text-success me-1"
                                                aria-hidden="true"
                                            ></i>
                                            Masuk:{" "}
                                            <strong className="text-body">
                                                {formatTime(item.check_in_time)}
                                            </strong>
                                        </span>
                                        <span>
                                            <i
                                                className="bi bi-box-arrow-right text-warning me-1"
                                                aria-hidden="true"
                                            ></i>
                                            Pulang:{" "}
                                            <strong className="text-body">
                                                {formatTime(
                                                    item.check_out_time,
                                                )}
                                            </strong>
                                        </span>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                {/* Footer pagination */}
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-1">
                    <small className="text-muted">
                        {filtered.length === 0
                            ? "Menampilkan 0 data"
                            : `${startIdx + 1}–${Math.min(
                                  startIdx + pageSize,
                                  filtered.length,
                              )} dari ${filtered.length} data`}
                    </small>
                    {totalPages > 1 && (
                        <nav aria-label="Navigasi halaman presensi terbaru">
                            <ul className="pagination pagination-sm mb-0">
                                <li
                                    className={`page-item ${
                                        safePage === 1 ? "disabled" : ""
                                    }`}
                                >
                                    <button
                                        type="button"
                                        className="page-link"
                                        aria-label="Halaman sebelumnya"
                                        onClick={() =>
                                            setPage((p) => Math.max(1, p - 1))
                                        }
                                        disabled={safePage === 1}
                                    >
                                        <span className="d-none d-sm-inline">
                                            Previous
                                        </span>
                                        <i
                                            className="bi bi-chevron-left d-sm-none"
                                            aria-hidden="true"
                                        ></i>
                                    </button>
                                </li>
                                {pageNumbers.map((num) => (
                                    <li
                                        key={num}
                                        className={`page-item ${
                                            safePage === num ? "active" : ""
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            className="page-link"
                                            onClick={() => setPage(num)}
                                        >
                                            {num}
                                        </button>
                                    </li>
                                ))}
                                <li
                                    className={`page-item ${
                                        safePage === totalPages
                                            ? "disabled"
                                            : ""
                                    }`}
                                >
                                    <button
                                        type="button"
                                        className="page-link"
                                        aria-label="Halaman berikutnya"
                                        onClick={() =>
                                            setPage((p) =>
                                                Math.min(totalPages, p + 1),
                                            )
                                        }
                                        disabled={safePage === totalPages}
                                    >
                                        <span className="d-none d-sm-inline">
                                            Next
                                        </span>
                                        <i
                                            className="bi bi-chevron-right d-sm-none"
                                            aria-hidden="true"
                                        ></i>
                                    </button>
                                </li>
                            </ul>
                        </nav>
                    )}
                </div>
            </div>
        </div>
    );
};

export default RecentAttendanceTable;
