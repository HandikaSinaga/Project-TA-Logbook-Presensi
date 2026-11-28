import { useState, useEffect } from "react";
import {
    Card,
    Form,
    Button,
    Alert,
    Row,
    Col,
    Image,
    Badge,
    InputGroup,
} from "react-bootstrap";
import {
    FaUser,
    FaEnvelope,
    FaIdCard,
    FaPhone,
    FaMapMarkerAlt,
    FaLinkedin,
    FaInstagram,
    FaTelegram,
    FaGithub,
    FaTwitter,
    FaFacebook,
    FaLock,
    FaCamera,
    FaEye,
    FaEyeSlash,
    FaTrash,
} from "react-icons/fa";
import axiosInstance from "../utils/axiosInstance";
import ImageCropModal from "./common/ImageCropModal";
import ConfirmModal from "./common/ConfirmModal";
import { getAvatarUrl } from "../utils/Constant";
import toast from "react-hot-toast";
import { getStorageUserString, updateStorageUser } from "../utils/storageHelper";

const ProfileSettings = ({ role = "user" }) => {
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    // Form states
    const [editMode, setEditMode] = useState(false);
    const [socialMedia, setSocialMedia] = useState({
        bio: "",
        linkedin: "",
        instagram: "",
        telegram: "",
        github: "",
        twitter: "",
        facebook: "",
    });
    const [savingSocialMedia, setSavingSocialMedia] = useState(false);
    const [showDeleteAvatarModal, setShowDeleteAvatarModal] = useState(false);

    // Helpers to clean social media inputs
    const cleanSocialInput = (platform, value) => {
        let text = value.trim();
        if (!text) return "";

        switch (platform) {
            case "linkedin":
                text = text
                    .replace(/^(https?:\/\/)?(www\.)?linkedin\.com\/in\//i, "")
                    .replace(/\/$/, "");
                return text ? `https://linkedin.com/in/${text}` : "";
            case "github":
                text = text
                    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
                    .replace(/\/$/, "");
                return text ? `https://github.com/${text}` : "";
            case "facebook":
                text = text
                    .replace(/^(https?:\/\/)?(www\.)?facebook\.com\//i, "")
                    .replace(/\/$/, "");
                return text ? `https://facebook.com/${text}` : "";
            case "instagram":
                text = text.replace(
                    /^(https?:\/\/)?(www\.)?instagram\.com\//i,
                    "",
                );
                return text.replace(/^@/, "").replace(/\/$/, "");
            case "telegram":
                text = text.replace(/^(https?:\/\/)?(www\.)?t\.me\//i, "");
                return text.replace(/^@/, "").replace(/\/$/, "");
            case "twitter":
                text = text
                    .replace(/^(https?:\/\/)?(www\.)?(twitter|x)\.com\//i, "")
                    .replace(/^@/, "")
                    .replace(/\/$/, "");
                return text;
            default:
                return text;
        }
    };

    const handleSocialChange = (platform, value) => {
        setSocialMedia({
            ...socialMedia,
            [platform]: cleanSocialInput(platform, value),
        });
    };

    // Password change
    const [showPasswordForm, setShowPasswordForm] = useState(false);
    const [passwordData, setPasswordData] = useState({
        current_password: "",
        new_password: "",
        confirm_password: "",
    });
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [passwordChanging, setPasswordChanging] = useState(false);

    // Avatar upload
    const [showCropModal, setShowCropModal] = useState(false);
    const [selectedImage, setSelectedImage] = useState(null);
    const [uploading, setUploading] = useState(false);

    useEffect(() => {
        fetchProfile();
    }, []);

    const fetchProfile = async () => {
        try {
            setLoading(true);
            const endpoint = `/${role}/profile`;
            const response = await axiosInstance.get(endpoint);

            const userData = response.data.data || response.data;
            setProfile(userData);

            // Initialize social media form
            setSocialMedia({
                bio: userData.bio || "",
                linkedin: userData.linkedin || "",
                instagram: userData.instagram || "",
                telegram: userData.telegram || "",
                github: userData.github || "",
                twitter: userData.twitter || "",
                facebook: userData.facebook || "",
            });
        } catch (err) {
            setError("Gagal memuat profil");
            console.error("Error fetching profile:", err);
        } finally {
            setLoading(false);
        }
    };

    const handleImageSelect = (e) => {
        const file = e.target.files[0];
        if (file) {
            if (!file.type.startsWith("image/")) {
                setError("File harus berupa gambar");
                return;
            }
            if (file.size > 5 * 1024 * 1024) {
                setError("Ukuran file maksimal 5MB");
                return;
            }
            // react-easy-crop requires a URL string, not a File object
            const reader = new FileReader();
            reader.onload = () => {
                setSelectedImage(reader.result);
                setShowCropModal(true);
            };
            reader.readAsDataURL(file);
        }
        // Reset input value so the same file can be selected again if needed
        e.target.value = null;
    };

    const handleCropComplete = async (croppedFile) => {
        try {
            setUploading(true);
            setError("");
            setSuccess("");

            const formData = new FormData();
            formData.append("avatar", croppedFile);

            const endpoint = `/${role}/profile/avatar`;
            const response = await axiosInstance.post(endpoint, formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            // Refresh profile to get the new avatar path from backend
            await fetchProfile();

            setSuccess("Foto profil berhasil diperbarui");
            toast.success("Foto profil berhasil diperbarui");

            // Update localStorage/sessionStorage with the actual avatar path from backend response
            const avatarPath =
                response.data.data?.avatar || response.data.avatar;
            if (avatarPath) {
                const userFromStorage = JSON.parse(
                    getStorageUserString() || "{}",
                );
                const updatedUser = {
                    ...userFromStorage,
                    avatar: avatarPath,
                };
                updateStorageUser(updatedUser);
                window.dispatchEvent(new Event("storage"));
            }
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal mengupload foto profil";
            setError(msg);
            toast.error(msg);
            console.error("Error uploading avatar:", err);
        } finally {
            setUploading(false);
            setShowCropModal(false);
        }
    };

    const handleDeleteAvatar = () => {
        setShowDeleteAvatarModal(true);
    };

    const confirmDeleteAvatar = async () => {
        try {
            setUploading(true);
            setError("");
            setSuccess("");

            const endpoint = `/${role}/profile/avatar`;
            await axiosInstance.delete(endpoint);

            toast.success("Foto profil berhasil dihapus");
            setShowDeleteAvatarModal(false);
            await fetchProfile();

            // Update localStorage/sessionStorage
            const userFromStorage = JSON.parse(
                getStorageUserString() || "{}",
            );
            const updatedUser = {
                ...userFromStorage,
                avatar: null,
            };
            updateStorageUser(updatedUser);
            window.dispatchEvent(new Event("storage"));
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal menghapus foto profil";
            setError(msg);
            toast.error(msg);
        } finally {
            setUploading(false);
        }
    };

    const handleUpdateSocialMedia = async (e) => {
        e.preventDefault();
        try {
            setSavingSocialMedia(true);
            setError("");
            setSuccess("");

            const endpoint = `/${role}/profile`;
            await axiosInstance.put(endpoint, socialMedia);

            setSuccess("Media sosial berhasil diperbarui");
            toast.success("Info profil berhasil disimpan");
            setEditMode(false);
            await fetchProfile();
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal memperbarui profil";
            setError(msg);
            toast.error(msg);
            console.error("Error updating social media:", err);
        } finally {
            setSavingSocialMedia(false);
        }
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();

        if (passwordData.new_password !== passwordData.confirm_password) {
            const msg = "Password baru tidak cocok";
            setError(msg);
            toast.error(msg);
            return;
        }

        if (passwordData.new_password.length < 6) {
            const msg = "Password minimal 6 karakter";
            setError(msg);
            toast.error(msg);
            return;
        }

        try {
            setPasswordChanging(true);
            setError("");
            setSuccess("");

            const endpoint = `/${role}/profile/password`;
            await axiosInstance.put(endpoint, {
                current_password: passwordData.current_password,
                new_password: passwordData.new_password,
            });

            setSuccess("Password berhasil diubah");
            toast.success("Password berhasil diubah");
            setShowPasswordForm(false);
            setPasswordData({
                current_password: "",
                new_password: "",
                confirm_password: "",
            });
            setShowCurrentPassword(false);
            setShowNewPassword(false);
            setShowConfirmPassword(false);
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal mengubah password";
            setError(msg);
            toast.error(msg);
            console.error("Error changing password:", err);
        } finally {
            setPasswordChanging(false);
        }
    };

    if (loading) {
        return (
            <div
                className="d-flex justify-content-center align-items-center"
                style={{ minHeight: "400px" }}
            >
                <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Loading...</span>
                </div>
            </div>
        );
    }

    if (!profile) {
        return <Alert variant="danger">Profil tidak ditemukan</Alert>;
    }

    return (
        <div className="profile-settings-container">
            <h2 className="mb-4">
                <FaUser className="me-2" />
                Pengaturan Profil
            </h2>

            {error && (
                <Alert
                    variant="danger"
                    dismissible
                    onClose={() => setError("")}
                >
                    {error}
                </Alert>
            )}
            {success && (
                <Alert
                    variant="success"
                    dismissible
                    onClose={() => setSuccess("")}
                >
                    {success}
                </Alert>
            )}

            <Row>
                {/* Profile Card */}
                <Col lg={4} className="mb-4">
                    <Card className="shadow-sm">
                        <Card.Body className="text-center">
                            <div className="position-relative d-inline-block mb-3">
                                <Image
                                    src={getAvatarUrl(profile)}
                                    roundedCircle
                                    style={{
                                        width: "150px",
                                        height: "150px",
                                        objectFit: "cover",
                                        border: "3px solid #dee2e6",
                                    }}
                                    onError={(e) => {
                                        e.target.onerror = null;
                                        e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                            profile.name,
                                        )}&background=random&size=150`;
                                    }}
                                />
                                <div
                                    className="position-absolute bottom-0 end-0 d-flex gap-1"
                                    style={{ transform: "translate(10%, 10%)" }}
                                >
                                    <label
                                        htmlFor="avatar-upload"
                                        className="btn btn-primary btn-sm rounded-circle d-flex align-items-center justify-content-center shadow-sm"
                                        style={{
                                            width: "35px",
                                            height: "35px",
                                            cursor: "pointer",
                                        }}
                                        title="Ubah foto profil"
                                    >
                                        <FaCamera />
                                    </label>
                                    {profile.avatar && (
                                        <button
                                            className="btn btn-danger btn-sm rounded-circle d-flex align-items-center justify-content-center shadow-sm"
                                            onClick={handleDeleteAvatar}
                                            disabled={uploading}
                                            style={{
                                                width: "35px",
                                                height: "35px",
                                            }}
                                            title="Hapus foto profil"
                                        >
                                            <FaTrash />
                                        </button>
                                    )}
                                </div>
                                <input
                                    id="avatar-upload"
                                    type="file"
                                    accept="image/*"
                                    style={{ display: "none" }}
                                    onChange={handleImageSelect}
                                    disabled={uploading}
                                />
                            </div>

                            <h4 className="mb-1 fw-bold">{profile.name}</h4>
                            <p className="text-muted mb-2">{profile.email}</p>
                            <Badge
                                bg={
                                    role === "admin"
                                        ? "danger"
                                        : role === "supervisor"
                                          ? "warning"
                                          : "primary"
                                }
                                className="mb-3"
                            >
                                {role.toUpperCase()}
                            </Badge>

                            {profile.division && (
                                <div className="mt-3">
                                    <small className="text-muted">Divisi</small>
                                    <p className="mb-0 fw-bold">
                                        {profile.division.name}
                                    </p>
                                </div>
                            )}
                        </Card.Body>
                    </Card>
                </Col>

                {/* Profile Information */}
                <Col lg={8}>
                    {/* Admin-Managed Data (Read-Only) */}
                    <Card className="shadow-sm mb-4">
                        <Card.Header className="bg-light">
                            <h5 className="mb-0">
                                <FaIdCard className="me-2" />
                                Informasi Pribadi
                            </h5>
                            <small className="text-muted">
                                Data ini dikelola oleh Admin dan tidak dapat
                                diubah
                            </small>
                        </Card.Header>
                        <Card.Body>
                            <Row>
                                <Col md={6} className="mb-3">
                                    <Form.Label className="text-muted small">
                                        <FaUser className="me-1" /> Nama Lengkap
                                    </Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={profile.name || "-"}
                                        disabled
                                        className="bg-light"
                                    />
                                </Col>
                                <Col md={6} className="mb-3">
                                    <Form.Label className="text-muted small">
                                        <FaEnvelope className="me-1" /> Email
                                    </Form.Label>
                                    <Form.Control
                                        type="email"
                                        value={profile.email || "-"}
                                        disabled
                                        className="bg-light"
                                    />
                                </Col>
                                <Col md={6} className="mb-3">
                                    <Form.Label className="text-muted small">
                                        <FaIdCard className="me-1" /> NIP
                                    </Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={profile.nip || "-"}
                                        disabled
                                        className="bg-light"
                                    />
                                </Col>
                                <Col md={6} className="mb-3">
                                    <Form.Label className="text-muted small">
                                        <i className="bi bi-briefcase me-1"></i>{" "}
                                        Posisi / Jabatan
                                    </Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={profile.position || "-"}
                                        disabled
                                        className="bg-light"
                                    />
                                </Col>
                                <Col md={6} className="mb-3">
                                    <Form.Label className="text-muted small">
                                        <FaPhone className="me-1" /> Telepon
                                    </Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={profile.phone || "-"}
                                        disabled
                                        className="bg-light"
                                    />
                                </Col>
                                <Col md={6} className="mb-3">
                                    <Form.Label className="text-muted small">
                                        Periode
                                    </Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={profile.periode || "-"}
                                        disabled
                                        className="bg-light"
                                    />
                                </Col>
                                <Col md={6} className="mb-3">
                                    <Form.Label className="text-muted small">
                                        Sumber Magang
                                    </Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={profile.sumber_magang || "-"}
                                        disabled
                                        className="bg-light"
                                    />
                                </Col>
                                <Col md={12} className="mb-3">
                                    <Form.Label className="text-muted small">
                                        <FaMapMarkerAlt className="me-1" />{" "}
                                        Alamat
                                    </Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={2}
                                        value={profile.address || "-"}
                                        disabled
                                        className="bg-light"
                                        style={{ resize: "none" }}
                                    />
                                </Col>
                            </Row>
                        </Card.Body>
                    </Card>

                    {/* Editable: Bio & Social Media */}
                    <Card className="shadow-sm mb-4">
                        <Card.Header className="bg-primary text-white d-flex justify-content-between align-items-center">
                            <h5 className="mb-0">Media Sosial & Bio</h5>
                            {!editMode && (
                                <Button
                                    size="sm"
                                    variant="light"
                                    onClick={() => setEditMode(true)}
                                >
                                    Edit
                                </Button>
                            )}
                        </Card.Header>
                        <Card.Body>
                            <Form onSubmit={handleUpdateSocialMedia}>
                                <Form.Group className="mb-3">
                                    <Form.Label>Bio / Tentang Saya</Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={3}
                                        placeholder="Ceritakan tentang diri Anda..."
                                        value={socialMedia.bio}
                                        onChange={(e) =>
                                            setSocialMedia({
                                                ...socialMedia,
                                                bio: e.target.value,
                                            })
                                        }
                                        disabled={!editMode}
                                    />
                                </Form.Group>

                                <Row>
                                    <Col md={6} className="mb-3">
                                        <Form.Label className="fw-semibold">
                                            <FaLinkedin className="me-2 text-primary" />
                                            LinkedIn
                                        </Form.Label>
                                        <InputGroup>
                                            <InputGroup.Text className="bg-light text-muted">
                                                linkedin.com/in/
                                            </InputGroup.Text>
                                            <Form.Control
                                                type="text"
                                                placeholder="username"
                                                value={
                                                    socialMedia.linkedin
                                                        ? socialMedia.linkedin.replace(
                                                              /^https?:\/\/(www\.)?linkedin\.com\/in\//i,
                                                              "",
                                                          )
                                                        : ""
                                                }
                                                onChange={(e) =>
                                                    handleSocialChange(
                                                        "linkedin",
                                                        e.target.value,
                                                    )
                                                }
                                                disabled={!editMode}
                                            />
                                        </InputGroup>
                                    </Col>
                                    <Col md={6} className="mb-3">
                                        <Form.Label className="fw-semibold">
                                            <FaGithub className="me-2" />
                                            GitHub
                                        </Form.Label>
                                        <InputGroup>
                                            <InputGroup.Text className="bg-light text-muted">
                                                github.com/
                                            </InputGroup.Text>
                                            <Form.Control
                                                type="text"
                                                placeholder="username"
                                                value={
                                                    socialMedia.github
                                                        ? socialMedia.github.replace(
                                                              /^https?:\/\/(www\.)?github\.com\//i,
                                                              "",
                                                          )
                                                        : ""
                                                }
                                                onChange={(e) =>
                                                    handleSocialChange(
                                                        "github",
                                                        e.target.value,
                                                    )
                                                }
                                                disabled={!editMode}
                                            />
                                        </InputGroup>
                                    </Col>
                                    <Col md={6} className="mb-3">
                                        <Form.Label className="fw-semibold">
                                            <FaInstagram className="me-2 text-danger" />
                                            Instagram
                                        </Form.Label>
                                        <InputGroup>
                                            <InputGroup.Text className="bg-light text-muted">
                                                @
                                            </InputGroup.Text>
                                            <Form.Control
                                                type="text"
                                                placeholder="username"
                                                value={
                                                    socialMedia.instagram
                                                        ? socialMedia.instagram.replace(
                                                              /^@/,
                                                              "",
                                                          )
                                                        : ""
                                                }
                                                onChange={(e) =>
                                                    handleSocialChange(
                                                        "instagram",
                                                        e.target.value,
                                                    )
                                                }
                                                disabled={!editMode}
                                            />
                                        </InputGroup>
                                    </Col>
                                    <Col md={6} className="mb-3">
                                        <Form.Label className="fw-semibold">
                                            <FaTelegram className="me-2 text-info" />
                                            Telegram
                                        </Form.Label>
                                        <InputGroup>
                                            <InputGroup.Text className="bg-light text-muted">
                                                @
                                            </InputGroup.Text>
                                            <Form.Control
                                                type="text"
                                                placeholder="username"
                                                value={
                                                    socialMedia.telegram
                                                        ? socialMedia.telegram.replace(
                                                              /^@/,
                                                              "",
                                                          )
                                                        : ""
                                                }
                                                onChange={(e) =>
                                                    handleSocialChange(
                                                        "telegram",
                                                        e.target.value,
                                                    )
                                                }
                                                disabled={!editMode}
                                            />
                                        </InputGroup>
                                    </Col>
                                    <Col md={6} className="mb-3">
                                        <Form.Label className="fw-semibold">
                                            <FaTwitter className="me-2 text-info" />
                                            Twitter / X
                                        </Form.Label>
                                        <InputGroup>
                                            <InputGroup.Text className="bg-light text-muted">
                                                @
                                            </InputGroup.Text>
                                            <Form.Control
                                                type="text"
                                                placeholder="username"
                                                value={
                                                    socialMedia.twitter
                                                        ? socialMedia.twitter.replace(
                                                              /^@/,
                                                              "",
                                                          )
                                                        : ""
                                                }
                                                onChange={(e) =>
                                                    handleSocialChange(
                                                        "twitter",
                                                        e.target.value,
                                                    )
                                                }
                                                disabled={!editMode}
                                            />
                                        </InputGroup>
                                    </Col>
                                    <Col md={6} className="mb-3">
                                        <Form.Label className="fw-semibold">
                                            <FaFacebook className="me-2 text-primary" />
                                            Facebook
                                        </Form.Label>
                                        <InputGroup>
                                            <InputGroup.Text className="bg-light text-muted">
                                                facebook.com/
                                            </InputGroup.Text>
                                            <Form.Control
                                                type="text"
                                                placeholder="username"
                                                value={
                                                    socialMedia.facebook
                                                        ? socialMedia.facebook.replace(
                                                              /^https?:\/\/(www\.)?facebook\.com\//i,
                                                              "",
                                                          )
                                                        : ""
                                                }
                                                onChange={(e) =>
                                                    handleSocialChange(
                                                        "facebook",
                                                        e.target.value,
                                                    )
                                                }
                                                disabled={!editMode}
                                            />
                                        </InputGroup>
                                    </Col>
                                </Row>

                                {editMode && (
                                    <div className="d-flex gap-2">
                                        <Button
                                            type="submit"
                                            variant="primary"
                                            disabled={savingSocialMedia}
                                        >
                                            {savingSocialMedia ? (
                                                <>
                                                    <span
                                                        className="spinner-border spinner-border-sm me-2"
                                                        role="status"
                                                        aria-hidden="true"
                                                    ></span>
                                                    Menyimpan...
                                                </>
                                            ) : (
                                                "Simpan Perubahan"
                                            )}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            onClick={() => {
                                                setEditMode(false);
                                                setSocialMedia({
                                                    bio: profile.bio || "",
                                                    linkedin:
                                                        profile.linkedin || "",
                                                    instagram:
                                                        profile.instagram || "",
                                                    telegram:
                                                        profile.telegram || "",
                                                    github:
                                                        profile.github || "",
                                                    twitter:
                                                        profile.twitter || "",
                                                    facebook:
                                                        profile.facebook || "",
                                                });
                                            }}
                                        >
                                            Batal
                                        </Button>
                                    </div>
                                )}
                            </Form>
                        </Card.Body>
                    </Card>

                    {/* Password Change */}
                    <Card className="shadow-sm">
                        <Card.Header className="bg-warning text-dark d-flex justify-content-between align-items-center">
                            <h5 className="mb-0">
                                <FaLock className="me-2" />
                                Keamanan Akun
                            </h5>
                            {!showPasswordForm && (
                                <Button
                                    size="sm"
                                    variant="dark"
                                    onClick={() => setShowPasswordForm(true)}
                                >
                                    Ubah Password
                                </Button>
                            )}
                        </Card.Header>
                        {showPasswordForm && (
                            <Card.Body>
                                {(error || success) && (
                                    <div className="mb-3">
                                        {error && (
                                            <Alert
                                                variant="danger"
                                                onClose={() => setError("")}
                                                dismissible
                                            >
                                                {error}
                                            </Alert>
                                        )}
                                        {success && (
                                            <Alert
                                                variant="success"
                                                onClose={() => setSuccess("")}
                                                dismissible
                                            >
                                                {success}
                                            </Alert>
                                        )}
                                    </div>
                                )}
                                <Form onSubmit={handleChangePassword}>
                                    <Form.Group className="mb-3">
                                        <Form.Label>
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
                                                value={
                                                    passwordData.current_password
                                                }
                                                onChange={(e) =>
                                                    setPasswordData({
                                                        ...passwordData,
                                                        current_password:
                                                            e.target.value,
                                                    })
                                                }
                                                required
                                            />
                                            <Button
                                                variant="outline-secondary"
                                                onClick={() =>
                                                    setShowCurrentPassword(
                                                        !showCurrentPassword,
                                                    )
                                                }
                                            >
                                                {showCurrentPassword ? (
                                                    <FaEyeSlash />
                                                ) : (
                                                    <FaEye />
                                                )}
                                            </Button>
                                        </InputGroup>
                                    </Form.Group>
                                    <Form.Group className="mb-3">
                                        <Form.Label>Password Baru</Form.Label>
                                        <InputGroup>
                                            <Form.Control
                                                type={
                                                    showNewPassword
                                                        ? "text"
                                                        : "password"
                                                }
                                                placeholder="Minimal 6 karakter"
                                                value={
                                                    passwordData.new_password
                                                }
                                                onChange={(e) =>
                                                    setPasswordData({
                                                        ...passwordData,
                                                        new_password:
                                                            e.target.value,
                                                    })
                                                }
                                                required
                                            />
                                            <Button
                                                variant="outline-secondary"
                                                onClick={() =>
                                                    setShowNewPassword(
                                                        !showNewPassword,
                                                    )
                                                }
                                            >
                                                {showNewPassword ? (
                                                    <FaEyeSlash />
                                                ) : (
                                                    <FaEye />
                                                )}
                                            </Button>
                                        </InputGroup>
                                        <Form.Text className="text-muted">
                                            Gunakan minimal 6 karakter dengan
                                            kombinasi huruf dan angka.
                                        </Form.Text>
                                    </Form.Group>
                                    <Form.Group className="mb-3">
                                        <Form.Label>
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
                                                value={
                                                    passwordData.confirm_password
                                                }
                                                onChange={(e) =>
                                                    setPasswordData({
                                                        ...passwordData,
                                                        confirm_password:
                                                            e.target.value,
                                                    })
                                                }
                                                required
                                            />
                                            <Button
                                                variant="outline-secondary"
                                                onClick={() =>
                                                    setShowConfirmPassword(
                                                        !showConfirmPassword,
                                                    )
                                                }
                                            >
                                                {showConfirmPassword ? (
                                                    <FaEyeSlash />
                                                ) : (
                                                    <FaEye />
                                                )}
                                            </Button>
                                        </InputGroup>
                                    </Form.Group>
                                    <div className="d-flex gap-2">
                                        <Button
                                            type="submit"
                                            variant="warning"
                                            className="fw-bold"
                                            disabled={passwordChanging}
                                        >
                                            {passwordChanging ? (
                                                <>
                                                    <span
                                                        className="spinner-border spinner-border-sm me-2"
                                                        role="status"
                                                        aria-hidden="true"
                                                    ></span>
                                                    Menyimpan...
                                                </>
                                            ) : (
                                                "Simpan Password Baru"
                                            )}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            onClick={() => {
                                                setShowPasswordForm(false);
                                                setPasswordData({
                                                    current_password: "",
                                                    new_password: "",
                                                    confirm_password: "",
                                                });
                                                setShowCurrentPassword(false);
                                                setShowNewPassword(false);
                                                setShowConfirmPassword(false);
                                            }}
                                            disabled={passwordChanging}
                                        >
                                            Batal
                                        </Button>
                                    </div>
                                </Form>
                            </Card.Body>
                        )}
                    </Card>
                </Col>
            </Row>

            {/* Image Crop Modal */}
            <ImageCropModal
                show={showCropModal}
                imageSrc={selectedImage}
                onHide={() => setShowCropModal(false)}
                onCropComplete={handleCropComplete}
            />

            {/* Delete Avatar Confirm Modal */}
            <ConfirmModal
                show={showDeleteAvatarModal}
                onClose={() => setShowDeleteAvatarModal(false)}
                onConfirm={confirmDeleteAvatar}
                title="Hapus Foto Profil"
                message="Apakah Anda yakin ingin menghapus foto profil saat ini? Avatar akan kembali ke inisial default."
                confirmText="Hapus Foto"
                confirmIcon="bi-trash"
                variant="danger"
                loading={uploading}
                loadingText="Menghapus..."
            />
        </div>
    );
};

export default ProfileSettings;
