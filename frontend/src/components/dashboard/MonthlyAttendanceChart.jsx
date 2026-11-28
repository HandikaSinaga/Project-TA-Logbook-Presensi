import React, { useState } from "react";

const SERIES = [
    { key: "present", label: "Tepat Waktu", color: "#6ED39A" },
    { key: "late", label: "Terlambat Masuk", color: "#F2C97D" },
    { key: "no_checkout", label: "Tidak Checkout", color: "#F59E64" },
    { key: "absent", label: "Tidak Absen", color: "#EC3B65" },
];

const MonthlyAttendanceChart = ({
    data = [],
    year,
    title = "Presensi Perbulan",
    subtitle = "",
}) => {
    const [hoveredIdx, setHoveredIdx] = useState(null);

    const safeData =
        Array.isArray(data) && data.length > 0
            ? data
            : [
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
              ].map((label, i) => ({
                  month: i + 1,
                  label,
                  present: 0,
                  late: 0,
                  absent: 0,
                  no_checkout: 0,
                  total: 0,
              }));

    const maxTotal = Math.max(
        ...safeData.map(
            (m) =>
                (m.present || 0) +
                (m.late || 0) +
                (m.absent || 0) +
                (m.no_checkout || 0),
        ),
        0,
    );

    const niceStep = (maxVal) => {
        if (maxVal <= 5) return 1;
        if (maxVal <= 20) return 5;
        if (maxVal <= 50) return 10;
        if (maxVal <= 100) return 20;
        const mag = Math.pow(10, Math.floor(Math.log10(maxVal / 4)));
        return Math.ceil(maxVal / 5 / mag) * mag;
    };

    const step = niceStep(Math.max(maxTotal, 5));
    const yMax = Math.max(Math.ceil(maxTotal / step) * step, step * 4);
    const ticks = [];
    for (let v = 0; v <= yMax; v += step) {
        ticks.push(v);
    }

    const svgWidth = 860;
    const svgHeight = 290;
    const padLeft = 44;
    const padRight = 18;
    const padTop = 14;
    const padBottom = 34;
    const plotW = svgWidth - padLeft - padRight;
    const plotH = svgHeight - padTop - padBottom;
    const slotW = plotW / safeData.length;
    const barW = Math.min(38, slotW * 0.56);

    const hoveredItem = hoveredIdx !== null ? safeData[hoveredIdx] : null;

    return (
        <div className="cards h-100">
            <div className="cards-title d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div>
                    <h3 className="h6 fw-bold mb-0">{title}</h3>
                    {subtitle && (
                        <small className="text-muted">{subtitle}</small>
                    )}
                </div>
                {year && (
                    <span className="badge bg-primary bg-opacity-10 text-primary">
                        Tahun {year}
                    </span>
                )}
            </div>
            <div className="cards-body">
                {/* Legend */}
                <div className="d-flex flex-wrap justify-content-center align-items-center gap-2 gap-sm-3 mb-2 mb-sm-3">
                    {SERIES.map((s) => (
                        <div
                            key={s.key}
                            className="d-inline-flex align-items-center gap-1 gap-sm-2 small text-secondary"
                        >
                            <span
                                style={{
                                    width: "14px",
                                    height: "9px",
                                    borderRadius: "3px",
                                    backgroundColor: s.color,
                                    display: "inline-block",
                                }}
                                aria-hidden="true"
                            />
                            <span>{s.label}</span>
                        </div>
                    ))}
                </div>

                {/* Hover / Tap Summary Pill */}
                <div
                    className="d-flex flex-wrap justify-content-center align-items-center gap-2 mb-2"
                    style={{ minHeight: "26px" }}
                >
                    {hoveredItem ? (
                        <div className="info-pill py-1 px-2 px-sm-3 d-inline-flex flex-wrap justify-content-center align-items-center gap-2 gap-sm-3 small">
                            <strong>
                                {hoveredItem.label} {year || ""}
                            </strong>
                            <span>
                                Tepat:{" "}
                                <strong>{hoveredItem.present || 0}</strong>
                            </span>
                            <span>
                                Terlambat:{" "}
                                <strong>{hoveredItem.late || 0}</strong>
                            </span>
                            <span>
                                Tdk Checkout:{" "}
                                <strong>{hoveredItem.no_checkout || 0}</strong>
                            </span>
                            <span>
                                Tdk Absen:{" "}
                                <strong>{hoveredItem.absent || 0}</strong>
                            </span>
                        </div>
                    ) : (
                        <small className="text-muted text-center">
                            Ketuk atau arahkan ke batang bulan untuk rincian
                        </small>
                    )}
                </div>

                {/* Responsive SVG Stacked Bar Chart */}
                <div className="w-100" style={{ overflowX: "auto" }}>
                    <svg
                        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                        className="w-100"
                        style={{ minWidth: "420px", height: "auto", display: "block" }}
                        role="img"
                        aria-label={`${title} ${year || ""}`}
                    >
                        {/* Horizontal grid lines + Y ticks */}
                        {ticks.map((t) => {
                            const y = padTop + plotH - (t / yMax) * plotH;
                            return (
                                <g key={t}>
                                    <line
                                        x1={padLeft}
                                        y1={y}
                                        x2={svgWidth - padRight}
                                        y2={y}
                                        stroke="var(--border-subtle)"
                                        strokeWidth="1"
                                    />
                                    <text
                                        x={padLeft - 8}
                                        y={y + 4}
                                        textAnchor="end"
                                        fontSize="11"
                                        fill="var(--text-muted)"
                                    >
                                        {t}
                                    </text>
                                </g>
                            );
                        })}

                        {/* Stacked bars */}
                        {safeData.map((m, idx) => {
                            const cx = padLeft + slotW * idx + slotW / 2;
                            const x = cx - barW / 2;
                            let accumY = padTop + plotH;
                            const isHovered = hoveredIdx === idx;

                            return (
                                <g
                                    key={m.label || idx}
                                    onMouseEnter={() => setHoveredIdx(idx)}
                                    onMouseLeave={() => setHoveredIdx(null)}
                                    onClick={() =>
                                        setHoveredIdx(
                                            hoveredIdx === idx ? null : idx,
                                        )
                                    }
                                    style={{ cursor: "pointer" }}
                                >
                                    {/* Hover column highlight */}
                                    <rect
                                        x={padLeft + slotW * idx + 2}
                                        y={padTop}
                                        width={Math.max(slotW - 4, 10)}
                                        height={plotH}
                                        rx="6"
                                        fill={
                                            isHovered
                                                ? "var(--primary-soft)"
                                                : "transparent"
                                        }
                                        opacity={isHovered ? 0.55 : 0}
                                    />

                                    {SERIES.map((s) => {
                                        const val = m[s.key] || 0;
                                        if (val <= 0) return null;
                                        const h = Math.max(
                                            (val / yMax) * plotH,
                                            2,
                                        );
                                        accumY -= h;
                                        return (
                                            <rect
                                                key={s.key}
                                                x={x}
                                                y={accumY}
                                                width={barW}
                                                height={h}
                                                rx="2"
                                                fill={s.color}
                                                opacity={
                                                    hoveredIdx === null ||
                                                    isHovered
                                                        ? 1
                                                        : 0.7
                                                }
                                            />
                                        );
                                    })}

                                    {/* X-axis month label */}
                                    <text
                                        x={cx}
                                        y={svgHeight - 10}
                                        textAnchor="middle"
                                        fontSize="11.5"
                                        fontWeight={isHovered ? "700" : "500"}
                                        fill={
                                            isHovered
                                                ? "var(--primary-link)"
                                                : "var(--text-secondary)"
                                        }
                                    >
                                        {m.label}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                </div>

                {maxTotal === 0 && (
                    <p className="text-center text-muted small mb-0 mt-2">
                        Belum ada data presensi tercatat pada tahun {year}.
                    </p>
                )}
            </div>
        </div>
    );
};

export default MonthlyAttendanceChart;
