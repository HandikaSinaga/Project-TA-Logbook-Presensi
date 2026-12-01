/**
 * StatusBadge: Unified enterprise Aktif / Nonaktif status pill across all roles.
 * Guarantees consistent Indonesian wording, single-line layout (no wrapping),
 * WCAG AA contrast in Light & Dark themes, and optional accessible toggle button mode.
 */
const StatusBadge = ({
    active = true,
    activeLabel = "Aktif",
    inactiveLabel = "Nonaktif",
    variant = "default", // "default" | "hero"
    size = "md", // "sm" | "md"
    onClick = null,
    disabled = false,
    title = "",
    className = "",
}) => {
    const isActive = Boolean(active);
    const label = isActive ? activeLabel : inactiveLabel;
    const isHero = variant === "hero";
    const stateClass = isActive ? "is-active" : "is-inactive";
    const variantClass = isHero ? "is-hero" : "";
    const sizeClass = size === "sm" ? "is-sm" : "";
    const clickableClass = onClick ? "is-interactive" : "";

    const classes = `status-pill ${stateClass} ${variantClass} ${sizeClass} ${clickableClass} ${className}`.trim();

    if (onClick) {
        return (
            <button
                type="button"
                className={classes}
                onClick={onClick}
                disabled={disabled}
                title={title || `Status ${label} (klik untuk mengubah)`}
                aria-label={title || `Status ${label}, klik untuk mengubah`}
            >
                <span className="status-pill-dot" aria-hidden="true" />
                <span>{label}</span>
            </button>
        );
    }

    return (
        <span
            className={classes}
            title={title || undefined}
        >
            <span className="status-pill-dot" aria-hidden="true" />
            <span>{label}</span>
        </span>
    );
};

export default StatusBadge;
