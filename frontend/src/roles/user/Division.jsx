import { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import axiosInstance from "../../utils/axiosInstance";
import DivisionDirectory from "../../components/division/DivisionDirectory";

const UserDivision = () => {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [division, setDivision] = useState(null);
    const [members, setMembers] = useState([]);

    const fetchDivisionData = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const response = await axiosInstance.get(
                "/user/divisions/my-division",
            );
            const divisionData = response.data?.data || null;
            setDivision(divisionData);
            setMembers(divisionData?.members || []);
        } catch (err) {
            const msg =
                err.response?.data?.message ||
                "Gagal memuat data kelompok divisi";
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
            role="user"
            division={division}
            members={members}
            loading={loading}
            error={error}
            onRetry={fetchDivisionData}
        />
    );
};

export default UserDivision;
