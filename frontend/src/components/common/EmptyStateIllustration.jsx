import emptyStudentImg from "../../assets/images/emptyStudent.png";
import emptyJourneyImg from "../../assets/images/emptyJourney.png";
import successModalImg from "../../assets/images/successModal.png";
import reportImg from "../../assets/images/report.png";

const VARIANT_IMAGES = {
    search: emptyStudentImg,
    work: emptyJourneyImg,
    done: successModalImg,
    alert: reportImg,
};

const EmptyStateIllustration = ({
    variant = "search",
    title = "",
    subtitle = "",
    maxWidth = 128,
    action = null,
    compact = false,
}) => {
    const src = VARIANT_IMAGES[variant] || emptyStudentImg;

    return (
        <div className={`text-center ${compact ? "py-3 px-2" : "py-5 px-3"}`}>
            <div className="mb-3">
                <span className="app-illustration-frame">
                    <img
                        src={src}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        className="app-illustration-img"
                        style={{ width: `${maxWidth}px` }}
                    />
                </span>
            </div>
            {title && (
                <div
                    className={`${compact ? "small fw-semibold" : "fw-semibold mb-1"}`}
                >
                    {title}
                </div>
            )}
            {subtitle && (
                <p
                    className="text-muted small mb-0 mx-auto"
                    style={{ maxWidth: "380px" }}
                >
                    {subtitle}
                </p>
            )}
            {action && <div className="mt-3">{action}</div>}
        </div>
    );
};

export default EmptyStateIllustration;
