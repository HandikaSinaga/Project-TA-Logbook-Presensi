import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

// Reference-counted body scroll lock so nested modals never unlock prematurely
let openModalCount = 0;
let savedBodyOverflow = "";

const SIZE_MAX_WIDTH = {
    sm: "440px",
    md: "580px",
    lg: "760px",
    xl: "980px",
};

const TONE_ICON_BG = {
    default: "app-modal-icon-primary",
    primary: "app-modal-icon-primary",
    success: "app-modal-icon-success",
    warning: "app-modal-icon-warning",
    danger: "app-modal-icon-danger",
    info: "app-modal-icon-primary",
    hero: "app-modal-icon-hero",
};

/**
 * AppModal — Unified accessible modal shell across all roles & workflows.
 * Features:
 * - Portal to document.body (immune to parent overflow/z-index clipping)
 * - Ref-counted body scroll lock (safe for nested modals)
 * - Escape key to close + backdrop click (configurable via staticBackdrop)
 * - Focus management & restoration on close
 * - Sticky header & footer with internal body scroll (desktop & mobile)
 */
const AppModal = ({
    show,
    onClose,
    title,
    subtitle = "",
    icon = "",
    tone = "default",
    size = "md",
    staticBackdrop = false,
    preventClose = false,
    zIndex = 1055,
    headerExtra = null,
    customHeader = null,
    footer = null,
    bodyClassName = "",
    bodyPadding = true,
    children,
}) => {
    const titleId = useId();
    const cardRef = useRef(null);
    const previousFocusRef = useRef(null);

    useEffect(() => {
        if (!show) return;

        previousFocusRef.current = document.activeElement;

        if (openModalCount === 0) {
            savedBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = "hidden";
        }
        openModalCount += 1;

        // Focus dialog container for screen readers & keyboard users
        const focusTimer = window.setTimeout(() => {
            if (cardRef.current && !cardRef.current.contains(document.activeElement)) {
                cardRef.current.focus({ preventScroll: true });
            }
        }, 10);

        return () => {
            window.clearTimeout(focusTimer);
            openModalCount = Math.max(0, openModalCount - 1);
            if (openModalCount === 0) {
                document.body.style.overflow = savedBodyOverflow;
            }
            if (
                previousFocusRef.current &&
                typeof previousFocusRef.current.focus === "function"
            ) {
                try {
                    previousFocusRef.current.focus({ preventScroll: true });
                } catch {
                    // Ignore if trigger element was unmounted
                }
            }
        };
    }, [show]);

    useEffect(() => {
        if (!show) return;
        const handleKeyDown = (e) => {
            if (e.key === "Escape" && !preventClose && onClose) {
                e.stopPropagation();
                onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [show, preventClose, onClose]);

    if (!show) return null;

    const handleBackdropMouseDown = (e) => {
        if (e.target === e.currentTarget && !staticBackdrop && !preventClose && onClose) {
            onClose();
        }
    };

    const isHero = tone === "hero";
    const maxWidth = SIZE_MAX_WIDTH[size] || SIZE_MAX_WIDTH.md;

    const modalNode = (
        <div
            className="app-modal-backdrop"
            style={{ zIndex }}
            onMouseDown={handleBackdropMouseDown}
        >
            <div
                ref={cardRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                tabIndex={-1}
                className={`app-modal-dialog ${isHero ? "app-modal-hero" : ""}`}
                style={{ maxWidth }}
                onMouseDown={(e) => e.stopPropagation()}
            >
                {customHeader ? (
                    <div className="app-modal-custom-header">{customHeader}</div>
                ) : (
                    <div
                        className={`app-modal-header ${
                            isHero ? "app-modal-header-hero" : ""
                        }`}
                    >
                        <div className="app-modal-header-main">
                            {icon && (
                                <span
                                    className={`app-modal-icon ${
                                        TONE_ICON_BG[tone] || TONE_ICON_BG.default
                                    }`}
                                    aria-hidden="true"
                                >
                                    <i className={`bi ${icon}`}></i>
                                </span>
                            )}
                            <div className="app-modal-title-wrap">
                                {title && (
                                    <h5 id={titleId} className="app-modal-title">
                                        {title}
                                    </h5>
                                )}
                                {subtitle && (
                                    <div className="app-modal-subtitle">
                                        {subtitle}
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="app-modal-header-right">
                            {headerExtra}
                            {onClose && (
                                <button
                                    type="button"
                                    className={`app-modal-close ${
                                        isHero ? "app-modal-close-hero" : ""
                                    }`}
                                    onClick={onClose}
                                    disabled={preventClose}
                                    aria-label="Tutup modal"
                                >
                                    <i className="bi bi-x-lg" aria-hidden="true"></i>
                                </button>
                            )}
                        </div>
                    </div>
                )}

                <div
                    className={`app-modal-body ${
                        bodyPadding ? "" : "p-0"
                    } ${bodyClassName}`}
                >
                    {children}
                </div>

                {footer && <div className="app-modal-footer">{footer}</div>}
            </div>
        </div>
    );

    return createPortal(modalNode, document.body);
};

export default AppModal;
