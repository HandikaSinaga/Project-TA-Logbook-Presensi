import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import axiosInstance from "../../utils/axiosInstance";
import DivisionDirectory from "../../components/division/DivisionDirectory";

const SupervisorDivision = () => {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [division, setDivision] = useState(null);
    const [members, setMembers] = useState([]);

    const fetchDivisionData = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const response = await axiosInstance.get("/supervisor/division");
            setDivision(response.data?.division || null);
            setMembers(response.data?.members || []);
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal memuat data divisi";
            setError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchDivisionData();
    }, [fetchDivisionData]);

    return (
        <DivisionDirectory
            role="supervisor"
            division={division}
            members={members}
            loading={loading}
            error={error}
            onRetry={fetchDivisionData}
            headerAction={
                division && (
                    <Link
                        to="/supervisor/manage-division"
                        className="btn btn-sm btn-primary"
                    >
                        <i className="bi bi-people-fill me-1" aria-hidden="true" />
                        Kelola Anggota
                    </Link>
                )
            }
        />
    );
};

export default SupervisorDivision;
