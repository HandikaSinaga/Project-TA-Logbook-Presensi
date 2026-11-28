import models from "../models/index.js";

const { Notification, User } = models;

class NotificationController {
    // GET /api/notifications
    async getMyNotifications(req, res) {
        try {
            const userId = req.user.id;
            const unreadOnly = req.query.unread_only === "true";
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
            const offset = (page - 1) * limit;

            const where = { user_id: userId };
            if (unreadOnly) {
                where.is_read = false;
            }

            const [notifications, totalRecords, unreadCount] = await Promise.all([
                Notification.findAll({
                    where,
                    include: [
                        {
                            model: User,
                            as: "actor",
                            attributes: ["id", "name", "role", "avatar"],
                            required: false,
                        },
                    ],
                    order: [["created_at", "DESC"]],
                    limit,
                    offset,
                }),
                Notification.count({ where }),
                Notification.count({ where: { user_id: userId, is_read: false } }),
            ]);

            const totalPages = Math.ceil(totalRecords / limit);

            res.json({
                success: true,
                data: notifications,
                unread_count: unreadCount,
                pagination: {
                    page,
                    limit,
                    total_records: totalRecords,
                    total_pages: totalPages,
                    has_next: page < totalPages,
                    has_prev: page > 1,
                },
            });
        } catch (error) {
            console.error("[NotificationController.getMyNotifications] Error:", error.message);
            res.status(500).json({
                success: false,
                message: "Gagal memuat notifikasi",
            });
        }
    }

    // GET /api/notifications/unread-count
    async getUnreadCount(req, res) {
        try {
            const unreadCount = await Notification.count({
                where: { user_id: req.user.id, is_read: false },
            });
            res.json({
                success: true,
                unread_count: unreadCount,
            });
        } catch (error) {
            console.error("[NotificationController.getUnreadCount] Error:", error.message);
            res.status(500).json({
                success: false,
                message: "Gagal memuat jumlah notifikasi",
            });
        }
    }

    // PATCH /api/notifications/:id/read
    async markAsRead(req, res) {
        try {
            const notification = await Notification.findOne({
                where: { id: req.params.id, user_id: req.user.id },
            });

            if (!notification) {
                return res.status(404).json({
                    success: false,
                    message: "Notifikasi tidak ditemukan",
                });
            }

            if (!notification.is_read) {
                await notification.update({
                    is_read: true,
                    read_at: new Date(),
                });
            }

            const unreadCount = await Notification.count({
                where: { user_id: req.user.id, is_read: false },
            });

            res.json({
                success: true,
                data: notification,
                unread_count: unreadCount,
            });
        } catch (error) {
            console.error("[NotificationController.markAsRead] Error:", error.message);
            res.status(500).json({
                success: false,
                message: "Gagal memperbarui status notifikasi",
            });
        }
    }

    // PATCH /api/notifications/read-all
    async markAllAsRead(req, res) {
        try {
            await Notification.update(
                { is_read: true, read_at: new Date() },
                { where: { user_id: req.user.id, is_read: false } },
            );

            res.json({
                success: true,
                message: "Semua notifikasi ditandai sudah dibaca",
                unread_count: 0,
            });
        } catch (error) {
            console.error("[NotificationController.markAllAsRead] Error:", error.message);
            res.status(500).json({
                success: false,
                message: "Gagal menandai semua notifikasi",
            });
        }
    }

    // DELETE /api/notifications/:id
    async deleteNotification(req, res) {
        try {
            const deleted = await Notification.destroy({
                where: { id: req.params.id, user_id: req.user.id },
            });

            if (!deleted) {
                return res.status(404).json({
                    success: false,
                    message: "Notifikasi tidak ditemukan",
                });
            }

            const unreadCount = await Notification.count({
                where: { user_id: req.user.id, is_read: false },
            });

            res.json({
                success: true,
                message: "Notifikasi dihapus",
                unread_count: unreadCount,
            });
        } catch (error) {
            console.error("[NotificationController.deleteNotification] Error:", error.message);
            res.status(500).json({
                success: false,
                message: "Gagal menghapus notifikasi",
            });
        }
    }
}

export default new NotificationController();
