import React from "react";

/**
 * Reusable enterprise pagination bar for all History tables across Admin, Supervisor, and User roles.
 * Shows continuous row range (e.g. "Menampilkan 21–40 dari 145 data"), optional per-page selector,
 * and windowed page controls with ellipsis.
 */
const HistoryPagination = ({
    page = 1,
    totalPages = 1,
    totalRecords = 0,
    limit = 20,
    onPageChange,
    onLimitChange = null,
    limitOptions = [10, 20, 50],
    itemLabel = "data",
    ariaLabel = "Navigasi halaman riwayat",
}) => {
    const safeTotal = Math.max(0, Number(totalRecords) || 0);
    const safePages = Math.max(1, Number(totalPages) || 1);
    const safePage = Math.min(Math.max(1, Number(page) || 1), safePages);
    const safeLimit = Math.max(1, Number(limit) || 20);

    if (safeTotal === 0 && !onLimitChange) return null;

    const startItem = safeTotal === 0 ? 0 : (safePage - 1) * safeLimit + 1;
    const endItem = Math.min(safePage * safeLimit, safeTotal);

    // Build compact windowed page array with ellipsis
    const getPageItems = () => {
        if (safePages <= 7) {
            return Array.from({ length: safePages }, (_, i) => i + 1);
        }
        const items = [1];
        const left = Math.max(2, safePage - 1);
        const right = Math.min(safePages - 1, safePage + 1);

        if (left > 2) items.push("left-ellipsis");
        for (let p = left; p <= right; p++) items.push(p);
        if (right < safePages - 1) items.push("right-ellipsis");
        items.push(safePages);
        return items;
    };

    const pageItems = getPageItems();

    return (
        <div className="history-pagination-bar d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div className="d-flex flex-wrap align-items-center gap-2 small text-muted">
                <span className="tabular-nums">
                    {safeTotal === 0 ? (
                        `Menampilkan 0 ${itemLabel}`
                    ) : (
                        <>
                            Menampilkan <strong>{startItem}</strong>–
                            <strong>{endItem}</strong> dari{" "}
                            <strong>{safeTotal}</strong> {itemLabel}
                        </>
                    )}
                </span>
                {safePages > 1 && (
                    <span className="history-page-pill tabular-nums">
                        Hal. {safePage} / {safePages}
                    </span>
                )}
                {onLimitChange && (
                    <label className="d-inline-flex align-items-center gap-1 ms-1 mb-0">
                        <span className="d-none d-sm-inline">Per hal:</span>
                        <select
                            className="form-select form-select-sm"
                            style={{ width: "auto", minWidth: "62px" }}
                            value={safeLimit}
                            aria-label="Jumlah baris per halaman"
                            onChange={(e) => onLimitChange(Number(e.target.value))}
                        >
                            {limitOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                    {opt}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
            </div>

            {safePages > 1 && (
                <nav aria-label={ariaLabel}>
                    <ul className="pagination pagination-sm mb-0">
                        <li
                            className={`page-item d-none d-sm-block ${
                                safePage <= 1 ? "disabled" : ""
                            }`}
                        >
                            <button
                                type="button"
                                className="page-link"
                                aria-label="Halaman pertama"
                                disabled={safePage <= 1}
                                onClick={() => onPageChange(1)}
                            >
                                <i
                                    className="bi bi-chevron-double-left"
                                    aria-hidden="true"
                                />
                            </button>
                        </li>
                        <li
                            className={`page-item ${
                                safePage <= 1 ? "disabled" : ""
                            }`}
                        >
                            <button
                                type="button"
                                className="page-link"
                                aria-label="Halaman sebelumnya"
                                disabled={safePage <= 1}
                                onClick={() => onPageChange(safePage - 1)}
                            >
                                <i
                                    className="bi bi-chevron-left"
                                    aria-hidden="true"
                                />
                            </button>
                        </li>

                        {pageItems.map((item) => {
                            if (typeof item === "string") {
                                return (
                                    <li
                                        key={item}
                                        className="page-item disabled"
                                    >
                                        <span className="page-link">…</span>
                                    </li>
                                );
                            }
                            const isCurrent = item === safePage;
                            return (
                                <li
                                    key={item}
                                    className={`page-item ${
                                        isCurrent ? "active" : ""
                                    }`}
                                >
                                    <button
                                        type="button"
                                        className="page-link tabular-nums"
                                        aria-current={
                                            isCurrent ? "page" : undefined
                                        }
                                        onClick={() => onPageChange(item)}
                                    >
                                        {item}
                                    </button>
                                </li>
                            );
                        })}

                        <li
                            className={`page-item ${
                                safePage >= safePages ? "disabled" : ""
                            }`}
                        >
                            <button
                                type="button"
                                className="page-link"
                                aria-label="Halaman berikutnya"
                                disabled={safePage >= safePages}
                                onClick={() => onPageChange(safePage + 1)}
                            >
                                <i
                                    className="bi bi-chevron-right"
                                    aria-hidden="true"
                                />
                            </button>
                        </li>
                        <li
                            className={`page-item d-none d-sm-block ${
                                safePage >= safePages ? "disabled" : ""
                            }`}
                        >
                            <button
                                type="button"
                                className="page-link"
                                aria-label="Halaman terakhir"
                                disabled={safePage >= safePages}
                                onClick={() => onPageChange(safePages)}
                            >
                                <i
                                    className="bi bi-chevron-double-right"
                                    aria-hidden="true"
                                />
                            </button>
                        </li>
                    </ul>
                </nav>
            )}
        </div>
    );
};

export default HistoryPagination;
