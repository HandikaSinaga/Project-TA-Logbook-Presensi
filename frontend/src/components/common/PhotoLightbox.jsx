import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";

const MIN_SCALE = 0.75;
const MAX_SCALE = 4;
const ZOOM_STEP = 0.35;

/**
 * PhotoLightbox — Full-screen evidence photo viewer for Supervisor/Admin/User audit.
 * Supports smooth zoom (buttons, mouse wheel, double-click), drag-to-pan when zoomed,
 * 90° rotation, multi-photo navigation (Check-in <-> Check-out), download, and keyboard shortcuts.
 */
const PhotoLightbox = ({
    show,
    photos = [],
    initialIndex = 0,
    onClose,
}) => {
    const [index, setIndex] = useState(initialIndex);
    const [scale, setScale] = useState(1);
    const [rotation, setRotation] = useState(0);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [dragging, setDragging] = useState(false);
    const [imgError, setImgError] = useState(false);

    const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
    const closeBtnRef = useRef(null);

    const safeIndex =
        photos.length > 0 ? Math.min(Math.max(0, index), photos.length - 1) : 0;
    const current = photos[safeIndex] || null;
    const hasMultiple = photos.length > 1;

    const resetTransform = useCallback(() => {
        setScale(1);
        setRotation(0);
        setOffset({ x: 0, y: 0 });
        setDragging(false);
    }, []);

    useEffect(() => {
        if (show) {
            setIndex(initialIndex);
            resetTransform();
            setImgError(false);
            window.setTimeout(() => closeBtnRef.current?.focus(), 0);
        }
    }, [show, initialIndex, resetTransform]);

    useEffect(() => {
        resetTransform();
        setImgError(false);
    }, [safeIndex, resetTransform]);

    const zoomIn = useCallback(() => {
        setScale((s) => Math.min(MAX_SCALE, Number((s + ZOOM_STEP).toFixed(2))));
    }, []);

    const zoomOut = useCallback(() => {
        setScale((s) => {
            const next = Math.max(MIN_SCALE, Number((s - ZOOM_STEP).toFixed(2)));
            if (next <= 1) setOffset({ x: 0, y: 0 });
            return next;
        });
    }, []);

    const rotateRight = useCallback(() => {
        setRotation((r) => (r + 90) % 360);
    }, []);

    const goPrev = useCallback(() => {
        if (!hasMultiple) return;
        setIndex((i) => (i - 1 + photos.length) % photos.length);
    }, [hasMultiple, photos.length]);

    const goNext = useCallback(() => {
        if (!hasMultiple) return;
        setIndex((i) => (i + 1) % photos.length);
    }, [hasMultiple, photos.length]);

    // Capture-phase keyboard handler so Escape closes ONLY the lightbox, not parent modal
    useEffect(() => {
        if (!show) return;
        const onKeyDown = (e) => {
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onClose();
            } else if (e.key === "+" || e.key === "=") {
                e.preventDefault();
                zoomIn();
            } else if (e.key === "-") {
                e.preventDefault();
                zoomOut();
            } else if (e.key === "0") {
                e.preventDefault();
                resetTransform();
            } else if (e.key === "r" || e.key === "R") {
                e.preventDefault();
                rotateRight();
            } else if (e.key === "ArrowLeft" && hasMultiple) {
                e.preventDefault();
                goPrev();
            } else if (e.key === "ArrowRight" && hasMultiple) {
                e.preventDefault();
                goNext();
            }
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => window.removeEventListener("keydown", onKeyDown, true);
    }, [show, onClose, zoomIn, zoomOut, resetTransform, rotateRight, goPrev, goNext, hasMultiple]);

    if (!show || !current) return null;

    const handleWheel = (e) => {
        e.preventDefault();
        if (e.deltaY < 0) zoomIn();
        else zoomOut();
    };

    const handleDoubleClick = (e) => {
        e.stopPropagation();
        if (scale > 1.1) {
            resetTransform();
        } else {
            setScale(2.25);
        }
    };

    const handlePointerDown = (e) => {
        if (scale <= 1) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setDragging(true);
        dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            ox: offset.x,
            oy: offset.y,
        };
    };

    const handlePointerMove = (e) => {
        if (!dragging) return;
        const dx = e.clientX - dragStartRef.current.x;
        const dy = e.clientY - dragStartRef.current.y;
        setOffset({
            x: dragStartRef.current.ox + dx,
            y: dragStartRef.current.oy + dy,
        });
    };

    const handlePointerUp = () => {
        if (dragging) setDragging(false);
    };

    const zoomPercent = Math.round(scale * 100);

    return createPortal(
        <div
            className="att-lightbox-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={current.title || "Penampil Foto Bukti Presensi"}
            onClick={onClose}
        >
            {/* Top Toolbar */}
            <div
                className="att-lightbox-toolbar"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="att-lightbox-title-group min-w-0">
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                        {current.badge && (
                            <span
                                className={`badge ${
                                    current.badgeTone === "success"
                                        ? "bg-success"
                                        : current.badgeTone === "warning"
                                          ? "bg-warning text-dark"
                                          : "bg-primary"
                                }`}
                            >
                                {current.badge}
                            </span>
                        )}
                        <span className="att-lightbox-title">
                            {current.title}
                        </span>
                        {hasMultiple && (
                            <span className="att-lightbox-counter tabular-nums">
                                {safeIndex + 1} / {photos.length}
                            </span>
                        )}
                    </div>
                    {current.subtitle && (
                        <div className="att-lightbox-subtitle">
                            {current.subtitle}
                        </div>
                    )}
                </div>

                <div className="att-lightbox-controls">
                    <button
                        type="button"
                        className="att-lb-btn"
                        onClick={zoomOut}
                        disabled={scale <= MIN_SCALE}
                        title="Perkecil (-)"
                        aria-label="Perkecil foto"
                    >
                        <i className="bi bi-zoom-out" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        className="att-lb-btn att-lb-zoom-readout tabular-nums"
                        onClick={resetTransform}
                        title="Reset zoom & posisi (0)"
                        aria-label={`Zoom ${zoomPercent} persen, klik untuk reset`}
                    >
                        {zoomPercent}%
                    </button>
                    <button
                        type="button"
                        className="att-lb-btn"
                        onClick={zoomIn}
                        disabled={scale >= MAX_SCALE}
                        title="Perbesar (+)"
                        aria-label="Perbesar foto"
                    >
                        <i className="bi bi-zoom-in" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        className="att-lb-btn"
                        onClick={rotateRight}
                        title="Putar 90° (R)"
                        aria-label="Putar foto 90 derajat"
                    >
                        <i className="bi bi-arrow-clockwise" aria-hidden="true" />
                    </button>
                    <a
                        href={current.src}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="att-lb-btn"
                        title="Buka foto asli di tab baru"
                        aria-label="Buka foto asli di tab baru"
                    >
                        <i
                            className="bi bi-box-arrow-up-right"
                            aria-hidden="true"
                        />
                    </a>
                    <a
                        href={current.src}
                        download
                        className="att-lb-btn d-none d-sm-inline-flex"
                        title="Unduh foto"
                        aria-label="Unduh foto"
                    >
                        <i className="bi bi-download" aria-hidden="true" />
                    </a>
                    <button
                        ref={closeBtnRef}
                        type="button"
                        className="att-lb-btn att-lb-btn-close"
                        onClick={onClose}
                        title="Tutup (Esc)"
                        aria-label="Tutup penampil foto"
                    >
                        <i className="bi bi-x-lg" aria-hidden="true" />
                    </button>
                </div>
            </div>

            {/* Interactive Stage */}
            <div
                className="att-lightbox-stage"
                onWheel={handleWheel}
                onClick={onClose}
            >
                {hasMultiple && (
                    <button
                        type="button"
                        className="att-lb-nav att-lb-nav-prev"
                        onClick={(e) => {
                            e.stopPropagation();
                            goPrev();
                        }}
                        aria-label="Foto sebelumnya"
                        title="Foto sebelumnya (←)"
                    >
                        <i className="bi bi-chevron-left" aria-hidden="true" />
                    </button>
                )}

                <div
                    className={`att-lightbox-canvas ${
                        scale > 1
                            ? dragging
                                ? "is-grabbing"
                                : "is-grabbable"
                            : "is-zoomable"
                    }`}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={handleDoubleClick}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                >
                    {imgError ? (
                        <div className="att-lightbox-error">
                            <i
                                className="bi bi-image-alt fs-1 mb-2 d-block opacity-75"
                                aria-hidden="true"
                            />
                            <div className="fw-semibold mb-1">
                                Foto bukti tidak dapat dimuat
                            </div>
                            <div className="small opacity-75">
                                File mungkin sudah dipindahkan atau rusak di
                                server.
                            </div>
                        </div>
                    ) : (
                        <img
                            src={current.src}
                            alt={current.title || "Foto bukti presensi"}
                            draggable={false}
                            className={`att-lightbox-img ${
                                dragging ? "is-dragging" : ""
                            }`}
                            style={{
                                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale}) rotate(${rotation}deg)`,
                            }}
                            onError={() => setImgError(true)}
                        />
                    )}
                </div>

                {hasMultiple && (
                    <button
                        type="button"
                        className="att-lb-nav att-lb-nav-next"
                        onClick={(e) => {
                            e.stopPropagation();
                            goNext();
                        }}
                        aria-label="Foto berikutnya"
                        title="Foto berikutnya (→)"
                    >
                        <i className="bi bi-chevron-right" aria-hidden="true" />
                    </button>
                )}
            </div>

            {/* Bottom Metadata & Switcher Bar */}
            <div
                className="att-lightbox-footer"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="att-lightbox-meta">
                    {current.location && (
                        <span>
                            <i
                                className="bi bi-geo-alt-fill me-1"
                                aria-hidden="true"
                            />
                            {current.location}
                        </span>
                    )}
                    {current.reason && (
                        <span>
                            <i
                                className="bi bi-chat-left-text me-1"
                                aria-hidden="true"
                            />
                            {current.reason}
                        </span>
                    )}
                </div>

                <div className="d-flex align-items-center gap-2 flex-wrap">
                    {hasMultiple && (
                        <div className="att-lb-switcher">
                            {photos.map((p, i) => (
                                <button
                                    key={p.key || i}
                                    type="button"
                                    className={`att-lb-pill ${
                                        i === safeIndex ? "active" : ""
                                    }`}
                                    onClick={() => setIndex(i)}
                                >
                                    {p.shortLabel || p.title}
                                </button>
                            ))}
                        </div>
                    )}
                    <span className="att-lightbox-hint d-none d-md-inline">
                        Klik 2× / Scroll untuk zoom • Seret saat diperbesar • R
                        putar • Esc tutup
                    </span>
                </div>
            </div>
        </div>,
        document.body,
    );
};

export default PhotoLightbox;
