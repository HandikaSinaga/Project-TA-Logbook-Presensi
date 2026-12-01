import { useState, useCallback, useEffect } from "react";
import Cropper from "react-easy-crop";
import toast from "react-hot-toast";
import AppModal from "./AppModal";

const DEFAULT_OUTPUT_SIZE = 512;

const getRadianAngle = (degreeValue) => (degreeValue * Math.PI) / 180;

const rotateSize = (width, height, rotation) => {
    const rotRad = getRadianAngle(rotation);
    return {
        width:
            Math.abs(Math.cos(rotRad) * width) +
            Math.abs(Math.sin(rotRad) * height),
        height:
            Math.abs(Math.sin(rotRad) * width) +
            Math.abs(Math.cos(rotRad) * height),
    };
};

const createImage = (url) =>
    new Promise((resolve, reject) => {
        const image = new Image();
        image.addEventListener("load", () => resolve(image));
        image.addEventListener("error", (error) => reject(error));
        if (typeof url === "string" && !url.startsWith("data:") && !url.startsWith("blob:")) {
            image.setAttribute("crossOrigin", "anonymous");
        }
        image.src = url;
    });

async function getCroppedImg(
    src,
    pixelCrop,
    rotation = 0,
    flip = { horizontal: false, vertical: false },
    outputSize = DEFAULT_OUTPUT_SIZE,
) {
    const image = await createImage(src);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    if (!ctx) {
        throw new Error("Canvas 2D context tidak tersedia");
    }

    const rotRad = getRadianAngle(rotation);
    const { width: bBoxWidth, height: bBoxHeight } = rotateSize(
        image.width,
        image.height,
        rotation,
    );

    canvas.width = Math.round(bBoxWidth);
    canvas.height = Math.round(bBoxHeight);

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rotRad);
    ctx.scale(flip.horizontal ? -1 : 1, flip.vertical ? -1 : 1);
    ctx.translate(-image.width / 2, -image.height / 2);
    ctx.drawImage(image, 0, 0);

    // Output crisp, bounded avatar dimensions so high-res camera photos never fail size limits
    const targetWidth = Math.min(Math.round(pixelCrop.width), outputSize);
    const targetHeight = Math.min(Math.round(pixelCrop.height), outputSize);

    const outputCanvas = document.createElement("canvas");
    outputCanvas.width = Math.max(1, targetWidth);
    outputCanvas.height = Math.max(1, targetHeight);
    const outputCtx = outputCanvas.getContext("2d");

    if (!outputCtx) {
        throw new Error("Output Canvas 2D context tidak tersedia");
    }

    outputCtx.imageSmoothingEnabled = true;
    outputCtx.imageSmoothingQuality = "high";
    outputCtx.drawImage(
        canvas,
        Math.round(pixelCrop.x),
        Math.round(pixelCrop.y),
        Math.round(pixelCrop.width),
        Math.round(pixelCrop.height),
        0,
        0,
        outputCanvas.width,
        outputCanvas.height,
    );

    return new Promise((resolve, reject) => {
        outputCanvas.toBlob(
            (blob) => {
                if (!blob) {
                    reject(new Error("Gagal membuat file gambar hasil crop"));
                    return;
                }
                resolve(blob);
            },
            "image/jpeg",
            0.92,
        );
    });
}

/**
 * ImageCropModal: Editor foto profil interaktif (Crop, Zoom, Putar, Balik, Reset).
 * Mendukung upload foto baru maupun re-edit foto profil yang sudah tersimpan.
 */
const ImageCropModal = ({
    show,
    onHide,
    imageSrc,
    onCropComplete,
    onChangePhoto = null,
    aspectRatio = 1,
    maxFileSize = 5 * 1024 * 1024,
    outputSize = DEFAULT_OUTPUT_SIZE,
    mode = "upload",
}) => {
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0);
    const [flip, setFlip] = useState({ horizontal: false, vertical: false });
    const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
    const [saving, setSaving] = useState(false);

    const resetAdjustments = useCallback(() => {
        setCrop({ x: 0, y: 0 });
        setZoom(1);
        setRotation(0);
        setFlip({ horizontal: false, vertical: false });
    }, []);

    useEffect(() => {
        if (show) {
            resetAdjustments();
            setCroppedAreaPixels(null);
        }
    }, [show, imageSrc, resetAdjustments]);

    const onCropAreaChange = useCallback((_, pixels) => {
        setCroppedAreaPixels(pixels);
    }, []);

    const rotateLeft = () => {
        setRotation((prev) => {
            const next = prev - 90;
            return next < -180 ? next + 360 : next;
        });
    };

    const rotateRight = () => {
        setRotation((prev) => {
            const next = prev + 90;
            return next > 180 ? next - 360 : next;
        });
    };

    const adjustZoom = (delta) => {
        setZoom((prev) =>
            Math.min(3, Math.max(1, Number((prev + delta).toFixed(2)))),
        );
    };

    const isModified =
        zoom !== 1 ||
        rotation !== 0 ||
        flip.horizontal ||
        flip.vertical ||
        crop.x !== 0 ||
        crop.y !== 0;

    const handleSave = async () => {
        if (!croppedAreaPixels || !imageSrc || saving) return;
        try {
            setSaving(true);
            const croppedImageBlob = await getCroppedImg(
                imageSrc,
                croppedAreaPixels,
                rotation,
                flip,
                outputSize,
            );

            if (croppedImageBlob.size > maxFileSize) {
                toast.error(
                    `Ukuran file hasil crop melebihi ${Math.round(maxFileSize / (1024 * 1024))}MB`,
                );
                return;
            }

            const file = new File([croppedImageBlob], "avatar.jpg", {
                type: "image/jpeg",
            });

            const result = await onCropComplete(file);
            if (result !== false) {
                onHide();
            }
        } catch (error) {
            console.error("Error cropping image:", error);
            toast.error("Gagal memproses foto profil. Coba pilih foto lain.");
        } finally {
            setSaving(false);
        }
    };

    const handleCancel = () => {
        if (saving) return;
        resetAdjustments();
        onHide();
    };

    const modalTitle =
        mode === "edit" ? "Edit Foto Profil" : "Atur & Potong Foto Profil";
    const modalSubtitle =
        mode === "edit"
            ? "Sesuaikan posisi, zoom, rotasi, atau balik foto profil saat ini"
            : `Seret posisi, atur zoom & rotasi · Maks. ${Math.round(maxFileSize / (1024 * 1024))}MB`;

    return (
        <AppModal
            show={show}
            onClose={handleCancel}
            title={modalTitle}
            subtitle={modalSubtitle}
            icon="bi-crop"
            tone="primary"
            size="lg"
            staticBackdrop
            preventClose={saving}
            footer={
                <>
                    {onChangePhoto && (
                        <button
                            type="button"
                            className="btn btn-outline-primary btn-compact-mobile me-auto"
                            onClick={onChangePhoto}
                            disabled={saving}
                        >
                            <i className="bi bi-image" aria-hidden="true" />
                            Pilih Foto Lain
                        </button>
                    )}
                    <button
                        type="button"
                        className="btn btn-outline-secondary btn-compact-mobile"
                        onClick={handleCancel}
                        disabled={saving}
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary btn-compact-mobile"
                        onClick={handleSave}
                        disabled={saving || !croppedAreaPixels || !imageSrc}
                    >
                        {saving ? (
                            <>
                                <span
                                    className="spinner-border spinner-border-sm"
                                    role="status"
                                    aria-hidden="true"
                                />
                                Menyimpan...
                            </>
                        ) : (
                            <>
                                <i className="bi bi-check-lg" aria-hidden="true" />
                                Simpan Foto
                            </>
                        )}
                    </button>
                </>
            }
        >
            <div className="profile-crop-stage">
                {imageSrc ? (
                    <Cropper
                        image={imageSrc}
                        crop={crop}
                        zoom={Number(zoom)}
                        rotation={rotation}
                        aspect={aspectRatio}
                        cropShape="round"
                        showGrid
                        transform={[
                            `translate(${crop.x}px, ${crop.y}px)`,
                            `rotateZ(${rotation}deg)`,
                            `scale(${flip.horizontal ? -zoom : zoom}, ${flip.vertical ? -zoom : zoom})`,
                        ].join(" ")}
                        onCropChange={setCrop}
                        onZoomChange={setZoom}
                        onRotationChange={setRotation}
                        onCropComplete={onCropAreaChange}
                    />
                ) : (
                    <div className="d-flex h-100 align-items-center justify-content-center text-white-50 small">
                        Memuat pratinjau gambar...
                    </div>
                )}
            </div>

            {/* Quick Transform Toolbar */}
            <div className="profile-crop-toolbar mt-3">
                <div
                    className="profile-crop-btn-group"
                    role="group"
                    aria-label="Alat transformasi foto"
                >
                    <button
                        type="button"
                        className="profile-crop-tool-btn"
                        onClick={rotateLeft}
                        disabled={saving}
                        title="Putar kiri 90°"
                        aria-label="Putar kiri 90 derajat"
                    >
                        <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
                        <span>-90°</span>
                    </button>
                    <button
                        type="button"
                        className="profile-crop-tool-btn"
                        onClick={rotateRight}
                        disabled={saving}
                        title="Putar kanan 90°"
                        aria-label="Putar kanan 90 derajat"
                    >
                        <i className="bi bi-arrow-clockwise" aria-hidden="true" />
                        <span>+90°</span>
                    </button>
                    <button
                        type="button"
                        className={`profile-crop-tool-btn ${flip.horizontal ? "is-active" : ""}`}
                        onClick={() =>
                            setFlip((f) => ({ ...f, horizontal: !f.horizontal }))
                        }
                        disabled={saving}
                        aria-pressed={flip.horizontal}
                        title="Balik horizontal"
                        aria-label="Balik foto secara horizontal"
                    >
                        <i className="bi bi-symmetry-vertical" aria-hidden="true" />
                        <span className="d-none d-sm-inline">Balik H</span>
                    </button>
                    <button
                        type="button"
                        className={`profile-crop-tool-btn ${flip.vertical ? "is-active" : ""}`}
                        onClick={() =>
                            setFlip((f) => ({ ...f, vertical: !f.vertical }))
                        }
                        disabled={saving}
                        aria-pressed={flip.vertical}
                        title="Balik vertikal"
                        aria-label="Balik foto secara vertikal"
                    >
                        <i className="bi bi-symmetry-horizontal" aria-hidden="true" />
                        <span className="d-none d-sm-inline">Balik V</span>
                    </button>
                </div>

                <button
                    type="button"
                    className="profile-crop-tool-btn"
                    onClick={resetAdjustments}
                    disabled={saving || !isModified}
                    title="Kembalikan posisi dan rotasi awal"
                    aria-label="Reset pengaturan foto"
                >
                    <i className="bi bi-arrow-repeat" aria-hidden="true" />
                    <span>Reset</span>
                </button>
            </div>

            {/* Sliders: Zoom & Fine Straighten */}
            <div className="profile-crop-controls mt-3">
                <div className="profile-crop-slider-row">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                        <label
                            htmlFor="avatar-crop-zoom"
                            className="form-label mb-0 small fw-semibold"
                        >
                            <i
                                className="bi bi-zoom-in me-1 text-primary"
                                aria-hidden="true"
                            />
                            Perbesar (Zoom)
                        </label>
                        <span className="profile-crop-readout tabular-nums">
                            {Number(zoom).toFixed(2)}x
                        </span>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                        <button
                            type="button"
                            className="profile-crop-step-btn"
                            onClick={() => adjustZoom(-0.15)}
                            disabled={saving || zoom <= 1}
                            aria-label="Perkecil zoom"
                        >
                            <i className="bi bi-dash-lg" aria-hidden="true" />
                        </button>
                        <input
                            type="range"
                            id="avatar-crop-zoom"
                            className="form-range flex-grow-1"
                            min={1}
                            max={3}
                            step={0.05}
                            value={zoom}
                            disabled={saving}
                            onChange={(e) => setZoom(Number(e.target.value))}
                        />
                        <button
                            type="button"
                            className="profile-crop-step-btn"
                            onClick={() => adjustZoom(0.15)}
                            disabled={saving || zoom >= 3}
                            aria-label="Perbesar zoom"
                        >
                            <i className="bi bi-plus-lg" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                <div className="profile-crop-slider-row">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                        <label
                            htmlFor="avatar-crop-rotation"
                            className="form-label mb-0 small fw-semibold"
                        >
                            <i
                                className="bi bi-arrow-clockwise me-1 text-primary"
                                aria-hidden="true"
                            />
                            Kemiringan / Rotasi
                        </label>
                        <span className="profile-crop-readout tabular-nums">
                            {rotation}°
                        </span>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                        <span className="small text-muted tabular-nums">-180°</span>
                        <input
                            type="range"
                            id="avatar-crop-rotation"
                            className="form-range flex-grow-1"
                            min={-180}
                            max={180}
                            step={1}
                            value={rotation}
                            disabled={saving}
                            onChange={(e) => setRotation(Number(e.target.value))}
                        />
                        <span className="small text-muted tabular-nums">180°</span>
                    </div>
                </div>
            </div>

            <p className="profile-crop-hint mb-0 mt-3">
                <i className="bi bi-info-circle me-1" aria-hidden="true" />
                Seret foto untuk memusatkan wajah. Hasil foto otomatis
                dioptimalkan agar tajam dan ringan di semua perangkat.
            </p>
        </AppModal>
    );
};

export default ImageCropModal;
