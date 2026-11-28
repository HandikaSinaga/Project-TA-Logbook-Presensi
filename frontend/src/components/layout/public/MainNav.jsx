import React, { useState, useEffect } from "react";
import { Navbar, Nav, Container, Button } from "react-bootstrap";
import { useLocation, useNavigate } from "react-router-dom";
import ThemeToggle from "../../ui/ThemeToggle";
import logoWhite from "../../../assets/images/logo-w.png";

const MainNav = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [scrolled, setScrolled] = useState(false);
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 24);
        window.addEventListener("scroll", handleScroll, { passive: true });
        return () => window.removeEventListener("scroll", handleScroll);
    }, []);

    const scrollToSection = (sectionId) => {
        setExpanded(false);
        const element = document.getElementById(sectionId);
        if (element) {
            element.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    };

    const isLanding = location.pathname === "/";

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
                    className="d-flex align-items-center text-white text-decoration-none"
                >
                    <img
                        src={logoWhite}
                        alt="Logo"
                        height="32"
                        style={{ objectFit: "contain" }}
                    />
                </Navbar.Brand>

                <div className="d-flex align-items-center gap-2 order-lg-3">
                    <ThemeToggle onHero />
                    {isLanding && (
                        <Button
                            type="button"
                            onClick={() => {
                                setExpanded(false);
                                navigate("/login");
                            }}
                            variant="light"
                            className="d-none d-lg-inline-flex px-4"
                        >
                            Masuk
                        </Button>
                    )}
                    {isLanding && (
                        <Navbar.Toggle
                            aria-controls="public-navbar-nav"
                            aria-label="Buka menu navigasi"
                        >
                            <i className="bi bi-list fs-4" aria-hidden="true"></i>
                        </Navbar.Toggle>
                    )}
                </div>

                {isLanding && (
                    <Navbar.Collapse
                        id="public-navbar-nav"
                        className="order-lg-2"
                    >
                        <Nav className="mx-auto align-items-lg-center gap-1">
                            <Nav.Link
                                href="#hero"
                                onClick={(e) => {
                                    e.preventDefault();
                                    scrollToSection("hero");
                                }}
                            >
                                Beranda
                            </Nav.Link>
                            <Nav.Link
                                href="#whatis"
                                onClick={(e) => {
                                    e.preventDefault();
                                    scrollToSection("whatis");
                                }}
                            >
                                Tentang
                            </Nav.Link>
                            <Nav.Link
                                href="#feature"
                                onClick={(e) => {
                                    e.preventDefault();
                                    scrollToSection("feature");
                                }}
                            >
                                Fitur
                            </Nav.Link>
                            <Nav.Link
                                href="#youget"
                                onClick={(e) => {
                                    e.preventDefault();
                                    scrollToSection("youget");
                                }}
                            >
                                Keunggulan
                            </Nav.Link>
                            <div className="d-lg-none mt-2 pt-2 border-top border-secondary">
                                <Button
                                    type="button"
                                    variant="light"
                                    className="w-100"
                                    onClick={() => {
                                        setExpanded(false);
                                        navigate("/login");
                                    }}
                                >
                                    <i
                                        className="bi bi-box-arrow-in-right me-1"
                                        aria-hidden="true"
                                    ></i>
                                    Masuk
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
