import React, { useState } from "react";
import Navbar from "./UserNavbar";
import SideNav from "./UserSideNav";
import AppFooter from "../../common/AppFooter";
import AppBreadcrumb from "../../common/AppBreadcrumb";

const UserLayout = ({ children }) => {
    const [sidebarOpen, setSidebarOpen] = useState(false);

    return (
        <div className="admin-page user-page portal-shell">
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
                    <AppBreadcrumb role="user" />
                    {children}
                </main>
                <AppFooter roleLabel="Portal Karyawan" />
            </div>
        </div>
    );
};

export default UserLayout;
