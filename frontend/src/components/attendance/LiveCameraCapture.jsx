import React, { useState, useRef, useEffect, useCallback } from "react";
import toast from "react-hot-toast";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_CAPTURE_WIDTH = 1280;

const LiveCameraCapture = ({
    photoPreview,
    onCapture,
    onClear,
    location = null,
    label = "Bukti Foto",
    disabled = false,
}) => {
    const [cameraActive, setCameraActive] = useState(false);
    const [startingCamera, setStartingCamera] = useState(false);
    const [facingMode, setFacingMode] = useState("user");
    const [cameraError, setCameraError] = useState(null);

    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const fallbackInputRef = useRef(null);

    const stopStream = useCallback(() => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setCameraActive(false);
    }, []);

    // Always turn off camera hardware on unmount
    useEffect(() => {
        return () => {
            if (streamRef.current) {
                streamRef.current.getTracks().forEach((track) => track.stop());
                streamRef.current = null;
            }
        };
    }, []);

    // Attach active stream once <video> mounts
    useEffect(() => {
        if (cameraActive && videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            videoRef.current.play().catch(() => {});
        }
    }, [cameraActive]);

    const startCamera = async (requestedFacing = facingMode) => {
        setCameraError(null);

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            setCameraError(
                "Kamera langsung membutuhkan koneksi HTTPS atau browser modern. Gunakan tombol kamera/unggah perangkat di bawah.",
            );
            return;
        }

        try {
            setStartingCamera(true);
            stopStream();

            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: requestedFacing },
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                },
                audio: false,
            });

            streamRef.current = stream;
            setFacingMode(requestedFacing);
            setCameraActive(true);
        } catch (err) {
            const msg =
                err.name === "NotAllowedError"
                    ? "Izin kamera ditolak. Izinkan akses kamera di browser atau gunakan kamera perangkat."
                    : err.name === "NotFoundError"
                      ? "Kamera tidak ditemukan pada perangkat ini. Gunakan tombol unggah foto."
                      : "Tidak dapat membuka kamera langsung. Gunakan tombol kamera perangkat di bawah.";
            setCameraError(msg);
            setCameraActive(false);
        } finally {
            setStartingCamera(false);
        }
    };

    const handleSwitchCamera = () => {
        const nextMode = facingMode === "user" ? "environment" : "user";
        startCamera(nextMode);
    };

    const handleTakeSnapshot = () => {
        const video = videoRef.current;
        if (!video || !video.videoWidth || !video.videoHeight) {
            toast.error("Kamera belum siap, tunggu sebentar.");
            return;
        }

        const scale = Math.min(1, MAX_CAPTURE_WIDTH / video.videoWidth);
        const width = Math.round(video.videoWidth * scale);
        const height = Math.round(video.videoHeight * scale);

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");

        // Mirror selfie preview naturally when using front camera
        if (facingMode === "user") {
            ctx.translate(width, 0);
            ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0, width, height);
        ctx.setTransform(1, 0, 0, 1, 0, 0);

        // Burn subtle tamper-evident timestamp & GPS strip at bottom
        const now = new Date();
        const stamp = `${now
            .toLocaleString("id-ID", {
                timeZone: "Asia/Jakarta",
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
            })
            .replace(/\./g, ":")} WIB`;
        const gpsText = location
            ? `GPS: ${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`
            : "OFFSITE";
        const barH = Math.max(30, Math.round(height * 0.065));
        ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
        ctx.fillRect(0, height - barH, width, barH);
        ctx.fillStyle = "#ffffff";
        ctx.font = `600 ${Math.max(12, Math.round(barH * 0.44))}px sans-serif`;
        ctx.textBaseline = "middle";
        ctx.fillText(`${stamp} WIB  |  ${gpsText}`, 12, height - barH / 2);

        canvas.toBlob(
            (blob) => {
                if (!blob) {
                    toast.error("Gagal memproses foto.");
                    return;
                }
                const fileName = `offsite-proof-${Date.now()}.jpg`;
                const file = new File([blob], fileName, {
                    type: "image/jpeg",
                });
                const previewUrl = canvas.toDataURL("image/jpeg", 0.85);
                stopStream();
                onCapture(file, previewUrl);
                toast.success("Foto berhasil diambil");
            },
            "image/jpeg",
            0.85,
        );
    };

    const handleFallbackFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            toast.error("File harus berupa gambar (JPG, PNG, WebP)");
            e.target.value = "";
            return;
        }
        if (file.size > MAX_FILE_SIZE_BYTES) {
            toast.error("Ukuran foto maksimal 5MB");
            e.target.value = "";
            return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
            onCapture(file, reader.result);
        };
        reader.readAsDataURL(file);
        e.target.value = "";
    };

    return (
        <div>
            <label className="form-label fw-semibold mb-1">
                {label} <span className="text-danger">*</span>
            </label>

            {/* Hidden fallback camera/file input */}
            <input
                ref={fallbackInputRef}
                type="file"
                accept="image/*"
                capture="user"
                className="d-none"
                onChange={handleFallbackFileChange}
                disabled={disabled}
            />

            {/* State 1: Live Viewfinder Active */}
            {cameraActive && (
                <div className="live-camera-box mb-2">
                    <div className="position-relative">
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="w-100 d-block"
                            style={{
                                maxHeight: "260px",
                                objectFit: "cover",
                                transform:
                                    facingMode === "user"
                                        ? "scaleX(-1)"
                                        : "none",
                                backgroundColor: "#0b1220",
                            }}
                        />
                        <span
                            className="badge bg-danger position-absolute top-0 start-0 m-2"
                            style={{ fontSize: "0.7rem" }}
                        >
                            <i
                                className="bi bi-record-circle me-1"
                                aria-hidden="true"
                            ></i>
                            LIVE
                        </span>
                    </div>
                    <div className="d-flex flex-wrap gap-2 p-2 justify-content-center bg-white border-top">
                        <button
                            type="button"
                            className="btn btn-sm btn-primary flex-grow-1"
                            onClick={handleTakeSnapshot}
                        >
                            <i className="bi bi-camera-fill" aria-hidden="true"></i>
                            Jepret Foto
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={handleSwitchCamera}
                            title="Ganti Kamera Depan / Belakang"
                        >
                            <i
                                className="bi bi-arrow-repeat"
                                aria-hidden="true"
                            ></i>
                            Ganti Kamera
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            onClick={stopStream}
                        >
                            <i className="bi bi-x-lg" aria-hidden="true"></i>
                            Batal
                        </button>
                    </div>
                </div>
            )}

            {/* State 2: Captured Photo Preview */}
            {!cameraActive && photoPreview && (
                <div className="live-camera-box p-2">
                    <div className="text-center mb-2">
                        <img
                            src={photoPreview}
                            alt="Preview bukti foto"
                            className="img-fluid rounded"
                            style={{
                                maxHeight: "200px",
                                objectFit: "cover",
                            }}
                        />
                    </div>
                    <div className="d-flex flex-wrap gap-2 justify-content-center">
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-primary flex-grow-1"
                            onClick={() => startCamera(facingMode)}
                            disabled={disabled || startingCamera}
                        >
                            <i className="bi bi-camera" aria-hidden="true"></i>
                            Foto Ulang
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => {
                                stopStream();
                                onClear();
                            }}
                            disabled={disabled}
                        >
                            <i className="bi bi-trash" aria-hidden="true"></i>
                            Hapus
                        </button>
                    </div>
                </div>
            )}

            {/* State 3: Ready to Take Photo (Default) */}
            {!cameraActive && !photoPreview && (
                <div className="live-camera-empty p-3 text-center">
                    <div className="d-flex flex-wrap gap-2 justify-content-center">
                        <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => startCamera(facingMode)}
                            disabled={disabled || startingCamera}
                        >
                            {startingCamera ? (
                                <>
                                    <span className="spinner-border spinner-border-sm"></span>
                                    Membuka Kamera...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-camera-fill"
                                        aria-hidden="true"
                                    ></i>
                                    Ambil Foto Langsung
                                </>
                            )}
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => fallbackInputRef.current?.click()}
                            disabled={disabled}
                        >
                            <i className="bi bi-upload" aria-hidden="true"></i>
                            Kamera HP / Unggah
                        </button>
                    </div>
                    <small className="text-muted d-block mt-2">
                        Otomatis mencantumkan stempel waktu &amp; koordinat GPS (maks. 5MB)
                    </small>
                </div>
            )}

            {cameraError && (
                <div className="text-danger small mt-2">
                    <i
                        className="bi bi-exclamation-circle me-1"
                        aria-hidden="true"
                    ></i>
                    {cameraError}
                </div>
            )}
        </div>
    );
};

export default LiveCameraCapture;
