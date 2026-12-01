// Store auth in localStorage so opening any menu in a new tab stays logged in.
// Session lifetime (1d vs 30d) is enforced by the JWT exp claim from the backend.
const migrateLegacySessionAuth = () => {
    const legacyToken = sessionStorage.getItem("token");
    const legacyUser = sessionStorage.getItem("user");
    if (legacyToken && !localStorage.getItem("token")) {
        localStorage.setItem("token", legacyToken);
        if (legacyUser) {
            localStorage.setItem("user", legacyUser);
        }
        sessionStorage.removeItem("token");
        sessionStorage.removeItem("user");
    }
};

export const setAuthData = (token, user) => {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("user");
};

export const getStorageToken = () => {
    migrateLegacySessionAuth();
    return localStorage.getItem("token") || sessionStorage.getItem("token");
};

export const getStorageUser = () => {
    migrateLegacySessionAuth();
    const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
    return userStr ? JSON.parse(userStr) : null;
};

// Raw string user for backward compatibility in some files
export const getStorageUserString = () => {
    migrateLegacySessionAuth();
    return localStorage.getItem("user") || sessionStorage.getItem("user");
};

export const updateStorageToken = (token) => {
    localStorage.setItem("token", token);
    sessionStorage.removeItem("token");
};

export const updateStorageUser = (user) => {
    localStorage.setItem("user", JSON.stringify(user));
    sessionStorage.removeItem("user");
};

export const syncStorageUserProfile = (patch) => {
    try {
        const current = getStorageUser() || {};
        const merged = { ...current, ...patch };
        updateStorageUser(merged);
        window.dispatchEvent(
            new CustomEvent("profile-updated", { detail: merged }),
        );
        window.dispatchEvent(new Event("storage"));
        return merged;
    } catch (err) {
        console.error("Failed to sync user profile to storage:", err);
        return null;
    }
};

export const clearStorage = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("user");
};
