import React from "react";
import {
    BrowserRouter as Router,
    Routes,
    Route,
} from "react-router-dom";
import { Toaster } from "react-hot-toast";
import PublicRoutes from "./roles/public/PublicRoutes";
import UserRoutes from "./roles/user/UserRoutes";
import SupervisorRoutes from "./roles/supervisor/SupervisorRoutes";
import AdminRoutes from "./roles/admin/AdminRoutes";

const App = () => {
    return (
        <Router>
            <Toaster
                position="top-right"
                gutter={10}
                containerStyle={{
                    zIndex: 2100,
                    top: 16,
                    right: 16,
                    left: 16,
                }}
                toastOptions={{
                    duration: 3500,
                    className: "app-toast-item",
                    style: {
                        background: "var(--bg-surface)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border-subtle)",
                        boxShadow: "var(--shadow-md)",
                        borderRadius: "10px",
                        maxWidth: "min(460px, calc(100vw - 2rem))",
                        width: "fit-content",
                        padding: "10px 14px",
                        fontSize: "0.875rem",
                        lineHeight: 1.45,
                        alignItems: "flex-start",
                        overflowWrap: "anywhere",
                        wordBreak: "break-word",
                    },
                    success: {
                        duration: 3500,
                        iconTheme: {
                            primary: "#157a4f",
                            secondary: "#ffffff",
                        },
                    },
                    error: {
                        duration: 4500,
                        iconTheme: {
                            primary: "#c82838",
                            secondary: "#ffffff",
                        },
                    },
                }}
            />
            <Routes>
                <Route path="/*" element={<PublicRoutes />} />
                <Route path="/user/*" element={<UserRoutes />} />
                <Route path="/supervisor/*" element={<SupervisorRoutes />} />
                <Route path="/admin/*" element={<AdminRoutes />} />
            </Routes>
        </Router>
    );
};

export default App;
