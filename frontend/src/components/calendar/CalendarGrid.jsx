import { useMemo } from "react";
import { getJakartaDate } from "../../utils/dateUtils";

const MONTH_NAMES = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
];

// Monday-first work calendar headers (standard Indonesian HRIS)
const WEEKDAY_HEADERS = [
    { short: "Sen", full: "Senin", isWeekend: false },
    { short: "Sel", full: "Selasa", isWeekend: false },
    { short: "Rab", full: "Rabu", isWeekend: false },
    { short: "Kam", full: "Kamis", isWeekend: false },
    { short: "Jum", full: "Jumat", isWeekend: false },
    { short: "Sab", full: "Sabtu", isWeekend: true },
    { short: "Min", full: "Minggu", isWeekend: true },
];

const toYMD = (year, month, day) =>
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const CalendarGrid = ({
    year,
    month, // 1..12
    selectedDate,
    onSelectDate,
    onPrevMonth,
    onNextMonth,
    onToday,
    onMonthYearChange,
    workingDays = [1, 2, 3, 4, 5],
    dayMap = {},
    loading = false,
    legendItems = [],
    headerExtra = null,
}) => {
    const todayStr = getJakartaDate();

    const yearOptions = useMemo(() => {
        const currentY = new Date().getFullYear();
        const arr = [];
        for (let y = currentY - 3; y <= currentY + 1; y++) arr.push(y);
        return arr;
    }, []);

    const cells = useMemo(() => {
        const firstDayOfMonth = new Date(year, month - 1, 1);
        const daysInMonth = new Date(year, month, 0).getDate();
        // Convert JS getDay (0=Sun..6=Sat) -> Monday-first offset (0=Mon..6=Sun)
        const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

        const prevMonthDate = new Date(year, month - 1, 0);
        const prevMonthDays = prevMonthDate.getDate();
        const prevYear = prevMonthDate.getFullYear();
        const prevMonth = prevMonthDate.getMonth() + 1;

        const nextMonthDate = new Date(year, month, 1);
        const nextYear = nextMonthDate.getFullYear();
        const nextMonth = nextMonthDate.getMonth() + 1;

        const list = [];

        // Leading days from previous month
        for (let i = startOffset - 1; i >= 0; i--) {
            const d = prevMonthDays - i;
            const dateStr = toYMD(prevYear, prevMonth, d);
            list.push({
                dateStr,
                dayNum: d,
                inMonth: false,
                dayOfWeek: new Date(prevYear, prevMonth - 1, d).getDay(),
            });
        }

        // Current month days
        for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = toYMD(year, month, d);
            list.push({
                dateStr,
                dayNum: d,
                inMonth: true,
                dayOfWeek: new Date(year, month - 1, d).getDay(),
            });
        }

        // Trailing days to complete last 7-day row (35 or 42 cells)
        const totalSlots = list.length <= 35 ? 35 : 42;
        let nextDay = 1;
        while (list.length < totalSlots) {
            const dateStr = toYMD(nextYear, nextMonth, nextDay);
            list.push({
                dateStr,
                dayNum: nextDay,
                inMonth: false,
                dayOfWeek: new Date(nextYear, nextMonth - 1, nextDay).getDay(),
            });
            nextDay++;
        }

        return list;
    }, [year, month]);

    return (
        <div className="cal-card">
            {/* Unified Single Toolbar */}
            <div className="cal-toolbar">
                <div className="cal-nav-group">
                    <button
                        type="button"
                        className="cal-nav-btn"
                        onClick={onPrevMonth}
                        aria-label="Bulan sebelumnya"
                        title="Bulan sebelumnya"
                    >
                        <i className="bi bi-chevron-left" aria-hidden="true" />
                    </button>

                    <div className="cal-period-selects">
                        <select
                            className="form-select form-select-sm cal-select"
                            value={month}
                            onChange={(e) =>
                                onMonthYearChange(year, Number(e.target.value))
                            }
                            aria-label="Pilih bulan"
                        >
                            {MONTH_NAMES.map((name, idx) => (
                                <option key={name} value={idx + 1}>
                                    {name}
                                </option>
                            ))}
                        </select>
                        <select
                            className="form-select form-select-sm cal-select cal-select-year"
                            value={year}
                            onChange={(e) =>
                                onMonthYearChange(Number(e.target.value), month)
                            }
                            aria-label="Pilih tahun"
                        >
                            {yearOptions.map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </select>
                    </div>

                    <button
                        type="button"
                        className="cal-nav-btn"
                        onClick={onNextMonth}
                        aria-label="Bulan berikutnya"
                        title="Bulan berikutnya"
                    >
                        <i className="bi bi-chevron-right" aria-hidden="true" />
                    </button>

                    <button
                        type="button"
                        className="btn btn-sm btn-outline-primary cal-today-btn"
                        onClick={onToday}
                    >
                        Hari Ini
                    </button>
                </div>

                {headerExtra && (
                    <div className="cal-toolbar-extra">{headerExtra}</div>
                )}
            </div>

            {/* Grid Body */}
            <div className="cal-grid-wrap">
                {loading && (
                    <div className="cal-loading-overlay" aria-live="polite">
                        <div
                            className="spinner-border spinner-border-sm text-primary"
                            role="status"
                        >
                            <span className="visually-hidden">Memuat...</span>
                        </div>
                    </div>
                )}

                <div className="cal-weekdays" role="row">
                    {WEEKDAY_HEADERS.map((w) => (
                        <div
                            key={w.short}
                            className={`cal-weekday ${w.isWeekend ? "is-weekend" : ""}`}
                            title={w.full}
                        >
                            {w.short}
                        </div>
                    ))}
                </div>

                <div className="cal-grid" role="grid" aria-label={`Kalender ${MONTH_NAMES[month - 1]} ${year}`}>
                    {cells.map((cell) => {
                        const info = cell.inMonth ? dayMap[cell.dateStr] || {} : {};
                        const isToday = cell.dateStr === todayStr;
                        const isSelected = cell.dateStr === selectedDate;
                        const isFuture = cell.dateStr > todayStr;
                        const isNonWorking = !workingDays.includes(cell.dayOfWeek);
                        const hasHoliday = Boolean(info.holiday);
                        const isSunday = cell.dayOfWeek === 0;
                        const pills = info.pills || [];
                        const dots = info.dots || [];
                        const isMuted =
                            !cell.inMonth ||
                            Boolean(info.dimmed) ||
                            (isFuture && !hasHoliday && pills.length === 0);

                        const handleCellKeyDown = (e) => {
                            if (!cell.inMonth) return;
                            let delta = 0;
                            if (e.key === "ArrowLeft") delta = -1;
                            else if (e.key === "ArrowRight") delta = 1;
                            else if (e.key === "ArrowUp") delta = -7;
                            else if (e.key === "ArrowDown") delta = 7;
                            else return;

                            e.preventDefault();
                            const [cy, cm, cd] = cell.dateStr.split("-").map(Number);
                            const next = new Date(cy, cm - 1, cd + delta);
                            const ny = next.getFullYear();
                            const nm = next.getMonth() + 1;
                            const nd = next.getDate();
                            const nextStr = toYMD(ny, nm, nd);
                            if (ny !== year || nm !== month) {
                                onMonthYearChange(ny, nm, nextStr);
                            } else {
                                onSelectDate(nextStr);
                            }
                        };

                        const classes = [
                            "cal-cell",
                            !cell.inMonth ? "is-outside" : "",
                            isToday ? "is-today" : "",
                            isSelected ? "is-selected" : "",
                            isNonWorking && cell.inMonth ? "is-weekend" : "",
                            hasHoliday && cell.inMonth
                                ? info.holiday.is_national
                                    ? "is-holiday-national"
                                    : "is-holiday-custom"
                                : "",
                            isMuted ? "is-muted" : "",
                        ]
                            .filter(Boolean)
                            .join(" ");

                        return (
                            <button
                                key={cell.dateStr}
                                type="button"
                                className={classes}
                                disabled={!cell.inMonth}
                                onClick={() =>
                                    cell.inMonth && onSelectDate(cell.dateStr)
                                }
                                onKeyDown={handleCellKeyDown}
                                aria-label={`${cell.dayNum} ${MONTH_NAMES[month - 1]} ${year}${
                                    hasHoliday ? `, ${info.holiday.name}` : ""
                                }${isToday ? ", Hari ini" : ""}`}
                                aria-pressed={isSelected}
                            >
                                <div className="cal-cell-top">
                                    <span
                                        className={`cal-day-num ${
                                            isToday ? "is-today-pill" : ""
                                        } ${
                                            (isSunday || hasHoliday) &&
                                            cell.inMonth &&
                                            !isToday
                                                ? "is-red"
                                                : ""
                                        }`}
                                    >
                                        {cell.dayNum}
                                    </span>

                                    {cell.inMonth && info.logbookBadge && (
                                        <span
                                            className={`cal-lb-icon cal-lb-${info.logbookBadge}`}
                                            title={
                                                info.logbookBadge === "approved"
                                                    ? "Logbook disetujui"
                                                    : info.logbookBadge === "rejected"
                                                      ? "Logbook ditolak"
                                                      : "Logbook menunggu review"
                                            }
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-journal-text" />
                                        </span>
                                    )}
                                </div>

                                {/* Desktop: Structured Status Pills */}
                                {cell.inMonth && pills.length > 0 && (
                                    <div className="cal-cell-pills d-none d-md-flex">
                                        {pills.slice(0, 3).map((pill, idx) => (
                                            <span
                                                key={`${cell.dateStr}-p-${idx}`}
                                                className={`cal-pill cal-pill-${pill.type}`}
                                                title={pill.label}
                                            >
                                                {pill.icon && (
                                                    <i
                                                        className={`bi ${pill.icon}`}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <span className="cal-pill-text">
                                                    {pill.label}
                                                </span>
                                            </span>
                                        ))}
                                    </div>
                                )}

                                {/* Mobile: Crisp Compact Status Dots */}
                                {cell.inMonth && dots.length > 0 && (
                                    <div
                                        className="cal-cell-dots d-flex d-md-none"
                                        aria-hidden="true"
                                    >
                                        {dots.slice(0, 4).map((t, idx) => (
                                            <span
                                                key={`${cell.dateStr}-d-${idx}`}
                                                className={`cal-dot cal-dot-${t}`}
                                            />
                                        ))}
                                    </div>
                                )}

                                {/* Optional subtle bottom attendance-rate heatbar (Team/Org view) */}
                                {cell.inMonth &&
                                    typeof info.heatLevel === "string" && (
                                        <span
                                            className={`cal-heat-bar cal-heat-${info.heatLevel}`}
                                            aria-hidden="true"
                                        />
                                    )}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Compact Single-Line Legend Strip */}
            {legendItems.length > 0 && (
                <div className="cal-legend">
                    {legendItems.map((item) => (
                        <span key={item.label} className="cal-legend-item">
                            <span
                                className={`cal-dot cal-dot-${item.type}`}
                                aria-hidden="true"
                            />
                            <span>{item.label}</span>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
};

export default CalendarGrid;
