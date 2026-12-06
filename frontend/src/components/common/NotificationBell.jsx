import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import successModalImg from "../../assets/images/successModal.png";
import reportImg from "../../assets/images/report.png";

import { parseDateSafe } from "../../utils/dateUtils";

const formatRelativeTime = (dateStr) => {
    if (!dateStr) return "";
    const date = parseDateSafe(dateStr);
    if (!date || Number.isNaN(date.getTime())) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

    if (diffSec < 60) return "Baru saja";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} menit lalu`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} jam lalu`;
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay === 1) return "Kemarin";
    if (diffDay < 7) return `${diffDay} hari lalu`;

    return date.toLocaleDateString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "short",
        year: "numeric",
    });
};

const SEVERITY_META = {
    danger: {
        icon: "bi-x-circle-fill",
        bg: "var(--danger-soft)",
        color: "var(--danger-soft-text)",
    },
    success: {
        icon: "bi-check-circle-fill",
        bg: "var(--success-soft)",
        color: "var(--success-soft-text)",
    },
    warning: {
        icon: "bi-exclamation-triangle-fill",
        bg: "var(--warning-soft)",
        color: "var(--warning-soft-text)",
    },
    info: {
        icon: "bi-info-circle-fill",
        bg: "var(--primary-soft)",
        color: "var(--primary-soft-text)",
    },
};

const NotificationBell = () => {
    const navigate = useNavigate();
    const containerRef = useRef(null);
    const triggerRef = useRef(null);

    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState("all"); // "all" | "unread"
    const [loading, setLoading] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [notifications, setNotifications] = useState([]);

    const fetchUnreadCount = useCallback(async () => {
        try {
            const res = await axiosInstance.get("/notifications/unread-count");
            if (typeof res.data?.unread_count === "number") {
                setUnreadCount(res.data.unread_count);
            }
        } catch {
            // Silent fail: polling must not interrupt user workflow
        }
    }, []);

    const fetchNotifications = useCallback(
        async (activeTab = tab) => {
            try {
                setLoading(true);
                const res = await axiosInstance.get("/notifications", {
                    params: {
                        limit: 25,
                        unread_only: activeTab === "unread" ? "true" : undefined,
                    },
                });
                const list = Array.isArray(res.data?.data) ? res.data.data : [];
                setNotifications(list);
                if (typeof res.data?.unread_count === "number") {
                    setUnreadCount(res.data.unread_count);
                }
            } catch (error) {
                console.error("Failed to fetch notifications:", error);
            } finally {
                setLoading(false);
            }
        },
        [tab],
    );

    // Initial load + 60s lightweight polling + visibilitychange refresh
    useEffect(() => {
        fetchUnreadCount();

        const interval = setInterval(fetchUnreadCount, 60000);
        const onVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                fetchUnreadCount();
            }
        };
        document.addEventListener("visibilitychange", onVisibilityChange);

        return () => {
            clearInterval(interval);
            document.removeEventListener("visibilitychange", onVisibilityChange);
        };
    }, [fetchUnreadCount]);

    // Fetch list whenever popover opens or tab switches
    useEffect(() => {
        if (open) {
            fetchNotifications(tab);
        }
    }, [open, tab, fetchNotifications]);

    // Close on outside click or Escape
    useEffect(() => {
        if (!open) return;

        const handlePointerDown = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setOpen(false);
                triggerRef.current?.focus();
            }
        };

        document.addEventListener("mousedown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("mousedown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [open]);

    const handleMarkAllRead = async () => {
        try {
            await axiosInstance.patch("/notifications/read-all");
            setUnreadCount(0);
            setNotifications((prev) =>
                tab === "unread"
                    ? []
                    : prev.map((n) => ({ ...n, is_read: true })),
            );
        } catch (error) {
            console.error("Failed to mark all read:", error);
        }
    };

    const handleItemClick = async (item) => {
        if (!item.is_read) {
            try {
                const res = await axiosInstance.patch(
                    `/notifications/${item.id}/read`,
                );
                if (typeof res.data?.unread_count === "number") {
                    setUnreadCount(res.data.unread_count);
                } else {
                    setUnreadCount((c) => Math.max(0, c - 1));
                }
                setNotifications((prev) =>
                    prev.map((n) =>
                        n.id === item.id ? { ...n, is_read: true } : n,
                    ),
                );
            } catch (error) {
                console.error("Failed to mark notification read:", error);
            }
        }

        setOpen(false);
        if (item.link) {
            navigate(item.link);
        }
    };

    const handleDeleteItem = async (e, id) => {
        e.stopPropagation();
        try {
            const res = await axiosInstance.delete(`/notifications/${id}`);
            setNotifications((prev) => prev.filter((n) => n.id !== id));
            if (typeof res.data?.unread_count === "number") {
                setUnreadCount(res.data.unread_count);
            }
        } catch (error) {
            console.error("Failed to delete notification:", error);
        }
    };

    const badgeText = unreadCount > 9 ? "9+" : String(unreadCount);

    return (
        <div className="notif-bell-wrap" ref={containerRef}>
            <button
                ref={triggerRef}
                type="button"
                className="notif-bell-btn"
                onClick={() => setOpen((prev) => !prev)}
                aria-label={
                    unreadCount > 0
                        ? `Notifikasi (${unreadCount} belum dibaca)`
                        : "Notifikasi"
                }
                aria-expanded={open}
                aria-haspopup="dialog"
                title="Notifikasi"
            >
                <i
                    className={`bi ${unreadCount > 0 ? "bi-bell-fill" : "bi-bell"
                        } fs-5`}
                    aria-hidden="true"
                />
                {unreadCount > 0 && (
                    <span className="notif-bell-badge" aria-hidden="true">
                        {badgeText}
                    </span>
                )}
            </button>

            {open && (
                <div
                    className="notif-popover"
                    role="dialog"
                    aria-label="Pusat Notifikasi"
                >
                    <div className="notif-popover-header">
                        <div className="d-flex align-items-center gap-2">
                            <span className="fw-bold">Notifikasi</span>
                            {unreadCount > 0 && (
                                <span className="badge bg-danger rounded-pill">
                                    {unreadCount} baru
                                </span>
                            )}
                        </div>
                        {unreadCount > 0 && (
                            <button
                                type="button"
                                className="btn btn-link btn-sm p-0 text-decoration-none notif-mark-all"
                                onClick={handleMarkAllRead}
                            >
                                Tandai semua dibaca
                            </button>
                        )}
                    </div>

                    <div className="notif-popover-tabs" role="tablist">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "all"}
                            className={`notif-tab-btn ${tab === "all" ? "active" : ""
                                }`}
                            onClick={() => setTab("all")}
                        >
                            Semua
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "unread"}
                            className={`notif-tab-btn ${tab === "unread" ? "active" : ""
                                }`}
                            onClick={() => setTab("unread")}
                        >
                            Belum Dibaca
                            {unreadCount > 0 ? ` (${unreadCount})` : ""}
                        </button>
                    </div>

                    <div className="notif-popover-list">
                        {loading ? (
                            <div className="text-center py-4 text-muted small">
                                <div
                                    className="spinner-border spinner-border-sm text-primary me-2"
                                    role="status"
                                    aria-hidden="true"
                                />
                                Memuat notifikasi...
                            </div>
                        ) : notifications.length === 0 ? (
                            <div className="text-center py-4 px-3 text-muted">
                                <div className="mb-2">
                                    <span className="app-illustration-frame">
                                        <img
                                            src={
                                                tab === "unread"
                                                    ? successModalImg
                                                    : reportImg
                                            }
                                            alt=""
                                            aria-hidden="true"
                                            loading="lazy"
                                            className="app-illustration-img"
                                            style={{ width: "108px" }}
                                        />
                                    </span>
                                </div>
                                <div className="small fw-semibold">
                                    {tab === "unread"
                                        ? "Semua notifikasi sudah dibaca"
                                        : "Belum ada notifikasi"}
                                </div>
                            </div>
                        ) : (
                            notifications.map((item) => {
                                const meta =
                                    SEVERITY_META[item.severity] ||
                                    SEVERITY_META.info;

                                return (
                                    <div
                                        key={item.id}
                                        className={`notif-item ${!item.is_read ? "is-unread" : ""
                                            }`}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => handleItemClick(item)}
                                        onKeyDown={(e) => {
                                            if (
                                                e.key === "Enter" ||
                                                e.key === " "
                                            ) {
                                                e.preventDefault();
                                                handleItemClick(item);
                                            }
                                        }}
                                    >
                                        <span
                                            className="notif-item-icon"
                                            style={{
                                                backgroundColor: meta.bg,
                                                color: meta.color,
                                            }}
                                            aria-hidden="true"
                                        >
                                            <i className={`bi ${meta.icon}`} />
                                        </span>

                                        <div className="notif-item-body">
                                            <div className="notif-item-title">
                                                <span>{item.title}</span>
                                                {!item.is_read && (
                                                    <span
                                                        className="notif-unread-dot"
                                                        aria-label="Belum dibaca"
                                                    />
                                                )}
                                            </div>
                                            <div className="notif-item-msg">
                                                {item.message}
                                            </div>
                                            <div className="notif-item-meta">
                                                <span>
                                                    {formatRelativeTime(
                                                        item.created_at,
                                                    )}
                                                </span>
                                                {item.link && (
                                                    <span className="notif-item-cta">
                                                        Buka{" "}
                                                        <i
                                                            className="bi bi-arrow-right-short"
                                                            aria-hidden="true"
                                                        />
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            className="notif-item-dismiss"
                                            onClick={(e) =>
                                                handleDeleteItem(e, item.id)
                                            }
                                            aria-label="Hapus notifikasi"
                                            title="Hapus notifikasi"
                                        >
                                            <i
                                                className="bi bi-x"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default NotificationBell;
