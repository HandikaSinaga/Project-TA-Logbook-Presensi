// Auto-detect API URL based on environment
// Production: /api (via Nginx proxy)
// Development: http://localhost:3001/api (direct backend)
export const API_URL =
    import.meta.env.MODE === "production"
        ? "/api"
        : "http://localhost:3001/api";

export const ROLES = {
    USER: "user",
    SUPERVISOR: "supervisor",
    ADMIN: "admin",
};

export const slugify = (text) => {
    if (!text) {
        return "";
    }

    return text
        .toString()
        .toLowerCase()
        .trim()
        .replace(/\s+/g, "-")
        .replace(/[^\w\-]+/g, "")
        .replace(/\-\-+/g, "-");
};

export const unSlugify = (text) => {
    if (!text) {
        return "";
    }

    return text
        .toString()
        .toLowerCase()
        .replace(/-/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());
};

export const formatDate = (date) => {
    return new Date(date).toLocaleDateString("id-ID", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "long",
        day: "numeric",
    });
};

export const formatTime = (date) => {
    return new Date(date)
        .toLocaleTimeString("id-ID", {
            timeZone: "Asia/Jakarta",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        })
        .replace(/\./g, ":");
};

export const getDefaultAvatarUrl = (name = "User", size = 160) => {
    return `https://ui-avatars.com/api/?name=${encodeURIComponent(
        name || "User",
    )}&background=1b8ce2&color=ffffff&bold=true&size=${size}`;
};

export const getAvatarUrl = (user, size = 160) => {
    if (!user) {
        return getDefaultAvatarUrl("User", size);
    }
    if (user.avatar) {
        if (user.avatar.startsWith("http")) {
            return user.avatar;
        }
        return `${API_URL.replace("/api", "")}${user.avatar}`;
    }
    return getDefaultAvatarUrl(user.name || "User", size);
};

export const getImageUrl = (imagePath) => {
    if (!imagePath) return null;
    if (imagePath.startsWith("http")) {
        return imagePath;
    }
    return `${API_URL.replace("/api", "")}${imagePath}`;
};
