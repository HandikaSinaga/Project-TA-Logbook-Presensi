import { useState, useCallback } from "react";
import Cropper from "react-easy-crop";
import toast from "react-hot-toast";
import AppModal from "./AppModal";

/**
 * ImageCropModal — Modal crop foto profil responsif dengan AppModal.
 */
const ImageCropModal = ({
    show,
    onHide,
    imageSrc,
    onCropComplete,
    aspectRatio = 1,
    maxFileSize = 2 * 1024 * 1024,
}) => {
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
    const [loading, setLoading] = useState(false);

    const onCropAreaChange = useCallback((_, pixels) => {
        setCroppedAreaPixels(pixels);
    }, []);

    const createImage = (url) =>
        new Promise((resolve, reject) => {
            const image = new Image();
            image.addEventListener("load", () => resolve(image));
            image.addEventListener("error", (error) => reject(error));
            image.setAttribute("crossOrigin", "anonymous");
            image.src = url;
        });

    const getCroppedImg = async (src, pixelCrop) => {
        const image = await createImage(src);
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        canvas.width = pixelCrop.width;
        canvas.height = pixelCrop.height;

        ctx.drawImage(
            image,
            pixelCrop.x,
            pixelCrop.y,
            pixelCrop.width,
            pixelCrop.height,
            0,
            0,
            pixelCrop.width,
            pixelCrop.height,
        );

        return new Promise((resolve) => {
            canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.92);
        });
    };

    const handleSave = async () => {
        if (!croppedAreaPixels) return;
        try {
            setLoading(true);
            const croppedImageBlob = await getCroppedImg(
                imageSrc,
                croppedAreaPixels,
            );

            if (croppedImageBlob.size > maxFileSize) {
                toast.error(
                    `Ukuran file maksimal ${maxFileSize / (1024 * 1024)}MB`,
                );
                return;
            }

            const file = new File([croppedImageBlob], "avatar.jpg", {
                type: "image/jpeg",
            });

            onCropComplete(file);
            onHide();
        } catch (error) {
            console.error("Error cropping image:", error);
            toast.error("Gagal memotong gambar");
        } finally {
            setLoading(false);
        }
    };

    const handleCancel = () => {
        if (loading) return;
        setCrop({ x: 0, y: 0 });
        setZoom(1);
        onHide();
    };

    return (
        <AppModal
            show={show}
            onClose={handleCancel}
            title="Crop Foto Profil"
            subtitle={`Seret posisi & atur zoom · Maks. ${maxFileSize / (1024 * 1024)}MB`}
            icon="bi-crop"
            tone="primary"
            size="lg"
            staticBackdrop
            preventClose={loading}
            footer={
                <>
                    <button
                        type="button"
                        className="btn btn-outline-secondary btn-compact-mobile"
                        onClick={handleCancel}
                        disabled={loading}
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary btn-compact-mobile"
                        onClick={handleSave}
                        disabled={loading || !croppedAreaPixels}
                    >
                        {loading ? (
                            <>
                                <span
                                    className="spinner-border spinner-border-sm"
                                    role="status"
                                    aria-hidden="true"
                                />
                                Memproses...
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
            <div
                className="position-relative rounded-3 overflow-hidden border"
                style={{
                    height: "min(360px, 48dvh)",
                    backgroundColor: "#0b1220",
                }}
            >
                <Cropper
                    image={imageSrc}
                    crop={crop}
                    zoom={Number(zoom)}
                    aspect={aspectRatio}
                    cropShape="round"
                    showGrid={false}
                    onCropChange={setCrop}
                    onZoomChange={setZoom}
                    onCropComplete={onCropAreaChange}
                />
            </div>

            <div className="mt-3">
                <div className="d-flex justify-content-between align-items-center mb-1">
                    <label htmlFor="avatar-crop-zoom" className="form-label mb-0">
                        <i
                            className="bi bi-zoom-in me-1 text-primary"
                            aria-hidden="true"
                        />
                        Perbesar (Zoom)
                    </label>
                    <span className="badge bg-primary bg-opacity-10 text-primary">
                        {Number(zoom).toFixed(1)}x
                    </span>
                </div>
                <input
                    type="range"
                    id="avatar-crop-zoom"
                    className="form-range"
                    min={1}
                    max={3}
                    step={0.1}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                />
            </div>
        </AppModal>
    );
};

export default ImageCropModal;
