import React, { useMemo } from "react";
import { Container, Row, Col, Button } from "react-bootstrap";
import { Link } from "react-router-dom";
import MainNav from "../../../components/layout/public/MainNav";
import { getStorageToken, getStorageUser } from "../../../utils/storageHelper";
import heroIllustration from "../../../assets/images/Illustration.png";

const WORKFLOW_STEPS = [
    {
        step: "01",
        tone: "tone-blue",
        title: "Check-In & Check-Out",
        icon: "bi-camera-fill",
        description:
            "Rekam kehadiran masuk dan pulang dengan deteksi koordinat kantor otomatis serta bukti foto kamera langsung.",
    },
    {
        step: "02",
        tone: "tone-green",
        title: "Catat Aktivitas Harian",
        icon: "bi-journal-check",
        description:
            "Tulis ringkasan pekerjaan yang diselesaikan hari ini lengkap dengan lampiran pendukung di logbook.",
    },
    {
        step: "03",
        tone: "tone-gold",
        title: "Tinjauan & Persetujuan",
        icon: "bi-patch-check-fill",
        description:
            "Proses pengajuan izin, kehadiran luar kantor, dan validasi logbook berlangsung terbuka dengan catatan jelas.",
    },
    {
        step: "04",
        tone: "tone-rose",
        title: "Rekap & Arsip Laporan",
        icon: "bi-bar-chart-line-fill",
        description:
            "Saring data kehadiran dan aktivitas per periode atau divisi, ekspor ke Excel, dan simpan arsip database berkala.",
    },
];

const SECONDARY_MODULES = [
    {
        icon: "bi-calendar-week",
        tone: "tone-blue",
        title: "Kalender Kerja & Izin",
        description:
            "Pantau hari kerja, hari libur, pengajuan izin, serta sisa kuota dalam satu tampilan kalender.",
    },
    {
        icon: "bi-diagram-3",
        tone: "tone-green",
        title: "Direktori Divisi & Tim",
        description:
            "Kelola penempatan divisi, periode kerja, dan data anggota terpusat lengkap dengan impor Excel.",
    },
    {
        icon: "bi-file-earmark-bar-graph",
        tone: "tone-gold",
        title: "Pencarian & Rekap Laporan",
        description:
            "Saring data lintas periode, divisi, dan status dengan cepat lalu ekspor laporan siap pakai ke Excel.",
    },
    {
        icon: "bi-shield-check",
        tone: "tone-rose",
        title: "Keamanan & Backup Data",
        description:
            "Lindungi data operasional lewat pencadangan database terjadwal dengan verifikasi integritas SHA-256.",
    },
];

const KEY_ADVANTAGES = [
    {
        icon: "bi-geo-alt",
        tone: "tone-blue",
        title: "Data kehadiran lebih akurat",
        description:
            "Validasi koordinat kantor, deteksi kerja luar kantor, dan bukti foto kamera langsung meminimalkan kesalahan pencatatan.",
    },
    {
        icon: "bi-bar-chart-line",
        tone: "tone-green",
        title: "Evaluasi dan pelaporan lebih cepat",
        description:
            "Filter yang konsisten di setiap halaman dan ekspor Excel memangkas waktu rekap kehadiran maupun logbook bulanan.",
    },
    {
        icon: "bi-display",
        tone: "tone-gold",
        title: "Responsif dan nyaman digunakan",
        description:
            "Tampilan menyesuaikan layar desktop, tablet, dan ponsel secara alami lengkap dengan pilihan mode terang dan gelap.",
    },
];

const getDashboardPath = (role) => {
    if (role === "admin") return "/admin/dashboard";
    if (role === "supervisor") return "/supervisor/dashboard";
    return "/user/dashboard";
};

const Home = () => {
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

    return (
        <>
            <MainNav />
            <main className="landing-page">
                {/* Hero Section — Vibrant Cerulean-Sky Gradient + Gold Accent CTA + Layered Wave */}
                <section id="hero" className="hero-section hero-surface">
                    <Container className="hero-content-wrap">
                        <Row className="align-items-center g-4 g-lg-5">
                            <Col lg={6} className="text-center text-lg-start">
                                {activeSession && (
                                    <div className="hero-session-notice mb-3">
                                        <i
                                            className="bi bi-person-check-fill"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Sesi aktif sebagai{" "}
                                            <strong>
                                                {activeSession.name}
                                            </strong>
                                        </span>
                                    </div>
                                )}

                                <h1 className="fw-bold mb-3">
                                    Presensi, Logbook, dan{" "}
                                    <span className="hero-accent-word">
                                        Perizinan
                                    </span>{" "}
                                    dalam Satu Portal
                                </h1>
                                <p className="lead mb-4 hero-subtitle">
                                    Catat kehadiran dengan verifikasi lokasi dan
                                    kamera, dokumentasikan pekerjaan harian,
                                    ajukan izin, lalu unduh rekap laporan tanpa
                                    pencatatan manual.
                                </p>

                                <div className="hero-actions d-flex flex-wrap gap-3 justify-content-center justify-content-lg-start mb-4">
                                    <Link
                                        to={
                                            activeSession
                                                ? activeSession.dashboardPath
                                                : "/login"
                                        }
                                        className="btn btn-lg px-4 btn-accent-gold"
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
                                            {activeSession
                                                ? "Lanjut ke Dashboard"
                                                : "Masuk ke Portal"}
                                        </span>
                                    </Link>
                                    <Button
                                        type="button"
                                        variant="outline-light"
                                        size="lg"
                                        className="px-4 hero-secondary-cta"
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

                                <div className="hero-meta-strip justify-content-center justify-content-lg-start">
                                    <div className="hero-meta-item">
                                        <i
                                            className="bi bi-geo-alt"
                                            aria-hidden="true"
                                        />
                                        <span>Validasi GPS &amp; kamera</span>
                                    </div>
                                    <div className="hero-meta-item">
                                        <i
                                            className="bi bi-file-earmark-spreadsheet"
                                            aria-hidden="true"
                                        />
                                        <span>Ekspor laporan Excel</span>
                                    </div>
                                    <div className="hero-meta-item">
                                        <i
                                            className="bi bi-moon-stars"
                                            aria-hidden="true"
                                        />
                                        <span>Mode terang &amp; gelap</span>
                                    </div>
                                </div>
                            </Col>

                            <Col lg={6} className="text-center">
                                <img
                                    src={heroIllustration}
                                    alt="Ilustrasi kolaborasi tim menggunakan portal presensi dan logbook"
                                    width="560"
                                    height="495"
                                    fetchpriority="high"
                                    className="hero-illustration img-fluid"
                                />
                            </Col>
                        </Row>
                    </Container>

                    <button
                        type="button"
                        className="hero-scroll-cue d-none d-lg-inline-flex"
                        onClick={() =>
                            document
                                .getElementById("whatis")
                                ?.scrollIntoView({ behavior: "smooth" })
                        }
                        aria-label="Gulir ke bagian Tentang"
                    >
                        <span>Tentang Sistem</span>
                        <i className="bi bi-chevron-down" aria-hidden="true" />
                    </button>

                    {/* Organic Layered Wave Divider Inspired by Reference */}
                    <div className="hero-wave-divider" aria-hidden="true">
                        <svg
                            viewBox="0 0 1440 120"
                            preserveAspectRatio="none"
                            xmlns="http://www.w3.org/2000/svg"
                        >
                            <path
                                className="hero-wave-back"
                                d="M0,48 C260,112 560,10 920,66 C1150,102 1320,84 1440,54 L1440,120 L0,120 Z"
                            />
                            <path
                                className="hero-wave-mid"
                                d="M0,74 C320,24 640,118 1020,76 C1210,54 1340,70 1440,86 L1440,120 L0,120 Z"
                            />
                            <path
                                className="hero-wave-front"
                                d="M0,92 C360,122 720,58 1100,98 C1260,114 1365,104 1440,94 L1440,120 L0,120 Z"
                            />
                        </svg>
                    </div>
                </section>

                {/* Tentang: Ringkasan Sistem & Alur Kerja */}
                <section id="whatis" className="landing-flow-section">
                    <Container>
                        <div className="landing-section-head mb-4 mb-lg-5">
                            <h2 className="fw-bold mb-2">
                                Tentang Sistem Presensi &amp; Logbook
                            </h2>
                            <p className="text-secondary mb-0">
                                Satu ruang kerja operasional untuk menjaga
                                ketertiban kehadiran harian, mendokumentasikan
                                capaian kerja, dan mempercepat persetujuan izin
                                lintas divisi.
                            </p>
                        </div>

                        <Row className="g-3 g-lg-4">
                            {WORKFLOW_STEPS.map((item) => (
                                <Col sm={6} lg={3} key={item.step}>
                                    <div
                                        className={`workflow-step-card ${item.tone} h-100`}
                                    >
                                        <div className="workflow-step-top">
                                            <span className="workflow-step-num tabular-nums">
                                                {item.step}
                                            </span>
                                            <span
                                                className="workflow-step-icon"
                                                aria-hidden="true"
                                            >
                                                <i
                                                    className={`bi ${item.icon}`}
                                                />
                                            </span>
                                        </div>
                                        <h3 className="h6 fw-bold mb-2">
                                            {item.title}
                                        </h3>
                                        <p className="text-secondary small mb-0">
                                            {item.description}
                                        </p>
                                    </div>
                                </Col>
                            ))}
                        </Row>
                    </Container>
                </section>

                {/* Fitur: 2 Pilar Utama + 4 Kartu Modul Beraksen Warna */}
                <section id="feature" className="landing-modules-section">
                    <Container>
                        <div className="landing-section-head mb-4">
                            <h2 className="fw-bold mb-2">Fitur Utama</h2>
                            <p className="text-secondary mb-0">
                                Seluruh kebutuhan presensi, dokumentasi kerja,
                                perizinan, dan pelaporan tersedia dalam satu
                                sistem terpadu.
                            </p>
                        </div>

                        <Row className="g-3 g-lg-4 mb-3 mb-lg-4">
                            <Col lg={6}>
                                <article className="module-spotlight-card module-spotlight-primary h-100">
                                    <div className="module-spotlight-top">
                                        <span
                                            className="module-icon-badge"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-geo-alt-fill" />
                                        </span>
                                        <span className="module-scope-label module-scope-gold">
                                            Kehadiran
                                        </span>
                                    </div>
                                    <h3 className="h5 fw-bold mb-2">
                                        Presensi Lokasi &amp; Kamera Langsung
                                    </h3>
                                    <p className="mb-3 module-spotlight-desc">
                                        Verifikasi titik koordinat kantor secara
                                        otomatis untuk kerja di kantor maupun
                                        tugas luar, dilengkapi foto langsung
                                        saat masuk dan pulang.
                                    </p>
                                    <ul className="module-checklist">
                                        <li>
                                            <i
                                                className="bi bi-check2"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                Perhitungan jam masuk, pulang,
                                                dan toleransi keterlambatan
                                                otomatis
                                            </span>
                                        </li>
                                        <li>
                                            <i
                                                className="bi bi-check2"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                Pengajuan keterangan tugas luar
                                                kantor dengan alur persetujuan
                                                jelas
                                            </span>
                                        </li>
                                    </ul>
                                </article>
                            </Col>

                            <Col lg={6}>
                                <article className="module-spotlight-card module-spotlight-secondary h-100">
                                    <div className="module-spotlight-top">
                                        <span
                                            className="module-icon-badge module-icon-green"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-journal-text" />
                                        </span>
                                        <span className="module-scope-label">
                                            Dokumentasi
                                        </span>
                                    </div>
                                    <h3 className="h5 fw-bold mb-2">
                                        Logbook Kerja Harian
                                    </h3>
                                    <p className="text-secondary small mb-3">
                                        Dokumentasikan progres tugas harian
                                        beserta lampiran agar setiap capaian
                                        mudah ditinjau dan dievaluasi secara
                                        berkala.
                                    </p>
                                    <ul className="module-checklist module-checklist-muted">
                                        <li>
                                            <i
                                                className="bi bi-check2"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                Status Menunggu, Disetujui, dan
                                                Ditolak selalu terpantau jelas
                                            </span>
                                        </li>
                                        <li>
                                            <i
                                                className="bi bi-check2"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                Catatan evaluasi tersimpan rapi
                                                bersama arsip aktivitas harian
                                            </span>
                                        </li>
                                    </ul>
                                </article>
                            </Col>
                        </Row>

                        <Row className="g-3">
                            {SECONDARY_MODULES.map((mod) => (
                                <Col sm={6} lg={3} key={mod.title}>
                                    <article
                                        className={`module-tile-card ${mod.tone} h-100`}
                                    >
                                        <span
                                            className="module-tile-icon mb-3"
                                            aria-hidden="true"
                                        >
                                            <i className={`bi ${mod.icon}`} />
                                        </span>
                                        <h3 className="h6 fw-bold mb-2">
                                            {mod.title}
                                        </h3>
                                        <p className="text-secondary small mb-0">
                                            {mod.description}
                                        </p>
                                    </article>
                                </Col>
                            ))}
                        </Row>
                    </Container>
                </section>

                {/* Keunggulan & Akses Portal */}
                <section id="youget" className="landing-roles-section">
                    <Container>
                        <Row className="g-4 align-items-stretch">
                            <Col lg={8}>
                                <div className="mb-4">
                                    <h2 className="fw-bold mb-2">
                                        Keunggulan Sistem
                                    </h2>
                                    <p className="text-secondary mb-0">
                                        Dirancang agar pencatatan harian lebih
                                        tertib, evaluasi kinerja lebih cepat,
                                        dan data operasional selalu terjaga.
                                    </p>
                                </div>

                                <div className="role-matrix-list">
                                    {KEY_ADVANTAGES.map((adv) => (
                                        <div
                                            key={adv.title}
                                            className={`role-matrix-item ${adv.tone}`}
                                        >
                                            <span
                                                className="advantage-icon-chip"
                                                aria-hidden="true"
                                            >
                                                <i
                                                    className={`bi ${adv.icon}`}
                                                />
                                            </span>
                                            <div className="min-w-0">
                                                <h3 className="h6 fw-bold mb-1">
                                                    {adv.title}
                                                </h3>
                                                <p className="text-secondary small mb-0">
                                                    {adv.description}
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </Col>

                            <Col lg={4}>
                                <aside className="portal-access-card h-100 d-flex flex-column justify-content-between">
                                    <div>
                                        <div className="portal-access-icon mb-3">
                                            <i
                                                className="bi bi-shield-lock-fill"
                                                aria-hidden="true"
                                            />
                                        </div>
                                        <h3 className="h5 fw-bold mb-2">
                                            Mulai Akses Portal
                                        </h3>
                                        <p className="portal-access-desc small mb-4">
                                            Masuk dengan akun email instansi
                                            atau akun Google yang sudah
                                            terdaftar untuk mulai menggunakan
                                            seluruh layanan.
                                        </p>
                                    </div>

                                    <div>
                                        <Link
                                            to={
                                                activeSession
                                                    ? activeSession.dashboardPath
                                                    : "/login"
                                            }
                                            className="btn btn-lg w-100 mb-3 btn-accent-gold"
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
                                                ? "Buka Dashboard Anda"
                                                : "Masuk Sekarang"}
                                        </Link>
                                        <p className="small portal-access-note mb-0">
                                            Kendala masuk atau lupa kata sandi?
                                            Hubungi pengelola sistem instansi
                                            Anda.
                                        </p>
                                    </div>
                                </aside>
                            </Col>
                        </Row>
                    </Container>
                </section>
            </main>

            <footer className="landing-footer py-4">
                <Container>
                    <Row className="align-items-center g-3">
                        <Col md={7} className="text-center text-md-start">
                            <p className="mb-1 small fw-medium">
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
                            <nav
                                aria-label="Tautan bagian halaman"
                                className="d-inline-flex flex-wrap justify-content-center gap-3"
                            >
                                <a href="#whatis">Tentang</a>
                                <a href="#feature">Fitur</a>
                                <a href="#youget">Keunggulan</a>
                                <Link to="/login">Masuk</Link>
                            </nav>
                        </Col>
                    </Row>
                </Container>
            </footer>
        </>
    );
};

export default Home;
