import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { Op } from "sequelize";
import models from "../models/index.js";

const { AppSetting, User, Division, Logbook, Leave, Notification } = models;

const getRoleLabel = (role) => (role === "admin" ? "Admin" : "Supervisor");

const truncate = (str, max = 110) => {
    if (!str) return "";
    const clean = String(str).trim();
    return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

class NotificationService {
    constructor() {
        this.transporter = null;
        this.isReady = false;
        this.tableReady = false;
        this.lastError = null;
        this.initPromise = this.init();
    }

    getSmtpConfig() {
        const host = String(
            process.env.EMAIL_HOST || process.env.SMTP_HOST || "smtp.gmail.com",
        ).trim();
        const rawPort = String(
            process.env.EMAIL_PORT || process.env.SMTP_PORT || "",
        ).trim();
        const parsedPort = rawPort ? parseInt(rawPort, 10) : 465;
        const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 465;

        const rawSecure = String(
            process.env.EMAIL_SECURE || process.env.SMTP_SECURE || "",
        )
            .trim()
            .toLowerCase();
        const secure =
            rawSecure === "true" || rawSecure === "1"
                ? true
                : rawSecure === "false" || rawSecure === "0"
                  ? false
                  : port === 465;

        const user = String(
            process.env.EMAIL_USER || process.env.SMTP_USER || "",
        ).trim();
        const rawPass = String(
            process.env.EMAIL_PASS || process.env.SMTP_PASS || "",
        ).trim();
        // Gmail App Passwords are displayed in 4-char groups with spaces; strip spaces for Gmail SMTP
        const pass = host.toLowerCase().includes("gmail.com")
            ? rawPass.replace(/\s+/g, "")
            : rawPass;

        return { host, port, secure, user, pass };
    }

    async waitUntilReady() {
        if (this.initPromise) {
            await this.initPromise;
        }
    }

    async ensureTable() {
        if (this.tableReady) return true;
        try {
            await Notification.sync();
            this.tableReady = true;
            return true;
        } catch (error) {
            console.error("[NotificationService] Table sync error:", error.message);
            return false;
        }
    }

    async init() {
        try {
            this.transporter = null;
            this.isReady = false;
            this.lastError = null;

            const setting = await AppSetting.findOne({
                where: { key: "notification_enabled" },
                raw: true,
            });

            const isEnabled = !setting
                ? true
                : setting.value === "true" || setting.value === true || setting.value === "1";

            if (!isEnabled) {
                console.log("[NotificationService] Email notifications are disabled in AppSetting.");
                return;
            }

            const { host, port, secure, user, pass } = this.getSmtpConfig();

            if (!user || !pass) {
                this.lastError = "EMAIL_USER atau EMAIL_PASS belum diatur di file .env server";
                console.warn("[NotificationService] EMAIL_USER or EMAIL_PASS not set in .env (in-app notifications still active).");
                return;
            }

            this.transporter = nodemailer.createTransport({
                host,
                port,
                secure,
                auth: {
                    user,
                    pass,
                },
                connectionTimeout: 10000,
                greetingTimeout: 10000,
                socketTimeout: 15000,
            });

            await this.transporter.verify();
            this.isReady = true;
            this.lastError = null;
            console.log(`[NotificationService] Email transporter ready (${host}:${port}).`);
        } catch (error) {
            this.transporter = null;
            this.isReady = false;
            this.lastError = `Gagal terhubung ke server SMTP: ${error.message}`;
            console.error("[NotificationService] Initialization error:", error.message);
        }
    }

    async reload() {
        dotenv.config({ override: true });
        this.initPromise = this.init();
        await this.initPromise;
    }

    getStatus() {
        const { host, port, user: rawUser, pass } = this.getSmtpConfig();
        const hasPass = Boolean(pass);
        const configured = Boolean(rawUser && hasPass);
        const maskedUser = rawUser
            ? rawUser.replace(/^(..).*(@.*)$/, "$1***$2")
            : null;

        return {
            in_app_enabled: true,
            smtp_configured: configured,
            smtp_ready: this.isReady,
            smtp_host: host,
            smtp_port: String(port),
            smtp_user_masked: maskedUser,
            smtp_error: this.lastError,
        };
    }

    /**
     * Create a single in-app notification (non-blocking safe)
     */
    async createInApp({
        userId,
        actorId = null,
        type,
        severity = "info",
        title,
        message,
        link = null,
        metadata = null,
    }) {
        if (!userId) return null;
        try {
            await this.ensureTable();
            return await Notification.create({
                user_id: userId,
                actor_id: actorId,
                type,
                severity,
                title: truncate(title, 160),
                message: String(message || ""),
                link,
                metadata,
                is_read: false,
            });
        } catch (error) {
            console.error("[NotificationService.createInApp] Error:", error.message);
            return null;
        }
    }

    /**
     * Bulk create in-app notifications for multiple recipients
     */
    async createInAppMany(userIds, payload) {
        const uniqueIds = [...new Set((userIds || []).map(Number).filter(Boolean))];
        if (uniqueIds.length === 0) return [];
        try {
            await this.ensureTable();
            const rows = uniqueIds.map((uid) => ({
                user_id: uid,
                actor_id: payload.actorId || null,
                type: payload.type,
                severity: payload.severity || "info",
                title: truncate(payload.title, 160),
                message: String(payload.message || ""),
                link: payload.link || null,
                metadata: payload.metadata || null,
                is_read: false,
            }));
            return await Notification.bulkCreate(rows);
        } catch (error) {
            console.error("[NotificationService.createInAppMany] Error:", error.message);
            return [];
        }
    }

    async getActiveDivisionSupervisors(divisionId) {
        if (!divisionId) return [];
        const [byDivision, division] = await Promise.all([
            User.findAll({
                where: {
                    division_id: divisionId,
                    role: "supervisor",
                    is_active: true,
                },
                attributes: ["id", "name", "email", "role"],
            }),
            Division.findByPk(divisionId, {
                attributes: ["id", "supervisor_id"],
                raw: true,
            }),
        ]);

        const map = new Map();
        for (const s of byDivision) {
            map.set(Number(s.id), s);
        }

        if (division?.supervisor_id && !map.has(Number(division.supervisor_id))) {
            const assigned = await User.findOne({
                where: {
                    id: division.supervisor_id,
                    role: "supervisor",
                    is_active: true,
                },
                attributes: ["id", "name", "email", "role"],
            });
            if (assigned) {
                map.set(Number(assigned.id), assigned);
            }
        }

        return Array.from(map.values());
    }

    async getActiveAdmins() {
        return User.findAll({
            where: {
                role: "admin",
                is_active: true,
            },
            attributes: ["id", "name", "email", "role"],
        });
    }

    /**
     * Send email notification (non-blocking)
     */
    async sendEmail(to, subject, htmlContent) {
        if (!this.isReady || !this.transporter || !to) {
            return false;
        }

        try {
            const { user: fromUser } = this.getSmtpConfig();
            const mailOptions = {
                from: `"Sistem Presensi" <${fromUser}>`,
                to,
                subject,
                html: htmlContent,
            };

            const info = await this.transporter.sendMail(mailOptions);
            console.log(`[NotificationService] Email sent to ${to}: ${info.messageId}`);
            return true;
        } catch (error) {
            console.error(`[NotificationService] Error sending email to ${to}:`, error.message);
            return false;
        }
    }

    /**
     * Notify all division Supervisors about a new leave request.
     * Escalates to Admin if division has NO active supervisor.
     */
    async notifyLeaveSubmitted(leave, user, supervisorsInput) {
        const typeLabels = {
            izin_sakit: "Sakit",
            izin_keperluan: "Izin Keperluan Lainnya",
            sakit: "Sakit",
            izin: "Izin",
            cuti: "Cuti",
        };
        const leaveType = typeLabels[leave.type] || leave.type;

        let supervisors = Array.isArray(supervisorsInput)
            ? supervisorsInput.filter(Boolean)
            : supervisorsInput
              ? [supervisorsInput]
              : [];

        if (supervisors.length === 0 && user?.division_id) {
            supervisors = await this.getActiveDivisionSupervisors(user.division_id);
        }

        const admins = await this.getActiveAdmins();
        const adminIds = admins
            .map((a) => a.id)
            .filter((id) => Number(id) !== Number(user?.id));

        // Escalate to Admin if division has no active supervisor
        if (supervisors.length === 0) {
            if (adminIds.length === 0) return;

            await this.createInAppMany(adminIds, {
                actorId: user?.id,
                type: "escalation_no_supervisor",
                severity: "warning",
                title: `Eskalasi Izin Baru - ${user?.name || "Karyawan"}`,
                message: `Divisi belum memiliki supervisor aktif. ${user?.name || "Karyawan"} mengajukan ${leaveType} (${leave.start_date} s/d ${leave.end_date}).`,
                link: "/admin/leave?status=pending",
                metadata: { entity: "leave", entity_id: leave.id, escalation: true },
            });

            for (const admin of admins) {
                if (!admin.email) continue;
                const html = `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
                    <h2 style="color: #d97706; border-bottom: 2px solid #f0f0f0; padding-bottom: 10px;">Eskalasi Pengajuan Izin (Tanpa Supervisor Aktif)</h2>
                    <p>Halo <strong>${admin.name}</strong>,</p>
                    <p>Pengajuan izin baru dari <strong>${user?.name}</strong> masuk ke eskalasi Admin karena divisinya belum memiliki supervisor aktif.</p>
                    <p><strong>Tipe:</strong> ${leaveType} | <strong>Tanggal:</strong> ${leave.start_date} s/d ${leave.end_date}</p>
                    <p><strong>Alasan:</strong> ${leave.reason || "-"}</p>
                </div>`;
                this.sendEmail(admin.email, `[Eskalasi] Pengajuan Izin Baru - ${user?.name}`, html).catch(() => {});
            }
            return;
        }

        // Normal flow: notify all active division supervisors (In-App + Email) AND Admins (In-App)
        const supervisorIds = supervisors
            .map((s) => s.id)
            .filter((id) => Number(id) !== Number(user?.id));

        await Promise.all([
            this.createInAppMany(supervisorIds, {
                actorId: user?.id,
                type: "leave_submitted",
                severity: "warning",
                title: `Pengajuan Izin Baru - ${user?.name || "Karyawan"}`,
                message: `${leaveType} (${leave.start_date} s/d ${leave.end_date}, ${leave.duration || 1} hari): ${truncate(leave.reason, 90)}`,
                link: "/supervisor/leaves?status=pending",
                metadata: { entity: "leave", entity_id: leave.id },
            }),
            this.createInAppMany(adminIds, {
                actorId: user?.id,
                type: "leave_submitted",
                severity: "info",
                title: `Pengajuan Izin Baru - ${user?.name || "Karyawan"}`,
                message: `${leaveType} (${leave.start_date} s/d ${leave.end_date}, ${leave.duration || 1} hari): ${truncate(leave.reason, 90)}`,
                link: "/admin/leave?status=pending",
                metadata: { entity: "leave", entity_id: leave.id },
            }),
        ]);

        const subject = `[Presensi] Pengajuan Izin Baru - ${user.name}`;
        for (const supervisor of supervisors) {
            if (!supervisor.email) continue;
            const html = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
                <h2 style="color: #4a90e2; border-bottom: 2px solid #f0f0f0; padding-bottom: 10px;">Pengajuan Izin Baru</h2>
                <p>Halo <strong>${supervisor.name}</strong>,</p>
                <p>Terdapat pengajuan izin baru dari anggota tim Anda yang membutuhkan persetujuan.</p>
                <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
                    <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; width: 120px; font-weight: bold;">Nama</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0;">${user.name}</td></tr>
                    <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-weight: bold;">Tipe</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0;">${leaveType}</td></tr>
                    <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-weight: bold;">Tanggal</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0;">${leave.start_date} s/d ${leave.end_date} (${leave.duration} hari)</td></tr>
                    <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-weight: bold;">Alasan</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0;">${leave.reason}</td></tr>
                </table>
                <p style="margin-top: 20px;">Silakan login ke sistem untuk meninjau pengajuan ini.</p>
            </div>`;
            this.sendEmail(supervisor.email, subject, html).catch((err) =>
                console.error("notifyLeaveSubmitted error", err),
            );
        }
    }

    /**
     * Notify User about leave request result (approved/rejected) — In-App + Email
     */
    async notifyLeaveProcessed(leave, user, reviewer, status) {
        if (!user) return;

        const typeLabels = {
            izin_sakit: "Sakit",
            izin_keperluan: "Izin Keperluan Lainnya",
            sakit: "Sakit",
            izin: "Izin",
            cuti: "Cuti",
        };
        const leaveType = typeLabels[leave.type] || leave.type;

        const isApproved = status === "approved";
        const statusLabel = isApproved ? "Disetujui" : "Ditolak";
        const statusColor = isApproved ? "#28a745" : "#dc3545";
        const reviewerRole = getRoleLabel(reviewer?.role);
        const reviewerName = reviewer?.name || reviewerRole;

        // 1. In-App notification for User (always created)
        await this.createInApp({
            userId: user.id,
            actorId: reviewer?.id,
            type: isApproved ? "leave_approved" : "leave_rejected",
            severity: isApproved ? "success" : "danger",
            title: `Pengajuan Izin ${statusLabel}`,
            message: `${leaveType} (${leave.start_date} s/d ${leave.end_date}) ${statusLabel.toLowerCase()} oleh ${reviewerName} (${reviewerRole})${leave.review_notes ? `: "${truncate(leave.review_notes, 90)}"` : "."}`,
            link: isApproved
                ? "/user/leave?status=approved"
                : "/user/leave?status=rejected",
            metadata: {
                entity: "leave",
                entity_id: leave.id,
                reviewer_role: reviewer?.role,
            },
        });

        // 1b. If processed by Admin, also inform division Supervisors so their queue stays in sync
        if (reviewer?.role === "admin" && user.division_id) {
            const supervisors = await this.getActiveDivisionSupervisors(user.division_id);
            const supIds = supervisors
                .map((s) => s.id)
                .filter(
                    (id) =>
                        Number(id) !== Number(user.id) &&
                        Number(id) !== Number(reviewer?.id),
                );
            if (supIds.length > 0) {
                await this.createInAppMany(supIds, {
                    actorId: reviewer?.id,
                    type: "leave_processed_by_admin",
                    severity: "info",
                    title: `Izin Tim Diproses Admin — ${user.name}`,
                    message: `${leaveType} (${leave.start_date} s/d ${leave.end_date}) milik ${user.name} telah ${statusLabel.toLowerCase()} oleh Admin ${reviewerName}.`,
                    link: `/supervisor/leaves?status=${isApproved ? "approved" : "rejected"}`,
                    metadata: { entity: "leave", entity_id: leave.id },
                });
            }
        }

        // 2. Email notification
        if (!user.email) return;

        const subject = `[Presensi] Pengajuan Izin Anda ${statusLabel}`;
        const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
            <h2 style="color: ${statusColor}; border-bottom: 2px solid #f0f0f0; padding-bottom: 10px;">Status Pengajuan Izin: ${statusLabel}</h2>
            <p>Halo <strong>${user.name}</strong>,</p>
            <p>Pengajuan izin Anda telah diperiksa oleh ${reviewerRole} <strong>${reviewerName}</strong> dengan detail sebagai berikut:</p>
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
                <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; width: 120px; font-weight: bold;">Tipe</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0;">${leaveType}</td></tr>
                <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-weight: bold;">Tanggal</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0;">${leave.start_date} s/d ${leave.end_date}</td></tr>
                <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-weight: bold;">Catatan ${reviewerRole}</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-style: italic;">${leave.review_notes || (isApproved ? "Telah disetujui tanpa catatan khusus." : "Tidak ada catatan.")}</td></tr>
            </table>
            <p style="margin-top: 20px;">Silakan cek aplikasi untuk informasi lebih lanjut.</p>
        </div>`;

        this.sendEmail(user.email, subject, html).catch((err) =>
            console.error("notifyLeaveProcessed error", err),
        );
    }

    /**
     * Notify User about their logbook review result.
     * - Rejected: In-App (danger) + Email
     * - Approved: In-App (success) only (avoid inbox spam)
     */
    async notifyLogbookProcessed(logbook, user, reviewer, status) {
        if (!user) return;

        const isApproved = status === "approved";
        const statusLabel = isApproved ? "Disetujui" : "Ditolak";
        const statusColor = isApproved ? "#28a745" : "#dc3545";
        const reviewerRole = getRoleLabel(reviewer?.role);
        const reviewerName = reviewer?.name || reviewerRole;

        // 1. In-App notification for User
        await this.createInApp({
            userId: user.id,
            actorId: reviewer?.id,
            type: isApproved ? "logbook_approved" : "logbook_rejected",
            severity: isApproved ? "success" : "danger",
            title: isApproved
                ? `Logbook ${logbook.date} Disetujui`
                : `Logbook ${logbook.date} Ditolak — Perlu Perbaikan`,
            message: isApproved
                ? `Disetujui oleh ${reviewerName} (${reviewerRole})${logbook.review_notes ? `: "${truncate(logbook.review_notes, 90)}"` : "."}`
                : `Ditolak oleh ${reviewerName} (${reviewerRole}): "${truncate(logbook.review_notes || "Perlu perbaikan.", 100)}"`,
            link: isApproved
                ? "/user/logbook?status=approved"
                : "/user/logbook?status=rejected",
            metadata: {
                entity: "logbook",
                entity_id: logbook.id,
                date: logbook.date,
                reviewer_role: reviewer?.role,
            },
        });

        // 1b. If processed by Admin, also inform division Supervisors so their queue stays in sync
        if (reviewer?.role === "admin" && user.division_id) {
            const supervisors = await this.getActiveDivisionSupervisors(user.division_id);
            const supIds = supervisors
                .map((s) => s.id)
                .filter(
                    (id) =>
                        Number(id) !== Number(user.id) &&
                        Number(id) !== Number(reviewer?.id),
                );
            if (supIds.length > 0) {
                await this.createInAppMany(supIds, {
                    actorId: reviewer?.id,
                    type: "logbook_processed_by_admin",
                    severity: "info",
                    title: `Logbook Tim Diproses Admin — ${user.name}`,
                    message: `Logbook ${logbook.date} milik ${user.name} telah ${statusLabel.toLowerCase()} oleh Admin ${reviewerName}.`,
                    link: `/supervisor/logbooks?status=${isApproved ? "approved" : "rejected"}`,
                    metadata: { entity: "logbook", entity_id: logbook.id, date: logbook.date },
                });
            }
        }

        // 2. Email only on rejection (action required) to keep inbox clean
        if (isApproved || !user.email) return;

        const subject = `[Presensi] Logbook ${logbook.date} Ditolak — Perlu Perbaikan`;
        const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
            <h2 style="color: ${statusColor}; border-bottom: 2px solid #f0f0f0; padding-bottom: 10px;">Status Logbook: ${statusLabel}</h2>
            <p>Halo <strong>${user.name}</strong>,</p>
            <p>Logbook Anda pada tanggal <strong>${logbook.date}</strong> telah ditinjau oleh ${reviewerRole} <strong>${reviewerName}</strong> dan memerlukan perbaikan.</p>
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
                <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; width: 140px; font-weight: bold;">Tanggal</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0;">${logbook.date}</td></tr>
                <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-weight: bold;">Aktivitas</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0;">${logbook.activity}</td></tr>
                <tr><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-weight: bold;">Catatan ${reviewerRole}</td><td style="padding: 10px; border-bottom: 1px solid #f0f0f0; font-style: italic; color: #b91c1c;">${logbook.review_notes || "-"}</td></tr>
            </table>
            <p style="margin-top: 20px;">Silakan buka menu Logbook di aplikasi untuk memperbaiki dan mengajukan ulang logbook Anda.</p>
        </div>`;

        this.sendEmail(user.email, subject, html).catch((err) =>
            console.error("notifyLogbookProcessed error", err),
        );
    }

    /**
     * Notify division Supervisors and Admins when a user submits a new logbook.
     * In-App only (high signal, zero email spam).
     */
    async notifyLogbookSubmitted(logbook, user) {
        if (!user) return;

        const [supervisors, admins] = await Promise.all([
            this.getActiveDivisionSupervisors(user.division_id),
            this.getActiveAdmins(),
        ]);

        const supervisorIds = supervisors
            .map((s) => s.id)
            .filter((id) => Number(id) !== Number(user.id));
        const adminIds = admins
            .map((a) => a.id)
            .filter((id) => Number(id) !== Number(user.id));

        const tasks = [];

        if (supervisorIds.length > 0) {
            tasks.push(
                this.createInAppMany(supervisorIds, {
                    actorId: user.id,
                    type: "logbook_submitted",
                    severity: "info",
                    title: `Logbook Baru - ${user.name}`,
                    message: `${user.name} mengisi logbook tanggal ${logbook.date} ("${truncate(logbook.activity, 75)}") dan menunggu review.`,
                    link: "/supervisor/logbooks?status=pending",
                    metadata: { entity: "logbook", entity_id: logbook.id, date: logbook.date },
                }),
            );
        }

        if (adminIds.length > 0) {
            const isEscalation = supervisorIds.length === 0;
            tasks.push(
                this.createInAppMany(adminIds, {
                    actorId: user.id,
                    type: isEscalation ? "escalation_no_supervisor" : "logbook_submitted",
                    severity: isEscalation ? "warning" : "info",
                    title: isEscalation
                        ? `Eskalasi Logbook Baru - ${user.name}`
                        : `Logbook Baru - ${user.name}`,
                    message: isEscalation
                        ? `Divisi tanpa supervisor aktif. ${user.name} mengisi logbook ${logbook.date} ("${truncate(logbook.activity, 65)}").`
                        : `${user.name} mengisi logbook tanggal ${logbook.date} ("${truncate(logbook.activity, 75)}") dan menunggu review.`,
                    link: "/admin/logbook?status=pending",
                    metadata: {
                        entity: "logbook",
                        entity_id: logbook.id,
                        date: logbook.date,
                        ...(isEscalation ? { escalation: true } : {}),
                    },
                }),
            );
        }

        await Promise.all(tasks);
    }

    /**
     * Notify Supervisor and Admin when user resubmits a rejected logbook.
     * In-App only (high signal, zero email spam).
     */
    async notifyLogbookResubmitted(logbook, user) {
        if (!user) return;

        const [supervisors, admins] = await Promise.all([
            this.getActiveDivisionSupervisors(user.division_id),
            this.getActiveAdmins(),
        ]);

        const supervisorIds = supervisors
            .map((s) => s.id)
            .filter((id) => Number(id) !== Number(user.id));
        const adminIds = admins
            .map((a) => a.id)
            .filter((id) => Number(id) !== Number(user.id));

        const tasks = [];

        if (supervisorIds.length > 0) {
            tasks.push(
                this.createInAppMany(supervisorIds, {
                    actorId: user.id,
                    type: "logbook_resubmitted",
                    severity: "info",
                    title: `Revisi Logbook Diajukan Ulang - ${user.name}`,
                    message: `${user.name} memperbaiki logbook tanggal ${logbook.date} ("${truncate(logbook.activity, 70)}") dan siap ditinjau ulang.`,
                    link: "/supervisor/logbooks?status=pending",
                    metadata: { entity: "logbook", entity_id: logbook.id, date: logbook.date },
                }),
            );
        }

        if (adminIds.length > 0) {
            const isEscalation = supervisorIds.length === 0;
            tasks.push(
                this.createInAppMany(adminIds, {
                    actorId: user.id,
                    type: isEscalation ? "escalation_no_supervisor" : "logbook_resubmitted",
                    severity: isEscalation ? "warning" : "info",
                    title: isEscalation
                        ? `Eskalasi Revisi Logbook - ${user.name}`
                        : `Revisi Logbook Diajukan Ulang - ${user.name}`,
                    message: isEscalation
                        ? `Divisi tanpa supervisor aktif. ${user.name} mengajukan ulang logbook ${logbook.date} ("${truncate(logbook.activity, 65)}").`
                        : `${user.name} memperbaiki logbook tanggal ${logbook.date} ("${truncate(logbook.activity, 70)}") dan siap ditinjau ulang.`,
                    link: "/admin/logbook?status=pending",
                    metadata: {
                        entity: "logbook",
                        entity_id: logbook.id,
                        date: logbook.date,
                        ...(isEscalation ? { escalation: true } : {}),
                    },
                }),
            );
        }

        await Promise.all(tasks);
    }

    /**
     * Notify division Supervisors when a User edits a pending leave request (In-App only).
     */
    async notifyLeaveUpdated(leave, user) {
        if (!user || !leave) return;
        const supervisors = await this.getActiveDivisionSupervisors(user.division_id);
        const supervisorIds = supervisors
            .map((s) => s.id)
            .filter((id) => Number(id) !== Number(user.id));

        if (supervisorIds.length === 0) return;

        await this.createInAppMany(supervisorIds, {
            actorId: user.id,
            type: "leave_updated",
            severity: "info",
            title: `Perubahan Pengajuan Izin - ${user.name}`,
            message: `${user.name} memperbarui pengajuan izin (${leave.start_date} s/d ${leave.end_date}): ${truncate(leave.reason, 85)}`,
            link: "/supervisor/leaves?status=pending",
            metadata: { entity: "leave", entity_id: leave.id },
        });
    }

    /**
     * Notify division Supervisors & Admins when a User checks in Offsite (In-App only).
     */
    async notifyAttendanceOffsitePending(attendance, user) {
        if (!user || !attendance) return;

        const [supervisors, admins] = await Promise.all([
            this.getActiveDivisionSupervisors(user.division_id),
            this.getActiveAdmins(),
        ]);

        const supervisorIds = supervisors
            .map((s) => s.id)
            .filter((id) => Number(id) !== Number(user.id));
        const adminIds = admins
            .map((a) => a.id)
            .filter((id) => Number(id) !== Number(user.id));

        const tasks = [];
        if (supervisorIds.length > 0) {
            tasks.push(
                this.createInAppMany(supervisorIds, {
                    actorId: user.id,
                    type: "attendance_offsite",
                    severity: "warning",
                    title: `Presensi Offsite - ${user.name}`,
                    message: `${user.name} melakukan check-in offsite pada ${attendance.date}${attendance.offsite_reason ? ` ("${truncate(attendance.offsite_reason, 75)}")` : ""}.`,
                    link: "/supervisor/attendance",
                    metadata: { entity: "attendance", entity_id: attendance.id, date: attendance.date },
                }),
            );
        }
        if (adminIds.length > 0) {
            tasks.push(
                this.createInAppMany(adminIds, {
                    actorId: user.id,
                    type: "attendance_offsite",
                    severity: "info",
                    title: `Presensi Offsite - ${user.name}`,
                    message: `${user.name} melakukan check-in offsite pada ${attendance.date}${attendance.offsite_reason ? ` ("${truncate(attendance.offsite_reason, 75)}")` : ""}.`,
                    link: "/admin/attendance",
                    metadata: { entity: "attendance", entity_id: attendance.id, date: attendance.date },
                }),
            );
        }
        await Promise.all(tasks);
    }

    /**
     * Notify User when their Offsite Attendance is approved or rejected by Supervisor/Admin.
     */
    async notifyAttendanceProcessed(attendance, user, reviewer, status) {
        if (!user || !attendance) return;
        const isApproved = status === "approved";
        const reviewerRole = getRoleLabel(reviewer?.role);
        const reviewerName = reviewer?.name || reviewerRole;

        await this.createInApp({
            userId: user.id,
            actorId: reviewer?.id,
            type: isApproved ? "attendance_approved" : "attendance_rejected",
            severity: isApproved ? "success" : "danger",
            title: isApproved
                ? `Presensi ${attendance.date} Disetujui`
                : `Presensi ${attendance.date} Ditolak`,
            message: isApproved
                ? `Presensi offsite Anda pada ${attendance.date} disetujui oleh ${reviewerName} (${reviewerRole}).`
                : `Presensi Anda pada ${attendance.date} ditolak oleh ${reviewerName} (${reviewerRole})${attendance.rejection_reason ? `: "${truncate(attendance.rejection_reason, 90)}"` : "."}`,
            link: "/user/attendance",
            metadata: { entity: "attendance", entity_id: attendance.id, date: attendance.date },
        });
    }

    /**
     * Daily Admin SLA escalation check (run at 08:00 WIB alongside digest):
     */
    async notifyAdminEscalations() {
        try {
            const cutoff = new Date();
            cutoff.setDate(cutoff.getDate() - 3);

            const [staleLogbooks, staleLeaves, admins] = await Promise.all([
                Logbook.count({
                    where: {
                        status: "pending",
                        created_at: { [Op.lte]: cutoff },
                    },
                }),
                Leave.count({
                    where: {
                        status: "pending",
                        created_at: { [Op.lte]: cutoff },
                    },
                }),
                this.getActiveAdmins(),
            ]);

            if (admins.length === 0 || (staleLogbooks === 0 && staleLeaves === 0)) {
                return;
            }

            const parts = [];
            if (staleLogbooks > 0) parts.push(`${staleLogbooks} logbook`);
            if (staleLeaves > 0) parts.push(`${staleLeaves} pengajuan izin`);

            const summary = `${parts.join(" dan ")} masih berstatus menunggu review lebih dari 3 hari.`;
            const primaryLink =
                staleLogbooks >= staleLeaves
                    ? "/admin/logbook?status=pending"
                    : "/admin/leave?status=pending";

            await this.createInAppMany(
                admins.map((a) => a.id),
                {
                    type: "escalation_stale_pending",
                    severity: "warning",
                    title: "Eskalasi SLA: Antrean Review Tertunda > 3 Hari",
                    message: summary,
                    link: primaryLink,
                    metadata: { stale_logbooks: staleLogbooks, stale_leaves: staleLeaves },
                },
            );

            for (const admin of admins) {
                if (!admin.email) continue;
                const html = `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
                    <h2 style="color: #d97706; border-bottom: 2px solid #f0f0f0; padding-bottom: 10px;">Eskalasi SLA Review</h2>
                    <p>Halo <strong>${admin.name}</strong>,</p>
                    <p>${summary}</p>
                    <p>Silakan buka Portal Admin untuk meninjau atau menindaklanjuti ke supervisor divisi terkait.</p>
                </div>`;
                this.sendEmail(admin.email, "[Presensi] Eskalasi SLA: Review Tertunda > 3 Hari", html).catch(() => {});
            }
        } catch (error) {
            console.error("[NotificationService.notifyAdminEscalations] Error:", error.message);
        }
    }

    /**
     * Auto-retention cleanup: remove read notifications older than N days
     */
    async cleanupOldNotifications(retentionDays = 30) {
        try {
            await this.ensureTable();
            const cutoff = new Date();
            cutoff.setDate(cutoff.getDate() - retentionDays);
            const removed = await Notification.destroy({
                where: {
                    is_read: true,
                    created_at: { [Op.lt]: cutoff },
                },
            });
            if (removed > 0) {
                console.log(`[NotificationService] Cleaned up ${removed} old read notifications.`);
            }
        } catch (error) {
            console.error("[NotificationService.cleanupOldNotifications] Error:", error.message);
        }
    }

    /**
     * Send daily digest email to ALL supervisors summarizing pending logbooks in their division.
     */
    async sendLogbookDigest() {
        if (!this.isReady || !this.transporter) {
            return;
        }

        try {
            const supervisors = await User.findAll({
                where: { role: "supervisor", is_active: true, division_id: { [Op.ne]: null } },
                attributes: ["id", "name", "email", "division_id"],
                raw: true,
            });

            if (supervisors.length === 0) return;

            let totalSent = 0;

            for (const supervisor of supervisors) {
                const pendingLogbooks = await Logbook.findAll({
                    where: { status: "pending" },
                    include: [
                        {
                            model: User,
                            as: "user",
                            where: { division_id: supervisor.division_id, is_active: true },
                            attributes: ["id", "name"],
                        },
                    ],
                    order: [["date", "ASC"]],
                    limit: 50,
                });

                if (pendingLogbooks.length === 0) continue;

                const byUser = {};
                for (const lb of pendingLogbooks) {
                    const userName = lb.user?.name || "Unknown";
                    if (!byUser[userName]) byUser[userName] = [];
                    byUser[userName].push({ date: lb.date, activity: lb.activity });
                }

                const totalCount = pendingLogbooks.length;
                const todayStr = new Date().toLocaleDateString("id-ID", {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                    timeZone: "Asia/Jakarta",
                });

                const rows = Object.entries(byUser)
                    .map(([name, entries]) => {
                        const entryRows = entries
                            .map(
                                (e) => `<tr>
                                    <td style="padding:8px 12px; border-bottom:1px solid #f0f0f0; color:#555;">${e.date}</td>
                                    <td style="padding:8px 12px; border-bottom:1px solid #f0f0f0;">${e.activity}</td>
                                </tr>`,
                            )
                            .join("");
                        return `<tr>
                            <td colspan="2" style="padding:10px 12px; background:#f8f9fa; font-weight:bold; color:#333; border-top: 2px solid #dee2e6;">
                                ${name} <span style="font-weight:normal; color:#888; font-size:12px;">(${entries.length} logbook)</span>
                            </td>
                        </tr>${entryRows}`;
                    })
                    .join("");

                const subject = `[Presensi] Ringkasan Logbook Pending — ${todayStr}`;
                const html = `
                <div style="font-family: Arial, sans-serif; max-width: 650px; margin: 0 auto; padding: 24px; border: 1px solid #e0e0e0; border-radius: 8px;">
                    <h2 style="color: #4a90e2; border-bottom: 2px solid #f0f0f0; padding-bottom: 12px; margin-top: 0;">Ringkasan Logbook Menunggu Review</h2>
                    <p>Halo <strong>${supervisor.name}</strong>,</p>
                    <p>Terdapat <strong>${totalCount}</strong> logbook menunggu review dari <strong>${Object.keys(byUser).length}</strong> anggota tim Anda:</p>
                    <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
                        <thead>
                            <tr style="background: #4a90e2; color: white;">
                                <th style="padding: 10px 12px; text-align: left; width: 130px;">Tanggal</th>
                                <th style="padding: 10px 12px; text-align: left;">Aktivitas</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                    <p style="margin-top: 20px; color: #555;">Silakan login ke sistem untuk meninjau dan memberikan persetujuan.</p>
                </div>`;

                const sent = await this.sendEmail(supervisor.email, subject, html);
                if (sent) totalSent++;
            }

            console.log(`[DigestEmail] Completed: ${totalSent}/${supervisors.length} supervisors.`);
        } catch (error) {
            console.error("[DigestEmail] Error sending logbook digest:", error.message);
        }
    }
}

const notificationService = new NotificationService();
export default notificationService;
