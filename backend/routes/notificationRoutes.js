import express from "express";
import authMiddleware from "../middlewares/auth.js";
import NotificationController from "../controllers/NotificationController.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/", NotificationController.getMyNotifications);
router.get("/unread-count", NotificationController.getUnreadCount);
router.patch("/read-all", NotificationController.markAllAsRead);
router.patch("/:id/read", NotificationController.markAsRead);
router.delete("/:id", NotificationController.deleteNotification);

export default router;
