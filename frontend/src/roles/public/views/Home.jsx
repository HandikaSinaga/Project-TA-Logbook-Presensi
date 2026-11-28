import React from "react";
import { Container, Row, Col, Button, Card } from "react-bootstrap";
import { Link } from "react-router-dom";
import MainNav from "../../../components/layout/public/MainNav";

const Home = () => {
    return (
        <>
            <MainNav />
            <main className="landing-page">
                {/* Hero Section */}
                <section id="hero" className="hero-section hero-surface">
                    <Container>
                        <Row className="align-items-center g-4 py-4">
                            <Col lg={6} className="text-center text-lg-start">
                                <h1 className="fw-bold mb-3">
                                    Kelola Presensi &amp; Logbook Tim Secara Terstruktur
                                </h1>
                                <p className="lead mb-4">
                                    Catat kehadiran berbasis lokasi, dokumentasikan
                                    aktivitas kerja harian, dan tinjau pengajuan izin
                                    dalam satu portal untuk karyawan, supervisor, dan admin.
                                </p>
                                <div className="hero-actions d-flex gap-3 justify-content-center justify-content-lg-start">
                                    <Link to="/login">
                                        <Button
                                            variant="light"
                                            size="lg"
                                            className="px-4"
                                        >
                                            <i
                                                className="bi bi-box-arrow-in-right"
                                                aria-hidden="true"
                                            ></i>
                                            Masuk ke Portal
                                        </Button>
                                    </Link>
                                    <Button
                                        type="button"
                                        variant="outline-light"
                                        size="lg"
                                        className="px-4"
                                        onClick={() =>
                                            document
                                                .getElementById("feature")
                                                ?.scrollIntoView({
                                                    behavior: "smooth",
                                                })
                                        }
                                    >
                                        Lihat Fitur
                                    </Button>
                                </div>
                            </Col>
                            <Col lg={6} className="text-center">
                                <svg
                                    width="100%"
                                    height="300"
                                    viewBox="0 0 500 320"
                                    fill="none"
                                    xmlns="http://www.w3.org/2000/svg"
                                    aria-hidden="true"
                                    style={{ maxWidth: "460px" }}
                                >
                                    <rect
                                        x="30"
                                        y="20"
                                        width="440"
                                        height="280"
                                        rx="16"
                                        fill="rgba(255,255,255,0.08)"
                                        stroke="rgba(255,255,255,0.28)"
                                        strokeWidth="1.5"
                                    />
                                    <rect
                                        x="60"
                                        y="56"
                                        width="115"
                                        height="76"
                                        rx="10"
                                        fill="rgba(255,255,255,0.16)"
                                    />
                                    <rect
                                        x="192"
                                        y="56"
                                        width="115"
                                        height="76"
                                        rx="10"
                                        fill="rgba(255,255,255,0.16)"
                                    />
                                    <rect
                                        x="324"
                                        y="56"
                                        width="115"
                                        height="76"
                                        rx="10"
                                        fill="rgba(255,255,255,0.16)"
                                    />
                                    <rect
                                        x="60"
                                        y="152"
                                        width="379"
                                        height="116"
                                        rx="10"
                                        fill="rgba(255,255,255,0.12)"
                                    />
                                    <circle
                                        cx="250"
                                        cy="210"
                                        r="32"
                                        fill="rgba(255,255,255,0.22)"
                                    />
                                    <path
                                        d="M250 192 L250 210 L264 222"
                                        stroke="#FFFFFF"
                                        strokeWidth="3.5"
                                        strokeLinecap="round"
                                    />
                                </svg>
                            </Col>
                        </Row>
                    </Container>
                </section>

                {/* About Section */}
                <section id="whatis">
                    <Container>
                        <div
                            className="text-center mx-auto"
                            style={{ maxWidth: "760px" }}
                        >
                            <h2 className="fw-bold mb-3">
                                Apa itu Sistem Presensi &amp; Logbook?
                            </h2>
                            <p className="text-secondary lead mb-0">
                                Platform operasional untuk mencatat kehadiran harian,
                                memvalidasi lokasi kerja, merekap logbook, dan
                                mempermudah persetujuan izin antara karyawan,
                                supervisor, dan admin.
                            </p>
                        </div>
                    </Container>
                </section>

                {/* Features Section */}
                <section id="feature" className="features-section">
                    <Container>
                        <div className="text-center mb-5">
                            <h2 className="fw-bold mb-2">Fitur Utama</h2>
                            <p className="text-secondary mb-0">
                                Modul operasional untuk kehadiran, dokumentasi, dan pelaporan
                            </p>
                        </div>
                        <Row className="g-4">
                            <Col sm={6} lg={3}>
                                <Card className="h-100 hover-lift">
                                    <Card.Body className="text-center p-4">
                                        <div
                                            className="feature-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-calendar-check"></i>
                                        </div>
                                        <h3 className="h5 fw-bold mb-2">
                                            Presensi Digital
                                        </h3>
                                        <p className="text-secondary small mb-0">
                                            Catat check-in dan check-out dengan
                                            validasi lokasi kantor serta keterangan
                                            kerja onsite atau offsite.
                                        </p>
                                    </Card.Body>
                                </Card>
                            </Col>
                            <Col sm={6} lg={3}>
                                <Card className="h-100 hover-lift">
                                    <Card.Body className="text-center p-4">
                                        <div
                                            className="feature-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-journal-text"></i>
                                        </div>
                                        <h3 className="h5 fw-bold mb-2">
                                            Logbook Harian
                                        </h3>
                                        <p className="text-secondary small mb-0">
                                            Catat aktivitas kerja harian lengkap
                                            dengan alur tinjauan dan persetujuan
                                            oleh supervisor divisi.
                                        </p>
                                    </Card.Body>
                                </Card>
                            </Col>
                            <Col sm={6} lg={3}>
                                <Card className="h-100 hover-lift">
                                    <Card.Body className="text-center p-4">
                                        <div
                                            className="feature-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-calendar-week"></i>
                                        </div>
                                        <h3 className="h5 fw-bold mb-2">
                                            Kalender &amp; Izin
                                        </h3>
                                        <p className="text-secondary small mb-0">
                                            Pantau jadwal hari kerja, hari libur,
                                            serta status pengajuan cuti dan izin
                                            dalam tampilan kalender.
                                        </p>
                                    </Card.Body>
                                </Card>
                            </Col>
                            <Col sm={6} lg={3}>
                                <Card className="h-100 hover-lift">
                                    <Card.Body className="text-center p-4">
                                        <div
                                            className="feature-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-file-earmark-bar-graph"></i>
                                        </div>
                                        <h3 className="h5 fw-bold mb-2">
                                            Laporan Terpusat
                                        </h3>
                                        <p className="text-secondary small mb-0">
                                            Saring data per periode, divisi, atau
                                            karyawan lalu ekspor rekap kehadiran
                                            untuk evaluasi rutin.
                                        </p>
                                    </Card.Body>
                                </Card>
                            </Col>
                        </Row>
                    </Container>
                </section>

                {/* Benefits Section */}
                <section id="youget" className="benefits-section">
                    <Container>
                        <Row className="align-items-center g-4">
                            <Col lg={7}>
                                <h2 className="fw-bold mb-4">
                                    Alur Kerja Jelas untuk Setiap Peran
                                </h2>
                                <div className="d-flex flex-column gap-3">
                                    <div className="d-flex align-items-start gap-3">
                                        <span
                                            className="stat-icon-chip chip-success"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-person-check"></i>
                                        </span>
                                        <div>
                                            <h3 className="h6 fw-bold mb-1">
                                                Karyawan
                                            </h3>
                                            <p className="text-secondary small mb-0">
                                                Check-in/out cepat, isi logbook harian,
                                                ajukan izin, dan cek riwayat pribadi
                                                dari desktop maupun ponsel.
                                            </p>
                                        </div>
                                    </div>
                                    <div className="d-flex align-items-start gap-3">
                                        <span
                                            className="stat-icon-chip"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-people"></i>
                                        </span>
                                        <div>
                                            <h3 className="h6 fw-bold mb-1">
                                                Supervisor
                                            </h3>
                                            <p className="text-secondary small mb-0">
                                                Pantau kehadiran anggota divisi, setujui
                                                atau tolak pengajuan izin dan logbook,
                                                serta tinjau kalender kerja tim.
                                            </p>
                                        </div>
                                    </div>
                                    <div className="d-flex align-items-start gap-3">
                                        <span
                                            className="stat-icon-chip"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-sliders"></i>
                                        </span>
                                        <div>
                                            <h3 className="h6 fw-bold mb-1">
                                                Administrator
                                            </h3>
                                            <p className="text-secondary small mb-0">
                                                Kelola akun pengguna, divisi, lokasi
                                                kantor, hari libur, aturan jam kerja,
                                                dan laporan menyeluruh.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </Col>
                            <Col lg={5}>
                                <Card className="p-4">
                                    <h3 className="h5 fw-bold mb-2">
                                        Siap Menggunakan Portal?
                                    </h3>
                                    <p className="text-secondary small mb-4">
                                        Masuk menggunakan akun yang telah
                                        didaftarkan oleh administrator instansi Anda.
                                    </p>
                                    <Link to="/login" className="w-100">
                                        <Button
                                            variant="primary"
                                            size="lg"
                                            className="w-100"
                                        >
                                            Masuk Sekarang
                                        </Button>
                                    </Link>
                                </Card>
                            </Col>
                        </Row>
                    </Container>
                </section>
            </main>

            <footer className="landing-footer py-4">
                <Container>
                    <Row className="align-items-center g-2">
                        <Col md={7} className="text-center text-md-start">
                            <p className="mb-1 small">
                                &copy; {new Date().getFullYear()} Sistem Presensi
                                &amp; Logbook.
                            </p>
                            <p className="mb-0 small opacity-75">
                                <i
                                    className="bi bi-code-slash me-1"
                                    aria-hidden="true"
                                />
                                Dikembangkan oleh{" "}
                                <strong className="fw-semibold">
                                    Handika Juan Putra Sinaga
                                </strong>
                            </p>
                        </Col>
                        <Col md={5} className="text-center text-md-end small">
                            <a href="#whatis" className="me-3">
                                Tentang
                            </a>
                            <a href="#feature" className="me-3">
                                Fitur
                            </a>
                            <a href="#youget">Peran</a>
                        </Col>
                    </Row>
                </Container>
            </footer>
        </>
    );
};

export default Home;
