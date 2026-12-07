import React, { useState, useEffect } from "react";
import { Nav, Button } from "react-bootstrap";
import ConfirmModal from "../../common/ConfirmModal";
import { NavLink } from "react-router-dom";
import { logout } from "../../../services/authService";
import { clearStorage } from "../../../utils/storageHelper";
import logoWhite from "../../../assets/images/logo-w.png";
import logoutImg from "../../../assets/images/logout.png";

const NAV_SECTIONS = [
    {
        label: "Utama",
        items: [
            { to: "/supervisor/dashboard", icon: "bi-house", text: "Dashboard" },
        ],
    },
    {
        label: "Monitoring",
        items: [
            { to: "/supervisor/attendance", icon: "bi-calendar-check", text: "Presensi" },
            { to: "/supervisor/logbooks", icon: "bi-journal-text", text: "Logbook" },
            { to: "/supervisor/leaves", icon: "bi-calendar-x", text: "Pengajuan Izin" },
            { to: "/supervisor/work-calendar", icon: "bi-calendar-week", text: "Kalender Kerja" },
        ],
    },
    {
        label: "Tim & Divisi",
        items: [
            { to: "/supervisor/division", icon: "bi-diagram-3", text: "Info Divisi" },
            { to: "/supervisor/manage-division", icon: "bi-people", text: "Kelola Tim" },
        ],
    },
];

const SupervisorSideNav = ({ isOpen, onClose }) => {
    const [isMinimized, setIsMinimized] = useState(false);
    const [showLogout, setShowLogout] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, onClose]);

    const handleLogout = async () => {
        try {
            await logout();
            window.location.href = "/login";
        } catch (error) {
            console.error("Logout failed:", error);
            clearStorage();
            window.location.href = "/login";
        }
    };

    const handleNavClick = () => {
        if (isOpen) onClose();
    };

    return (
        <>
            {isOpen && (
                <div
                    className="portal-sidebar-overlay d-lg-none"
                    onClick={onClose}
                    aria-hidden="true"
                />
            )}

            <nav
                id="sidebarMenu"
                aria-label="Navigasi Supervisor"
                className={`portal-sidebar sidebar ${
                    isMinimized ? "minimized" : ""
                } ${isOpen ? "show" : ""}`}
            >
                <div className="top-logo">
                    {!isMinimized && (
                        <img
                            src={logoWhite}
                            alt="Logo"
                            height="32"
                            style={{ objectFit: "contain" }}
                        />
                    )}

                    <div className="d-flex align-items-center gap-1">
                        <Button
                            type="button"
                            variant="link"
                            className="portal-sidebar-toggle-btn d-lg-none"
                            onClick={onClose}
                            aria-label="Tutup menu navigasi"
                        >
                            <i className="bi bi-x-lg" aria-hidden="true"></i>
                        </Button>
                        <Button
                            type="button"
                            variant="link"
                            className="portal-sidebar-toggle-btn d-none d-lg-inline-flex"
                            onClick={() => setIsMinimized((prev) => !prev)}
                            aria-label={
                                isMinimized
                                    ? "Perlebar sidebar"
                                    : "Perkecil sidebar"
                            }
                            aria-expanded={!isMinimized}
                        >
                            <i
                                className={`bi ${
                                    isMinimized
                                        ? "bi-layout-sidebar-inset"
                                        : "bi-layout-sidebar-inset-reverse"
                                }`}
                                aria-hidden="true"
                            ></i>
                        </Button>
                    </div>
                </div>

                <Nav className="nav-container flex-column flex-nowrap">
                    <div className="menu-box">
                        {NAV_SECTIONS.map((section) => (
                            <React.Fragment key={section.label}>
                                <p className="sidebar-section-label">
                                    {section.label}
                                </p>
                                {section.items.map((item) => (
                                    <Nav.Link
                                        key={item.to}
                                        as={NavLink}
                                        to={item.to}
                                        title={item.text}
                                        aria-label={item.text}
                                        onClick={handleNavClick}
                                    >
                                        <i
                                            className={`bi ${item.icon}`}
                                            aria-hidden="true"
                                        ></i>
                                        <span>{item.text}</span>
                                    </Nav.Link>
                                ))}
                            </React.Fragment>
                        ))}
                    </div>

                    <div className="setting-box">
                        <Nav.Link
                            as={NavLink}
                            to="/supervisor/profile"
                            title="Profil"
                            aria-label="Profil"
                            onClick={handleNavClick}
                        >
                            <i
                                className="bi bi-person-circle"
                                aria-hidden="true"
                            ></i>
                            <span>Profil</span>
                        </Nav.Link>

                        <button
                            type="button"
                            className="nav-link nav-logout"
                            title="Keluar"
                            aria-label="Keluar"
                            onClick={() => {
                                if (isOpen) onClose();
                                setShowLogout(true);
                            }}
                        >
                            <i
                                className="bi bi-box-arrow-right"
                                aria-hidden="true"
                            ></i>
                            <span>Keluar</span>
                        </button>
                    </div>
                </Nav>
            </nav>

            <ConfirmModal
                show={showLogout}
                onClose={() => setShowLogout(false)}
                onConfirm={handleLogout}
                title="Konfirmasi Keluar"
                message="Anda yakin ingin keluar dari sesi Portal Supervisor?"
                confirmText="Ya, Keluar"
                confirmIcon="bi-box-arrow-right"
                icon="bi-box-arrow-right"
                illustration={logoutImg}
                variant="danger"
            />
        </>
    );
};

export default SupervisorSideNav;
