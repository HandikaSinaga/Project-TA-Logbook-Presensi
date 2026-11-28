import React from "react";

const CREATOR_NAME = "Handika Juan Putra Sinaga";
const APP_NAME = "Sistem Presensi & Logbook";

/**
 * AppFooter — Unified responsive footer displaying creator credit across
 * all portals (User, Supervisor, Admin) and compact public surfaces (Login).
 */
const AppFooter = ({ roleLabel = "", variant = "portal" }) => {
    const year = new Date().getFullYear();

    if (variant === "compact") {
        return (
            <footer
                className="app-compact-footer"
                aria-label="Informasi pembuat aplikasi"
            >
                <div className="app-footer-copy">
                    &copy; {year} {APP_NAME}
                </div>
                <div className="app-footer-credit">
                    <i
                        className="bi bi-code-slash app-footer-icon"
                        aria-hidden="true"
                    />
                    <span>
                        Dikembangkan oleh{" "}
                        <strong className="app-footer-author">
                            {CREATOR_NAME}
                        </strong>
                    </span>
                </div>
            </footer>
        );
    }

    return (
        <footer
            className="app-portal-footer"
            aria-label="Informasi aplikasi dan pembuat"
        >
            <div className="app-portal-footer-inner">
                <div className="app-footer-copy">
                    <span>
                        &copy; {year} {APP_NAME}
                    </span>
                    {roleLabel && (
                        <>
                            <span
                                className="app-footer-sep"
                                aria-hidden="true"
                            >
                                &bull;
                            </span>
                            <span>{roleLabel}</span>
                        </>
                    )}
                </div>

                <div className="app-footer-credit">
                    <i
                        className="bi bi-code-slash app-footer-icon"
                        aria-hidden="true"
                    />
                    <span>
                        Dikembangkan oleh{" "}
                        <strong className="app-footer-author">
                            {CREATOR_NAME}
                        </strong>
                    </span>
                </div>
            </div>
        </footer>
    );
};

export default AppFooter;
