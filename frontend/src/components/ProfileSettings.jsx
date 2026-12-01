import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Form, Button, Alert, InputGroup } from "react-bootstrap";
import { Link } from "react-router-dom";
import axiosInstance from "../utils/axiosInstance";
import ImageCropModal from "./common/ImageCropModal";
import ConfirmModal from "./common/ConfirmModal";
import PhotoLightbox from "./common/PhotoLightbox";
import StatusBadge from "./common/StatusBadge";
import { getAvatarUrl, getDefaultAvatarUrl } from "../utils/Constant";
import { syncStorageUserProfile } from "../utils/storageHelper";
import toast from "react-hot-toast";
import "../assets/styles/ProfileSettings.css";

const MAX_BIO_LENGTH = 500;
const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_IMAGE_TYPES = [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
];

const ROLE_CONFIG = {
    admin: {
        label: "Administrator",
        portal: "Portal Admin",
        icon: "bi-shield-lock-fill",
        pillClass: "is-gold",
        showInternMeta: false,
        canManageUsers: true,
    },
    supervisor: {
        label: "Supervisor",
        portal: "Portal Supervisor",
        icon: "bi-star-fill",
        pillClass: "is-gold",
        showInternMeta: false,
        canManageUsers: false,
    },
    user: {
        label: "Karyawan",
        portal: "Portal Karyawan",
        icon: "bi-person-badge-fill",
        pillClass: "",
        showInternMeta: true,
        canManageUsers: false,
    },
};

const SUMBER_MAGANG_LABELS = {
    pemerintah: "Pemerintah",
    swasta: "Swasta",
    internal: "Internal",
    kampus: "Kampus",
    umum: "Umum",
};

function sanitizeExtractedHandle(raw) {
    const clean = String(raw || "").trim();
    if (!clean) return "";
    // Reject leftover URLs from other domains or corrupt legacy data
    if (/^https?:\/\//i.test(clean) || /[\s\\<>]/.test(clean)) return "";
    return clean;
}

const SOCIAL_PLATFORMS = [
    {
        key: "linkedin",
        label: "LinkedIn",
        prefix: "linkedin.com/in/",
        placeholder: "username-linkedin",
        icon: "bi-linkedin text-primary",
        extractHandle: (val) =>
            sanitizeExtractedHandle(
                String(val || "")
                    .trim()
                    .replace(/^(https?:\/\/)?(www\.)?linkedin\.com\/in\//i, "")
                    .split(/[?#]/)[0]
                    .replace(/^\/+|\/+$/g, ""),
            ),
        buildHref: (handle) => `https://linkedin.com/in/${handle}`,
        buildDisplay: (handle) => `linkedin.com/in/${handle}`,
    },
    {
        key: "github",
        label: "GitHub",
        prefix: "github.com/",
        placeholder: "username-github",
        icon: "bi-github",
        extractHandle: (val) =>
            sanitizeExtractedHandle(
                String(val || "")
                    .trim()
                    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
                    .split(/[?#]/)[0]
                    .replace(/^[@/]+|\/+$/g, ""),
            ),
        buildHref: (handle) => `https://github.com/${handle}`,
        buildDisplay: (handle) => `github.com/${handle}`,
    },
    {
        key: "instagram",
        label: "Instagram",
        prefix: "@",
        placeholder: "username",
        icon: "bi-instagram text-danger",
        extractHandle: (val) =>
            sanitizeExtractedHandle(
                String(val || "")
                    .trim()
                    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
                    .split(/[?#]/)[0]
                    .replace(/^[@/]+|\/+$/g, ""),
            ),
        buildHref: (handle) => `https://instagram.com/${handle}`,
        buildDisplay: (handle) => `@${handle}`,
    },
    {
        key: "telegram",
        label: "Telegram",
        prefix: "@",
        placeholder: "username",
        icon: "bi-telegram text-info",
        extractHandle: (val) =>
            sanitizeExtractedHandle(
                String(val || "")
                    .trim()
                    .replace(/^(https?:\/\/)?(www\.)?(t\.me|telegram\.me)\//i, "")
                    .split(/[?#]/)[0]
                    .replace(/^[@/]+|\/+$/g, ""),
            ),
        buildHref: (handle) => `https://t.me/${handle}`,
        buildDisplay: (handle) => `@${handle}`,
    },
    {
        key: "twitter",
        label: "Twitter / X",
        prefix: "@",
        placeholder: "username",
        icon: "bi-twitter-x",
        extractHandle: (val) =>
            sanitizeExtractedHandle(
                String(val || "")
                    .trim()
                    .replace(/^(https?:\/\/)?(www\.)?(twitter|x)\.com\//i, "")
                    .split(/[?#]/)[0]
                    .replace(/^[@/]+|\/+$/g, ""),
            ),
        buildHref: (handle) => `https://x.com/${handle}`,
        buildDisplay: (handle) => `@${handle}`,
    },
    {
        key: "facebook",
        label: "Facebook",
        prefix: "facebook.com/",
        placeholder: "username",
        icon: "bi-facebook text-primary",
        extractHandle: (val) =>
            sanitizeExtractedHandle(
                String(val || "")
                    .trim()
                    .replace(/^(https?:\/\/)?(www\.|m\.)?facebook\.com\//i, "")
                    .split(/[?#]/)[0]
                    .replace(/^[@/]+|\/+$/g, ""),
            ),
        buildHref: (handle) => `https://facebook.com/${handle}`,
        buildDisplay: (handle) => `facebook.com/${handle}`,
    },
];

function formatDateDDMMYYYY(value) {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
}

function buildEditableFormFromProfile(userData) {
    const form = { bio: userData?.bio || "" };
    SOCIAL_PLATFORMS.forEach((p) => {
        form[p.key] = p.extractHandle(userData?.[p.key] || "");
    });
    return form;
}

function evaluatePasswordStrength(password) {
    if (!password) return { level: 0, label: "", cls: "" };
    let score = 0;
    if (password.length >= 6) score += 1;
    if (password.length >= 8) score += 1;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
    if (/\d/.test(password)) score += 1;
    if (/[^A-Za-z0-9]/.test(password)) score += 1;

    if (password.length < 6 || score <= 1) {
        return { level: 1, label: "Lemah", cls: "is-weak" };
    }
    if (score === 2) {
        return { level: 2, label: "Cukup", cls: "is-fair" };
    }
    if (score === 3) {
        return { level: 3, label: "Kuat", cls: "is-good" };
    }
    return { level: 4, label: "Sangat Kuat", cls: "is-strong" };
}

const ProfileSettings = ({ role = "user" }) => {
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState("");
    const [activeTab, setActiveTab] = useState("identity");

    // Avatar states
    const fileInputRef = useRef(null);
    const editObjectUrlRef = useRef(null);
    const [isDragOver, setIsDragOver] = useState(false);
    const [showCropModal, setShowCropModal] = useState(false);
    const [cropMode, setCropMode] = useState("upload");
    const [selectedImage, setSelectedImage] = useState(null);
    const [loadingEditImage, setLoadingEditImage] = useState(false);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [showDeleteAvatarModal, setShowDeleteAvatarModal] = useState(false);
    const [showAvatarLightbox, setShowAvatarLightbox] = useState(false);
    const [avatarVersion, setAvatarVersion] = useState(0);

    // Bio & Social Media states
    const [editSocialMode, setEditSocialMode] = useState(false);
    const [socialForm, setSocialForm] = useState(buildEditableFormFromProfile(null));
    const [savingSocial, setSavingSocial] = useState(false);
    const [socialError, setSocialError] = useState("");

    // Password states
    const [passwordData, setPasswordData] = useState({
        current_password: "",
        new_password: "",
        confirm_password: "",
    });
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [capsLockOn, setCapsLockOn] = useState(false);
    const [passwordChanging, setPasswordChanging] = useState(false);
    const [passwordError, setPasswordError] = useState("");
    const [passwordSuccess, setPasswordSuccess] = useState("");

    const revokeEditObjectUrl = useCallback(() => {
        if (editObjectUrlRef.current) {
            URL.revokeObjectURL(editObjectUrlRef.current);
            editObjectUrlRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => revokeEditObjectUrl();
    }, [revokeEditObjectUrl]);

    const fetchProfile = useCallback(async () => {
        try {
            setLoading(true);
            setFetchError("");
            const response = await axiosInstance.get(`/${role}/profile`);
            const userData = response.data.data || response.data;
            setProfile(userData);
            setSocialForm(buildEditableFormFromProfile(userData));

            // Keep navbar & storage synchronized with fresh server data
            syncStorageUserProfile({
                name: userData.name,
                email: userData.email,
                role: userData.role,
                division_id: userData.division_id,
                avatar: userData.avatar || null,
            });
        } catch (err) {
            const msg =
                err.response?.data?.message ||
                "Gagal memuat data profil. Periksa koneksi Anda lalu coba lagi.";
            setFetchError(msg);
            console.error("Error fetching profile:", err);
        } finally {
            setLoading(false);
        }
    }, [role]);

    useEffect(() => {
        fetchProfile();
    }, [fetchProfile]);

    const effectiveRole = profile?.role || role;
    const roleMeta = ROLE_CONFIG[effectiveRole] || ROLE_CONFIG.user;

    const avatarSrc = useMemo(() => {
        if (!profile) return getDefaultAvatarUrl("User", 240);
        const base = getAvatarUrl(profile, 240);
        if (!profile.avatar || !avatarVersion) return base;
        const sep = base.includes("?") ? "&" : "?";
        return `${base}${sep}v=${avatarVersion}`;
    }, [profile, avatarVersion]);

    const initialSocialForm = useMemo(
        () => buildEditableFormFromProfile(profile),
        [profile],
    );

    const isSocialDirty = useMemo(() => {
        if (!editSocialMode) return false;
        if (socialForm.bio !== initialSocialForm.bio) return true;
        return SOCIAL_PLATFORMS.some(
            (p) => socialForm[p.key] !== initialSocialForm[p.key],
        );
    }, [editSocialMode, socialForm, initialSocialForm]);

    const completeness = useMemo(() => {
        if (!profile) return { percent: 0, missing: [] };
        const hasAvatar = Boolean(profile.avatar);
        const hasBio = Boolean(profile.bio && profile.bio.trim().length >= 10);
        const filledSocialCount = SOCIAL_PLATFORMS.filter(
            (p) => Boolean(p.extractHandle(profile[p.key])),
        ).length;
        const hasSocial = filledSocialCount > 0;

        let score = 40; // Base verified account identity
        if (hasAvatar) score += 25;
        if (hasBio) score += 20;
        if (hasSocial) score += 15;

        const missing = [];
        if (!hasAvatar) missing.push("foto profil");
        if (!hasBio) missing.push("bio singkat");
        if (!hasSocial) missing.push("tautan media sosial");

        return { percent: Math.min(100, score), missing };
    }, [profile]);

    // ---------- Copy Helper ----------
    const copyText = async (value, label) => {
        if (!value) return;
        try {
            await navigator.clipboard.writeText(value);
            toast.success(`${label} berhasil disalin`, { id: `copy-${label}` });
        } catch {
            toast.error(`Gagal menyalin ${label}`);
        }
    };

    // ---------- Avatar Handlers ----------
    const openFilePicker = () => {
        if (uploadingAvatar || loadingEditImage) return;
        fileInputRef.current?.click();
    };

    const processSelectedFile = (file) => {
        if (!file) return;
        if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
            toast.error(
                "Format file tidak didukung. Pilih gambar JPG, PNG, WEBP, atau GIF.",
            );
            return;
        }
        if (file.size > MAX_UPLOAD_SIZE_BYTES) {
            toast.error("Ukuran file maksimal 5MB.");
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            revokeEditObjectUrl();
            setCropMode("upload");
            setSelectedImage(reader.result);
            setShowCropModal(true);
        };
        reader.onerror = () => {
            toast.error("Gagal membaca file gambar.");
        };
        reader.readAsDataURL(file);
    };

    const handleFileInputChange = (e) => {
        const file = e.target.files?.[0];
        if (file) processSelectedFile(file);
        e.target.value = "";
    };

    const handleAvatarDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isDragOver) setIsDragOver(true);
    };

    const handleAvatarDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
    };

    const handleAvatarDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) processSelectedFile(file);
    };

    const handleEditCurrentAvatar = async () => {
        if (!profile?.avatar || loadingEditImage || uploadingAvatar) return;
        try {
            setLoadingEditImage(true);
            const rawUrl = getAvatarUrl(profile, 600);
            const fetchUrl = `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}t=${Date.now()}`;
            const response = await fetch(fetchUrl, {
                mode: "cors",
                cache: "no-store",
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            const blob = await response.blob();
            if (!blob.type.startsWith("image/")) {
                throw new Error("Respons bukan gambar");
            }
            revokeEditObjectUrl();
            const objectUrl = URL.createObjectURL(blob);
            editObjectUrlRef.current = objectUrl;
            setCropMode("edit");
            setSelectedImage(objectUrl);
            setShowCropModal(true);
        } catch (err) {
            console.error("Failed to load existing avatar for edit:", err);
            toast.error(
                "Foto saat ini tidak dapat dimuat ke editor. Silakan pilih file foto baru.",
            );
        } finally {
            setLoadingEditImage(false);
        }
    };

    const handleCropComplete = async (croppedFile) => {
        try {
            setUploadingAvatar(true);
            const formData = new FormData();
            formData.append("avatar", croppedFile);

            const response = await axiosInstance.post(
                `/${role}/profile/avatar`,
                formData,
                { headers: { "Content-Type": "multipart/form-data" } },
            );

            const newAvatarPath =
                response.data?.data?.avatar || response.data?.avatar || null;

            setProfile((prev) =>
                prev ? { ...prev, avatar: newAvatarPath } : prev,
            );
            setAvatarVersion(Date.now());
            syncStorageUserProfile({ avatar: newAvatarPath });

            toast.success(
                cropMode === "edit"
                    ? "Edit foto profil berhasil disimpan"
                    : "Foto profil berhasil diperbarui",
            );
            return true;
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal mengunggah foto profil";
            toast.error(msg);
            console.error("Error uploading avatar:", err);
            return false;
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleCloseCropModal = () => {
        setShowCropModal(false);
        revokeEditObjectUrl();
        setSelectedImage(null);
    };

    const confirmDeleteAvatar = async () => {
        try {
            setUploadingAvatar(true);
            await axiosInstance.delete(`/${role}/profile/avatar`);

            setProfile((prev) => (prev ? { ...prev, avatar: null } : prev));
            setAvatarVersion(Date.now());
            syncStorageUserProfile({ avatar: null });

            setShowDeleteAvatarModal(false);
            toast.success("Foto profil berhasil dihapus");
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal menghapus foto profil";
            toast.error(msg);
        } finally {
            setUploadingAvatar(false);
        }
    };

    // ---------- Bio & Social Media Handlers ----------
    const handleSocialFieldBlur = (platformConfig) => {
        setSocialForm((prev) => ({
            ...prev,
            [platformConfig.key]: platformConfig.extractHandle(
                prev[platformConfig.key],
            ),
        }));
    };

    const handleCancelSocialEdit = () => {
        setSocialForm(buildEditableFormFromProfile(profile));
        setSocialError("");
        setEditSocialMode(false);
    };

    const handleSaveSocial = async (e) => {
        e.preventDefault();
        setSocialError("");

        const trimmedBio = socialForm.bio.trim();
        if (trimmedBio.length > MAX_BIO_LENGTH) {
            setSocialError(`Bio maksimal ${MAX_BIO_LENGTH} karakter.`);
            return;
        }

        const payload = { bio: trimmedBio };
        SOCIAL_PLATFORMS.forEach((p) => {
            const cleanHandle = p.extractHandle(socialForm[p.key]);
            if (["linkedin", "github", "facebook"].includes(p.key)) {
                payload[p.key] = cleanHandle ? p.buildHref(cleanHandle) : "";
            } else {
                payload[p.key] = cleanHandle;
            }
        });

        try {
            setSavingSocial(true);
            const response = await axiosInstance.put(`/${role}/profile`, payload);
            const updatedData = response.data?.data;
            if (updatedData) {
                setProfile(updatedData);
                setSocialForm(buildEditableFormFromProfile(updatedData));
            } else {
                await fetchProfile();
            }
            setEditSocialMode(false);
            toast.success("Bio dan media sosial berhasil disimpan");
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal memperbarui profil";
            setSocialError(msg);
            toast.error(msg);
        } finally {
            setSavingSocial(false);
        }
    };

    // ---------- Password Handlers ----------
    const passwordStrength = useMemo(
        () => evaluatePasswordStrength(passwordData.new_password),
        [passwordData.new_password],
    );

    const passwordChecks = useMemo(() => {
        const np = passwordData.new_password;
        const cp = passwordData.confirm_password;
        const cur = passwordData.current_password;
        return {
            minLength: np.length >= 6,
            notSameAsCurrent: Boolean(np) && np !== cur,
            matchesConfirm: Boolean(np) && Boolean(cp) && np === cp,
            hasLetterAndNumber: /[A-Za-z]/.test(np) && /\d/.test(np),
        };
    }, [passwordData]);

    const handlePasswordKeyCheck = (e) => {
        if (typeof e.getModifierState === "function") {
            setCapsLockOn(e.getModifierState("CapsLock"));
        }
    };

    const resetPasswordForm = () => {
        setPasswordData({
            current_password: "",
            new_password: "",
            confirm_password: "",
        });
        setShowCurrentPassword(false);
        setShowNewPassword(false);
        setShowConfirmPassword(false);
        setPasswordError("");
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        setPasswordError("");
        setPasswordSuccess("");

        if (!passwordData.current_password.trim()) {
            setPasswordError("Password saat ini wajib diisi.");
            return;
        }
        if (passwordData.new_password.length < 6) {
            setPasswordError("Password baru minimal 6 karakter.");
            return;
        }
        if (passwordData.new_password.length > 72) {
            setPasswordError("Password baru maksimal 72 karakter.");
            return;
        }
        if (passwordData.new_password === passwordData.current_password) {
            setPasswordError(
                "Password baru tidak boleh sama dengan password saat ini.",
            );
            return;
        }
        if (passwordData.new_password !== passwordData.confirm_password) {
            setPasswordError("Konfirmasi password baru tidak cocok.");
            return;
        }

        try {
            setPasswordChanging(true);
            await axiosInstance.put(`/${role}/profile/password`, {
                current_password: passwordData.current_password,
                new_password: passwordData.new_password,
                confirm_password: passwordData.confirm_password,
            });

            resetPasswordForm();
            setPasswordSuccess("Password akun Anda berhasil diperbarui.");
            toast.success("Password berhasil diperbarui");
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal mengubah password";
            setPasswordError(msg);
            toast.error(msg);
        } finally {
            setPasswordChanging(false);
        }
    };

    // ---------- Loading & Error States ----------
    if (loading) {
        return (
            <div className="profile-page" aria-busy="true" aria-label="Memuat profil">
                <div
                    className="profile-skeleton-block mb-3"
                    style={{ height: "210px" }}
                />
                <div
                    className="profile-skeleton-block mb-3"
                    style={{ height: "54px", maxWidth: "460px" }}
                />
                <div
                    className="profile-skeleton-block"
                    style={{ height: "340px" }}
                />
            </div>
        );
    }

    if (fetchError || !profile) {
        return (
            <div className="profile-page">
                <div className="profile-card">
                    <div className="profile-card-body text-center py-5">
                        <i
                            className="bi bi-exclamation-triangle-fill text-danger fs-1 d-block mb-2"
                            aria-hidden="true"
                        />
                        <h5 className="fw-bold mb-1">Profil Gagal Dimuat</h5>
                        <p className="text-muted mb-3">
                            {fetchError || "Data profil tidak ditemukan."}
                        </p>
                        <Button variant="primary" onClick={fetchProfile}>
                            <i className="bi bi-arrow-clockwise me-2" aria-hidden="true" />
                            Muat Ulang
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    // ---------- Derived Identity Info by Role ----------
    const supervisedDivisions = (() => {
        const list = Array.isArray(profile.supervisedDivisions)
            ? [...profile.supervisedDivisions]
            : [];
        if (
            effectiveRole === "supervisor" &&
            profile.division &&
            !list.some((d) => Number(d.id) === Number(profile.division.id))
        ) {
            list.push(profile.division);
        }
        return list;
    })();
    const designatedSupervisor =
        profile.supervisor ||
        profile.division?.supervisor ||
        profile.supervisorUser ||
        null;
    const divisionSupervisorName = designatedSupervisor?.name || null;
    const joinedDate = formatDateDDMMYYYY(
        profile.division_assigned_at || profile.created_at,
    );
    const hasCustomAvatar = Boolean(profile.avatar);

    const sumberMagangLabel = profile.sumber_magang
        ? SUMBER_MAGANG_LABELS[profile.sumber_magang] || profile.sumber_magang
        : null;

    // Intern-only fields (Periode & Sumber/Asal) only belong on Karyawan (role: user)
    const showInternFields = effectiveRole === "user";

    const displayPosition =
        profile.position ||
        (effectiveRole === "supervisor"
            ? "Supervisor Pembimbing"
            : effectiveRole === "admin"
              ? "Administrator Sistem"
              : null);

    const lightboxPhotos = hasCustomAvatar
        ? [
              {
                  key: "profile-avatar",
                  src: avatarSrc,
                  title: profile.name,
                  subtitle: `${roleMeta.label}${profile.division?.name ? ` • ${profile.division.name}` : ""}`,
                  badge: "Foto Profil",
                  badgeTone: "primary",
              },
          ]
        : [];

    return (
        <div className="profile-page">
            {/* Hidden File Input */}
            <input
                ref={fileInputRef}
                id="avatar-upload-input"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="d-none"
                onChange={handleFileInputChange}
                disabled={uploadingAvatar}
            />

            {/* Hero Profile Banner */}
            <section className="profile-hero" aria-label="Ringkasan profil akun">
                <div className="profile-hero-inner">
                    {/* Interactive Avatar Dropzone */}
                    <div
                        className={`profile-avatar-zone ${isDragOver ? "is-dragover" : ""}`}
                        onDragOver={handleAvatarDragOver}
                        onDragLeave={handleAvatarDragLeave}
                        onDrop={handleAvatarDrop}
                    >
                        <button
                            type="button"
                            className="profile-avatar-btn"
                            onClick={
                                hasCustomAvatar
                                    ? () => setShowAvatarLightbox(true)
                                    : openFilePicker
                            }
                            aria-label={
                                hasCustomAvatar
                                    ? "Lihat foto profil ukuran penuh"
                                    : "Unggah foto profil baru"
                            }
                            title={
                                hasCustomAvatar
                                    ? "Klik untuk lihat foto penuh atau seret gambar baru ke sini"
                                    : "Klik untuk unggah foto atau seret gambar ke sini"
                            }
                        >
                            <img
                                src={avatarSrc}
                                alt={`Foto profil ${profile.name}`}
                                className="profile-avatar-img"
                                onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = getDefaultAvatarUrl(
                                        profile.name,
                                        240,
                                    );
                                }}
                            />
                            <span className="profile-avatar-overlay" aria-hidden="true">
                                <i
                                    className={`bi ${
                                        isDragOver
                                            ? "bi-cloud-arrow-up fs-4"
                                            : hasCustomAvatar
                                              ? "bi-arrows-fullscreen fs-5"
                                              : "bi-camera-fill fs-5"
                                    }`}
                                />
                                <span>
                                    {isDragOver
                                        ? "Lepas Foto"
                                        : hasCustomAvatar
                                          ? "Lihat Foto"
                                          : "Unggah Foto"}
                                </span>
                            </span>
                        </button>
                        <span
                            className={`profile-avatar-status-dot ${
                                profile.is_active === false ? "is-inactive" : ""
                            }`}
                            title={
                                profile.is_active === false
                                    ? "Akun Nonaktif"
                                    : "Akun Aktif"
                            }
                            aria-label={
                                profile.is_active === false
                                    ? "Status akun nonaktif"
                                    : "Status akun aktif"
                            }
                        />
                    </div>

                    {/* Identity Summary */}
                    <div className="profile-hero-info">
                        <div className="profile-hero-chips">
                            <span className={`profile-role-pill ${roleMeta.pillClass}`}>
                                <i className={`bi ${roleMeta.icon}`} aria-hidden="true" />
                                {roleMeta.label}
                            </span>
                            {profile.division?.name && (
                                <span className="profile-role-pill">
                                    <i className="bi bi-diagram-3-fill" aria-hidden="true" />
                                    {profile.division.name}
                                </span>
                            )}
                            {effectiveRole === "supervisor" &&
                                supervisedDivisions.length > 0 &&
                                !profile.division?.name && (
                                    <span className="profile-role-pill">
                                        <i className="bi bi-diagram-3-fill" aria-hidden="true" />
                                        Membina {supervisedDivisions.length} Divisi
                                    </span>
                                )}
                            <StatusBadge
                                active={profile.is_active !== false}
                                variant="hero"
                            />
                        </div>

                        <h1 className="profile-hero-name">{profile.name}</h1>

                        <div className="profile-hero-meta">
                            <span className="profile-hero-meta-item">
                                <i className="bi bi-envelope-fill" aria-hidden="true" />
                                <span>{profile.email}</span>
                                <button
                                    type="button"
                                    className="profile-copy-inline"
                                    onClick={() => copyText(profile.email, "Email")}
                                    title="Salin email"
                                    aria-label="Salin alamat email"
                                >
                                    <i className="bi bi-clipboard" aria-hidden="true" />
                                </button>
                            </span>
                            {profile.position && (
                                <span className="profile-hero-meta-item">
                                    <i className="bi bi-briefcase-fill" aria-hidden="true" />
                                    <span>{profile.position}</span>
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Profile Completeness Indicator */}
                    <div className="profile-completeness-box">
                        <div className="d-flex justify-content-between align-items-center gap-2">
                            <span className="small fw-semibold">
                                Kelengkapan Profil
                            </span>
                            <span className="fw-bold tabular-nums">
                                {completeness.percent}%
                            </span>
                        </div>
                        <div
                            className="profile-completeness-track"
                            role="progressbar"
                            aria-valuenow={completeness.percent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label="Persentase kelengkapan profil"
                        >
                            <div
                                className="profile-completeness-fill"
                                style={{ width: `${completeness.percent}%` }}
                            />
                        </div>
                        <div
                            className="small"
                            style={{ color: "rgba(255,255,255,0.9)" }}
                        >
                            {completeness.missing.length === 0
                                ? "Profil sudah lengkap."
                                : `Lengkapi: ${completeness.missing.join(", ")}.`}
                        </div>
                    </div>
                </div>

                {/* Complete Photo Management Toolbar */}
                <div className="profile-photo-bar">
                    <div className="profile-photo-actions">
                        <button
                            type="button"
                            className="profile-hero-btn is-primary"
                            onClick={openFilePicker}
                            disabled={uploadingAvatar || loadingEditImage}
                        >
                            <i className="bi bi-camera-fill" aria-hidden="true" />
                            <span>
                                {hasCustomAvatar ? "Ganti Foto" : "Unggah Foto"}
                            </span>
                        </button>

                        {hasCustomAvatar && (
                            <button
                                type="button"
                                className="profile-hero-btn"
                                onClick={handleEditCurrentAvatar}
                                disabled={uploadingAvatar || loadingEditImage}
                            >
                                {loadingEditImage ? (
                                    <>
                                        <span
                                            className="spinner-border spinner-border-sm"
                                            role="status"
                                            aria-hidden="true"
                                        />
                                        <span>Memuat...</span>
                                    </>
                                ) : (
                                    <>
                                        <i className="bi bi-crop" aria-hidden="true" />
                                        <span>Edit Foto</span>
                                    </>
                                )}
                            </button>
                        )}

                        {hasCustomAvatar && (
                            <button
                                type="button"
                                className="profile-hero-btn"
                                onClick={() => setShowAvatarLightbox(true)}
                                disabled={uploadingAvatar}
                            >
                                <i className="bi bi-zoom-in" aria-hidden="true" />
                                <span>Lihat Foto</span>
                            </button>
                        )}

                        {hasCustomAvatar && (
                            <button
                                type="button"
                                className="profile-hero-btn is-danger"
                                onClick={() => setShowDeleteAvatarModal(true)}
                                disabled={uploadingAvatar || loadingEditImage}
                            >
                                <i className="bi bi-trash3-fill" aria-hidden="true" />
                                <span>Hapus Foto</span>
                            </button>
                        )}
                    </div>

                    <span className="profile-photo-hint">
                        <i className="bi bi-image" aria-hidden="true" />
                        JPG, PNG, WEBP maks. 5MB · Bisa seret &amp; lepas ke foto
                    </span>
                </div>
            </section>

            {/* Segmented Section Tabs */}
            <div className="profile-tabs-wrap">
                <div
                    className="profile-tabs"
                    role="tablist"
                    aria-label="Menu pengaturan profil"
                >
                    <button
                        type="button"
                        role="tab"
                        id="tab-identity"
                        aria-selected={activeTab === "identity"}
                        aria-controls="panel-identity"
                        className={`profile-tab-btn ${
                            activeTab === "identity" ? "is-active" : ""
                        }`}
                        onClick={() => setActiveTab("identity")}
                    >
                        <i className="bi bi-person-vcard-fill" aria-hidden="true" />
                        <span>Informasi Pribadi</span>
                    </button>

                    <button
                        type="button"
                        role="tab"
                        id="tab-social"
                        aria-selected={activeTab === "social"}
                        aria-controls="panel-social"
                        className={`profile-tab-btn ${
                            activeTab === "social" ? "is-active" : ""
                        }`}
                        onClick={() => setActiveTab("social")}
                    >
                        <i className="bi bi-share-fill" aria-hidden="true" />
                        <span>Bio &amp; Sosial</span>
                        {isSocialDirty && (
                            <span
                                className="profile-dirty-dot"
                                title="Ada perubahan belum disimpan"
                                aria-label="Ada perubahan belum disimpan"
                            />
                        )}
                    </button>

                    <button
                        type="button"
                        role="tab"
                        id="tab-security"
                        aria-selected={activeTab === "security"}
                        aria-controls="panel-security"
                        className={`profile-tab-btn ${
                            activeTab === "security" ? "is-active" : ""
                        }`}
                        onClick={() => setActiveTab("security")}
                    >
                        <i className="bi bi-shield-lock-fill" aria-hidden="true" />
                        <span>Keamanan Akun</span>
                    </button>
                </div>

                {joinedDate && (
                    <span className="small text-muted">
                        <i className="bi bi-calendar3 me-1" aria-hidden="true" />
                        Terdaftar sejak {joinedDate}
                    </span>
                )}
            </div>

            {/* TAB 1: INFORMASI PRIBADI (Role-Aware Read-Only Master Data) */}
            {activeTab === "identity" && (
                <section
                    id="panel-identity"
                    role="tabpanel"
                    aria-labelledby="tab-identity"
                    className="profile-card"
                >
                    <div className="profile-card-header">
                        <div className="profile-card-title-group">
                            <span className="profile-card-icon" aria-hidden="true">
                                <i className="bi bi-person-vcard-fill" />
                            </span>
                            <div>
                                <h2 className="profile-card-title">
                                    Informasi Pribadi &amp; Akun
                                </h2>
                                <p className="profile-card-subtitle">
                                    Data identitas resmi untuk {roleMeta.portal}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="profile-card-body">
                        <div className="profile-notice" role="note">
                            <div className="profile-notice-content">
                                <i
                                    className="bi bi-info-circle-fill mt-1 flex-shrink-0"
                                    aria-hidden="true"
                                />
                                <div>
                                    {roleMeta.canManageUsers ? (
                                        <>
                                            <strong>Batasan Hak Akses Profil:</strong>{" "}
                                            Untuk menjaga konsistensi data master,
                                            perubahan identitas akun (nama, email, NIP,
                                            jabatan, kontak) dikelola terpusat melalui
                                            menu <strong>Manajemen User</strong>.
                                        </>
                                    ) : (
                                        <>
                                            <strong>Data Terkunci:</strong> Informasi
                                            identitas dan penempatan dikelola oleh
                                            Admin. Hubungi Admin apabila terdapat
                                            kesalahan atau perubahan data.
                                        </>
                                    )}
                                </div>
                            </div>
                            {roleMeta.canManageUsers && (
                                <Link
                                    to="/admin/users"
                                    className="btn btn-sm btn-primary flex-shrink-0"
                                >
                                    <i
                                        className="bi bi-people-fill me-1"
                                        aria-hidden="true"
                                    />
                                    Buka Manajemen User
                                </Link>
                            )}
                        </div>

                        <div className="profile-info-grid">
                            <div className="profile-info-item">
                                <span className="profile-info-label">
                                    <i className="bi bi-person-fill" aria-hidden="true" />
                                    Nama Lengkap
                                </span>
                                <div className="profile-info-value-row">
                                    <span className="profile-info-value">
                                        {profile.name || "-"}
                                    </span>
                                </div>
                            </div>

                            <div className="profile-info-item">
                                <span className="profile-info-label">
                                    <i className="bi bi-envelope-fill" aria-hidden="true" />
                                    Alamat Email
                                </span>
                                <div className="profile-info-value-row">
                                    <span className="profile-info-value">
                                        {profile.email || "-"}
                                    </span>
                                    {profile.email && (
                                        <button
                                            type="button"
                                            className="profile-copy-btn"
                                            onClick={() =>
                                                copyText(profile.email, "Email")
                                            }
                                            title="Salin email"
                                            aria-label="Salin email"
                                        >
                                            <i
                                                className="bi bi-clipboard"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="profile-info-item">
                                <span className="profile-info-label">
                                    <i className="bi bi-credit-card-2-front-fill" aria-hidden="true" />
                                    NIP / Nomor Induk
                                </span>
                                <div className="profile-info-value-row">
                                    <span
                                        className={`profile-info-value tabular-nums ${
                                            !profile.nip ? "is-empty" : ""
                                        }`}
                                    >
                                        {profile.nip || "Belum diisi"}
                                    </span>
                                    {profile.nip && (
                                        <button
                                            type="button"
                                            className="profile-copy-btn"
                                            onClick={() =>
                                                copyText(profile.nip, "NIP")
                                            }
                                            title="Salin NIP"
                                            aria-label="Salin NIP"
                                        >
                                            <i
                                                className="bi bi-clipboard"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="profile-info-item">
                                <span className="profile-info-label">
                                    <i className="bi bi-briefcase-fill" aria-hidden="true" />
                                    Posisi / Jabatan
                                </span>
                                <div className="profile-info-value-row">
                                    <span
                                        className={`profile-info-value ${
                                            !displayPosition ? "is-empty" : ""
                                        }`}
                                    >
                                        {displayPosition || "Belum diisi"}
                                    </span>
                                </div>
                            </div>

                            <div className="profile-info-item">
                                <span className="profile-info-label">
                                    <i className="bi bi-telephone-fill" aria-hidden="true" />
                                    Nomor Telepon
                                </span>
                                <div className="profile-info-value-row">
                                    <span
                                        className={`profile-info-value tabular-nums ${
                                            !profile.phone ? "is-empty" : ""
                                        }`}
                                    >
                                        {profile.phone || "Belum diisi"}
                                    </span>
                                    {profile.phone && (
                                        <button
                                            type="button"
                                            className="profile-copy-btn"
                                            onClick={() =>
                                                copyText(profile.phone, "Nomor telepon")
                                            }
                                            title="Salin nomor telepon"
                                            aria-label="Salin nomor telepon"
                                        >
                                            <i
                                                className="bi bi-clipboard"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="profile-info-item">
                                <span className="profile-info-label">
                                    <i className="bi bi-shield-check" aria-hidden="true" />
                                    Peran &amp; Status Akun
                                </span>
                                <div className="profile-info-value-row">
                                    <span className="profile-info-value d-inline-flex flex-wrap align-items-center gap-2">
                                        <span>{roleMeta.label}</span>
                                        <StatusBadge
                                            active={profile.is_active !== false}
                                            size="sm"
                                        />
                                    </span>
                                </div>
                            </div>

                            {/* Division Info (Karyawan only; Supervisor uses "Divisi yang Dibina" below) */}
                            {effectiveRole === "user" && (
                                <div className="profile-info-item">
                                    <span className="profile-info-label">
                                        <i
                                            className="bi bi-diagram-3-fill"
                                            aria-hidden="true"
                                        />
                                        Divisi
                                    </span>
                                    <div className="profile-info-value-row">
                                        {profile.division ? (
                                            <span className="profile-division-chip">
                                                <i
                                                    className="bi bi-building"
                                                    aria-hidden="true"
                                                />
                                                {profile.division.name}
                                            </span>
                                        ) : (
                                            <span className="profile-info-value is-empty">
                                                Belum ditempatkan
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Supervisor's Managed Divisions (with Division Periode badge if set) */}
                            {effectiveRole === "supervisor" && (
                                <div className="profile-info-item is-full">
                                    <span className="profile-info-label">
                                        <i
                                            className="bi bi-people-fill"
                                            aria-hidden="true"
                                        />
                                        Divisi yang Dibina
                                    </span>
                                    <div className="d-flex flex-wrap gap-2 mt-1">
                                        {supervisedDivisions.length > 0 ? (
                                            supervisedDivisions.map((div) => (
                                                <span
                                                    key={div.id}
                                                    className="profile-division-chip"
                                                >
                                                    <i
                                                        className="bi bi-diagram-3"
                                                        aria-hidden="true"
                                                    />
                                                    <span>{div.name}</span>
                                                    {div.periode && (
                                                        <span className="badge bg-primary ms-1">
                                                            Periode {div.periode}
                                                        </span>
                                                    )}
                                                </span>
                                            ))
                                        ) : (
                                            <span className="profile-info-value is-empty">
                                                Belum ada divisi binaan
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Karyawan Supervisor Info */}
                            {effectiveRole === "user" && (
                                <div className="profile-info-item">
                                    <span className="profile-info-label">
                                        <i
                                            className="bi bi-person-check-fill"
                                            aria-hidden="true"
                                        />
                                        Supervisor Pembimbing
                                    </span>
                                    <div className="profile-info-value-row">
                                        <span
                                            className={`profile-info-value ${
                                                !divisionSupervisorName ? "is-empty" : ""
                                            }`}
                                        >
                                            {divisionSupervisorName || "Belum ditentukan"}
                                        </span>
                                    </div>
                                </div>
                            )}

                            {/* Periode & Sumber Magang (Karyawan or populated accounts) */}
                            {showInternFields && (
                                <>
                                    <div className="profile-info-item">
                                        <span className="profile-info-label">
                                            <i
                                                className="bi bi-calendar-range-fill"
                                                aria-hidden="true"
                                            />
                                            Periode
                                        </span>
                                        <div className="profile-info-value-row">
                                            <span
                                                className={`profile-info-value d-inline-flex flex-wrap align-items-center gap-2 ${
                                                    !profile.periode ? "is-empty" : ""
                                                }`}
                                            >
                                                <span>
                                                    {profile.periode || "Belum diisi"}
                                                </span>
                                                {profile.periode && (
                                                    <span
                                                        className={`badge ${
                                                            profile.is_active_periode ===
                                                            false
                                                                ? "bg-secondary"
                                                                : "bg-primary"
                                                        }`}
                                                    >
                                                        {profile.is_active_periode ===
                                                        false
                                                            ? "Historis"
                                                            : "Periode Aktif"}
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="profile-info-item">
                                        <span className="profile-info-label">
                                            <i
                                                className="bi bi-mortarboard-fill"
                                                aria-hidden="true"
                                            />
                                            Sumber / Asal
                                        </span>
                                        <div className="profile-info-value-row">
                                            <span
                                                className={`profile-info-value ${
                                                    !sumberMagangLabel ? "is-empty" : ""
                                                }`}
                                            >
                                                {sumberMagangLabel || "Belum diisi"}
                                            </span>
                                        </div>
                                    </div>
                                </>
                            )}

                            <div className="profile-info-item is-full">
                                <span className="profile-info-label">
                                    <i className="bi bi-geo-alt-fill" aria-hidden="true" />
                                    Alamat Domisili
                                </span>
                                <div className="profile-info-value-row">
                                    <span
                                        className={`profile-info-value ${
                                            !profile.address ? "is-empty" : ""
                                        }`}
                                    >
                                        {profile.address || "Belum diisi"}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            )}

            {/* TAB 2: BIO & MEDIA SOSIAL (Self-Editable) */}
            {activeTab === "social" && (
                <section
                    id="panel-social"
                    role="tabpanel"
                    aria-labelledby="tab-social"
                    className="profile-card"
                >
                    <div className="profile-card-header">
                        <div className="profile-card-title-group">
                            <span className="profile-card-icon" aria-hidden="true">
                                <i className="bi bi-share-fill" />
                            </span>
                            <div>
                                <h2 className="profile-card-title">
                                    Bio &amp; Media Sosial
                                </h2>
                                <p className="profile-card-subtitle">
                                    Informasi ini tampil pada direktori divisi dan kartu
                                    profil Anda
                                </p>
                            </div>
                        </div>

                        {!editSocialMode && (
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                onClick={() => {
                                    setSocialError("");
                                    setEditSocialMode(true);
                                }}
                            >
                                <i
                                    className="bi bi-pencil-square me-1"
                                    aria-hidden="true"
                                />
                                Edit Bio &amp; Sosial
                            </Button>
                        )}
                    </div>

                    <div className="profile-card-body">
                        {socialError && (
                            <Alert
                                variant="danger"
                                dismissible
                                onClose={() => setSocialError("")}
                                className="mb-3"
                            >
                                {socialError}
                            </Alert>
                        )}

                        {!editSocialMode ? (
                            <>
                                <div className="mb-4">
                                    <div className="profile-info-label mb-2">
                                        <i
                                            className="bi bi-chat-square-quote-fill"
                                            aria-hidden="true"
                                        />
                                        Bio / Tentang Saya
                                    </div>
                                    <div className="profile-bio-box">
                                        {profile.bio ? (
                                            profile.bio
                                        ) : (
                                            <span className="text-muted fst-italic">
                                                Belum ada bio. Klik &ldquo;Edit Bio &amp;
                                                Sosial&rdquo; untuk memperkenalkan diri
                                                Anda.
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="profile-info-label mb-2">
                                    <i className="bi bi-link-45deg" aria-hidden="true" />
                                    Tautan Media Sosial
                                </div>
                                <div className="profile-social-grid">
                                    {SOCIAL_PLATFORMS.map((platform) => {
                                        const handle = platform.extractHandle(
                                            profile[platform.key],
                                        );
                                        if (handle) {
                                            return (
                                                <a
                                                    key={platform.key}
                                                    href={platform.buildHref(handle)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="profile-social-card"
                                                >
                                                    <div className="d-flex align-items-center gap-3 min-w-0">
                                                        <span
                                                            className="profile-social-icon"
                                                            aria-hidden="true"
                                                        >
                                                            <i
                                                                className={`bi ${platform.icon}`}
                                                            />
                                                        </span>
                                                        <div className="min-w-0">
                                                            <div className="small text-muted fw-semibold">
                                                                {platform.label}
                                                            </div>
                                                            <div className="fw-semibold text-truncate">
                                                                {platform.buildDisplay(
                                                                    handle,
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <i
                                                        className="bi bi-box-arrow-up-right text-muted flex-shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                </a>
                                            );
                                        }
                                        return (
                                            <div
                                                key={platform.key}
                                                className="profile-social-card is-empty"
                                            >
                                                <div className="d-flex align-items-center gap-3 min-w-0">
                                                    <span
                                                        className="profile-social-icon"
                                                        aria-hidden="true"
                                                    >
                                                        <i
                                                            className={`bi ${platform.icon}`}
                                                        />
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="small text-muted fw-semibold">
                                                            {platform.label}
                                                        </div>
                                                        <div className="small text-muted fst-italic">
                                                            Belum terhubung
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        ) : (
                            <Form onSubmit={handleSaveSocial} noValidate>
                                <Form.Group className="mb-4" controlId="profile-bio-input">
                                    <div className="d-flex justify-content-between align-items-center mb-1">
                                        <Form.Label className="fw-semibold mb-0">
                                            Bio / Tentang Saya
                                        </Form.Label>
                                        <span
                                            className={`small tabular-nums ${
                                                socialForm.bio.length > MAX_BIO_LENGTH
                                                    ? "text-danger fw-bold"
                                                    : "text-muted"
                                            }`}
                                        >
                                            {socialForm.bio.length} / {MAX_BIO_LENGTH}
                                        </span>
                                    </div>
                                    <Form.Control
                                        as="textarea"
                                        rows={3}
                                        maxLength={MAX_BIO_LENGTH}
                                        placeholder="Ceritakan singkat keahlian, fokus pekerjaan, atau minat Anda..."
                                        value={socialForm.bio}
                                        onChange={(e) =>
                                            setSocialForm((prev) => ({
                                                ...prev,
                                                bio: e.target.value,
                                            }))
                                        }
                                        disabled={savingSocial}
                                    />
                                </Form.Group>

                                <div className="profile-social-grid mb-4">
                                    {SOCIAL_PLATFORMS.map((platform) => {
                                        const inputId = `profile-social-${platform.key}`;
                                        return (
                                            <Form.Group
                                                key={platform.key}
                                                controlId={inputId}
                                            >
                                                <Form.Label className="fw-semibold small d-flex align-items-center gap-2 mb-1">
                                                    <i
                                                        className={`bi ${platform.icon}`}
                                                        aria-hidden="true"
                                                    />
                                                    {platform.label}
                                                </Form.Label>
                                                <InputGroup>
                                                    <InputGroup.Text className="profile-input-prefix">
                                                        {platform.prefix}
                                                    </InputGroup.Text>
                                                    <Form.Control
                                                        type="text"
                                                        placeholder={platform.placeholder}
                                                        value={socialForm[platform.key]}
                                                        onChange={(e) =>
                                                            setSocialForm((prev) => ({
                                                                ...prev,
                                                                [platform.key]:
                                                                    e.target.value,
                                                            }))
                                                        }
                                                        onBlur={() =>
                                                            handleSocialFieldBlur(
                                                                platform,
                                                            )
                                                        }
                                                        disabled={savingSocial}
                                                        autoComplete="off"
                                                    />
                                                </InputGroup>
                                            </Form.Group>
                                        );
                                    })}
                                </div>

                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-3 border-top">
                                    <span className="small text-muted">
                                        {isSocialDirty
                                            ? "Anda memiliki perubahan yang belum disimpan."
                                            : "Anda dapat menempelkan URL penuh atau langsung username."}
                                    </span>
                                    <div className="d-flex gap-2">
                                        <Button
                                            type="button"
                                            variant="outline-secondary"
                                            onClick={handleCancelSocialEdit}
                                            disabled={savingSocial}
                                        >
                                            Batal
                                        </Button>
                                        <Button
                                            type="submit"
                                            variant="primary"
                                            disabled={savingSocial || !isSocialDirty}
                                        >
                                            {savingSocial ? (
                                                <>
                                                    <span
                                                        className="spinner-border spinner-border-sm me-2"
                                                        role="status"
                                                        aria-hidden="true"
                                                    />
                                                    Menyimpan...
                                                </>
                                            ) : (
                                                <>
                                                    <i
                                                        className="bi bi-check-lg me-1"
                                                        aria-hidden="true"
                                                    />
                                                    Simpan Perubahan
                                                </>
                                            )}
                                        </Button>
                                    </div>
                                </div>
                            </Form>
                        )}
                    </div>
                </section>
            )}

            {/* TAB 3: KEAMANAN AKUN (Password Change) */}
            {activeTab === "security" && (
                <section
                    id="panel-security"
                    role="tabpanel"
                    aria-labelledby="tab-security"
                    className="profile-card"
                >
                    <div className="profile-card-header">
                        <div className="profile-card-title-group">
                            <span
                                className="profile-card-icon is-warning"
                                aria-hidden="true"
                            >
                                <i className="bi bi-shield-lock-fill" />
                            </span>
                            <div>
                                <h2 className="profile-card-title">
                                    Keamanan &amp; Password Akun
                                </h2>
                                <p className="profile-card-subtitle">
                                    Perbarui password secara berkala untuk melindungi
                                    akses akun Anda
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="profile-card-body">
                        {passwordError && (
                            <Alert
                                variant="danger"
                                dismissible
                                onClose={() => setPasswordError("")}
                                className="mb-3"
                            >
                                {passwordError}
                            </Alert>
                        )}
                        {passwordSuccess && (
                            <Alert
                                variant="success"
                                dismissible
                                onClose={() => setPasswordSuccess("")}
                                className="mb-3"
                            >
                                {passwordSuccess}
                            </Alert>
                        )}

                        <div className="profile-security-grid">
                            <Form onSubmit={handleChangePassword} noValidate>
                                <Form.Group
                                    className="mb-3"
                                    controlId="profile-current-password"
                                >
                                    <Form.Label className="fw-semibold small">
                                        Password Saat Ini
                                    </Form.Label>
                                    <InputGroup>
                                        <Form.Control
                                            type={
                                                showCurrentPassword
                                                    ? "text"
                                                    : "password"
                                            }
                                            placeholder="Masukkan password saat ini"
                                            value={passwordData.current_password}
                                            onChange={(e) =>
                                                setPasswordData((prev) => ({
                                                    ...prev,
                                                    current_password: e.target.value,
                                                }))
                                            }
                                            onKeyUp={handlePasswordKeyCheck}
                                            onKeyDown={handlePasswordKeyCheck}
                                            autoComplete="current-password"
                                            disabled={passwordChanging}
                                            required
                                        />
                                        <Button
                                            type="button"
                                            variant="outline-secondary"
                                            className="profile-eye-btn"
                                            onClick={() =>
                                                setShowCurrentPassword((s) => !s)
                                            }
                                            aria-label={
                                                showCurrentPassword
                                                    ? "Sembunyikan password saat ini"
                                                    : "Tampilkan password saat ini"
                                            }
                                        >
                                            <i
                                                className={`bi ${
                                                    showCurrentPassword
                                                        ? "bi-eye-slash"
                                                        : "bi-eye"
                                                }`}
                                                aria-hidden="true"
                                            />
                                        </Button>
                                    </InputGroup>
                                </Form.Group>

                                <Form.Group
                                    className="mb-3"
                                    controlId="profile-new-password"
                                >
                                    <Form.Label className="fw-semibold small">
                                        Password Baru
                                    </Form.Label>
                                    <InputGroup>
                                        <Form.Control
                                            type={
                                                showNewPassword ? "text" : "password"
                                            }
                                            placeholder="Minimal 6 karakter"
                                            value={passwordData.new_password}
                                            onChange={(e) =>
                                                setPasswordData((prev) => ({
                                                    ...prev,
                                                    new_password: e.target.value,
                                                }))
                                            }
                                            onKeyUp={handlePasswordKeyCheck}
                                            onKeyDown={handlePasswordKeyCheck}
                                            autoComplete="new-password"
                                            disabled={passwordChanging}
                                            required
                                        />
                                        <Button
                                            type="button"
                                            variant="outline-secondary"
                                            className="profile-eye-btn"
                                            onClick={() =>
                                                setShowNewPassword((s) => !s)
                                            }
                                            aria-label={
                                                showNewPassword
                                                    ? "Sembunyikan password baru"
                                                    : "Tampilkan password baru"
                                            }
                                        >
                                            <i
                                                className={`bi ${
                                                    showNewPassword
                                                        ? "bi-eye-slash"
                                                        : "bi-eye"
                                                }`}
                                                aria-hidden="true"
                                            />
                                        </Button>
                                    </InputGroup>

                                    {passwordData.new_password && (
                                        <div
                                            className="profile-strength-wrap"
                                            aria-live="polite"
                                        >
                                            <div className="profile-strength-bars">
                                                {[1, 2, 3, 4].map((step) => (
                                                    <span
                                                        key={step}
                                                        className={`profile-strength-segment ${
                                                            step <=
                                                            passwordStrength.level
                                                                ? passwordStrength.cls
                                                                : ""
                                                        }`}
                                                    />
                                                ))}
                                            </div>
                                            <div className="small text-muted">
                                                Kekuatan password:{" "}
                                                <strong>
                                                    {passwordStrength.label}
                                                </strong>
                                            </div>
                                        </div>
                                    )}
                                </Form.Group>

                                <Form.Group
                                    className="mb-3"
                                    controlId="profile-confirm-password"
                                >
                                    <Form.Label className="fw-semibold small">
                                        Konfirmasi Password Baru
                                    </Form.Label>
                                    <InputGroup>
                                        <Form.Control
                                            type={
                                                showConfirmPassword
                                                    ? "text"
                                                    : "password"
                                            }
                                            placeholder="Ketik ulang password baru"
                                            value={passwordData.confirm_password}
                                            onChange={(e) =>
                                                setPasswordData((prev) => ({
                                                    ...prev,
                                                    confirm_password: e.target.value,
                                                }))
                                            }
                                            onKeyUp={handlePasswordKeyCheck}
                                            onKeyDown={handlePasswordKeyCheck}
                                            autoComplete="new-password"
                                            disabled={passwordChanging}
                                            required
                                        />
                                        <Button
                                            type="button"
                                            variant="outline-secondary"
                                            className="profile-eye-btn"
                                            onClick={() =>
                                                setShowConfirmPassword((s) => !s)
                                            }
                                            aria-label={
                                                showConfirmPassword
                                                    ? "Sembunyikan konfirmasi password"
                                                    : "Tampilkan konfirmasi password"
                                            }
                                        >
                                            <i
                                                className={`bi ${
                                                    showConfirmPassword
                                                        ? "bi-eye-slash"
                                                        : "bi-eye"
                                                }`}
                                                aria-hidden="true"
                                            />
                                        </Button>
                                    </InputGroup>
                                </Form.Group>

                                {capsLockOn && (
                                    <div
                                        className="profile-capslock-badge mb-3"
                                        role="status"
                                    >
                                        <i
                                            className="bi bi-exclamation-triangle-fill"
                                            aria-hidden="true"
                                        />
                                        Caps Lock sedang aktif
                                    </div>
                                )}

                                <div className="d-flex flex-wrap gap-2 pt-2">
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        disabled={passwordChanging}
                                    >
                                        {passwordChanging ? (
                                            <>
                                                <span
                                                    className="spinner-border spinner-border-sm me-2"
                                                    role="status"
                                                    aria-hidden="true"
                                                />
                                                Menyimpan...
                                            </>
                                        ) : (
                                            <>
                                                <i
                                                    className="bi bi-shield-check me-2"
                                                    aria-hidden="true"
                                                />
                                                Simpan Password Baru
                                            </>
                                        )}
                                    </Button>
                                    {(passwordData.current_password ||
                                        passwordData.new_password ||
                                        passwordData.confirm_password) && (
                                        <Button
                                            type="button"
                                            variant="outline-secondary"
                                            onClick={resetPasswordForm}
                                            disabled={passwordChanging}
                                        >
                                            Bersihkan
                                        </Button>
                                    )}
                                </div>
                            </Form>

                            {/* Password Guidelines Checklist */}
                            <aside
                                className="profile-checklist-card"
                                aria-label="Kriteria keamanan password"
                            >
                                <div className="fw-bold small d-flex align-items-center gap-2">
                                    <i
                                        className="bi bi-check2-circle text-primary"
                                        aria-hidden="true"
                                    />
                                    Kriteria Password Aman
                                </div>
                                <ul className="profile-checklist">
                                    <li
                                        className={
                                            passwordChecks.minLength ? "is-met" : ""
                                        }
                                    >
                                        <i
                                            className={`bi ${
                                                passwordChecks.minLength
                                                    ? "bi-check-circle-fill"
                                                    : "bi-circle"
                                            }`}
                                            aria-hidden="true"
                                        />
                                        <span>Minimal 6 karakter (maks. 72)</span>
                                    </li>
                                    <li
                                        className={
                                            passwordChecks.notSameAsCurrent
                                                ? "is-met"
                                                : ""
                                        }
                                    >
                                        <i
                                            className={`bi ${
                                                passwordChecks.notSameAsCurrent
                                                    ? "bi-check-circle-fill"
                                                    : "bi-circle"
                                            }`}
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Berbeda dari password saat ini
                                        </span>
                                    </li>
                                    <li
                                        className={
                                            passwordChecks.matchesConfirm
                                                ? "is-met"
                                                : ""
                                        }
                                    >
                                        <i
                                            className={`bi ${
                                                passwordChecks.matchesConfirm
                                                    ? "bi-check-circle-fill"
                                                    : "bi-circle"
                                            }`}
                                            aria-hidden="true"
                                        />
                                        <span>Konfirmasi password cocok</span>
                                    </li>
                                    <li
                                        className={
                                            passwordChecks.hasLetterAndNumber
                                                ? "is-met"
                                                : ""
                                        }
                                    >
                                        <i
                                            className={`bi ${
                                                passwordChecks.hasLetterAndNumber
                                                    ? "bi-check-circle-fill"
                                                    : "bi-circle"
                                            }`}
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Disarankan kombinasi huruf besar,
                                            huruf kecil, dan angka
                                        </span>
                                    </li>
                                </ul>
                            </aside>
                        </div>
                    </div>
                </section>
            )}

            {/* Image Crop & Edit Modal */}
            <ImageCropModal
                show={showCropModal}
                imageSrc={selectedImage}
                mode={cropMode}
                onHide={handleCloseCropModal}
                onCropComplete={handleCropComplete}
                onChangePhoto={openFilePicker}
                maxFileSize={MAX_UPLOAD_SIZE_BYTES}
            />

            {/* Full-Screen Photo Lightbox */}
            <PhotoLightbox
                show={showAvatarLightbox}
                photos={lightboxPhotos}
                initialIndex={0}
                onClose={() => setShowAvatarLightbox(false)}
            />

            {/* Delete Avatar Confirm Modal */}
            <ConfirmModal
                show={showDeleteAvatarModal}
                onClose={() => setShowDeleteAvatarModal(false)}
                onConfirm={confirmDeleteAvatar}
                title="Hapus Foto Profil"
                subtitle="Tindakan ini akan menghapus file foto tersimpan"
                message="Apakah Anda yakin ingin menghapus foto profil saat ini? Foto akan diganti kembali ke avatar inisial default."
                confirmText="Ya, Hapus Foto"
                confirmIcon="bi-trash3-fill"
                variant="danger"
                loading={uploadingAvatar}
                loadingText="Menghapus..."
            />
        </div>
    );
};

export default ProfileSettings;
