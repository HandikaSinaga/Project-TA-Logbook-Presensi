import models from "../models/index.js";
import db from "../database/db.js";
import { Op } from "sequelize";
import bcrypt from "bcryptjs";
import fs from "fs";
import path from "path";
import ImportExportUserService from "../services/ImportExportUserService.js";

const { User, Division, Notification } = models;

const VALID_ROLES = ["user", "supervisor", "admin"];
const VALID_SUMBER_MAGANG = ["pemerintah", "swasta", "internal", "kampus", "umum"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UPLOADS_ROOT = path.resolve(process.cwd(), "public", "uploads");

const cleanOptionalText = (val, maxLen = 255) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = String(val).trim();
    if (!trimmed) return null;
    return trimmed.slice(0, maxLen);
};

const safeUnlinkUserAvatar = (avatarUrl) => {
    if (!avatarUrl || typeof avatarUrl !== "string" || !avatarUrl.startsWith("/uploads/")) return;
    try {
        const resolved = path.resolve(process.cwd(), "public", avatarUrl.replace(/^\/+/, ""));
        if (resolved !== UPLOADS_ROOT && resolved.startsWith(UPLOADS_ROOT + path.sep) && fs.existsSync(resolved)) {
            fs.unlinkSync(resolved);
        }
    } catch (err) {
        console.error("[UserController] Failed to unlink avatar:", err.message);
    }
};

class UserController {
    // Get all users (Admin)
    async getAll(req, res) {
        try {
            const {
                role,
                division_id,
                is_active,
                periode,
                is_active_periode,
                sumber_magang,
                search,
            } = req.query;

            const whereClause = {};

            if (role) {
                whereClause.role = role;
            }

            if (division_id) {
                whereClause.division_id = division_id;
            }

            if (is_active !== undefined && is_active !== "") {
                whereClause.is_active = is_active === "true" || is_active === "1";
            }

            if (periode !== undefined && periode !== "") {
                whereClause.periode = periode;
            }

            if (is_active_periode !== undefined && is_active_periode !== "") {
                whereClause.is_active_periode = is_active_periode === "true" || is_active_periode === "1";
            }

            if (sumber_magang) {
                whereClause.sumber_magang = sumber_magang;
            }

            if (search && search.trim() !== "") {
                const term = `%${search.trim()}%`;
                whereClause[Op.or] = [
                    { name: { [Op.like]: term } },
                    { email: { [Op.like]: term } },
                    { nip: { [Op.like]: term } },
                    { position: { [Op.like]: term } },
                ];
            }

            const users = await User.findAll({
                where: whereClause,
                include: [
                    {
                        association: "division",
                        attributes: ["id", "name", "supervisor_id"],
                    },
                ],
                attributes: { exclude: ["password"] },
                order: [["created_at", "DESC"]],
            });

            res.json({
                success: true,
                data: users,
            });
        } catch (error) {
            console.error("Get all users error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get users",
            });
        }
    }

    // Create user (Admin)
    async create(req, res) {
        try {
            const {
                name,
                email,
                password,
                role,
                nip,
                phone,
                address,
                supervisor_id,
                division_id,
                periode,
                sumber_magang,
                is_active,
                position,
                bio,
                linkedin,
                instagram,
                telegram,
                github,
                twitter,
                facebook,
            } = req.body || {};

            const cleanName = String(name || "").trim();
            const cleanEmail = String(email || "").trim().toLowerCase();
            const cleanRole = VALID_ROLES.includes(role) ? role : "user";

            const cleanNip = cleanOptionalText(nip, 50);
            const cleanPhone = cleanOptionalText(phone, 20);
            const cleanPosition = cleanOptionalText(position, 100);

            if (!cleanName || !cleanEmail || !password) {
                return res.status(400).json({
                    success: false,
                    message: "Nama lengkap, email, dan password wajib diisi.",
                });
            }

            if (!cleanNip) {
                return res.status(400).json({
                    success: false,
                    message: "NIP / Nomor Induk wajib diisi.",
                });
            }

            if (!cleanPosition) {
                return res.status(400).json({
                    success: false,
                    message: "Posisi / Jabatan wajib diisi.",
                });
            }

            if (!cleanPhone) {
                return res.status(400).json({
                    success: false,
                    message: "Nomor Telepon wajib diisi.",
                });
            }

            if (!EMAIL_RE.test(cleanEmail)) {
                return res.status(400).json({
                    success: false,
                    message: "Format alamat email tidak valid.",
                });
            }

            if (typeof password !== "string" || !password.trim() || password.length < 6) {
                return res.status(400).json({
                    success: false,
                    message: "Password minimal 6 karakter dan tidak boleh hanya spasi.",
                });
            }

            if (password.length > 72) {
                return res.status(400).json({
                    success: false,
                    message: "Password maksimal 72 karakter.",
                });
            }

            // Check duplicate email (case-insensitive)
            const existingUser = await User.findOne({ where: { email: cleanEmail } });
            if (existingUser) {
                return res.status(400).json({
                    success: false,
                    message: "Email sudah terdaftar. Gunakan alamat email lain.",
                });
            }

            // Normalize role-specific relations & intern metadata
            let finalDivisionId =
                cleanRole === "admin" || !division_id ? null : parseInt(division_id, 10) || null;
            let finalSupervisorId = null;
            let finalPeriode =
                cleanRole === "user" ? cleanOptionalText(periode, 50) ?? null : null;
            let finalSumberMagang =
                cleanRole === "user" && VALID_SUMBER_MAGANG.includes(sumber_magang)
                    ? sumber_magang
                    : null;

            if (cleanRole === "user") {
                if (!finalPeriode || !finalSumberMagang) {
                    return res.status(400).json({
                        success: false,
                        message: "Periode dan Sumber Magang wajib diisi untuk role Karyawan.",
                    });
                }
            }

            let targetDivision = null;
            if (finalDivisionId) {
                targetDivision = await Division.findByPk(finalDivisionId);
                if (!targetDivision) {
                    return res.status(400).json({
                        success: false,
                        message: "Divisi yang dipilih tidak ditemukan.",
                    });
                }

                if (cleanRole === "supervisor" && targetDivision.supervisor_id) {
                    return res.status(400).json({
                        success: false,
                        message: `Divisi "${targetDivision.name}" sudah memiliki supervisor. Pilih divisi lain atau lepas supervisor sebelumnya terlebih dahulu.`,
                    });
                }

                if (cleanRole === "user") {
                    finalSupervisorId =
                        targetDivision.supervisor_id ||
                        (supervisor_id ? parseInt(supervisor_id, 10) || null : null);
                }
            }

            const hashedPassword = await bcrypt.hash(password, 10);
            const now = new Date();

            const user = await User.create({
                name: cleanName,
                email: cleanEmail,
                password: hashedPassword,
                role: cleanRole,
                nip: cleanNip,
                phone: cleanPhone,
                address: cleanOptionalText(address, 500) ?? null,
                supervisor_id: finalSupervisorId,
                division_id: finalDivisionId,
                division_assigned_at: finalDivisionId ? now : null,
                supervisor_division_assigned_at:
                    cleanRole === "supervisor" && finalDivisionId ? now : null,
                periode: finalPeriode,
                is_active_periode: true,
                sumber_magang: finalSumberMagang,
                is_active: is_active !== undefined ? Boolean(is_active) : true,
                position: cleanPosition,
                bio: cleanOptionalText(bio, 500) ?? null,
                linkedin: cleanOptionalText(linkedin, 255) ?? null,
                instagram: cleanOptionalText(instagram, 255) ?? null,
                telegram: cleanOptionalText(telegram, 255) ?? null,
                github: cleanOptionalText(github, 255) ?? null,
                twitter: cleanOptionalText(twitter, 255) ?? null,
                facebook: cleanOptionalText(facebook, 255) ?? null,
            });

            // Sync Division.supervisor_id & division members if new user is a Supervisor assigned to a division
            if (cleanRole === "supervisor" && finalDivisionId) {
                await Division.update(
                    { supervisor_id: user.id },
                    { where: { id: finalDivisionId } },
                );
                await User.update(
                    { supervisor_id: user.id },
                    { where: { division_id: finalDivisionId, role: "user" } },
                );
            }

            const createdWithDivision = await User.findByPk(user.id, {
                include: [
                    {
                        association: "division",
                        attributes: ["id", "name", "supervisor_id"],
                    },
                ],
                attributes: { exclude: ["password", "remember_token"] },
            });

            res.status(201).json({
                success: true,
                message: "User berhasil ditambahkan.",
                data: createdWithDivision || user,
            });
        } catch (error) {
            console.error("Create user error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal menambahkan user.",
            });
        }
    }

    // Get user by ID (Admin)
    async getById(req, res) {
        try {
            const { id } = req.params;

            const user = await User.findByPk(id, {
                include: [
                    {
                        association: "division",
                        attributes: ["id", "name", "supervisor_id"],
                    },
                ],
                attributes: { exclude: ["password"] },
            });

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User not found",
                });
            }

            res.json({
                success: true,
                data: user,
            });
        } catch (error) {
            console.error("Get user by ID error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to get user",
            });
        }
    }

    // Update user (Admin)
    async update(req, res) {
        try {
            const { id } = req.params;
            const {
                name,
                email,
                role,
                nip,
                phone,
                address,
                supervisor_id,
                division_id,
                periode,
                is_active_periode,
                sumber_magang,
                is_active,
                position,
                bio,
                linkedin,
                instagram,
                telegram,
                github,
                twitter,
                facebook,
            } = req.body || {};

            const user = await User.findByPk(id);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User tidak ditemukan.",
                });
            }

            const isSelf = Number(user.id) === Number(req.user.id);
            const nextRole =
                role !== undefined && VALID_ROLES.includes(role) ? role : user.role;
            const nextIsActive =
                is_active !== undefined ? Boolean(is_active) : user.is_active;

            if (isSelf && nextRole !== user.role) {
                return res.status(400).json({
                    success: false,
                    message: "Anda tidak dapat mengubah role akun Anda sendiri.",
                });
            }
            if (isSelf && !nextIsActive) {
                return res.status(400).json({
                    success: false,
                    message: "Anda tidak dapat menonaktifkan akun Anda sendiri.",
                });
            }

            const nextName =
                name !== undefined ? String(name).trim() : user.name;
            if (!nextName) {
                return res.status(400).json({
                    success: false,
                    message: "Nama lengkap wajib diisi.",
                });
            }

            const nextNip =
                nip !== undefined ? cleanOptionalText(nip, 50) : user.nip;
            if (nip !== undefined && !nextNip) {
                return res.status(400).json({
                    success: false,
                    message: "NIP / Nomor Induk wajib diisi.",
                });
            }

            const nextPosition =
                position !== undefined
                    ? cleanOptionalText(position, 100)
                    : user.position;
            if (position !== undefined && !nextPosition) {
                return res.status(400).json({
                    success: false,
                    message: "Posisi / Jabatan wajib diisi.",
                });
            }

            const nextPhone =
                phone !== undefined ? cleanOptionalText(phone, 20) : user.phone;
            if (phone !== undefined && !nextPhone) {
                return res.status(400).json({
                    success: false,
                    message: "Nomor Telepon wajib diisi.",
                });
            }

            const nextEmail =
                email !== undefined ? String(email).trim().toLowerCase() : user.email;
            if (!EMAIL_RE.test(nextEmail)) {
                return res.status(400).json({
                    success: false,
                    message: "Format alamat email tidak valid.",
                });
            }

            if (nextEmail !== user.email) {
                const existingUser = await User.findOne({
                    where: { email: nextEmail, id: { [Op.ne]: user.id } },
                });
                if (existingUser) {
                    return res.status(400).json({
                        success: false,
                        message: "Email sudah terdaftar pada pengguna lain.",
                    });
                }
            }

            const prevRole = user.role;
            const prevDivisionId = user.division_id;

            let nextDivisionId =
                nextRole === "admin"
                    ? null
                    : division_id !== undefined
                      ? division_id
                          ? parseInt(division_id, 10) || null
                          : null
                      : user.division_id;

            let nextSupervisorId = user.supervisor_id;
            if (nextRole === "admin" || nextRole === "supervisor") {
                nextSupervisorId = null;
            } else if (nextDivisionId) {
                const targetDiv = await Division.findByPk(nextDivisionId);
                if (!targetDiv) {
                    return res.status(400).json({
                        success: false,
                        message: "Divisi yang dipilih tidak ditemukan.",
                    });
                }
                nextSupervisorId =
                    targetDiv.supervisor_id ||
                    (supervisor_id !== undefined
                        ? supervisor_id
                            ? parseInt(supervisor_id, 10) || null
                            : null
                        : user.supervisor_id);
            } else {
                nextSupervisorId = null;
            }

            if (nextRole === "supervisor" && nextDivisionId) {
                const targetDiv = await Division.findByPk(nextDivisionId);
                if (!targetDiv) {
                    return res.status(400).json({
                        success: false,
                        message: "Divisi yang dipilih tidak ditemukan.",
                    });
                }
                if (
                    targetDiv.supervisor_id &&
                    Number(targetDiv.supervisor_id) !== Number(user.id)
                ) {
                    return res.status(400).json({
                        success: false,
                        message: `Divisi "${targetDiv.name}" sudah memiliki supervisor lain.`,
                    });
                }
            }

            let nextPeriode =
                nextRole === "user"
                    ? periode !== undefined
                        ? cleanOptionalText(periode, 50)
                        : user.periode
                    : null;
            let nextSumberMagang =
                nextRole === "user"
                    ? sumber_magang !== undefined
                        ? VALID_SUMBER_MAGANG.includes(sumber_magang)
                            ? sumber_magang
                            : null
                        : user.sumber_magang
                    : null;

            const divisionChanged =
                Number(nextDivisionId || 0) !== Number(prevDivisionId || 0);
            const now = new Date();

            await user.update({
                name: nextName,
                email: nextEmail,
                role: nextRole,
                nip: nextNip,
                phone: nextPhone,
                address:
                    address !== undefined
                        ? cleanOptionalText(address, 500)
                        : user.address,
                supervisor_id: nextSupervisorId,
                division_id: nextDivisionId,
                division_assigned_at: divisionChanged
                    ? nextDivisionId
                        ? now
                        : null
                    : user.division_assigned_at,
                supervisor_division_assigned_at:
                    nextRole === "supervisor"
                        ? divisionChanged || prevRole !== "supervisor"
                            ? nextDivisionId
                                ? now
                                : null
                            : user.supervisor_division_assigned_at
                        : null,
                periode: nextPeriode,
                is_active_periode:
                    is_active_periode !== undefined
                        ? Boolean(is_active_periode)
                        : user.is_active_periode,
                sumber_magang: nextSumberMagang,
                is_active: nextIsActive,
                position: nextPosition,
                bio: bio !== undefined ? cleanOptionalText(bio, 500) : user.bio,
                linkedin:
                    linkedin !== undefined
                        ? cleanOptionalText(linkedin, 255)
                        : user.linkedin,
                instagram:
                    instagram !== undefined
                        ? cleanOptionalText(instagram, 255)
                        : user.instagram,
                telegram:
                    telegram !== undefined
                        ? cleanOptionalText(telegram, 255)
                        : user.telegram,
                github:
                    github !== undefined
                        ? cleanOptionalText(github, 255)
                        : user.github,
                twitter:
                    twitter !== undefined
                        ? cleanOptionalText(twitter, 255)
                        : user.twitter,
                facebook:
                    facebook !== undefined
                        ? cleanOptionalText(facebook, 255)
                        : user.facebook,
            });

            // Synchronize Division.supervisor_id when role or division changes
            if (prevRole === "supervisor" && (nextRole !== "supervisor" || divisionChanged)) {
                const oldDivs = await Division.findAll({
                    where: { supervisor_id: user.id },
                    attributes: ["id"],
                    raw: true,
                });
                const oldDivIds = oldDivs.map((d) => d.id);
                if (oldDivIds.length > 0) {
                    await Division.update(
                        { supervisor_id: null },
                        { where: { id: { [Op.in]: oldDivIds } } },
                    );
                    await User.update(
                        { supervisor_id: null },
                        { where: { division_id: { [Op.in]: oldDivIds }, role: "user" } },
                    );
                }
            }

            if (nextRole === "supervisor" && nextDivisionId) {
                await Division.update(
                    { supervisor_id: user.id },
                    { where: { id: nextDivisionId } },
                );
                await User.update(
                    { supervisor_id: user.id },
                    { where: { division_id: nextDivisionId, role: "user" } },
                );
            }

            const refreshed = await User.findByPk(user.id, {
                include: [
                    {
                        association: "division",
                        attributes: ["id", "name", "supervisor_id"],
                    },
                ],
                attributes: { exclude: ["password", "remember_token"] },
            });

            res.json({
                success: true,
                message: "Data user berhasil diperbarui.",
                data: refreshed || user,
            });
        } catch (error) {
            console.error("Update user error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal memperbarui data user.",
            });
        }
    }

    // Delete user (Admin)
    async delete(req, res) {
        try {
            const { id } = req.params;

            const user = await User.findByPk(id);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User tidak ditemukan.",
                });
            }

            // Prevent deleting yourself
            if (Number(user.id) === Number(req.user.id)) {
                return res.status(400).json({
                    success: false,
                    message: "Anda tidak dapat menghapus akun Anda sendiri.",
                });
            }

            const oldAvatar = user.avatar;

            await db.transaction(async (transaction) => {
                // Cleanly detach supervisor references & remove user notifications (notifications_ibfk_1 is NO ACTION)
                await Division.update(
                    { supervisor_id: null },
                    { where: { supervisor_id: user.id }, transaction },
                );
                await User.update(
                    { supervisor_id: null },
                    { where: { supervisor_id: user.id }, transaction },
                );
                if (Notification) {
                    await Notification.update(
                        { actor_id: null },
                        { where: { actor_id: user.id }, transaction },
                    );
                    await Notification.destroy({
                        where: { user_id: user.id },
                        transaction,
                    });
                }

                await user.destroy({ transaction });
            });

            safeUnlinkUserAvatar(oldAvatar);

            res.json({
                success: true,
                message: "User berhasil dihapus.",
            });
        } catch (error) {
            console.error("Delete user error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal menghapus user.",
            });
        }
    }

    // Toggle user status (Admin)
    async toggleStatus(req, res) {
        try {
            const { id } = req.params;

            const user = await User.findByPk(id);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User tidak ditemukan.",
                });
            }

            if (Number(user.id) === Number(req.user.id)) {
                return res.status(400).json({
                    success: false,
                    message: "Anda tidak dapat mengubah status akun Anda sendiri.",
                });
            }

            await user.update({
                is_active: !user.is_active,
            });

            res.json({
                success: true,
                message: `User berhasil ${user.is_active ? "diaktifkan" : "dinonaktifkan"}.`,
                data: {
                    id: user.id,
                    is_active: user.is_active,
                },
            });
        } catch (error) {
            console.error("Toggle status error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mengubah status user.",
            });
        }
    }

    // Reset user password (Admin)
    async resetPassword(req, res) {
        try {
            const { id } = req.params;
            const { new_password } = req.body || {};

            if (
                typeof new_password !== "string" ||
                !new_password.trim() ||
                new_password.length < 6
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Password baru minimal 6 karakter dan tidak boleh hanya spasi.",
                });
            }

            if (new_password.length > 72) {
                return res.status(400).json({
                    success: false,
                    message: "Password baru maksimal 72 karakter.",
                });
            }

            const user = await User.findByPk(id);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User tidak ditemukan.",
                });
            }

            const hashedPassword = await bcrypt.hash(new_password, 10);

            await user.update({
                password: hashedPassword,
            });

            res.json({
                success: true,
                message: `Password untuk ${user.name} berhasil direset.`,
            });
        } catch (error) {
            console.error("Reset password error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mereset password.",
            });
        }
    }

    // Download user import template (Admin)
    async downloadImportTemplate(req, res) {
        try {
            const workbook =
                await ImportExportUserService.generateUserTemplate();

            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                'attachment; filename="Template_Import_User.xlsx"',
            );

            await workbook.xlsx.write(res);
            res.end();
        } catch (error) {
            console.error("Download template error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mengunduh template Excel.",
                error: error.message,
            });
        }
    }

    // Export users by filters (Admin)
    async exportUsers(req, res) {
        try {
            const {
                periode,
                role,
                division_id,
                sumber_magang,
                is_active,
                is_active_periode,
                search,
            } = req.query;

            const filters = {};
            if (periode) filters.periode = String(periode).trim();
            if (role) filters.role = String(role).trim();
            if (division_id) {
                const parsedDivId = parseInt(division_id, 10);
                if (!Number.isNaN(parsedDivId)) {
                    filters.division_id = parsedDivId;
                }
            }
            if (sumber_magang) {
                filters.sumber_magang = String(sumber_magang).trim();
            }
            if (is_active !== undefined && is_active !== "") {
                filters.is_active = is_active === "1" || is_active === "true";
            }
            if (is_active_periode !== undefined && is_active_periode !== "") {
                filters.is_active_periode =
                    is_active_periode === "1" || is_active_periode === "true";
            }
            if (search && String(search).trim()) {
                filters.search = String(search).trim();
            }

            const workbook =
                await ImportExportUserService.exportUsersByPeriode(filters);

            const sanitizeSlug = (val) =>
                String(val)
                    .trim()
                    .replace(/[^a-zA-Z0-9_-]+/g, "_")
                    .replace(/^_+|_+$/g, "")
                    .slice(0, 32);

            const todayStr = new Date().toISOString().slice(0, 10);
            let filename = "Export_Users";
            if (filters.periode) filename += `_${sanitizeSlug(filters.periode)}`;
            if (filters.role) filename += `_${sanitizeSlug(filters.role)}`;
            if (filters.sumber_magang) {
                filename += `_${sanitizeSlug(filters.sumber_magang)}`;
            }
            filename += `_${todayStr}.xlsx`;

            res.setHeader(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
                "Content-Disposition",
                `attachment; filename="${filename}"`,
            );

            await workbook.xlsx.write(res);
            res.end();
        } catch (error) {
            console.error("Export users error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mengekspor data pengguna ke Excel.",
                error: error.message,
            });
        }
    }

    // Import users from Excel (Admin)
    async importUsers(req, res) {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: "File Excel (.xlsx) wajib diunggah.",
                });
            }

            const originalName = String(req.file.originalname || "").toLowerCase();
            if (originalName.endsWith(".xls") && !originalName.endsWith(".xlsx")) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Format lama (.xls) tidak didukung. Simpan ulang file sebagai Excel Workbook (.xlsx) lalu unggah kembali.",
                });
            }
            if (!originalName.endsWith(".xlsx")) {
                return res.status(400).json({
                    success: false,
                    message: "Format file tidak didukung. Gunakan file Excel (.xlsx).",
                });
            }
            if (req.file.size > 5 * 1024 * 1024) {
                return res.status(400).json({
                    success: false,
                    message: "Ukuran file terlalu besar (maksimal 5 MB).",
                });
            }

            const dryRun =
                req.body?.dry_run === true ||
                req.body?.dry_run === "true" ||
                req.body?.dry_run === "1";

            const result = await ImportExportUserService.importUsersFromExcel(
                req.file.buffer,
                req.user?.id || null,
                { dryRun },
            );

            // For dryRun preview, always return 200 with structured summary + previewRows + errors
            if (dryRun) {
                return res.json(result);
            }

            if (!result.success) {
                return res.status(400).json(result);
            }

            res.json(result);
        } catch (error) {
            console.error("Import users error:", error);
            res.status(500).json({
                success: false,
                message: "Gagal mengimpor data pengguna dari Excel.",
            });
        }
    }
}

export default new UserController();
