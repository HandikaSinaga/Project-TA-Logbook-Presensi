import React, { useState, useEffect } from "react";
import { Dropdown, Button } from "react-bootstrap";
import ConfirmModal from "../../common/ConfirmModal";
import { Link } from "react-router-dom";
import { logout } from "../../../services/authService";
import { getAvatarUrl } from "../../../utils/Constant";
import { clearStorage } from "../../../utils/storageHelper";
import {
    validName,
    getDateNow,
    loadUserData as loadUserFromStorage,
} from "../../../utils/navbarHelpers";
import ThemeToggle from "../../ui/ThemeToggle";
import NotificationBell from "../../common/NotificationBell";
import logoutImg from "../../../assets/images/logout.png";

const SupervisorNavbar = ({ sidebarOpen = false, onToggleSidebar }) => {
    const [show, setShow] = useState(false);
    const [userData, setUserData] = useState({ name: "Supervisor", email: "" });

    useEffect(() => {
        const data = loadUserFromStorage();
        if (data) setUserData(data);

        const handleProfileSync = (event) => {
            if (event?.detail) {
                setUserData(event.detail);
                return;
            }
            const updatedData = loadUserFromStorage();
            if (updatedData) setUserData(updatedData);
        };

        window.addEventListener("storage", handleProfileSync);
        window.addEventListener("profile-updated", handleProfileSync);
        return () => {
            window.removeEventListener("storage", handleProfileSync);
            window.removeEventListener("profile-updated", handleProfileSync);
        };
    }, []);

    const handleLogout = async () => {
        try {
            await logout();
            window.location.href = "/login";
        } catch (error) {
            console.error("Logout failed", error);
            clearStorage();
            window.location.href = "/login";
        }
    };

    return (
        <>
            <header className="portal-navbar">
                <div className="portal-navbar-left">
                    <Button
                        type="button"
                        variant="light"
                        className="d-lg-none portal-menu-btn"
                        onClick={onToggleSidebar}
                        aria-label="Buka menu navigasi"
                        aria-expanded={sidebarOpen}
                    >
                        <i className="bi bi-list fs-4" aria-hidden="true"></i>
                    </Button>
                    <div className="portal-navbar-title">
                        <span className="portal-navbar-date">
                            {getDateNow()}
                        </span>
                        <span className="portal-navbar-subtitle">
                            Portal Supervisor
                        </span>
                    </div>
                </div>

                <div className="portal-navbar-actions">
                    <NotificationBell />
                    <ThemeToggle />

                    <Dropdown align="end">
                        <Dropdown.Toggle
                            id="supervisor-profile-dropdown"
                            variant="light"
                            className="portal-profile-toggle"
                        >
                            <img
                                src={getAvatarUrl(userData)}
                                alt={validName(userData.name, "Supervisor")}
                                width="26"
                                height="26"
                                className="rounded-circle"
                                style={{ objectFit: "cover" }}
                                onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                        userData.name || "Supervisor",
                                    )}&background=1b8ce2&color=fff&bold=true&size=128`;
                                }}
                            />
                            <span
                                className="d-none d-sm-inline truncate text-start"
                                style={{ maxWidth: "120px" }}
                            >
                                {validName(userData.name, "Supervisor")}
                            </span>
                        </Dropdown.Toggle>

                        <Dropdown.Menu>
                            <Dropdown.Item as={Link} to="/supervisor/profile">
                                <i
                                    className="bi bi-person-circle me-2"
                                    aria-hidden="true"
                                ></i>
                                Profil
                            </Dropdown.Item>
                            <Dropdown.Divider />
                            <Dropdown.Item
                                onClick={() => setShow(true)}
                                className="text-danger"
                            >
                                <i
                                    className="bi bi-box-arrow-right me-2"
                                    aria-hidden="true"
                                ></i>
                                Keluar
                            </Dropdown.Item>
                        </Dropdown.Menu>
                    </Dropdown>
                </div>
            </header>

            <ConfirmModal
                show={show}
                onClose={() => setShow(false)}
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

export default SupervisorNavbar;
