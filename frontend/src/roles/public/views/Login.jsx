import React, { useState, useEffect, useRef } from "react";
import { Container, Row, Col, Form, Button, Spinner } from "react-bootstrap";
import { useNavigate, Link } from "react-router-dom";
import axiosInstance from "../../../utils/axiosInstance";
import toast from "react-hot-toast";
import useConfig from "../../../hooks/useConfig";
import { setAuthData } from "../../../utils/storageHelper";
import ThemeToggle from "../../../components/ui/ThemeToggle";
import AppFooter from "../../../components/common/AppFooter";
import logoWhite from "../../../assets/images/logo-w.png";

const Login = () => {
    const [credentials, setCredentials] = useState({
        email: "",
        password: "",
        remember: false,
    });
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const navigate = useNavigate();
    const { config, loading: configLoading } = useConfig();
    const googleButtonRef = useRef(null);

    useEffect(() => {
        if (!config?.googleClientId) {
            return;
        }

        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        document.body.appendChild(script);

        script.onload = () => {
            if (
                window.google &&
                config.googleClientId &&
                googleButtonRef.current
            ) {
                try {
                    window.google.accounts.id.initialize({
                        client_id: config.googleClientId,
                        callback: handleGoogleCallback,
                        ux_mode: "popup",
                        context: "signin",
                    });

                    window.google.accounts.id.renderButton(
                        googleButtonRef.current,
                        {
                            type: "standard",
                            theme: "outline",
                            size: "large",
                            text: "signin_with",
                            shape: "rectangular",
                            logo_alignment: "left",
                            width: googleButtonRef.current.offsetWidth || 300,
                        },
                    );
                } catch (error) {
                    console.error(
                        "Failed to initialize Google Sign-In:",
                        error,
                    );
                }
            }
        };

        script.onerror = () => {
            console.error("Failed to load Google SDK");
        };

        return () => {
            if (document.body.contains(script)) {
                document.body.removeChild(script);
            }
        };
    }, [config]);

    const handleGoogleCallback = async (response) => {
        try {
            setLoading(true);

            const result = await axiosInstance.post("/google-idtoken", {
                id_token: response.credential,
            });

            if (result.data.success && result.data.token && result.data.user) {
                setAuthData(result.data.token, result.data.user, true);

                toast.success("Login dengan Google berhasil!");

                const role = result.data.user.role;
                setTimeout(() => {
                    if (role === "admin")
                        navigate("/admin/dashboard", { replace: true });
                    else if (role === "supervisor")
                        navigate("/supervisor/dashboard", { replace: true });
                    else navigate("/user/dashboard", { replace: true });
                }, 500);
            }
        } catch (error) {
            console.error("Google login error:", error);

            let errorMessage = "Login dengan Google gagal. Silakan coba lagi.";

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

            toast.error(errorMessage);
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!credentials.email || !credentials.password) {
            toast.error("Email dan password harus diisi");
            return;
        }

        try {
            setLoading(true);
            const response = await axiosInstance.post("/login", {
                email: credentials.email,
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
                    if (role === "admin")
                        navigate("/admin/dashboard", { replace: true });
                    else if (role === "supervisor")
                        navigate("/supervisor/dashboard", { replace: true });
                    else navigate("/user/dashboard", { replace: true });
                }, 500);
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
                            serverMessage || "Email dan password harus diisi";
                        break;
                    case 401:
                        errorMessage =
                            serverMessage ||
                            "Email atau password yang Anda masukkan salah";
                        break;
                    case 403:
                        errorMessage =
                            serverMessage ||
                            "Akun Anda telah dinonaktifkan. Hubungi administrator.";
                        break;
                    case 404:
                        errorMessage = "Email tidak terdaftar dalam sistem";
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

            toast.error(errorMessage);
        } finally {
            setLoading(false);
        }
    };

    if (configLoading) {
        return (
            <Container
                fluid
                className="login-page d-flex align-items-center justify-content-center"
            >
                <Spinner animation="border" variant="primary" role="status" />
            </Container>
        );
    }

    return (
        <Container fluid className="login-page p-0">
            <Row className="g-0 min-vh-100">
                {/* Left Panel — Deep Cobalt-Navy Branding */}
                <Col
                    lg={6}
                    className="d-none d-lg-flex flex-column justify-content-center align-items-center login-brand-panel p-5"
                >
                    <div
                        className="text-center mb-4"
                        style={{ maxWidth: "460px" }}
                    >
                        <div className="mb-4 d-flex justify-content-center">
                            <img
                                src={logoWhite}
                                alt="Logo"
                                height="44"
                                style={{ objectFit: "contain" }}
                            />
                        </div>
                        <h1 className="display-6 fw-bold mb-3">
                            Presensi &amp; Logbook Terintegrasi
                        </h1>
                        <p className="lead mb-0">
                            Catat kehadiran, dokumentasikan aktivitas harian, dan
                            kelola persetujuan tim dalam satu portal.
                        </p>
                    </div>
                    <svg
                        width="260"
                        height="260"
                        viewBox="0 0 300 300"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        aria-hidden="true"
                    >
                        <circle
                            cx="150"
                            cy="150"
                            r="100"
                            fill="white"
                            fillOpacity="0.08"
                        />
                        <circle
                            cx="150"
                            cy="150"
                            r="70"
                            fill="white"
                            fillOpacity="0.12"
                        />
                        <rect
                            x="110"
                            y="110"
                            width="80"
                            height="80"
                            rx="12"
                            fill="white"
                            fillOpacity="0.18"
                        />
                        <path
                            d="M130 150 L145 165 L175 135"
                            stroke="white"
                            strokeWidth="6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                </Col>

                {/* Right Panel — Login Form */}
                <Col
                    lg={6}
                    className="d-flex flex-column justify-content-center p-3 p-sm-4 p-md-5"
                >
                    <div
                        className="w-100 mx-auto"
                        style={{ maxWidth: "440px" }}
                    >
                        <div className="d-flex justify-content-between align-items-center mb-4">
                            <Link
                                to="/"
                                className="btn btn-link p-0 text-secondary"
                            >
                                <i
                                    className="bi bi-arrow-left"
                                    aria-hidden="true"
                                ></i>
                                Kembali ke Beranda
                            </Link>
                            <ThemeToggle />
                        </div>

                        <div className="mb-4">
                            <h2 className="h3 fw-bold mb-1">Selamat Datang</h2>
                            <p className="text-secondary mb-0">
                                Masuk ke akun Anda untuk melanjutkan.
                            </p>
                        </div>

                        <div className="login-card p-4">
                            <Form onSubmit={handleSubmit}>
                                <Form.Group
                                    className="mb-3"
                                    controlId="formEmail"
                                >
                                    <Form.Label>
                                        Email{" "}
                                        <span className="text-danger">*</span>
                                    </Form.Label>
                                    <Form.Control
                                        type="email"
                                        placeholder="nama@email.com"
                                        value={credentials.email}
                                        onChange={(e) =>
                                            setCredentials({
                                                ...credentials,
                                                email: e.target.value,
                                            })
                                        }
                                        disabled={loading}
                                        required
                                    />
                                </Form.Group>

                                <Form.Group
                                    className="mb-3"
                                    controlId="formPassword"
                                >
                                    <Form.Label>
                                        Password{" "}
                                        <span className="text-danger">*</span>
                                    </Form.Label>
                                    <div className="input-group">
                                        <Form.Control
                                            type={
                                                showPassword
                                                    ? "text"
                                                    : "password"
                                            }
                                            placeholder="Masukkan password"
                                            value={credentials.password}
                                            onChange={(e) =>
                                                setCredentials({
                                                    ...credentials,
                                                    password: e.target.value,
                                                })
                                            }
                                            disabled={loading}
                                            required
                                        />
                                        <button
                                            className="btn btn-outline-secondary"
                                            type="button"
                                            onClick={() =>
                                                setShowPassword(!showPassword)
                                            }
                                            disabled={loading}
                                            aria-label={
                                                showPassword
                                                    ? "Sembunyikan password"
                                                    : "Tampilkan password"
                                            }
                                        >
                                            <i
                                                className={`bi bi-eye${
                                                    showPassword ? "-slash" : ""
                                                }`}
                                                aria-hidden="true"
                                            ></i>
                                        </button>
                                    </div>
                                </Form.Group>

                                <div className="d-flex justify-content-between align-items-center mb-4">
                                    <Form.Group
                                        controlId="formRemember"
                                        className="mb-0"
                                    >
                                        <Form.Check
                                            type="checkbox"
                                            label="Ingat saya"
                                            checked={credentials.remember}
                                            onChange={(e) =>
                                                setCredentials({
                                                    ...credentials,
                                                    remember: e.target.checked,
                                                })
                                            }
                                            disabled={loading}
                                        />
                                    </Form.Group>
                                </div>

                                <Button
                                    type="submit"
                                    variant="primary"
                                    className="w-100 mb-3"
                                    disabled={loading}
                                >
                                    {loading ? (
                                        <>
                                            <Spinner
                                                animation="border"
                                                size="sm"
                                                role="status"
                                            />
                                            Memproses...
                                        </>
                                    ) : (
                                        "Masuk"
                                    )}
                                </Button>

                                {config?.features?.googleOAuth && (
                                    <>
                                        <div className="text-center my-3">
                                            <span className="text-muted small">
                                                atau
                                            </span>
                                        </div>

                                        <div
                                            ref={googleButtonRef}
                                            className="w-100 d-flex justify-content-center"
                                            style={{ minHeight: "44px" }}
                                        />
                                    </>
                                )}

                                <p className="text-center mt-4 mb-0 small text-secondary">
                                    Belum punya akun? Hubungi administrator
                                    untuk pembuatan akun.
                                </p>
                            </Form>
                        </div>
                        <AppFooter variant="compact" />
                    </div>
                </Col>
            </Row>
        </Container>
    );
};

export default Login;
