import React from "react";
import { Link, useLocation } from "react-router-dom";

const ROUTE_BREADCRUMBS = {
    admin: {
        rootPath: "/admin/dashboard",
        rootLabel: "Dashboard",
        routes: {
            dashboard: [{ label: "Dashboard" }],
            users: [{ label: "Manajemen Pengguna" }],
            divisions: [{ label: "Manajemen Divisi" }],
            "office-locations": [{ label: "Manajemen Lokasi Kantor" }],
            monitoring: [{ label: "Monitoring Presensi Real-Time" }],
            attendance: [{ label: "Monitoring Presensi" }],
            logbook: [{ label: "Monitoring & Audit Logbook" }],
            logbooks: [{ label: "Monitoring & Audit Logbook" }],
            leave: [{ label: "Monitoring Izin" }],
            leaves: [{ label: "Monitoring Izin" }],
            holidays: [{ label: "Manajemen Hari Libur" }],
            "work-calendar": [{ label: "Kalender Perusahaan" }],
            reports: [{ label: "Laporan & Statistik" }],
            "system-settings": [{ label: "Pengaturan Sistem" }],
            settings: [{ label: "Pengaturan Sistem" }],
            "database-backup": [{ label: "Backup Database" }],
            profile: [{ label: "Pengaturan Profil" }],
        },
    },
    supervisor: {
        rootPath: "/supervisor/dashboard",
        rootLabel: "Dashboard",
        routes: {
            dashboard: [{ label: "Dashboard" }],
            attendance: [{ label: "Riwayat Presensi" }],
            logbook: [{ label: "Audit Logbook Tim" }],
            logbooks: [{ label: "Audit Logbook Tim" }],
            leave: [{ label: "Riwayat Izin & Cuti Tim" }],
            leaves: [{ label: "Riwayat Izin & Cuti Tim" }],
            "work-calendar": [{ label: "Kalender Tim" }],
            division: [{ label: "Divisi & Anggota Tim" }],
            "manage-division": [
                { label: "Divisi & Anggota Tim", to: "/supervisor/division" },
                { label: "Kelola Anggota Divisi" },
            ],
            profile: [{ label: "Pengaturan Profil" }],
        },
    },
    user: {
        rootPath: "/user/dashboard",
        rootLabel: "Dashboard",
        routes: {
            dashboard: [{ label: "Dashboard" }],
            attendance: [{ label: "Presensi Saya" }],
            logbook: [{ label: "Logbook Harian" }],
            leave: [{ label: "Pengajuan Izin" }],
            "work-calendar": [{ label: "Kalender Kerja" }],
            division: [{ label: "Kelompok Divisi" }],
            profile: [{ label: "Pengaturan Profil" }],
        },
    },
};

const formatFallbackSlug = (slug) =>
    String(slug || "")
        .split("-")
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");

const AppBreadcrumb = ({ role }) => {
    const location = useLocation();
    const config = ROUTE_BREADCRUMBS[role];
    if (!config) return null;

    const segments = location.pathname.split("/").filter(Boolean);
    const pageSegment = segments[1] || "dashboard";
    const isDashboard = pageSegment === "dashboard";
    const trail = config.routes[pageSegment] || [
        { label: formatFallbackSlug(pageSegment) },
    ];

    const items = isDashboard
        ? [
              { label: "Beranda", to: config.rootPath, isHome: true },
              { label: config.rootLabel },
          ]
        : [
              { label: config.rootLabel, to: config.rootPath, isHome: true },
              ...trail,
          ];

    return (
        <nav className="app-breadcrumb-nav" aria-label="Breadcrumb">
            <ol className="app-breadcrumb-list">
                {items.map((item, idx) => {
                    const isLast = idx === items.length - 1;
                    return (
                        <li
                            key={`${item.label}-${idx}`}
                            className={`app-breadcrumb-item ${isLast ? "is-current" : ""}`}
                            aria-current={isLast ? "page" : undefined}
                        >
                            {idx > 0 && (
                                <i
                                    className="bi bi-chevron-right app-breadcrumb-sep"
                                    aria-hidden="true"
                                />
                            )}
                            {!isLast && item.to ? (
                                <Link
                                    to={item.to}
                                    className="app-breadcrumb-link"
                                >
                                    {item.isHome && (
                                        <i
                                            className="bi bi-house-door-fill me-1"
                                            aria-hidden="true"
                                        />
                                    )}
                                    <span>{item.label}</span>
                                </Link>
                            ) : (
                                <span className="app-breadcrumb-current">
                                    {item.label}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
};

export default AppBreadcrumb;
