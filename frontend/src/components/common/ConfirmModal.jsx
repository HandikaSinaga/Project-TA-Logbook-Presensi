import AppModal from "./AppModal";

const VARIANT_CONFIG = {
    danger: {
        icon: "bi-exclamation-triangle-fill",
        tone: "danger",
        btnClass: "btn-danger",
    },
    warning: {
        icon: "bi-exclamation-circle-fill",
        tone: "warning",
        btnClass: "btn-warning",
    },
    primary: {
        icon: "bi-question-circle-fill",
        tone: "primary",
        btnClass: "btn-primary",
    },
    success: {
        icon: "bi-check-circle-fill",
        tone: "success",
        btnClass: "btn-success",
    },
};

/**
 * ConfirmModal — Standardized confirmation & destructive dialog.
 * Replaces inconsistent raw alert/delete modals and native window.confirm().
 */
const ConfirmModal = ({
    show,
    onClose,
    onConfirm,
    title = "Konfirmasi",
    subtitle = "",
    message = "",
    confirmText = "Konfirmasi",
    cancelText = "Batal",
    confirmIcon = "",
    variant = "danger",
    loading = false,
    loadingText = "Memproses...",
    confirmDisabled = false,
    size = "sm",
    zIndex = 1065,
    icon = "",
    illustration = null,
    illustrationAlt = "",
    children = null,
}) => {
    const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.danger;
    const headerIcon = icon || cfg.icon;

    return (
        <AppModal
            show={show}
            onClose={onClose}
            title={title}
            subtitle={subtitle}
            icon={headerIcon}
            tone={cfg.tone}
            size={size}
            staticBackdrop={loading}
            preventClose={loading}
            zIndex={zIndex}
            footer={
                <>
                    <button
                        type="button"
                        className="btn btn-outline-secondary btn-compact-mobile"
                        onClick={onClose}
                        disabled={loading}
                    >
                        {cancelText}
                    </button>
                    <button
                        type="button"
                        className={`btn ${cfg.btnClass} btn-compact-mobile`}
                        onClick={onConfirm}
                        disabled={loading || confirmDisabled}
                    >
                        {loading ? (
                            <>
                                <span
                                    className="spinner-border spinner-border-sm"
                                    role="status"
                                    aria-hidden="true"
                                ></span>
                                {loadingText}
                            </>
                        ) : (
                            <>
                                {confirmIcon && (
                                    <i
                                        className={`bi ${confirmIcon}`}
                                        aria-hidden="true"
                                    ></i>
                                )}
                                {confirmText}
                            </>
                        )}
                    </button>
                </>
            }
        >
            {illustration && (
                <div className="text-center mb-3">
                    <span className="app-illustration-frame">
                        <img
                            src={illustration}
                            alt={illustrationAlt}
                            aria-hidden={!illustrationAlt}
                            loading="lazy"
                            className="app-illustration-img"
                            style={{ width: "108px" }}
                        />
                    </span>
                </div>
            )}
            {message && (
                <p
                    className={`mb-0 text-secondary${illustration ? " text-center" : ""}`}
                    style={{ fontSize: "0.92rem", lineHeight: 1.55 }}
                >
                    {message}
                </p>
            )}
            {children && <div className={message ? "mt-3" : ""}>{children}</div>}
        </AppModal>
    );
};

export default ConfirmModal;
