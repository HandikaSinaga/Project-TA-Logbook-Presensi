/**
 * Theme-aware confirmation dialog using Cobalt & Ice CSS variables.
 * Supports Escape key and backdrop click dismissal.
 */
export const confirmDialog = (message, options = {}) => {
    const {
        title = options.type === "danger"
            ? "Konfirmasi Diperlukan"
            : options.type === "info"
            ? "Mohon Konfirmasi"
            : "Apakah Anda yakin?",
        confirmText = "Ya",
        cancelText = "Batal",
        type = "warning",
    } = options;

    return new Promise((resolve) => {
        const variants = {
            warning: {
                btnBg: "var(--warning)",
                btnHover: "var(--warning-hover)",
                iconClass: "bi-exclamation-triangle-fill",
                iconBg: "var(--warning-soft)",
                iconColor: "var(--warning-soft-text)",
            },
            danger: {
                btnBg: "var(--danger)",
                btnHover: "var(--danger-hover)",
                iconClass: "bi-exclamation-octagon-fill",
                iconBg: "var(--danger-soft)",
                iconColor: "var(--danger-soft-text)",
            },
            info: {
                btnBg: "var(--primary)",
                btnHover: "var(--primary-hover)",
                iconClass: "bi-check-circle-fill",
                iconBg: "var(--primary-soft)",
                iconColor: "var(--primary-soft-text)",
            },
        };

        const v = variants[type] || variants.info;

        const container = document.createElement("div");
        container.setAttribute("role", "dialog");
        container.setAttribute("aria-modal", "true");
        container.style.cssText = `
            position: fixed;
            inset: 0;
            z-index: 10000;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 1rem;
        `;

        const backdrop = document.createElement("div");
        backdrop.style.cssText = `
            position: absolute;
            inset: 0;
            background-color: var(--backdrop-bg, rgba(11, 18, 32, 0.55));
            z-index: 1040;
        `;

        let closed = false;
        const cleanup = (result) => {
            if (closed) return;
            closed = true;
            window.removeEventListener("keydown", handleKeyDown);
            if (container.parentNode) {
                document.body.removeChild(container);
            }
            resolve(result);
        };

        const handleKeyDown = (e) => {
            if (e.key === "Escape") cleanup(false);
        };
        window.addEventListener("keydown", handleKeyDown);

        backdrop.onclick = () => cleanup(false);

        const modal = document.createElement("div");
        modal.style.cssText = `
            position: relative;
            width: 440px;
            max-width: 100%;
            background-color: var(--bg-surface, #ffffff);
            color: var(--text-primary, #111c33);
            border: 1px solid var(--border-subtle, #dce5f4);
            border-radius: var(--radius-xl, 18px);
            box-shadow: var(--shadow-modal, 0 20px 48px rgba(11, 18, 32, 0.22));
            padding: 1.5rem;
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            z-index: 1050;
            font-family: var(--font-sans, sans-serif);
        `;

        modal.onclick = (e) => e.stopPropagation();

        const escapeHtml = (str) =>
            String(str ?? "")
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#39;");

        modal.innerHTML = `
            <div style="
                width: 48px;
                height: 48px;
                border-radius: 12px;
                background-color: ${v.iconBg};
                color: ${v.iconColor};
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 1.35rem;
                margin-bottom: 1rem;
            "><i class="bi ${v.iconClass}" aria-hidden="true"></i></div>
            <h4 style="
                margin: 0 0 0.5rem;
                font-weight: 700;
                color: var(--text-primary, #111c33);
                font-size: 1.15rem;
            ">${escapeHtml(title)}</h4>
            <p style="
                margin: 0 0 1.5rem;
                color: var(--text-secondary, #475874);
                font-size: 0.92rem;
                line-height: 1.55;
            ">${escapeHtml(message)}</p>
            <div style="
                width: 100%;
                display: flex;
                justify-content: center;
                gap: 0.65rem;
                flex-wrap: wrap;
            ">
                <button id="confirmCancelBtn" type="button" style="
                    flex: 1 1 120px;
                    min-height: 44px;
                    padding: 0.55rem 1.25rem;
                    background-color: var(--bg-surface-subtle, #f7fafe);
                    border: 1px solid var(--border-strong, #b8c8e0);
                    border-radius: 10px;
                    color: var(--text-primary, #111c33);
                    font-size: 0.92rem;
                    font-weight: 600;
                    cursor: pointer;
                ">${cancelText}</button>
                <button id="confirmOkBtn" type="button" style="
                    flex: 1 1 120px;
                    min-height: 44px;
                    padding: 0.55rem 1.25rem;
                    background-color: ${v.btnBg};
                    border: 1px solid ${v.btnBg};
                    border-radius: 10px;
                    color: #ffffff;
                    font-size: 0.92rem;
                    font-weight: 600;
                    cursor: pointer;
                ">${confirmText}</button>
            </div>
        `;

        const cancelBtn = modal.querySelector("#confirmCancelBtn");
        const okBtn = modal.querySelector("#confirmOkBtn");

        cancelBtn.onmouseover = () => {
            cancelBtn.style.backgroundColor = "var(--bg-surface-hover)";
        };
        cancelBtn.onmouseout = () => {
            cancelBtn.style.backgroundColor = "var(--bg-surface-subtle)";
        };
        cancelBtn.onclick = () => cleanup(false);

        okBtn.onmouseover = () => {
            okBtn.style.backgroundColor = v.btnHover;
            okBtn.style.borderColor = v.btnHover;
        };
        okBtn.onmouseout = () => {
            okBtn.style.backgroundColor = v.btnBg;
            okBtn.style.borderColor = v.btnBg;
        };
        okBtn.onclick = () => cleanup(true);

        container.appendChild(backdrop);
        container.appendChild(modal);
        document.body.appendChild(container);
        okBtn.focus();
    });
};

export const confirmDelete = (itemName = "item ini") => {
    return confirmDialog("Aksi ini tidak dapat dibatalkan. Lanjutkan?", {
        title: `Hapus ${itemName}?`,
        confirmText: "Ya, hapus",
        cancelText: "Batal",
        type: "danger",
    });
};

export const confirmApprove = (message = "Lanjutkan persetujuan?") => {
    return confirmDialog(message, {
        title: "Setujui Pengajuan",
        confirmText: "Ya, setujui",
        cancelText: "Batal",
        type: "info",
    });
};

export const confirmReject = (
    message = "Apakah Anda yakin ingin menolak pengajuan ini?",
) => {
    return confirmDialog(message, {
        title: "Tolak Pengajuan",
        confirmText: "Ya, tolak",
        cancelText: "Batal",
        type: "danger",
    });
};
