import { useState, useEffect, useRef, useMemo } from "react";
import axiosInstance from "../../utils/axiosInstance";
import { SUMBER_MAGANG_OPTIONS } from "../../utils/filterUtils";

const AdvancedFilters = ({
    filters,
    setFilters,
    selectedUserIds = [],
    setSelectedUserIds = () => {},
    showDivision = true,
    showPeriode = true,
    showUser = true,
    showSumberMagang = true,
    role = "admin", // "admin" or "supervisor"
    externalUsers = null,
    externalDivisions = null,
    onFilterChange = null, // Optional callback (e.g. reset page to 1)
}) => {
    const [divisions, setDivisions] = useState(
        Array.isArray(externalDivisions) ? externalDivisions : [],
    );
    const [users, setUsers] = useState(
        Array.isArray(externalUsers) ? externalUsers : [],
    );

    // Multi-select user combobox
    const [userSearch, setUserSearch] = useState("");
    const [userDropdownOpen, setUserDropdownOpen] = useState(false);
    const userRef = useRef(null);
    const userInputRef = useRef(null);

    // Single-select division combobox
    const [divisionSearch, setDivisionSearch] = useState("");
    const [divisionDropdownOpen, setDivisionDropdownOpen] = useState(false);
    const divisionRef = useRef(null);
    const divisionInputRef = useRef(null);

    // Single-select periode combobox
    const [periodeSearch, setPeriodeSearch] = useState("");
    const [periodeDropdownOpen, setPeriodeDropdownOpen] = useState(false);
    const periodeRef = useRef(null);
    const periodeInputRef = useRef(null);

    // Keep external props in sync without re-fetching
    useEffect(() => {
        if (Array.isArray(externalUsers)) {
            setUsers(externalUsers);
        }
    }, [externalUsers]);

    useEffect(() => {
        if (Array.isArray(externalDivisions)) {
            setDivisions(externalDivisions);
        }
    }, [externalDivisions]);

    // Fetch users/divisions ONCE on mount only when not supplied externally
    useEffect(() => {
        let cancelled = false;

        const loadMissingData = async () => {
            try {
                if (
                    (showUser || showPeriode || showSumberMagang) &&
                    externalUsers === null
                ) {
                    const userEndpoint =
                        role === "admin"
                            ? "/admin/users"
                            : "/supervisor/division/members";
                    const userResponse = await axiosInstance.get(userEndpoint);
                    let fetchedUsers =
                        userResponse.data?.data || userResponse.data || [];
                    if (role === "supervisor" && fetchedUsers?.users) {
                        fetchedUsers = fetchedUsers.users;
                    }
                    if (!cancelled) {
                        setUsers(
                            Array.isArray(fetchedUsers) ? fetchedUsers : [],
                        );
                    }
                }

                if (
                    showDivision &&
                    role === "admin" &&
                    externalDivisions === null
                ) {
                    const divResponse =
                        await axiosInstance.get("/admin/divisions");
                    const fetchedDivs =
                        divResponse.data?.data || divResponse.data || [];
                    if (!cancelled) {
                        setDivisions(
                            Array.isArray(fetchedDivs) ? fetchedDivs : [],
                        );
                    }
                }
            } catch (error) {
                console.error("Error fetching filter data:", error);
            }
        };

        loadMissingData();
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [role, showDivision, showUser, showPeriode, showSumberMagang]);

    // Click-outside & Escape-key close handler (isolated from API fetching)
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (userRef.current && !userRef.current.contains(event.target)) {
                setUserDropdownOpen(false);
            }
            if (
                divisionRef.current &&
                !divisionRef.current.contains(event.target)
            ) {
                setDivisionDropdownOpen(false);
                setDivisionSearch("");
            }
            if (
                periodeRef.current &&
                !periodeRef.current.contains(event.target)
            ) {
                setPeriodeDropdownOpen(false);
                setPeriodeSearch("");
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                setUserDropdownOpen(false);
                setDivisionDropdownOpen(false);
                setPeriodeDropdownOpen(false);
            }
        };

        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, []);

    // Derived selected division (always in sync with filters.division_id)
    const selectedDivision = useMemo(() => {
        if (!filters.division_id) return null;
        return (
            divisions.find(
                (d) => Number(d.id) === Number(filters.division_id),
            ) || null
        );
    }, [filters.division_id, divisions]);

    // Normalized numeric IDs for safe comparison
    const normalizedSelectedIds = useMemo(
        () => (selectedUserIds || []).map(Number).filter(Boolean),
        [selectedUserIds],
    );

    // Helper: update filters safely (functional update) + prune orphaned users + notify parent
    const updateFilterField = (key, value) => {
        setFilters((prev) => {
            const next = { ...prev, [key]: value };
            // Prune selected users that no longer match the updated cohort filters
            if (
                showUser &&
                normalizedSelectedIds.length > 0 &&
                ["division_id", "periode", "sumber_magang"].includes(key) &&
                users.length > 0
            ) {
                const kept = normalizedSelectedIds.filter((uid) => {
                    const u = users.find((x) => Number(x.id) === uid);
                    if (!u) return true;
                    if (
                        next.division_id &&
                        Number(u.division_id) !== Number(next.division_id)
                    ) {
                        return false;
                    }
                    if (
                        next.periode &&
                        String(u.periode ?? "") !== String(next.periode)
                    ) {
                        return false;
                    }
                    if (
                        next.sumber_magang &&
                        String(u.sumber_magang ?? "") !==
                            String(next.sumber_magang)
                    ) {
                        return false;
                    }
                    return true;
                });
                if (kept.length !== normalizedSelectedIds.length) {
                    setSelectedUserIds(kept);
                }
            }
            return next;
        });
        onFilterChange?.(key, value);
    };

    const updateSelectedUsers = (updater) => {
        setSelectedUserIds((prev) => {
            const next =
                typeof updater === "function" ? updater(prev) : updater;
            return next;
        });
        onFilterChange?.("user_ids");
    };

    // Natural-sorted unique periods
    const allPeriods = useMemo(() => {
        const vals = [
            ...new Set(
                users
                    .map((u) => u.periode)
                    .filter((p) => p !== null && p !== undefined && p !== "")
                    .map(String),
            ),
        ];
        return vals.sort((a, b) =>
            b.localeCompare(a, undefined, { numeric: true, sensitivity: "base" }),
        );
    }, [users]);

    const filteredUsers = useMemo(() => {
        const term = userSearch.toLowerCase().trim();
        return users.filter((u) => {
            const matchSearch =
                !term ||
                u.name?.toLowerCase().includes(term) ||
                u.nip?.toLowerCase().includes(term) ||
                u.email?.toLowerCase().includes(term);
            const notSelected = !normalizedSelectedIds.includes(Number(u.id));
            const matchDivision =
                !filters.division_id ||
                Number(u.division_id) === Number(filters.division_id);
            const matchPeriode =
                !filters.periode ||
                String(u.periode ?? "") === String(filters.periode);
            const matchSumber =
                !filters.sumber_magang ||
                String(u.sumber_magang ?? "") === String(filters.sumber_magang);
            const isUser = u.role === "user";
            return (
                matchSearch &&
                notSelected &&
                matchDivision &&
                matchPeriode &&
                matchSumber &&
                isUser
            );
        });
    }, [
        users,
        userSearch,
        normalizedSelectedIds,
        filters.division_id,
        filters.periode,
        filters.sumber_magang,
    ]);

    const filteredPeriods = useMemo(() => {
        const term = periodeSearch.toLowerCase().trim();
        return allPeriods.filter(
            (p) => !term || p.toLowerCase().includes(term),
        );
    }, [allPeriods, periodeSearch]);

    const filteredDivisions = useMemo(() => {
        const term = divisionSearch.toLowerCase().trim();
        return divisions.filter(
            (d) => !term || d.name?.toLowerCase().includes(term),
        );
    }, [divisions, divisionSearch]);

    // Determine balanced Bootstrap column widths for cohort row
    const cohortVisibleCount = [
        showSumberMagang,
        showPeriode,
        showDivision && role === "admin",
    ].filter(Boolean).length;

    const cohortColClass =
        cohortVisibleCount === 3
            ? "col-12 col-sm-6 col-md-4"
            : cohortVisibleCount === 2
              ? "col-12 col-sm-6"
              : "col-12";

    return (
        <div className="advanced-filters">
            {showUser && (
                <div className="row g-2 mb-2">
                    <div className="col-12">
                        <label className="form-label small fw-semibold mb-1 d-flex align-items-center gap-2">
                            <span>
                                <i
                                    className="bi bi-people me-1 text-primary"
                                    aria-hidden="true"
                                />
                                Filter User Spesifik
                            </span>
                            {normalizedSelectedIds.length > 0 && (
                                <span className="badge text-bg-primary">
                                    {normalizedSelectedIds.length} dipilih
                                </span>
                            )}
                        </label>
                        <div className="position-relative" ref={userRef}>
                            <div
                                className="form-control form-control-sm af-control d-flex flex-wrap gap-1 align-items-center"
                                onClick={() => {
                                    setUserDropdownOpen(true);
                                    userInputRef.current?.focus();
                                }}
                            >
                                {normalizedSelectedIds.map((id) => {
                                    const u = users.find(
                                        (x) => Number(x.id) === id,
                                    );
                                    return (
                                        <span
                                            key={id}
                                            className="badge text-bg-primary d-inline-flex align-items-center gap-1 py-1 px-2 af-chip"
                                        >
                                            <i
                                                className="bi bi-person-fill"
                                                aria-hidden="true"
                                            />
                                            {u ? u.name : `User #${id}`}
                                            <button
                                                type="button"
                                                className="btn-close btn-close-white af-chip-close"
                                                aria-label={`Hapus ${u ? u.name : `User #${id}`}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    updateSelectedUsers((prev) =>
                                                        prev.filter(
                                                            (x) =>
                                                                Number(x) !== id,
                                                        ),
                                                    );
                                                }}
                                            />
                                        </span>
                                    );
                                })}
                                <input
                                    ref={userInputRef}
                                    type="text"
                                    className="af-inline-input flex-grow-1"
                                    placeholder={
                                        normalizedSelectedIds.length === 0
                                            ? "Ketik nama, NIP, atau email untuk memilih user..."
                                            : "Tambah user lain..."
                                    }
                                    value={userSearch}
                                    aria-label="Cari dan pilih user spesifik"
                                    aria-expanded={userDropdownOpen}
                                    onChange={(e) => {
                                        setUserSearch(e.target.value);
                                        setUserDropdownOpen(true);
                                    }}
                                    onFocus={() => setUserDropdownOpen(true)}
                                />
                                {(normalizedSelectedIds.length > 0 ||
                                    userSearch) && (
                                    <button
                                        type="button"
                                        className="btn btn-link p-0 ms-auto text-muted af-clear-btn"
                                        aria-label="Hapus semua pilihan user"
                                        title="Bersihkan pilihan user"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            updateSelectedUsers([]);
                                            setUserSearch("");
                                            setUserDropdownOpen(false);
                                        }}
                                    >
                                        <i
                                            className="bi bi-x-circle"
                                            aria-hidden="true"
                                        />
                                    </button>
                                )}
                            </div>

                            {userDropdownOpen && (
                                <div className="af-dropdown shadow-sm">
                                    {filteredUsers.length === 0 ? (
                                        <div className="px-3 py-2 text-muted small">
                                            <i
                                                className="bi bi-search me-2"
                                                aria-hidden="true"
                                            />
                                            {userSearch
                                                ? `Tidak ada user "${userSearch}"`
                                                : "Semua user yang cocok sudah dipilih / tidak ada data"}
                                        </div>
                                    ) : (
                                        filteredUsers.slice(0, 50).map((u) => (
                                            <button
                                                key={u.id}
                                                type="button"
                                                className="af-option"
                                                onClick={() => {
                                                    updateSelectedUsers(
                                                        (prev) => [
                                                            ...prev,
                                                            Number(u.id),
                                                        ],
                                                    );
                                                    setUserSearch("");
                                                    userInputRef.current?.focus();
                                                }}
                                            >
                                                <span
                                                    className="af-option-avatar"
                                                    aria-hidden="true"
                                                >
                                                    <i className="bi bi-person-fill" />
                                                </span>
                                                <span className="text-start overflow-hidden">
                                                    <span className="d-block fw-semibold small text-truncate">
                                                        {u.name}
                                                    </span>
                                                    <span className="d-block text-muted af-option-sub text-truncate">
                                                        {u.nip && (
                                                            <span className="me-2">
                                                                {u.nip}
                                                            </span>
                                                        )}
                                                        {u.division?.name && (
                                                            <span>
                                                                {
                                                                    u.division
                                                                        .name
                                                                }
                                                            </span>
                                                        )}
                                                    </span>
                                                </span>
                                            </button>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {cohortVisibleCount > 0 && (
                <div className="row g-2 mb-2">
                    {showDivision && role === "admin" && (
                        <div className={cohortColClass}>
                            <label className="form-label small fw-semibold mb-1 d-flex align-items-center gap-2">
                                <span>
                                    <i
                                        className="bi bi-diagram-3 me-1 text-primary"
                                        aria-hidden="true"
                                    />
                                    Divisi
                                </span>
                            </label>
                            <div
                                className="position-relative"
                                ref={divisionRef}
                            >
                                <div
                                    className="form-control form-control-sm af-control d-flex align-items-center gap-1"
                                    onClick={() => {
                                        setDivisionDropdownOpen(true);
                                        divisionInputRef.current?.focus();
                                    }}
                                >
                                    {selectedDivision && (
                                        <span className="badge text-bg-primary d-inline-flex align-items-center gap-1 py-1 px-2 af-chip">
                                            {selectedDivision.name}
                                            <button
                                                type="button"
                                                className="btn-close btn-close-white af-chip-close"
                                                aria-label={`Hapus divisi ${selectedDivision.name}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDivisionSearch("");
                                                    updateFilterField(
                                                        "division_id",
                                                        "",
                                                    );
                                                }}
                                            />
                                        </span>
                                    )}
                                    <input
                                        ref={divisionInputRef}
                                        type="text"
                                        className="af-inline-input flex-grow-1"
                                        placeholder={
                                            selectedDivision
                                                ? ""
                                                : "Semua Divisi..."
                                        }
                                        value={divisionSearch}
                                        aria-label="Filter divisi"
                                        aria-expanded={divisionDropdownOpen}
                                        onChange={(e) => {
                                            setDivisionSearch(e.target.value);
                                            setDivisionDropdownOpen(true);
                                            if (selectedDivision) {
                                                updateFilterField(
                                                    "division_id",
                                                    "",
                                                );
                                            }
                                        }}
                                        onFocus={() =>
                                            setDivisionDropdownOpen(true)
                                        }
                                    />
                                    {(selectedDivision || divisionSearch) && (
                                        <button
                                            type="button"
                                            className="btn btn-link p-0 ms-auto text-muted af-clear-btn"
                                            aria-label="Reset filter divisi"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setDivisionSearch("");
                                                setDivisionDropdownOpen(false);
                                                updateFilterField(
                                                    "division_id",
                                                    "",
                                                );
                                            }}
                                        >
                                            <i
                                                className="bi bi-x-circle"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    )}
                                </div>

                                {divisionDropdownOpen && (
                                    <div className="af-dropdown shadow-sm">
                                        <button
                                            type="button"
                                            className={`af-option af-option-divider ${!filters.division_id ? "is-selected" : ""}`}
                                            onClick={() => {
                                                setDivisionSearch("");
                                                setDivisionDropdownOpen(false);
                                                updateFilterField(
                                                    "division_id",
                                                    "",
                                                );
                                            }}
                                        >
                                            <i
                                                className="bi bi-grid-3x3-gap text-muted"
                                                aria-hidden="true"
                                            />
                                            <span className="small">
                                                Semua Divisi
                                            </span>
                                        </button>
                                        {filteredDivisions.length === 0 ? (
                                            <div className="px-3 py-2 text-muted small">
                                                Tidak ada divisi "
                                                {divisionSearch}"
                                            </div>
                                        ) : (
                                            filteredDivisions.map((d) => {
                                                const active =
                                                    Number(
                                                        filters.division_id,
                                                    ) === Number(d.id);
                                                return (
                                                    <button
                                                        key={d.id}
                                                        type="button"
                                                        className={`af-option ${active ? "is-selected" : ""}`}
                                                        onClick={() => {
                                                            setDivisionSearch(
                                                                "",
                                                            );
                                                            setDivisionDropdownOpen(
                                                                false,
                                                            );
                                                            updateFilterField(
                                                                "division_id",
                                                                String(d.id),
                                                            );
                                                        }}
                                                    >
                                                        <span
                                                            className="af-option-avatar"
                                                            aria-hidden="true"
                                                        >
                                                            <i className="bi bi-diagram-3" />
                                                        </span>
                                                        <span className="small fw-medium text-truncate">
                                                            {d.name}
                                                        </span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {showPeriode && (
                        <div className={cohortColClass}>
                            <label className="form-label small fw-semibold mb-1 d-flex align-items-center gap-2">
                                <span>
                                    <i
                                        className="bi bi-calendar3 me-1 text-primary"
                                        aria-hidden="true"
                                    />
                                    Periode / Batch
                                </span>
                            </label>
                            <div className="position-relative" ref={periodeRef}>
                                <div
                                    className="form-control form-control-sm af-control d-flex align-items-center gap-1"
                                    onClick={() => {
                                        setPeriodeDropdownOpen(true);
                                        periodeInputRef.current?.focus();
                                    }}
                                >
                                    {filters.periode && (
                                        <span className="badge text-bg-primary d-inline-flex align-items-center gap-1 py-1 px-2 af-chip">
                                            Periode {filters.periode}
                                            <button
                                                type="button"
                                                className="btn-close btn-close-white af-chip-close"
                                                aria-label={`Hapus periode ${filters.periode}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setPeriodeSearch("");
                                                    updateFilterField(
                                                        "periode",
                                                        "",
                                                    );
                                                }}
                                            />
                                        </span>
                                    )}
                                    <input
                                        ref={periodeInputRef}
                                        type="text"
                                        className="af-inline-input flex-grow-1"
                                        placeholder={
                                            filters.periode
                                                ? ""
                                                : "Semua Periode..."
                                        }
                                        value={periodeSearch}
                                        aria-label="Filter periode"
                                        aria-expanded={periodeDropdownOpen}
                                        onChange={(e) => {
                                            setPeriodeSearch(e.target.value);
                                            setPeriodeDropdownOpen(true);
                                            if (filters.periode) {
                                                updateFilterField(
                                                    "periode",
                                                    "",
                                                );
                                            }
                                        }}
                                        onFocus={() =>
                                            setPeriodeDropdownOpen(true)
                                        }
                                    />
                                    {(filters.periode || periodeSearch) && (
                                        <button
                                            type="button"
                                            className="btn btn-link p-0 ms-auto text-muted af-clear-btn"
                                            aria-label="Reset filter periode"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setPeriodeSearch("");
                                                setPeriodeDropdownOpen(false);
                                                updateFilterField(
                                                    "periode",
                                                    "",
                                                );
                                            }}
                                        >
                                            <i
                                                className="bi bi-x-circle"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    )}
                                </div>

                                {periodeDropdownOpen && (
                                    <div className="af-dropdown shadow-sm">
                                        <button
                                            type="button"
                                            className={`af-option af-option-divider ${!filters.periode ? "is-selected" : ""}`}
                                            onClick={() => {
                                                setPeriodeSearch("");
                                                setPeriodeDropdownOpen(false);
                                                updateFilterField(
                                                    "periode",
                                                    "",
                                                );
                                            }}
                                        >
                                            <i
                                                className="bi bi-calendar-event text-muted"
                                                aria-hidden="true"
                                            />
                                            <span className="small">
                                                Semua Periode
                                            </span>
                                        </button>
                                        {filteredPeriods.length === 0 ? (
                                            <div className="px-3 py-2 text-muted small">
                                                {periodeSearch
                                                    ? `Tidak ada periode "${periodeSearch}"`
                                                    : "Belum ada data periode"}
                                            </div>
                                        ) : (
                                            filteredPeriods.map((period) => {
                                                const active =
                                                    String(
                                                        filters.periode ?? "",
                                                    ) === period;
                                                return (
                                                    <button
                                                        key={period}
                                                        type="button"
                                                        className={`af-option ${active ? "is-selected" : ""}`}
                                                        onClick={() => {
                                                            setPeriodeSearch(
                                                                "",
                                                            );
                                                            setPeriodeDropdownOpen(
                                                                false,
                                                            );
                                                            updateFilterField(
                                                                "periode",
                                                                period,
                                                            );
                                                        }}
                                                    >
                                                        <span
                                                            className="af-option-avatar"
                                                            aria-hidden="true"
                                                        >
                                                            <i className="bi bi-calendar3" />
                                                        </span>
                                                        <span className="small fw-medium">
                                                            Periode {period}
                                                        </span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {showSumberMagang && (
                        <div className={cohortColClass}>
                            <label className="form-label small fw-semibold mb-1">
                                <i
                                    className="bi bi-building me-1 text-primary"
                                    aria-hidden="true"
                                />
                                Sumber Magang
                            </label>
                            <select
                                className="form-select form-select-sm"
                                value={filters.sumber_magang || ""}
                                onChange={(e) =>
                                    updateFilterField(
                                        "sumber_magang",
                                        e.target.value,
                                    )
                                }
                            >
                                <option value="">Semua Sumber</option>
                                {SUMBER_MAGANG_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default AdvancedFilters;
