import React, { useState, useEffect, useMemo } from "react";
import { Nav, Collapse, Button } from "react-bootstrap";
import ConfirmModal from "../../common/ConfirmModal";
import { NavLink, useLocation } from "react-router-dom";
import { logout } from "../../../services/authService";
import { clearStorage } from "../../../utils/storageHelper";
import logoWhite from "../../../assets/images/logo-w.png";
import logoutImg from "../../../assets/images/logout.png";

/**
 * AdminSideNav — Zero-Scroll Smart Auto-Active Accordion Navigation.
 * - Utama (Dashboard): direct 1-click top anchor.
 * - 3 distinct domains right beneath Utama:
 *     1. Monitoring (Presensi, Logbook, Pengajuan Izin, Kalender Kerja)
 *     2. Organisasi (Pengguna, Divisi, Laporan)
 *     3. Pengaturan (Lokasi Kantor, Hari Libur, Pengaturan Sistem, Backup Database)
 * - Single-open accordion automatically syncs to the active route via useLocation,
 *   keeping the entire sidebar comfortably visible (~496px) with zero scrolling.
 */
const NAV_GROUPS = [
    {
        id: "monitoring",
        label: "Monitoring",
        icon: "bi-activity",
        items: [
            { to: "/admin/attendance", icon: "bi-calendar-check", text: "Presensi" },
            { to: "/admin/logbook", icon: "bi-journal-text", text: "Logbook" },
            { to: "/admin/leave", icon: "bi-calendar-x", text: "Pengajuan Izin" },
            { to: "/admin/work-calendar", icon: "bi-calendar-week", text: "Kalender Kerja" },
        ],
    },
    {
        id: "organization",
        label: "Organisasi",
        icon: "bi-building",
        items: [
            { to: "/admin/users", icon: "bi-people", text: "Pengguna" },
            { to: "/admin/divisions", icon: "bi-diagram-3", text: "Divisi" },
            { to: "/admin/reports", icon: "bi-file-earmark-bar-graph", text: "Laporan" },
        ],
    },
    {
        id: "settings",
        label: "Pengaturan",
        icon: "bi-sliders",
        items: [
            { to: "/admin/office-locations", icon: "bi-geo-alt", text: "Lokasi Kantor" },
            { to: "/admin/holidays", icon: "bi-calendar-heart", text: "Hari Libur" },
            { to: "/admin/system-settings", icon: "bi-gear", text: "Pengaturan Sistem" },
            { to: "/admin/database-backup", icon: "bi-database-down", text: "Backup Database" },
        ],
    },
];

const findGroupForPath = (pathname) => {
    for (const group of NAV_GROUPS) {
        if (group.items.some((item) => pathname.startsWith(item.to))) {
            return group.id;
        }
    }
    return null;
};

const AdminSideNav = ({ isOpen, onClose }) => {
    const { pathname } = useLocation();
    const activeGroupId = useMemo(() => {
        for (const group of NAV_GROUPS) {
            if (group.items.some((item) => pathname.startsWith(item.to))) {
                return group.id;
            }
        }
        return null;
    }, [pathname]);

    const [openGroup, setOpenGroup] = useState(() => findGroupForPath(pathname));
    const [isMinimized, setIsMinimized] = useState(false);
    const [showLogout, setShowLogout] = useState(false);

    // Sync expanded accordion strictly to active group (closed on Dashboard & Profile)
    useEffect(() => {
        setOpenGroup(activeGroupId);
    }, [activeGroupId]);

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

    const handleGroupClick = (groupId) => {
        if (isMinimized) {
            setIsMinimized(false);
            setOpenGroup(groupId);
            return;
        }
        setOpenGroup((prev) => (prev === groupId ? null : groupId));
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
                aria-label="Navigasi Admin"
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
                        <p className="sidebar-section-label">Utama</p>
                        <Nav.Link
                            as={NavLink}
                            to="/admin/dashboard"
                            title="Dashboard"
                            aria-label="Dashboard"
                            onClick={handleNavClick}
                        >
                            <i className="bi bi-house" aria-hidden="true"></i>
                            <span>Dashboard</span>
                        </Nav.Link>

                        <p className="sidebar-section-label">Menu Admin</p>
                        {NAV_GROUPS.map((group) => {
                            const isExpanded = !isMinimized && openGroup === group.id;
                            const hasActiveChild = activeGroupId === group.id;
                            return (
                                <React.Fragment key={group.id}>
                                    <button
                                        type="button"
                                        className={`nav-link drop-menu justify-content-between ${
                                            isExpanded ? "active-border" : ""
                                        } ${
                                            hasActiveChild && !isExpanded
                                                ? "has-active-child"
                                                : ""
                                        }`}
                                        aria-expanded={isExpanded}
                                        title={group.label}
                                        aria-label={group.label}
                                        onClick={() => handleGroupClick(group.id)}
                                    >
                                        <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                                            <i
                                                className={`bi ${group.icon}`}
                                                aria-hidden="true"
                                            ></i>
                                            <span>{group.label}</span>
                                        </div>
                                        <i
                                            className={`chrevon bi ${
                                                isExpanded
                                                    ? "bi-chevron-up"
                                                    : "bi-chevron-down"
                                            }`}
                                            aria-hidden="true"
                                        ></i>
                                    </button>
                                    <Collapse className="submenu" in={isExpanded}>
                                        <div>
                                            {group.items.map((item) => (
                                                <Nav.Link
                                                    key={item.to}
                                                    as={NavLink}
                                                    to={item.to}
                                                    title={item.text}
                                                    onClick={handleNavClick}
                                                >
                                                    <i
                                                        className={`bi ${item.icon}`}
                                                        aria-hidden="true"
                                                    ></i>
                                                    <span>{item.text}</span>
                                                </Nav.Link>
                                            ))}
                                        </div>
                                    </Collapse>
                                </React.Fragment>
                            );
                        })}
                    </div>

                    <div className="setting-box">
                        <Nav.Link
                            as={NavLink}
                            to="/admin/profile"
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
                message="Anda yakin ingin keluar dari sesi Portal Admin?"
                confirmText="Ya, Keluar"
                confirmIcon="bi-box-arrow-right"
                icon="bi-box-arrow-right"
                illustration={logoutImg}
                variant="danger"
            />
        </>
    );
};

export default AdminSideNav;
