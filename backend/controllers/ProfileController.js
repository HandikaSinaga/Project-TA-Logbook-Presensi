import models from "../models/index.js";
import bcrypt from "bcryptjs";
import {
    getUploadPath,
    getPublicPath,
    generateFilename,
} from "../utils/uploadHelper.js";
import fs from "fs";
import path from "path";

const { User } = models;

let sharp;
try {
    const sharpModule = await import("sharp");
    sharp = sharpModule.default;
    // Prevent libvips from caching open file handles on Windows (avoids EBUSY on unlink)
    sharp.cache(false);
} catch {
    sharp = null;
}

const MAX_BIO_LENGTH = 500;
const MAX_SOCIAL_URL_LENGTH = 255;
const MAX_HANDLE_LENGTH = 100;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 72;

const PROFILE_INCLUDE = [
    {
        association: "division",
        attributes: ["id", "name", "is_active", "supervisor_id", "periode"],
        include: [
            {
                association: "supervisor",
                attributes: ["id", "name", "email"],
            },
        ],
    },
    {
        association: "supervisedDivisions",
        attributes: ["id", "name", "is_active", "periode"],
    },
    {
        association: "supervisorUser",
        attributes: ["id", "name", "email"],
    },
];

const UPLOADS_ROOT = path.resolve(process.cwd(), "public", "uploads");

/**
 * Safely delete a previously uploaded local avatar file inside public/uploads.
 * Prevents path traversal outside public/uploads and retries briefly on Windows EBUSY locks.
 */
async function safeUnlinkAvatar(avatarUrl) {
    if (!avatarUrl || typeof avatarUrl !== "string") return;
    if (!avatarUrl.startsWith("/uploads/")) return;

    const relativePath = avatarUrl.replace(/^\/+/, "");
    const resolved = path.resolve(process.cwd(), "public", relativePath);
    if (
        resolved === UPLOADS_ROOT ||
        !resolved.startsWith(UPLOADS_ROOT + path.sep) ||
        !fs.existsSync(resolved)
    ) {
        return;
    }

    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            await fs.promises.unlink(resolved);
            return;
        } catch (err) {
            if (err.code === "ENOENT") return;
            if ((err.code === "EBUSY" || err.code === "EPERM") && attempt < 2) {
                await new Promise((r) => setTimeout(r, 120 * (attempt + 1)));
                continue;
            }
            console.error("[Profile] Failed to delete old avatar:", err.message);
            return;
        }
    }
}

/**
 * Normalize and validate social media handle or URL.
 * Rejects dangerous protocols (javascript:, data:, vbscript:) and invalid characters.
 */
function normalizeSocialField(platform, rawValue) {
    if (rawValue === undefined) return { skip: true };
    if (rawValue === null) return { value: null };

    const text = String(rawValue).trim();
    if (!text) return { value: null };

    if (/^(javascript|data|vbscript):/i.test(text) || /[<>]/.test(text)) {
        return {
            error: `Format ${platform} tidak valid atau mengandung karakter terlarang.`,
        };
    }

    // Strip query strings and fragments if user pasted a full URL
    const stripQueryHash = (val) => val.split(/[?#]/)[0].replace(/\/+$/, "");

    let handle = "";
    switch (platform) {
        case "linkedin": {
            handle = stripQueryHash(
                text.replace(/^(https?:\/\/)?(www\.)?linkedin\.com\/in\//i, ""),
            ).replace(/^\/+/, "");
            if (!handle) return { value: null };
            if (!/^[a-zA-Z0-9._%-]+$/.test(handle)) {
                return {
                    error: "Username LinkedIn hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.",
                };
            }
            const fullUrl = `https://linkedin.com/in/${handle}`;
            if (fullUrl.length > MAX_SOCIAL_URL_LENGTH) {
                return { error: "URL LinkedIn terlalu panjang (maks. 255 karakter)." };
            }
            return { value: fullUrl };
        }
        case "github": {
            handle = stripQueryHash(
                text.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, ""),
            ).replace(/^[@/]+/, "");
            if (!handle) return { value: null };
            if (!/^[a-zA-Z0-9-]+$/.test(handle)) {
                return {
                    error: "Username GitHub hanya boleh berisi huruf, angka, atau tanda hubung.",
                };
            }
            const fullUrl = `https://github.com/${handle}`;
            if (fullUrl.length > MAX_SOCIAL_URL_LENGTH) {
                return { error: "URL GitHub terlalu panjang (maks. 255 karakter)." };
            }
            return { value: fullUrl };
        }
        case "facebook": {
            handle = stripQueryHash(
                text.replace(/^(https?:\/\/)?(www\.|m\.)?facebook\.com\//i, ""),
            ).replace(/^[@/]+/, "");
            if (!handle) return { value: null };
            if (!/^[a-zA-Z0-9._-]+$/.test(handle)) {
                return {
                    error: "Username Facebook hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.",
                };
            }
            const fullUrl = `https://facebook.com/${handle}`;
            if (fullUrl.length > MAX_SOCIAL_URL_LENGTH) {
                return { error: "URL Facebook terlalu panjang (maks. 255 karakter)." };
            }
            return { value: fullUrl };
        }
        case "instagram": {
            handle = stripQueryHash(
                text.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, ""),
            ).replace(/^[@/]+/, "");
            if (!handle) return { value: null };
            if (!/^[a-zA-Z0-9._]+$/.test(handle) || handle.length > MAX_HANDLE_LENGTH) {
                return {
                    error: "Username Instagram hanya boleh berisi huruf, angka, titik, dan garis bawah.",
                };
            }
            return { value: handle };
        }
        case "telegram": {
            handle = stripQueryHash(
                text.replace(/^(https?:\/\/)?(www\.)?(t\.me|telegram\.me)\//i, ""),
            ).replace(/^[@/]+/, "");
            if (!handle) return { value: null };
            if (!/^[a-zA-Z0-9_]+$/.test(handle) || handle.length > MAX_HANDLE_LENGTH) {
                return {
                    error: "Username Telegram hanya boleh berisi huruf, angka, dan garis bawah.",
                };
            }
            return { value: handle };
        }
        case "twitter": {
            handle = stripQueryHash(
                text.replace(/^(https?:\/\/)?(www\.)?(twitter|x)\.com\//i, ""),
            ).replace(/^[@/]+/, "");
            if (!handle) return { value: null };
            if (!/^[a-zA-Z0-9_]+$/.test(handle) || handle.length > MAX_HANDLE_LENGTH) {
                return {
                    error: "Username Twitter / X hanya boleh berisi huruf, angka, dan garis bawah.",
                };
            }
            return { value: handle };
        }
        default:
            return { value: text.slice(0, MAX_SOCIAL_URL_LENGTH) };
    }
}

function buildRolePermissions(role) {
    return {
        role,
        can_edit_identity: false,
        can_manage_users: role === "admin",
        editable_fields: [
            "avatar",
            "bio",
            "linkedin",
            "instagram",
            "telegram",
            "github",
            "twitter",
            "facebook",
            "password",
        ],
    };
}

async function serializeProfile(userInstance) {
    const plain = userInstance.toJSON();
    delete plain.password;
    delete plain.remember_token;

    // Resolve designated supervisor reliably: division.supervisor -> user.supervisorUser -> active division supervisor fallback
    let resolvedSupervisor =
        plain.division?.supervisor || plain.supervisorUser || null;

    if (!resolvedSupervisor && plain.role === "user" && plain.division_id) {
        const fallbackSup = await User.findOne({
            where: {
                division_id: plain.division_id,
                role: "supervisor",
                is_active: true,
            },
            attributes: ["id", "name", "email"],
            raw: true,
        });
        if (fallbackSup) {
            resolvedSupervisor = fallbackSup;
            if (plain.division && !plain.division.supervisor) {
                plain.division.supervisor = fallbackSup;
            }
        }
    }

    // Ensure supervisor's supervisedDivisions always includes their assigned division if missing
    if (plain.role === "supervisor") {
        const currentSupervised = Array.isArray(plain.supervisedDivisions)
            ? [...plain.supervisedDivisions]
            : [];
        if (
            plain.division &&
            !currentSupervised.some((d) => Number(d.id) === Number(plain.division.id))
        ) {
            currentSupervised.push({
                id: plain.division.id,
                name: plain.division.name,
                is_active: plain.division.is_active,
                periode: plain.division.periode || null,
            });
        }
        plain.supervisedDivisions = currentSupervised;
    }

    plain.supervisor = resolvedSupervisor;
    plain.role_permissions = buildRolePermissions(plain.role);
    return plain;
}

class ProfileController {
    // Get authenticated user's profile
    async getProfile(req, res) {
        try {
            const userId = req.user.id;

            const user = await User.findByPk(userId, {
                include: PROFILE_INCLUDE,
                attributes: {
                    exclude: ["password", "remember_token"],
                },
            });

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Pengguna tidak ditemukan.",
                });
            }

            return res.json({
                success: true,
                data: await serializeProfile(user),
            });
        } catch (error) {
            console.error("Get profile error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memuat data profil.",
            });
        }
    }

    // Update profile (strictly editable self-service fields only: bio & social media)
    async updateProfile(req, res) {
        try {
            const userId = req.user.id;
            const {
                bio,
                linkedin,
                instagram,
                telegram,
                github,
                twitter,
                facebook,
            } = req.body || {};

            const user = await User.findByPk(userId, {
                include: PROFILE_INCLUDE,
                attributes: {
                    exclude: ["password", "remember_token"],
                },
            });

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Pengguna tidak ditemukan.",
                });
            }

            const updateData = {};

            // Validate bio
            if (bio !== undefined) {
                const cleanedBio = bio === null ? "" : String(bio).trim();
                if (cleanedBio.length > MAX_BIO_LENGTH) {
                    return res.status(400).json({
                        success: false,
                        message: `Bio maksimal ${MAX_BIO_LENGTH} karakter.`,
                    });
                }
                updateData.bio = cleanedBio || null;
            }

            // Validate & normalize social media fields
            const socialInputs = {
                linkedin,
                instagram,
                telegram,
                github,
                twitter,
                facebook,
            };

            for (const [platform, val] of Object.entries(socialInputs)) {
                const parsed = normalizeSocialField(platform, val);
                if (parsed.error) {
                    return res.status(400).json({
                        success: false,
                        message: parsed.error,
                    });
                }
                if (!parsed.skip) {
                    updateData[platform] = parsed.value;
                }
            }

            // Admin-managed identity fields (name, email, role, nip, phone, address, division_id, etc.)
            // are intentionally ignored here to preserve role boundaries across all roles.
            await user.update(updateData);
            await user.reload({
                include: PROFILE_INCLUDE,
                attributes: {
                    exclude: ["password", "remember_token"],
                },
            });

            return res.json({
                success: true,
                message: "Profil berhasil diperbarui.",
                data: await serializeProfile(user),
            });
        } catch (error) {
            console.error("Update profile error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal memperbarui profil.",
            });
        }
    }

    // Change password
    async changePassword(req, res) {
        try {
            const userId = req.user.id;
            const { current_password, new_password, confirm_password } =
                req.body || {};

            if (
                typeof current_password !== "string" ||
                typeof new_password !== "string" ||
                !current_password.trim() ||
                !new_password.trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Password saat ini dan password baru wajib diisi.",
                });
            }

            if (new_password.length < MIN_PASSWORD_LENGTH) {
                return res.status(400).json({
                    success: false,
                    message: `Password baru minimal ${MIN_PASSWORD_LENGTH} karakter.`,
                });
            }

            if (new_password.length > MAX_PASSWORD_LENGTH) {
                return res.status(400).json({
                    success: false,
                    message: `Password baru maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
                });
            }

            if (
                confirm_password !== undefined &&
                new_password !== confirm_password
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Konfirmasi password baru tidak cocok.",
                });
            }

            if (current_password === new_password) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Password baru tidak boleh sama dengan password saat ini.",
                });
            }

            const user = await User.findByPk(userId, {
                attributes: ["id", "password"],
            });

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Pengguna tidak ditemukan.",
                });
            }

            const isPasswordValid = await bcrypt.compare(
                current_password,
                user.password,
            );
            if (!isPasswordValid) {
                return res.status(400).json({
                    success: false,
                    message: "Password saat ini tidak sesuai.",
                });
            }

            const hashedPassword = await bcrypt.hash(new_password, 10);
            await user.update({ password: hashedPassword });

            return res.json({
                success: true,
                message: "Password berhasil diperbarui.",
            });
        } catch (error) {
            console.error("Change password error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal mengubah password.",
            });
        }
    }

    // Upload or replace avatar (optimizes via Sharp, strips EXIF, cleans up old file safely)
    async uploadAvatar(req, res) {
        let writtenFullPath = null;
        try {
            const userId = req.user.id;
            const user = await User.findByPk(userId);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Pengguna tidak ditemukan.",
                });
            }

            if (req.file) {
                const uploadDir = getUploadPath("avatar", user);
                const baseFilename = generateFilename(req.file, user);
                let finalFilename = baseFilename;
                let fullPath = path.join(uploadDir, finalFilename);

                if (req.file.buffer) {
                    if (sharp) {
                        try {
                            finalFilename = baseFilename.replace(
                                /\.[^/.]+$/,
                                ".webp",
                            );
                            fullPath = path.join(uploadDir, finalFilename);

                            // Auto-orient from EXIF, strip EXIF metadata, resize cleanly to max 600x600
                            await sharp(req.file.buffer)
                                .rotate()
                                .resize(600, 600, {
                                    fit: sharp.fit.inside,
                                    withoutEnlargement: true,
                                })
                                .webp({ quality: 88 })
                                .toFile(fullPath);
                        } catch (sharpErr) {
                            console.error(
                                "[Profile] Invalid image buffer:",
                                sharpErr.message,
                            );
                            return res.status(400).json({
                                success: false,
                                message:
                                    "File gambar rusak atau bukan format gambar yang valid.",
                            });
                        }
                    } else {
                        fs.writeFileSync(fullPath, req.file.buffer);
                    }
                    writtenFullPath = fullPath;
                } else if (req.file.path) {
                    fullPath = req.file.path;
                } else {
                    return res.status(400).json({
                        success: false,
                        message: "File foto profil tidak ditemukan.",
                    });
                }

                const oldAvatar = user.avatar;
                const avatarPath = getPublicPath(fullPath);

                await user.update({ avatar: avatarPath });

                // Delete old local avatar only AFTER DB update succeeds
                if (oldAvatar && oldAvatar !== avatarPath) {
                    await safeUnlinkAvatar(oldAvatar);
                }

                return res.json({
                    success: true,
                    message: "Foto profil berhasil diperbarui.",
                    data: {
                        avatar: user.avatar,
                    },
                });
            }

            // Optional controlled fallback for clearing or setting validated HTTPS avatar URL
            const { avatar_url } = req.body || {};
            if (avatar_url !== undefined) {
                const cleaned = String(avatar_url || "").trim();
                if (!cleaned) {
                    const oldAvatar = user.avatar;
                    await user.update({ avatar: null });
                    await safeUnlinkAvatar(oldAvatar);
                    return res.json({
                        success: true,
                        message: "Foto profil berhasil dihapus.",
                        data: { avatar: null },
                    });
                }

                if (!/^https:\/\/[^\s<>"]+$/i.test(cleaned) || cleaned.length > 255) {
                    return res.status(400).json({
                        success: false,
                        message: "URL foto profil harus berupa tautan HTTPS yang valid.",
                    });
                }

                const oldAvatar = user.avatar;
                await user.update({ avatar: cleaned });
                if (oldAvatar && oldAvatar !== cleaned) {
                    await safeUnlinkAvatar(oldAvatar);
                }

                return res.json({
                    success: true,
                    message: "Foto profil berhasil diperbarui.",
                    data: { avatar: user.avatar },
                });
            }

            return res.status(400).json({
                success: false,
                message: "Silakan pilih file foto profil terlebih dahulu.",
            });
        } catch (error) {
            // Roll back newly written file if DB save failed
            if (writtenFullPath && fs.existsSync(writtenFullPath)) {
                try {
                    fs.unlinkSync(writtenFullPath);
                } catch {
                    // ignore cleanup failure
                }
            }
            console.error("Upload avatar error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal mengunggah foto profil.",
            });
        }
    }

    // Remove avatar explicitly
    async removeAvatar(req, res) {
        try {
            const userId = req.user.id;
            const user = await User.findByPk(userId);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Pengguna tidak ditemukan.",
                });
            }

            const oldAvatar = user.avatar;
            await user.update({ avatar: null });
            await safeUnlinkAvatar(oldAvatar);

            return res.json({
                success: true,
                message: "Foto profil berhasil dihapus.",
                data: {
                    avatar: null,
                },
            });
        } catch (error) {
            console.error("Remove avatar error:", error);
            return res.status(500).json({
                success: false,
                message: "Gagal menghapus foto profil.",
            });
        }
    }
}

export default new ProfileController();
