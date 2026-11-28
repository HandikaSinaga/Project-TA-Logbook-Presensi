import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Container, Row, Col, Form, Button, Spinner } from "react-bootstrap";
import { useNavigate, Link } from "react-router-dom";
import axiosInstance from "../../../utils/axiosInstance";
import toast from "react-hot-toast";
import useConfig from "../../../hooks/useConfig";
import { useTheme } from "../../../context/ThemeContext";
import {
    setAuthData,
    getStorageToken,
    getStorageUser,
} from "../../../utils/storageHelper";
import ThemeToggle from "../../../components/ui/ThemeToggle";
import AppFooter from "../../../components/common/AppFooter";
import logoWhite from "../../../assets/images/logo-w.png";

const LOGIN_HIGHLIGHTS = [
    {
        icon: "bi-geo-alt-fill",
        title: "Presensi GPS & kamera langsung",
        desc: "Validasi radius kantor otomatis untuk kerja onsite dan offsite.",
    },
    {
        icon: "bi-journal-check",
        title: "Logbook harian & persetujuan izin",
        desc: "Catat aktivitas kerja dan pantau status tinjauan secara terbuka.",
    },
    {
        icon: "bi-shield-lock-fill",
        title: "Akses aman sesuai hak akun",
        desc: "Satu pintu masuk yang langsung mengarahkan ke ruang kerja Anda.",
    },
];

const getDashboardPath = (role) => {
    if (role === "admin") return "/admin/dashboard";
    if (role === "supervisor") return "/supervisor/dashboard";
    return "/user/dashboard";
};

const Login = () => {
    const [credentials, setCredentials] = useState({
        email: "",
        password: "",
        remember: false,
    });
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [capsLockOn, setCapsLockOn] = useState(false);
    const [formError, setFormError] = useState("");

    const navigate = useNavigate();
    const { config, loading: configLoading } = useConfig();
    const { isDarkMode } = useTheme();
    const googleButtonRef = useRef(null);
    const emailInputRef = useRef(null);

    const activeSession = useMemo(() => {
        try {
            const token = getStorageToken();
            const user = getStorageUser();
            if (token && user?.role) {
                return {
                    name: user.name || "Pengguna",
                    dashboardPath: getDashboardPath(user.role),
                };
            }
        } catch {
            // Ignore malformed storage
        }
        return null;
    }, []);

    const handleGoogleCallback = useCallback(
        async (response) => {
            try {
                setLoading(true);
                setFormError("");

                const result = await axiosInstance.post("/google-idtoken", {
                    id_token: response.credential,
                });

                if (
                    result.data.success &&
                    result.data.token &&
                    result.data.user
                ) {
                    setAuthData(result.data.token, result.data.user, true);
                    toast.success("Login dengan Google berhasil!");

                    const role = result.data.user.role;
                    setTimeout(() => {
                        navigate(getDashboardPath(role), { replace: true });
                    }, 350);
                }
            } catch (error) {
                console.error("Google login error:", error);

                let errorMessage =
                    "Login dengan Google gagal. Silakan coba lagi.";

                if (error.isNetworkError) {
                    errorMessage = error.message;
                } else if (error.response) {
                    const status = error.response.status;
                    const serverMessage = error.response.data?.message;

                    switch (status) {
                        case 400:
                            errorMessage =
                                serverMessage || "Token Google tidak valid";
                            break;
                        case 401:
                            errorMessage =
                                serverMessage || "Autentikasi Google gagal";
                            break;
                        case 403:
                            errorMessage =
                                serverMessage ||
                                "Akun Anda belum diaktifkan. Hubungi administrator.";
                            break;
                        case 404:
                            errorMessage =
                                "Email Google tidak terdaftar dalam sistem. Hubungi administrator.";
                            break;
                        case 500:
                            errorMessage =
                                "Terjadi kesalahan pada server. Silakan coba lagi nanti.";
                            break;
                        default:
                            errorMessage =
                                serverMessage ||
                                "Login dengan Google gagal. Silakan coba lagi.";
                    }
                } else if (error.request) {
                    errorMessage =
                        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";
                }

                setFormError(errorMessage);
                toast.error(errorMessage);
            } finally {
                setLoading(false);
            }
        },
        [navigate],
    );

    const renderGoogleButton = useCallback(() => {
        if (
            !window.google?.accounts?.id ||
            !config?.googleClientId ||
            !googleButtonRef.current
        ) {
            return;
        }
        try {
            googleButtonRef.current.innerHTML = "";
            window.google.accounts.id.initialize({
                client_id: config.googleClientId,
                callback: handleGoogleCallback,
                ux_mode: "popup",
                context: "signin",
            });

            window.google.accounts.id.renderButton(googleButtonRef.current, {
                type: "standard",
                theme: isDarkMode ? "filled_black" : "outline",
                size: "large",
                text: "signin_with",
                shape: "rectangular",
                logo_alignment: "left",
                width: Math.min(googleButtonRef.current.offsetWidth || 360, 400),
            });
        } catch (error) {
            console.error("Failed to initialize Google Sign-In:", error);
        }
    }, [config?.googleClientId, handleGoogleCallback, isDarkMode]);

    useEffect(() => {
        if (!config?.googleClientId || !config?.features?.googleOAuth) {
            return;
        }

        const existingScript = document.querySelector(
            'script[src="https://accounts.google.com/gsi/client"]',
        );

        if (window.google?.accounts?.id) {
            renderGoogleButton();
            return;
        }

        if (existingScript) {
            existingScript.addEventListener("load", renderGoogleButton);
            return () =>
                existingScript.removeEventListener("load", renderGoogleButton);
        }

        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.onload = renderGoogleButton;
        script.onerror = () => console.error("Failed to load Google SDK");
        document.body.appendChild(script);
    }, [config?.googleClientId, config?.features?.googleOAuth, renderGoogleButton]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setFormError("");

        const trimmedEmail = credentials.email.trim();
        if (!trimmedEmail || !credentials.password) {
            const msg = "Email dan kata sandi wajib diisi.";
            setFormError(msg);
            toast.error(msg);
            return;
        }

        try {
            setLoading(true);
            const response = await axiosInstance.post("/login", {
                email: trimmedEmail,
                password: credentials.password,
                remember: credentials.remember,
            });

            if (
                response.data.success &&
                response.data.token &&
                response.data.user
            ) {
                setAuthData(
                    response.data.token,
                    response.data.user,
                    credentials.remember,
                );

                toast.success("Login berhasil!");

                const role = response.data.user.role;
                setTimeout(() => {
                    navigate(getDashboardPath(role), { replace: true });
                }, 350);
            } else {
                throw new Error("Format response tidak valid");
            }
        } catch (error) {
            console.error("Login error:", error);

            let errorMessage = "Login gagal. Silakan coba lagi.";

            if (error.isNetworkError) {
                errorMessage = error.message;
            } else if (error.response) {
                const status = error.response.status;
                const serverMessage = error.response.data?.message;

                switch (status) {
                    case 400:
                        errorMessage =
                            serverMessage ||
                            "Email dan kata sandi wajib diisi.";
                        break;
                    case 401:
                        errorMessage =
                            serverMessage ||
                            "Email atau kata sandi yang Anda masukkan salah.";
                        break;
                    case 403:
                        errorMessage =
                            serverMessage ||
                            "Akun Anda telah dinonaktifkan. Hubungi administrator.";
                        break;
                    case 404:
                        errorMessage = "Email tidak terdaftar dalam sistem.";
                        break;
                    case 500:
                        errorMessage =
                            "Terjadi kesalahan pada server. Silakan coba lagi nanti.";
                        break;
                    default:
                        errorMessage =
                            serverMessage || "Login gagal. Silakan coba lagi.";
                }
            } else if (error.request) {
                errorMessage =
                    "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";
            }

            setFormError(errorMessage);
            toast.error(errorMessage);
        } finally {
            setLoading(false);
        }
    };

    const handlePasswordKeyCheck = (e) => {
        if (typeof e.getModifierState === "function") {
            setCapsLockOn(e.getModifierState("CapsLock"));
        }
    };

    if (configLoading) {
        return (
            <main className="login-page d-flex flex-column align-items-center justify-content-center gap-3 p-4">
                <Spinner animation="border" variant="primary" role="status" />
                <p className="text-secondary small mb-0">
                    Memuat konfigurasi autentikasi portal...
                </p>
            </main>
        );
    }

    return (
        <main className="login-page">
            <Container fluid className="p-0">
                <Row className="g-0 min-vh-100">
                    {/* Left Panel: Institutional Brand & Workspace Context */}
                    <Col
                        lg={6}
                        className="d-none d-lg-flex flex-column justify-content-center align-items-center login-brand-panel px-4 px-xl-5 py-4"
                    >
                        <div className="login-brand-inner">
                            <div className="mb-3">
                                <Link
                                    to="/"
                                    className="d-inline-flex align-items-center gap-2 text-white text-decoration-none"
                                >
                                    <img
                                        src={logoWhite}
                                        alt="Logo Sistem Presensi dan Logbook"
                                        width="34"
                                        height="34"
                                        style={{
                                            width: "auto",
                                            height: "34px",
                                            objectFit: "contain",
                                        }}
                                    />
                                    <span className="fw-bold fs-6">
                                        Presensi &amp; Logbook
                                    </span>
                                </Link>
                            </div>

                            <h1 className="login-brand-title fw-bold mb-2">
                                Ruang Kerja Presensi, Logbook, dan Perizinan
                                Terpadu
                            </h1>
                            <p className="login-brand-lead mb-3">
                                Masuk dengan akun resmi instansi untuk mencatat
                                kehadiran harian, mengisi logbook, dan mengelola
                                aktivitas operasional secara terstruktur.
                            </p>

                            <ul className="login-highlight-list">
                                {LOGIN_HIGHLIGHTS.map((item) => (
                                    <li
                                        key={item.title}
                                        className="login-highlight-item"
                                    >
                                        <span
                                            className="login-highlight-icon"
                                            aria-hidden="true"
                                        >
                                            <i className={`bi ${item.icon}`} />
                                        </span>
                                        <div className="min-w-0">
                                            <div className="login-highlight-title">
                                                {item.title}
                                            </div>
                                            <div className="login-highlight-desc">
                                                {item.desc}
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </Col>

                    {/* Right Panel: Accessible Authentication Form */}
                    <Col
                        lg={6}
                        className="d-flex flex-column justify-content-center px-3 px-sm-4 px-xl-5 py-3"
                    >
                        <div
                            className="w-100 mx-auto"
                            style={{ maxWidth: "440px" }}
                        >
                            {/* Top Utility Row */}
                            <div className="d-flex justify-content-between align-items-center mb-2">
                                <Link
                                    to="/"
                                    className="btn btn-link p-0 text-secondary text-decoration-none d-inline-flex align-items-center gap-2"
                                    style={{ minHeight: "40px" }}
                                >
                                    <i
                                        className="bi bi-arrow-left"
                                        aria-hidden="true"
                                    />
                                    <span>Kembali ke Beranda</span>
                                </Link>
                                <ThemeToggle />
                            </div>

                            {/* Compact Mobile Brand Header */}
                            <div className="login-mobile-brand d-flex d-lg-none align-items-center justify-content-between gap-2 mb-3">
                                <div className="d-flex align-items-center gap-2">
                                    <img
                                        src={logoWhite}
                                        alt="Logo Sistem Presensi dan Logbook"
                                        width="28"
                                        height="28"
                                        style={{
                                            width: "auto",
                                            height: "28px",
                                            objectFit: "contain",
                                        }}
                                    />
                                    <div className="fw-bold small lh-sm">
                                        Sistem Presensi &amp; Logbook
                                    </div>
                                </div>
                            </div>

                            {/* Active Session Shortcut Banner */}
                            {activeSession && (
                                <div className="login-session-banner mb-3">
                                    <div className="small">
                                        <div className="fw-bold">
                                            Sesi aktif: {activeSession.name}
                                        </div>
                                        <div>
                                            Anda sudah masuk ke portal
                                        </div>
                                    </div>
                                    <Link
                                        to={activeSession.dashboardPath}
                                        className="btn btn-primary btn-sm"
                                    >
                                        Buka Dashboard
                                    </Link>
                                </div>
                            )}

                            <div className="mb-3">
                                <h2 className="h3 fw-bold mb-1">
                                    Masuk ke Portal
                                </h2>
                                <p className="text-secondary small mb-0">
                                    Masukkan email dan kata sandi akun Anda
                                    untuk melanjutkan.
                                </p>
                            </div>

                            <div className="login-card p-3 p-sm-4">
                                {formError && (
                                    <div
                                        role="alert"
                                        aria-live="assertive"
                                        className="alert alert-danger d-flex align-items-start gap-2 py-2 px-3 mb-3 small"
                                    >
                                        <i
                                            className="bi bi-exclamation-circle-fill mt-1 flex-shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>{formError}</span>
                                    </div>
                                )}

                                <Form onSubmit={handleSubmit} noValidate>
                                    <Form.Group
                                        className="mb-3"
                                        controlId="formEmail"
                                    >
                                        <Form.Label className="fw-semibold small">
                                            Email{" "}
                                            <span
                                                className="text-danger"
                                                aria-hidden="true"
                                            >
                                                *
                                            </span>
                                        </Form.Label>
                                        <div className="input-group">
                                            <span
                                                className="input-group-text login-input-icon"
                                                aria-hidden="true"
                                            >
                                                <i className="bi bi-envelope" />
                                            </span>
                                            <Form.Control
                                                ref={emailInputRef}
                                                type="email"
                                                inputMode="email"
                                                autoComplete="email"
                                                placeholder="nama@instansi.go.id"
                                                value={credentials.email}
                                                onChange={(e) => {
                                                    if (formError)
                                                        setFormError("");
                                                    setCredentials({
                                                        ...credentials,
                                                        email: e.target.value,
                                                    });
                                                }}
                                                disabled={loading}
                                                required
                                            />
                                        </div>
                                    </Form.Group>

                                    <Form.Group
                                        className="mb-3"
                                        controlId="formPassword"
                                    >
                                        <Form.Label className="fw-semibold small">
                                            Kata Sandi{" "}
                                            <span
                                                className="text-danger"
                                                aria-hidden="true"
                                            >
                                                *
                                            </span>
                                        </Form.Label>
                                        <div className="input-group">
                                            <span
                                                className="input-group-text login-input-icon"
                                                aria-hidden="true"
                                            >
                                                <i className="bi bi-lock" />
                                            </span>
                                            <Form.Control
                                                type={
                                                    showPassword
                                                        ? "text"
                                                        : "password"
                                                }
                                                autoComplete="current-password"
                                                placeholder="Masukkan kata sandi"
                                                value={credentials.password}
                                                onChange={(e) => {
                                                    if (formError)
                                                        setFormError("");
                                                    setCredentials({
                                                        ...credentials,
                                                        password:
                                                            e.target.value,
                                                    });
                                                }}
                                                onKeyUp={handlePasswordKeyCheck}
                                                onKeyDown={
                                                    handlePasswordKeyCheck
                                                }
                                                disabled={loading}
                                                required
                                            />
                                            <button
                                                className="btn btn-outline-secondary"
                                                type="button"
                                                onClick={() =>
                                                    setShowPassword(
                                                        (prev) => !prev,
                                                    )
                                                }
                                                disabled={loading}
                                                aria-pressed={showPassword}
                                                aria-label={
                                                    showPassword
                                                        ? "Sembunyikan kata sandi"
                                                        : "Tampilkan kata sandi"
                                                }
                                                style={{
                                                    minWidth: "44px",
                                                    minHeight: "44px",
                                                }}
                                            >
                                                <i
                                                    className={`bi bi-eye${
                                                        showPassword
                                                            ? "-slash"
                                                            : ""
                                                    }`}
                                                    aria-hidden="true"
                                                />
                                            </button>
                                        </div>
                                        {capsLockOn && (
                                            <div
                                                className="login-capslock-hint"
                                                role="status"
                                            >
                                                <i
                                                    className="bi bi-exclamation-triangle-fill"
                                                    aria-hidden="true"
                                                />
                                                <span>
                                                    Caps Lock sedang aktif
                                                </span>
                                            </div>
                                        )}
                                    </Form.Group>

                                    <div className="d-flex justify-content-between align-items-center mb-3">
                                        <Form.Group
                                            controlId="formRemember"
                                            className="mb-0"
                                        >
                                            <Form.Check
                                                type="checkbox"
                                                label="Ingat sesi di perangkat ini"
                                                checked={credentials.remember}
                                                onChange={(e) =>
                                                    setCredentials({
                                                        ...credentials,
                                                        remember:
                                                            e.target.checked,
                                                    })
                                                }
                                                disabled={loading}
                                            />
                                        </Form.Group>
                                    </div>

                                    <Button
                                        type="submit"
                                        variant="primary"
                                        className="w-100 login-submit-btn d-inline-flex align-items-center justify-content-center gap-2"
                                        disabled={loading}
                                    >
                                        {loading ? (
                                            <>
                                                <Spinner
                                                    animation="border"
                                                    size="sm"
                                                    role="status"
                                                />
                                                <span>Memverifikasi akun...</span>
                                            </>
                                        ) : (
                                            <>
                                                <i
                                                    className="bi bi-box-arrow-in-right"
                                                    aria-hidden="true"
                                                />
                                                <span>Masuk ke Portal</span>
                                            </>
                                        )}
                                    </Button>

                                    {config?.features?.googleOAuth && (
                                        <>
                                            <div className="login-divider">
                                                <span>
                                                    atau masuk dengan Google
                                                </span>
                                            </div>

                                            <div
                                                ref={googleButtonRef}
                                                className="w-100 d-flex justify-content-center"
                                                style={{ minHeight: "42px" }}
                                            />
                                        </>
                                    )}

                                    <p className="text-center mt-3 mb-0 small text-secondary">
                                        Belum memiliki akun atau lupa kata
                                        sandi? Hubungi administrator instansi
                                        Anda.
                                    </p>
                                </Form>
                            </div>

                            <AppFooter variant="compact" />
                        </div>
                    </Col>
                </Row>
            </Container>
        </main>
    );
};

export default Login;
