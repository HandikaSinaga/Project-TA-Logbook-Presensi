import React, { useState } from "react";
import Navbar from "./SupervisorNavbar";
import SideNav from "./SupervisorSideNav";
import AppFooter from "../../common/AppFooter";
import AppBreadcrumb from "../../common/AppBreadcrumb";

const SupervisorLayout = ({ children }) => {
    const [sidebarOpen, setSidebarOpen] = useState(false);

    return (
        <div className="admin-page supervisor-page portal-shell">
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
                    <AppBreadcrumb role="supervisor" />
                    {children}
                </main>
                <AppFooter roleLabel="Portal Supervisor" />
            </div>
        </div>
    );
};

export default SupervisorLayout;
