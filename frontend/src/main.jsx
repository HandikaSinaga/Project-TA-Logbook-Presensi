import React from "react";
import ReactDOM from "react-dom/client";
import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap-icons/font/bootstrap-icons.css";
import "./assets/styles/theme.css";
import "./assets/styles/index.css";
import "./assets/styles/admin.css";
import "./assets/styles/darkmode.css";
import "react-loading-skeleton/dist/skeleton.css";
import { ThemeProvider } from "./context/ThemeContext.jsx";
import App from "./App.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
        <ThemeProvider>
            <App />
        </ThemeProvider>
    </React.StrictMode>
);
