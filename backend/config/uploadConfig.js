/**
 * Upload Configuration - ORGANIZED SYSTEM
 *
 * This file provides upload middleware using the organized folder structure
 * from uploadHelper.js. All files are stored in hierarchical paths:
 *
 * - Attendance: public/uploads/attendance/{year}/{month}/division-{id}/
 * - Leave: public/uploads/leave/{year}/{month}/division-{id}/
 * - Logbook: public/uploads/logbook/{year}/{month}/division-{id}/
 * - Avatars: public/uploads/avatars/division-{id}/
 *
 * Benefits:
 * - Scalable: Millions of files organized by date and division
 * - Maintainable: Easy to find, backup, or clean up specific periods
 * - Performant: Prevents filesystem slowdown from too many files in one folder
 */

import multer from "multer";
import { createUploadMiddleware, imageFileFilter } from "../utils/uploadHelper.js";

// Attendance photo uploads (check-in/check-out photos)
export const uploadAttendancePhoto = createUploadMiddleware(
    "attendance",
    "photo",
    {
        limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    }
);

// Leave attachment uploads (sick notes, documents)
export const uploadLeaveAttachment = createUploadMiddleware(
    "leave",
    "attachment",
    {
        limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    }
);

// Logbook attachment uploads (daily reports, images)
export const uploadLogbookAttachment = createUploadMiddleware(
    "logbook",
    "attachment",
    {
        limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    }
);

// User avatar/profile photo uploads (in-memory so ProfileController validates & optimizes with Sharp)
const avatarMulter = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB raw upload before optimization
    fileFilter: imageFileFilter,
}).single("avatar");

export const uploadProfilePhoto = (req, res, next) => {
    avatarMulter(req, res, (err) => {
        if (!err) return next();

        if (err instanceof multer.MulterError) {
            if (err.code === "LIMIT_FILE_SIZE") {
                return res.status(400).json({
                    success: false,
                    message: "Ukuran file foto maksimal 5MB.",
                });
            }
            return res.status(400).json({
                success: false,
                message: `Gagal mengunggah file: ${err.message}`,
            });
        }

        return res.status(400).json({
            success: false,
            message:
                err.message ||
                "Format file tidak didukung. Gunakan JPG, PNG, GIF, atau WEBP.",
        });
    });
};

// Alias for consistency
export const uploadAvatar = uploadProfilePhoto;

export default {
    uploadAttendancePhoto,
    uploadLeaveAttachment,
    uploadLogbookAttachment,
    uploadProfilePhoto,
    uploadAvatar,
};
