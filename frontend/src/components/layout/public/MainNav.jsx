import React, { useState, useEffect, useMemo } from "react";
import { Navbar, Nav, Container, Button } from "react-bootstrap";
import { useLocation, useNavigate } from "react-router-dom";
import ThemeToggle from "../../ui/ThemeToggle";
import logoWhite from "../../../assets/images/logo-w.png";
import { getStorageToken, getStorageUser } from "../../../utils/storageHelper";

const NAV_SECTIONS = [
    { id: "hero", label: "Beranda" },
    { id: "whatis", label: "Tentang" },
    { id: "feature", label: "Fitur" },
    { id: "youget", label: "Keunggulan" },
];

const getDashboardPath = (role) => {
    if (role === "admin") return "/admin/dashboard";
    if (role === "supervisor") return "/supervisor/dashboard";
    return "/user/dashboard";
};

const MainNav = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [scrolled, setScrolled] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [activeSection, setActiveSection] = useState("hero");

    const activeSession = useMemo(() => {
        try {
            const token = getStorageToken();
            const user = getStorageUser();
            if (token && user?.role) {
                return {
                    name: user.name || "Pengguna",
                    role: user.role,
                    dashboardPath: getDashboardPath(user.role),
                };
            }
        } catch {
            // Ignore malformed storage
        }
        return null;
    }, [location.pathname]);

    const isLanding = location.pathname === "/";

    useEffect(() => {
        const handleScroll = () => {
            setScrolled(window.scrollY > 20);
            if (!isLanding) return;
            const atBottom =
                window.innerHeight + window.scrollY >=
                document.documentElement.scrollHeight - 24;
            if (atBottom) {
                setActiveSection("youget");
                return;
            }
            const offset = window.scrollY + 140;
            let current = "hero";
            for (const sec of NAV_SECTIONS) {
                const el = document.getElementById(sec.id);
                if (el && el.offsetTop <= offset) {
                    current = sec.id;
                }
            }
            setActiveSection(current);
        };

        handleScroll();
        window.addEventListener("scroll", handleScroll, { passive: true });
        return () => window.removeEventListener("scroll", handleScroll);
    }, [isLanding]);

    useEffect(() => {
        if (!expanded) return;
        const onKeyDown = (e) => {
            if (e.key === "Escape") setExpanded(false);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [expanded]);

    const scrollToSection = (sectionId) => {
        setExpanded(false);
        const element = document.getElementById(sectionId);
        if (element) {
            element.scrollIntoView({ behavior: "smooth", block: "start" });
            setActiveSection(sectionId);
        }
    };

    const handlePrimaryAction = () => {
        setExpanded(false);
        navigate(activeSession ? activeSession.dashboardPath : "/login");
    };

    return (
        <Navbar
            expanded={expanded}
            onToggle={setExpanded}
            expand="lg"
            fixed="top"
            className={`public-navbar ${scrolled ? "is-scrolled" : ""}`}
        >
            <Container>
                <Navbar.Brand
                    href="/"
                    onClick={(e) => {
                        if (isLanding) {
                            e.preventDefault();
                            scrollToSection("hero");
                        }
                    }}
                    className="d-flex align-items-center gap-2 text-white text-decoration-none public-brand"
                >
                    <img
                        src={logoWhite}
                        alt="Logo Sistem Presensi dan Logbook"
                        width="32"
                        height="32"
                        style={{ width: "auto", height: "32px", objectFit: "contain" }}
                    />
                    <span className="public-brand-text d-none d-sm-inline">
                        Presensi &amp; Logbook
                    </span>
                </Navbar.Brand>

                <div className="d-flex align-items-center gap-2 order-lg-3">
                    <ThemeToggle onHero />
                    {isLanding && (
                        <Button
                            type="button"
                            onClick={handlePrimaryAction}
                            variant="light"
                            className="d-none d-lg-inline-flex align-items-center gap-2 px-3 public-nav-cta"
                        >
                            <i
                                className={`bi ${
                                    activeSession
                                        ? "bi-speedometer2"
                                        : "bi-box-arrow-in-right"
                                }`}
                                aria-hidden="true"
                            />
                            <span>
                                {activeSession ? "Buka Dashboard" : "Masuk Portal"}
                            </span>
                        </Button>
                    )}
                    {isLanding && (
                        <Navbar.Toggle
                            aria-controls="public-navbar-nav"
                            aria-label={
                                expanded
                                    ? "Tutup menu navigasi"
                                    : "Buka menu navigasi"
                            }
                            aria-expanded={expanded}
                            className="d-inline-flex d-lg-none align-items-center gap-2 px-3"
                        >
                            <i
                                className={`bi ${expanded ? "bi-x-lg" : "bi-list"} fs-5`}
                                aria-hidden="true"
                            />
                            <span className="small fw-semibold">Menu</span>
                        </Navbar.Toggle>
                    )}
                </div>

                {isLanding && (
                    <Navbar.Collapse
                        id="public-navbar-nav"
                        className="order-lg-2"
                    >
                        <Nav
                            className="mx-auto align-items-lg-center gap-1"
                            aria-label="Navigasi halaman utama"
                        >
                            {NAV_SECTIONS.map((sec) => (
                                <Nav.Link
                                    key={sec.id}
                                    href={`#${sec.id}`}
                                    active={activeSection === sec.id}
                                    aria-current={
                                        activeSection === sec.id
                                            ? "location"
                                            : undefined
                                    }
                                    onClick={(e) => {
                                        e.preventDefault();
                                        scrollToSection(sec.id);
                                    }}
                                >
                                    {sec.label}
                                </Nav.Link>
                            ))}

                            <div className="d-lg-none mt-2 pt-2 border-top border-light border-opacity-25">
                                <Button
                                    type="button"
                                    variant="light"
                                    className="w-100 public-nav-cta"
                                    onClick={handlePrimaryAction}
                                >
                                    <i
                                        className={`bi ${
                                            activeSession
                                                ? "bi-speedometer2"
                                                : "bi-box-arrow-in-right"
                                        } me-2`}
                                        aria-hidden="true"
                                    />
                                    {activeSession
                                        ? "Buka Dashboard"
                                        : "Masuk Portal"}
                                </Button>
                            </div>
                        </Nav>
                    </Navbar.Collapse>
                )}
            </Container>
        </Navbar>
    );
};

export default MainNav;
