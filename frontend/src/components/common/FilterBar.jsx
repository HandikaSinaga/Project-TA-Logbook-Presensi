import { useState } from "react";

/**
 * Unified enterprise filter shell across Admin, Supervisor, and User pages.
 * Provides consistent:
 *  - Segmented quick date presets (when `presets` supplied)
 *  - Collapsible mobile filter drawer with active count badge
 *  - Removable active filter chips strip + 1-click Reset
 *  - Full Light & Dark theme compatibility and keyboard accessibility
 */
const FilterBar = ({
    title = "Filter Data",
    presets = null,
    activePreset = "",
    onPresetSelect = null,
    activeChips = [],
    onReset = null,
    alwaysShowReset = false,
    rightActions = null,
    defaultMobileOpen = false,
    className = "mb-4",
    children,
}) => {
    const [mobileOpen, setMobileOpen] = useState(defaultMobileOpen);
    const activeCount = activeChips.length;
    const hasActive = activeCount > 0;

    return (
        <div className={`card border-0 shadow-sm filter-bar-card ${className}`}>
            <div className="card-body p-3">
                {/* Top toolbar: Quick date presets (or section title) + Mobile toggle + Reset */}
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                    {Array.isArray(presets) && presets.length > 0 ? (
                        <div
                            className="history-preset-group"
                            role="group"
                            aria-label="Filter periode cepat"
                        >
                            {presets.map((p) => {
                                const isActive = activePreset === p.id;
                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        className={`history-preset-btn ${
                                            isActive ? "is-active" : ""
                                        }`}
                                        aria-pressed={isActive}
                                        onClick={() => onPresetSelect?.(p.id)}
                                    >
                                        {p.label}
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="d-flex align-items-center gap-2">
                            <span className="fw-semibold small text-body d-inline-flex align-items-center gap-2">
                                <i
                                    className="bi bi-funnel text-primary"
                                    aria-hidden="true"
                                />
                                {title}
                            </span>
                            {hasActive && (
                                <span className="badge rounded-pill text-bg-primary">
                                    {activeCount} aktif
                                </span>
                            )}
                        </div>
                    )}

                    <div className="d-flex align-items-center gap-2 flex-wrap">
                        {rightActions}

                        <button
                            type="button"
                            className={`btn btn-sm d-md-none ${
                                mobileOpen || hasActive
                                    ? "btn-primary"
                                    : "btn-outline-secondary"
                            }`}
                            onClick={() => setMobileOpen((prev) => !prev)}
                            aria-expanded={mobileOpen}
                        >
                            <i
                                className="bi bi-sliders me-1"
                                aria-hidden="true"
                            />
                            Filter
                            {hasActive && (
                                <span className="badge bg-light text-primary ms-1">
                                    {activeCount}
                                </span>
                            )}
                        </button>

                        {onReset && (hasActive || alwaysShowReset) && (
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                onClick={onReset}
                                disabled={!hasActive && !alwaysShowReset}
                            >
                                <i
                                    className="bi bi-arrow-counterclockwise me-1"
                                    aria-hidden="true"
                                />
                                Reset
                            </button>
                        )}
                    </div>
                </div>

                {/* Collapsible filter controls on mobile, always visible on md+ */}
                <div className={mobileOpen ? "d-block" : "d-none d-md-block"}>
                    {children}
                </div>

                {/* Removable active filter chips strip */}
                {hasActive && (
                    <div
                        className="filter-chips-bar mt-3 pt-2"
                        role="region"
                        aria-label="Filter yang sedang aktif"
                    >
                        <span className="filter-chips-label">
                            <i
                                className="bi bi-funnel-fill me-1 text-primary"
                                aria-hidden="true"
                            />
                            Aktif ({activeCount}):
                        </span>
                        <div className="d-flex flex-wrap gap-1 flex-grow-1">
                            {activeChips.map((chip) => (
                                <span key={chip.key} className="filter-chip">
                                    <span className="filter-chip-text">
                                        {chip.label}
                                    </span>
                                    {chip.onRemove && (
                                        <button
                                            type="button"
                                            className="filter-chip-remove"
                                            onClick={chip.onRemove}
                                            aria-label={`Hapus filter ${chip.label}`}
                                            title={`Hapus ${chip.label}`}
                                        >
                                            <i
                                                className="bi bi-x"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default FilterBar;
