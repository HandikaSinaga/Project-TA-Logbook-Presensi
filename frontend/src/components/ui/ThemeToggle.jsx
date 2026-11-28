import React from "react";
import { useTheme } from "../../context/ThemeContext";
import { Button } from "react-bootstrap";

const ThemeToggle = ({ onHero = false }) => {
    const { isDarkMode, toggleTheme } = useTheme();

    return (
        <Button
            type="button"
            variant="link"
            className={`theme-toggle-btn ${isDarkMode ? "dark" : "light"} ${
                onHero ? "on-hero" : ""
            }`}
            onClick={toggleTheme}
            title={isDarkMode ? "Ganti ke Mode Terang" : "Ganti ke Mode Gelap"}
            aria-label={
                isDarkMode ? "Ganti ke Mode Terang" : "Ganti ke Mode Gelap"
            }
            aria-pressed={isDarkMode}
        >
            {isDarkMode ? (
                <i className="bi bi-sun-fill fs-5" aria-hidden="true"></i>
            ) : (
                <i className="bi bi-moon-stars-fill fs-5" aria-hidden="true"></i>
            )}
        </Button>
    );
};

export default ThemeToggle;
