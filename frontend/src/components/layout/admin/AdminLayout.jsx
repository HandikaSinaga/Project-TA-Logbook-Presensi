import React, { useState } from "react";
import Navbar from "./AdminNavbar";
import SideNav from "./AdminSideNav";
import AppFooter from "../../common/AppFooter";
import AppBreadcrumb from "../../common/AppBreadcrumb";

const AdminLayout = ({ children }) => {
    const [sidebarOpen, setSidebarOpen] = useState(false);

    return (
        <div className="admin-page portal-shell">
            <SideNav
                isOpen={sidebarOpen}
                onClose={() => setSidebarOpen(false)}
            />
            <div className="portal-main">
                <Navbar
                    sidebarOpen={sidebarOpen}
                    onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
                />
                <main className="admin-content">
                    <AppBreadcrumb role="admin" />
                    {children}
                </main>
                <AppFooter roleLabel="Portal Admin" />
            </div>
        </div>
    );
};

export default AdminLayout;
