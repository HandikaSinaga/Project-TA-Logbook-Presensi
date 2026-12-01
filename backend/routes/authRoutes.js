import express from "express";
import AuthController from "../controllers/AuthController.js";
import authMiddleware from "../middlewares/auth.js";
import { authRateLimiter } from "../middlewares/rateLimiter.js";

const router = express.Router();

// Public routes (protected by strict auth rate limiter)
router.post("/login", authRateLimiter, AuthController.login);
router.post("/register", authRateLimiter, AuthController.register);
router.post("/google-idtoken", authRateLimiter, AuthController.googleLogin);

// Protected routes
router.post("/logout", authMiddleware, AuthController.logout);
router.get("/me", authMiddleware, AuthController.getCurrentUser);
router.post("/refresh", authRateLimiter, AuthController.refreshToken);

export default router;
