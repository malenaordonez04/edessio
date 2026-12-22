import React, { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import axios from "axios";
import type { RootState } from "../app/store";
import { capitalize, translateModality } from "../utils/textFormatters";
import {
    MdDashboard,
    MdReportProblem,
    MdPayment,
    MdSchool,
    MdRefresh,
    MdPeople,
    MdAttachMoney,
    MdVerifiedUser,
    MdCheckCircle,
    MdCancel,
    MdOpenInNew,
    MdAccessTime,
    MdDoneAll,
    MdInfoOutline,
    MdSearch,
    MdClose,
    MdCalendarToday,
    MdVisibility,
    MdLocationOn,
    MdEmail
} from "react-icons/md";
import { API_BASE_URL } from "../config/api";

type AdminTab = "metrics" | "users" | "disputes" | "payments" | "tutors";
type UserRole = "student" | "tutor" | "admin";
type ModalityType = "in-person" | "remote" | "hybrid";
type PayoutStatus = "held" | "released" | "frozen" | "refunded";
type VerificationStatus = "pending" | "approved" | "rejected";
type BookingStatus =
    | "pending"
    | "awaiting_payment"
    | "confirmed"
    | "awaiting_confirmation"
    | "completed"
    | "disputed"
    | "rejected"
    | "cancelled";

interface AdminMetrics {
    users: {
        total: number;
        students: number;
        tutors: number;
        admins: number;
        tutorsPending: number;
        tutorsApproved: number;
        tutorsRejected: number;
    };
    bookings: {
        total: number;
        pending: number;
        awaiting_payment: number;
        confirmed: number;
        awaiting_confirmation: number;
        completed: number;
        disputed: number;
        rejected: number;
        cancelled: number;
    };
    payments: {
        count: number;
        totalCollected: number;
        heldGross: number;
        heldCommission: number;
        heldTutor: number;
        releasedGross: number;
        releasedCommission: number;
        releasedTutor: number;
        frozenGross: number;
        frozenCommission: number;
        frozenTutor: number;
        refundedGross: number;
    };
}

interface PaymentRow {
    _id: string;
    grossAmount: number;
    commissionAmount: number;
    tutorAmount: number;
    cardBrand: string;
    cardLast4: string;
    transactionId: string;
    payoutStatus: PayoutStatus;
    paidAt?: string;
    releasedAt?: string;
    refundedAt?: string;
    booking?: {
        _id: string;
        subject: string;
        date: string;
        dayName: string;
        timeSlot: string;
        status: string;
        completedBy?: string;
    };
    student?: { _id?: string; name: string; email: string };
    tutor?: { _id?: string; name: string; email: string };
}

interface DisputeRow {
    _id: string;
    subject: string;
    date: string;
    dayName: string;
    timeSlot: string;
    status: string;
    priceSnapshot?: number;
    disputeReason?: string;
    disputeOpenedAt?: string;
    disputeResolution?: string;
    disputeOpenedBy?: { _id: string; name: string; email: string; role: string };
    student?: { _id: string; name: string; email: string };
    tutor?: { _id: string; name: string; email: string };
    payment?: PaymentRow | null;
}

interface TutorRow {
    _id: string;
    name: string;
    email: string;
    profilePicture?: string;
    modality?: ModalityType;
    location?: string;
    price?: number;
    cvUrl?: string;
    verificationStatus?: VerificationStatus;
    subjects?: Array<{ _id: string; name: string }>;
    createdAt?: string;
}

interface AdminUserStats {
    totalBookings: number;
    completedBookings: number;
    activeBookings: number;
    disputedBookings: number;
    cancelledOrRejectedBookings: number;
    totalSpent: number;
    totalRefunded: number;
    totalEarnedReleased: number;
    totalEarnedHeld: number;
    lastActivityAt: string;
}

interface AdminUserRow {
    _id: string;
    name: string;
    email: string;
    role: UserRole;
    profilePicture?: string;
    location?: string;
    modality?: ModalityType;
    bio?: string;
    price?: number;
    cvUrl?: string;
    verificationStatus?: VerificationStatus;
    subjects?: Array<{ _id: string; name: string }>;
    preferences?: {
        modality?: ModalityType | "any";
        maxPrice?: number;
        subjects?: Array<{ _id: string; name: string }>;
    };
    createdAt?: string;
    stats: AdminUserStats;
}

interface UserBookingRecord {
    _id: string;
    subject: string;
    date: string;
    dayName: string;
    timeSlot: string;
    priceSnapshot?: number;
    status: BookingStatus;
    reason?: string;
    completedBy?: "pin" | "student" | "auto_48h" | "admin";
    completedAt?: string;
    disputeReason?: string;
    disputeOpenedAt?: string;
    disputeResolution?: string;
    disputeOpenedBy?: { _id: string; name: string; email: string; role: string };
    student?: { _id: string; name: string; email: string; profilePicture?: string };
    tutor?: { _id: string; name: string; email: string; profilePicture?: string; price?: number };
    payment?: PaymentRow | null;
    createdAt?: string;
}

interface AdminUserDetailResponse {
    user: Omit<AdminUserRow, "stats">;
    summary: {
        totalBookings: number;
        completed: number;
        active: number;
        disputed: number;
        cancelled: number;
        rejected: number;
        totalSpent: number;
        totalRefunded: number;
        earnedReleased: number;
        earnedHeldOrFrozen: number;
        commissionGenerated: number;
    };
    bookings: UserBookingRecord[];
}

const API_BASE = API_BASE_URL;

const formatShortDate = (dateStr?: string): string => {
    if (!dateStr || !dateStr.includes("-")) return "";
    const [, m, d] = dateStr.split("-");
    return `${d}/${m}`;
};

const formatDateOnly = (iso?: string): string => {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });
};

const formatDateTime = (iso?: string): string => {
    if (!iso) return "";
    return new Date(iso).toLocaleString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
};

const resolveFileUrl = (url?: string): string => {
    if (!url) return "";
    return url.startsWith("http") ? url : `${API_BASE}${url}`;
};

const PAYOUT_BADGE_MAP: Record<PayoutStatus, { label: string; cls: string }> = {
    held: { label: "En custodia", cls: "bg-blue-50 text-primary border-blue-200" },
    released: { label: "Liberado", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    frozen: { label: "Congelado", cls: "bg-orange-50 text-orange-700 border-orange-200" },
    refunded: { label: "Reembolsado", cls: "bg-gray-100 text-gray-600 border-gray-200" }
};

const VERIFICATION_BADGE_MAP: Record<VerificationStatus, { label: string; cls: string }> = {
    pending: { label: "Pendiente", cls: "bg-amber-50 text-amber-800 border-amber-200" },
    approved: { label: "Aprobado", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    rejected: { label: "Rechazado", cls: "bg-red-50 text-red-700 border-red-200" }
};

const ROLE_BADGE_MAP: Record<UserRole, { label: string; cls: string }> = {
    student: { label: "Alumno", cls: "bg-sky-50 text-sky-800 border-sky-200" },
    tutor: { label: "Profesor", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
    admin: { label: "Admin", cls: "bg-primary/10 text-primary border-primary/20" }
};

const BOOKING_STATUS_BADGE_MAP: Record<BookingStatus, { label: string; cls: string }> = {
    pending: { label: "Pendiente", cls: "bg-yellow-100 text-yellow-800" },
    awaiting_payment: { label: "Esperando pago", cls: "bg-amber-100 text-amber-800" },
    confirmed: { label: "Confirmada", cls: "bg-green-100 text-green-700" },
    awaiting_confirmation: { label: "Por confirmar (48 hs)", cls: "bg-blue-100 text-primary" },
    completed: { label: "Completada", cls: "bg-emerald-100 text-emerald-800" },
    disputed: { label: "En revisión", cls: "bg-orange-100 text-orange-800" },
    rejected: { label: "No aceptada", cls: "bg-red-100 text-red-700" },
    cancelled: { label: "Cancelada", cls: "bg-gray-200 text-gray-700" }
};

const COMPLETED_BY_LABEL: Record<string, string> = {
    pin: "PIN verificado",
    student: "Confirmada por alumno",
    auto_48h: "Automático (48 hs)",
    admin: "Resolución Admin"
};

const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
    "pending",
    "awaiting_payment",
    "confirmed",
    "awaiting_confirmation"
];

const AdminPage: React.FC = () => {
    const { token } = useSelector((state: RootState) => state.auth);

    const [activeTab, setActiveTab] = useState<AdminTab>("metrics");
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

    const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
    const [users, setUsers] = useState<AdminUserRow[]>([]);
    const [userRoleFilter, setUserRoleFilter] = useState<"" | UserRole>("");
    const [userSearch, setUserSearch] = useState("");

    // Modal de ficha detallada + registro de clases del usuario
    const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
    const [userDetail, setUserDetail] = useState<AdminUserDetailResponse | null>(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [detailError, setDetailError] = useState("");
    const [detailBookingFilter, setDetailBookingFilter] = useState<
        "all" | "active" | "completed" | "disputed" | "closed"
    >("all");

    const [payments, setPayments] = useState<PaymentRow[]>([]);
    const [paymentFilter, setPaymentFilter] = useState<"" | PayoutStatus>("");

    const [disputes, setDisputes] = useState<DisputeRow[]>([]);
    const [disputeScope, setDisputeScope] = useState<"open" | "all">("open");
    const [resolutionInputs, setResolutionInputs] = useState<Record<string, string>>({});
    const [confirmDisputeAction, setConfirmDisputeAction] = useState<{
        bookingId: string;
        decision: "release_to_tutor" | "refund_to_student";
    } | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);

    const [tutors, setTutors] = useState<TutorRow[]>([]);
    const [tutorFilter, setTutorFilter] = useState<"" | VerificationStatus>("");
    const [rejectTutorBox, setRejectTutorBox] = useState<{ tutorId: string; reason: string } | null>(null);

    const showToast = (type: "success" | "error", text: string) => {
        setToast({ type, text });
        setTimeout(() => setToast(null), 4500);
    };

    const fetchAllData = useCallback(
        async (isManualRefresh = false) => {
            if (!token) return;
            if (isManualRefresh) setRefreshing(true);
            else setLoading(true);

            const authConfig = { headers: { Authorization: `Bearer ${token}` } };

            try {
                const [metricsRes, usersRes, paymentsRes, disputesRes, tutorsRes] = await Promise.all([
                    axios.get(`${API_BASE}/api/admin/metrics`, authConfig),
                    axios.get(`${API_BASE}/api/admin/users`, authConfig),
                    axios.get(`${API_BASE}/api/admin/payments`, {
                        ...authConfig,
                        params: paymentFilter ? { status: paymentFilter } : undefined
                    }),
                    axios.get(`${API_BASE}/api/admin/disputes`, {
                        ...authConfig,
                        params: { scope: disputeScope }
                    }),
                    axios.get(`${API_BASE}/api/admin/tutors`, {
                        ...authConfig,
                        params: tutorFilter ? { status: tutorFilter } : undefined
                    })
                ]);

                setMetrics(metricsRes.data);
                setUsers(Array.isArray(usersRes.data) ? usersRes.data : []);
                setPayments(Array.isArray(paymentsRes.data) ? paymentsRes.data : []);
                setDisputes(Array.isArray(disputesRes.data) ? disputesRes.data : []);
                setTutors(Array.isArray(tutorsRes.data) ? tutorsRes.data : []);
            } catch (error: any) {
                showToast(
                    "error",
                    error.response?.data?.message || "No se pudieron cargar los datos de administración."
                );
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [token, paymentFilter, disputeScope, tutorFilter]
    );

    useEffect(() => {
        fetchAllData(false);
    }, [fetchAllData]);

    const openUserDetail = useCallback(
        async (userId?: string) => {
            if (!userId || !token) return;
            setSelectedUserId(userId);
            setUserDetail(null);
            setDetailError("");
            setDetailBookingFilter("all");
            setLoadingDetail(true);

            try {
                const res = await axios.get(`${API_BASE}/api/admin/users/${userId}`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                setUserDetail(res.data);
            } catch (error: any) {
                setDetailError(
                    error.response?.data?.message || "No se pudo cargar el detalle del usuario."
                );
            } finally {
                setLoadingDetail(false);
            }
        },
        [token]
    );

    const closeUserDetail = () => {
        setSelectedUserId(null);
        setUserDetail(null);
        setDetailError("");
    };

    // Permite cerrar el modal con la tecla Escape
    useEffect(() => {
        if (!selectedUserId) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") closeUserDetail();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [selectedUserId]);

    const handleResolveDispute = async (
        bookingId: string,
        decision: "release_to_tutor" | "refund_to_student"
    ) => {
        if (!token) return;
        const resolution = (resolutionInputs[bookingId] || "").trim();
        if (!resolution) {
            showToast("error", "Escribí una breve justificación antes de resolver la disputa.");
            return;
        }

        setBusyId(bookingId);
        try {
            const res = await axios.patch(
                `${API_BASE}/api/admin/disputes/${bookingId}/resolve`,
                { decision, resolution },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            setConfirmDisputeAction(null);
            setResolutionInputs((prev) => ({ ...prev, [bookingId]: "" }));
            showToast("success", res.data.message || "Disputa resuelta correctamente.");
            await fetchAllData(true);
            if (selectedUserId) await openUserDetail(selectedUserId);
        } catch (error: any) {
            showToast("error", error.response?.data?.message || "No se pudo resolver la disputa.");
        } finally {
            setBusyId(null);
        }
    };

    const handleVerifyTutor = async (
        tutorId: string,
        status: "approved" | "rejected",
        reason?: string
    ) => {
        if (!token) return;
        setBusyId(tutorId);
        try {
            const res = await axios.patch(
                `${API_BASE}/api/admin/tutors/${tutorId}/verify`,
                { status, reason: reason?.trim() || "" },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            setRejectTutorBox(null);
            showToast("success", res.data.message || "Estado actualizado.");
            await fetchAllData(true);
            if (selectedUserId === tutorId) await openUserDetail(tutorId);
        } catch (error: any) {
            showToast("error", error.response?.data?.message || "No se pudo actualizar la verificación.");
        } finally {
            setBusyId(null);
        }
    };

    // Filtrado instantáneo en el cliente para la pestaña Usuarios
    const filteredUsers = users.filter((u) => {
        if (userRoleFilter && u.role !== userRoleFilter) return false;
        if (userSearch.trim()) {
            const q = userSearch.trim().toLowerCase();
            const matchName = u.name?.toLowerCase().includes(q);
            const matchEmail = u.email?.toLowerCase().includes(q);
            return matchName || matchEmail;
        }
        return true;
    });

    // Filtrado de clases dentro del modal de detalle del usuario
    const filteredDetailBookings = (userDetail?.bookings || []).filter((b) => {
        if (detailBookingFilter === "all") return true;
        if (detailBookingFilter === "active") return ACTIVE_BOOKING_STATUSES.includes(b.status);
        if (detailBookingFilter === "completed") return b.status === "completed";
        if (detailBookingFilter === "disputed") return b.status === "disputed";
        if (detailBookingFilter === "closed") return b.status === "cancelled" || b.status === "rejected";
        return true;
    });

    const openDisputesCount = metrics?.bookings.disputed ?? 0;
    const pendingTutorsCount = metrics?.users.tutorsPending ?? 0;
    const totalUsersCount = metrics?.users.total ?? users.length;

    if (loading) {
        return (
            <div className="container mx-auto max-w-7xl px-4 py-16 text-center text-gray-500">
                Cargando panel de administración...
            </div>
        );
    }

    return (
        <div className="bg-slate-50 min-h-full py-8 px-4">
            <div className="container mx-auto max-w-7xl space-y-6">
                {/* Encabezado */}
                <div className="bg-primary text-white rounded-2xl p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                            Administración Edessio
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-extrabold mt-0.5">
                            Panel de Control
                        </h1>
                        <p className="text-sm text-white/75 mt-1">
                            Métricas de negocio, listado de usuarios con historial de clases, pagos en custodia, disputas y validación docente.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => fetchAllData(true)}
                        disabled={refreshing}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-secondary text-primary font-bold text-sm hover:opacity-90 disabled:opacity-60 cursor-pointer self-start sm:self-center"
                    >
                        <MdRefresh className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                        <span>{refreshing ? "Actualizando..." : "Actualizar datos"}</span>
                    </button>
                </div>

                {/* Toast */}
                {toast && (
                    <div
                        className={`p-3.5 rounded-xl text-sm font-medium text-center border ${
                            toast.type === "success"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : "bg-red-50 text-red-700 border-red-200"
                        }`}
                    >
                        {toast.text}
                    </div>
                )}

                {/* Pestañas */}
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => setActiveTab("metrics")}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                            activeTab === "metrics"
                                ? "bg-primary text-white shadow-sm"
                                : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
                        }`}
                    >
                        <MdDashboard className="h-4 w-4" />
                        <span>Resumen</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab("users")}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                            activeTab === "users"
                                ? "bg-primary text-white shadow-sm"
                                : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
                        }`}
                    >
                        <MdPeople className="h-4 w-4" />
                        <span>Usuarios</span>
                        <span
                            className={`px-2 py-0.5 text-[11px] font-bold rounded-full ${
                                activeTab === "users"
                                    ? "bg-white/20 text-white"
                                    : "bg-gray-100 text-gray-600"
                            }`}
                        >
                            {totalUsersCount}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab("disputes")}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                            activeTab === "disputes"
                                ? "bg-primary text-white shadow-sm"
                                : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
                        }`}
                    >
                        <MdReportProblem className="h-4 w-4" />
                        <span>Disputas</span>
                        {openDisputesCount > 0 && (
                            <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-red-500 text-white">
                                {openDisputesCount}
                            </span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab("payments")}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                            activeTab === "payments"
                                ? "bg-primary text-white shadow-sm"
                                : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
                        }`}
                    >
                        <MdPayment className="h-4 w-4" />
                        <span>Pagos y Comisiones</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab("tutors")}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                            activeTab === "tutors"
                                ? "bg-primary text-white shadow-sm"
                                : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
                        }`}
                    >
                        <MdSchool className="h-4 w-4" />
                        <span>Profesores (CV)</span>
                        {pendingTutorsCount > 0 && (
                            <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-amber-500 text-white">
                                {pendingTutorsCount}
                            </span>
                        )}
                    </button>
                </div>

                {/* ================= TAB 1: MÉTRICAS ================= */}
                {activeTab === "metrics" && metrics && (
                    <div className="space-y-6">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="bg-primary text-white rounded-2xl p-5 shadow-sm space-y-1">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-white/75">
                                        Comisión Edessio liberada
                                    </span>
                                    <MdAttachMoney className="h-5 w-5 text-accent" />
                                </div>
                                <p className="text-3xl font-extrabold text-accent">
                                    ${metrics.payments.releasedCommission.toLocaleString("es-AR")}
                                </p>
                                <p className="text-[11px] text-white/65">
                                    En custodia (20%): ${metrics.payments.heldCommission.toLocaleString("es-AR")}
                                </p>
                            </div>

                            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-1">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-gray-500">
                                        Volumen total cobrado
                                    </span>
                                    <MdPayment className="h-5 w-5 text-primary" />
                                </div>
                                <p className="text-3xl font-extrabold text-gray-900">
                                    ${metrics.payments.totalCollected.toLocaleString("es-AR")}
                                </p>
                                <p className="text-[11px] text-gray-400">
                                    {metrics.payments.count} pagos registrados • Reembolsado: ${metrics.payments.refundedGross.toLocaleString("es-AR")}
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setActiveTab("users")}
                                className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-1 text-left hover:border-primary transition-colors cursor-pointer"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-gray-500">
                                        Usuarios registrados
                                    </span>
                                    <MdPeople className="h-5 w-5 text-secondary" />
                                </div>
                                <p className="text-3xl font-extrabold text-gray-900">
                                    {metrics.users.total}
                                </p>
                                <p className="text-[11px] text-gray-400">
                                    {metrics.users.students} alumnos • {metrics.users.tutors} profesores • {metrics.users.admins} admin
                                </p>
                            </button>

                            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-1">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-gray-500">
                                        Pendientes de acción
                                    </span>
                                    <MdAccessTime className="h-5 w-5 text-amber-500" />
                                </div>
                                <p className="text-3xl font-extrabold text-gray-900">
                                    {openDisputesCount + pendingTutorsCount}
                                </p>
                                <p className="text-[11px] text-gray-400">
                                    {openDisputesCount} disputas • {pendingTutorsCount} profesores por verificar
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            {/* Distribución financiera */}
                            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4">
                                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                    <MdVerifiedUser className="text-primary" /> Estado del dinero en custodia
                                </h2>
                                <div className="grid grid-cols-2 gap-3 text-sm">
                                    <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-100">
                                        <p className="text-xs text-gray-500">En custodia (100%)</p>
                                        <p className="text-lg font-bold text-primary">
                                            ${metrics.payments.heldGross.toLocaleString("es-AR")}
                                        </p>
                                        <p className="text-[11px] text-gray-500">
                                            Neto profes: ${metrics.payments.heldTutor.toLocaleString("es-AR")}
                                        </p>
                                    </div>
                                    <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
                                        <p className="text-xs text-gray-500">Liberado (100%)</p>
                                        <p className="text-lg font-bold text-emerald-700">
                                            ${metrics.payments.releasedGross.toLocaleString("es-AR")}
                                        </p>
                                        <p className="text-[11px] text-gray-500">
                                            Neto profes: ${metrics.payments.releasedTutor.toLocaleString("es-AR")}
                                        </p>
                                    </div>
                                    <div className="p-3.5 rounded-xl bg-orange-50/70 border border-orange-100">
                                        <p className="text-xs text-gray-500">Congelado en disputa</p>
                                        <p className="text-lg font-bold text-orange-700">
                                            ${metrics.payments.frozenGross.toLocaleString("es-AR")}
                                        </p>
                                        <p className="text-[11px] text-gray-500">
                                            Comisión en pausa: ${metrics.payments.frozenCommission.toLocaleString("es-AR")}
                                        </p>
                                    </div>
                                    <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200">
                                        <p className="text-xs text-gray-500">Reembolsado</p>
                                        <p className="text-lg font-bold text-gray-700">
                                            ${metrics.payments.refundedGross.toLocaleString("es-AR")}
                                        </p>
                                        <p className="text-[11px] text-gray-500">100% devuelto al alumno</p>
                                    </div>
                                </div>
                            </div>

                            {/* Estado de clases */}
                            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4">
                                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                    <MdDoneAll className="text-primary" /> Clases por estado ({metrics.bookings.total})
                                </h2>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                                    {[
                                        { label: "Pendientes", value: metrics.bookings.pending, cls: "bg-yellow-50 text-yellow-800" },
                                        { label: "Esp. pago", value: metrics.bookings.awaiting_payment, cls: "bg-amber-50 text-amber-800" },
                                        { label: "Confirmadas", value: metrics.bookings.confirmed, cls: "bg-green-50 text-green-700" },
                                        { label: "Por conf. 48h", value: metrics.bookings.awaiting_confirmation, cls: "bg-blue-50 text-primary" },
                                        { label: "Completadas", value: metrics.bookings.completed, cls: "bg-emerald-50 text-emerald-800" },
                                        { label: "En disputa", value: metrics.bookings.disputed, cls: "bg-orange-50 text-orange-800" },
                                        { label: "Rechazadas", value: metrics.bookings.rejected, cls: "bg-red-50 text-red-700" },
                                        { label: "Canceladas", value: metrics.bookings.cancelled, cls: "bg-gray-100 text-gray-700" }
                                    ].map((item) => (
                                        <div key={item.label} className={`rounded-xl p-3 ${item.cls}`}>
                                            <p className="text-2xl font-extrabold">{item.value}</p>
                                            <p className="text-[11px] font-semibold mt-0.5">{item.label}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ================= TAB 2: USUARIOS Y REGISTRO DE CLASES ================= */}
                {activeTab === "users" && (
                    <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-5">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div>
                                <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                    <MdPeople className="text-primary" /> Usuarios Registrados ({filteredUsers.length})
                                </h2>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    Abrí cualquier perfil para consultar sus datos completos y su historial de clases y pagos.
                                </p>
                            </div>

                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                                {/* Buscador por nombre o correo */}
                                <div className="relative">
                                    <MdSearch className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <input
                                        type="text"
                                        placeholder="Buscar nombre o email..."
                                        value={userSearch}
                                        onChange={(e) => setUserSearch(e.target.value)}
                                        className="w-full sm:w-64 pl-9 pr-8 py-2 text-xs sm:text-sm border border-gray-200 rounded-full focus:outline-none focus:ring-2 focus:ring-primary"
                                    />
                                    {userSearch && (
                                        <button
                                            type="button"
                                            onClick={() => setUserSearch("")}
                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
                                            aria-label="Limpiar búsqueda"
                                        >
                                            <MdClose className="h-4 w-4" />
                                        </button>
                                    )}
                                </div>

                                {/* Filtros por rol */}
                                <div className="flex flex-wrap gap-1.5">
                                    {(
                                        [
                                            { value: "", label: "Todos" },
                                            { value: "student", label: "Alumnos" },
                                            { value: "tutor", label: "Profesores" },
                                            { value: "admin", label: "Admins" }
                                        ] as const
                                    ).map((opt) => (
                                        <button
                                            key={opt.label}
                                            type="button"
                                            onClick={() => setUserRoleFilter(opt.value)}
                                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                                                userRoleFilter === opt.value
                                                    ? "bg-primary text-white"
                                                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {filteredUsers.length === 0 ? (
                            <p className="text-center py-12 text-gray-400 text-sm">
                                No encontramos usuarios que coincidan con ese filtro.
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[880px]">
                                    <thead>
                                        <tr className="border-b border-gray-200 text-gray-500 text-xs uppercase">
                                            <th className="py-3 pr-3">Usuario</th>
                                            <th className="py-3 pr-3">Rol / Estado</th>
                                            <th className="py-3 pr-3">Datos clave</th>
                                            <th className="py-3 pr-3">Alta</th>
                                            <th className="py-3 pr-3 text-center">Clases</th>
                                            <th className="py-3 pr-3 text-right">Movimiento ($)</th>
                                            <th className="py-3 text-right">Detalle</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {filteredUsers.map((u) => {
                                            const roleBadge = ROLE_BADGE_MAP[u.role] || ROLE_BADGE_MAP.student;
                                            const verificationBadge =
                                                u.role === "tutor"
                                                    ? VERIFICATION_BADGE_MAP[u.verificationStatus || "pending"]
                                                    : null;

                                            return (
                                                <tr key={u._id} className="hover:bg-slate-50/70">
                                                    <td className="py-3.5 pr-3">
                                                        <div className="flex items-center gap-3">
                                                            <img
                                                                src={
                                                                    u.profilePicture ||
                                                                    `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name)}&background=random`
                                                                }
                                                                alt={u.name}
                                                                className="h-10 w-10 rounded-full object-cover border border-gray-200 flex-shrink-0"
                                                            />
                                                            <div className="min-w-0">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openUserDetail(u._id)}
                                                                    className="font-bold text-gray-900 hover:text-primary hover:underline cursor-pointer text-left truncate block"
                                                                >
                                                                    {capitalize(u.name)}
                                                                </button>
                                                                <span className="text-xs text-gray-500 block truncate">
                                                                    {u.email}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </td>

                                                    <td className="py-3.5 pr-3">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span
                                                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${roleBadge.cls}`}
                                                            >
                                                                {roleBadge.label}
                                                            </span>
                                                            {verificationBadge && (
                                                                <span
                                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${verificationBadge.cls}`}
                                                                >
                                                                    {verificationBadge.label}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    <td className="py-3.5 pr-3 text-xs text-gray-600">
                                                        {u.role === "tutor" ? (
                                                            <div className="space-y-0.5">
                                                                <p>
                                                                    {translateModality(u.modality)}
                                                                    {u.price ? ` • $${u.price.toLocaleString("es-AR")}/h` : ""}
                                                                </p>
                                                                {u.location && (
                                                                    <p className="text-gray-400">
                                                                        {capitalize(u.location)}
                                                                    </p>
                                                                )}
                                                                {u.subjects && u.subjects.length > 0 && (
                                                                    <p className="text-[11px] text-primary font-medium truncate max-w-[200px]">
                                                                        {u.subjects.map((s) => capitalize(s.name)).join(", ")}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        ) : u.role === "student" ? (
                                                            <div className="space-y-0.5">
                                                                <p>{u.location ? capitalize(u.location) : "Sin ubicación"}</p>
                                                                {u.preferences?.maxPrice ? (
                                                                    <p className="text-[11px] text-gray-400">
                                                                        Pref. hasta ${u.preferences.maxPrice.toLocaleString("es-AR")}/h
                                                                    </p>
                                                                ) : null}
                                                            </div>
                                                        ) : (
                                                            <span className="text-gray-400">Gestión del sistema</span>
                                                        )}
                                                    </td>

                                                    <td className="py-3.5 pr-3 text-xs text-gray-500 whitespace-nowrap">
                                                        {formatDateOnly(u.createdAt)}
                                                    </td>

                                                    <td className="py-3.5 pr-3 text-center">
                                                        <p className="font-bold text-gray-900">
                                                            {u.stats.totalBookings}
                                                        </p>
                                                        <p className="text-[10px] text-gray-500 whitespace-nowrap">
                                                            {u.stats.completedBookings} comp. • {u.stats.activeBookings} act.
                                                            {u.stats.disputedBookings > 0 && (
                                                                <span className="text-orange-600 font-semibold">
                                                                    {" "}• {u.stats.disputedBookings} disp.
                                                                </span>
                                                            )}
                                                        </p>
                                                    </td>

                                                    <td className="py-3.5 pr-3 text-right text-xs whitespace-nowrap">
                                                        {u.role === "tutor" ? (
                                                            <div>
                                                                <p className="font-bold text-emerald-700">
                                                                    ${u.stats.totalEarnedReleased.toLocaleString("es-AR")}
                                                                </p>
                                                                <p className="text-[10px] text-gray-400">
                                                                    Liberado • Cust.: ${u.stats.totalEarnedHeld.toLocaleString("es-AR")}
                                                                </p>
                                                            </div>
                                                        ) : u.role === "student" ? (
                                                            <div>
                                                                <p className="font-bold text-primary">
                                                                    ${u.stats.totalSpent.toLocaleString("es-AR")}
                                                                </p>
                                                                <p className="text-[10px] text-gray-400">
                                                                    Abonado
                                                                    {u.stats.totalRefunded > 0
                                                                        ? ` • Reemb.: $${u.stats.totalRefunded.toLocaleString("es-AR")}`
                                                                        : ""}
                                                                </p>
                                                            </div>
                                                        ) : (
                                                            <span className="text-gray-300">—</span>
                                                        )}
                                                    </td>

                                                    <td className="py-3.5 text-right whitespace-nowrap">
                                                        <button
                                                            type="button"
                                                            onClick={() => openUserDetail(u._id)}
                                                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-50 text-primary border border-blue-100 text-xs font-semibold hover:bg-primary hover:text-white transition-colors cursor-pointer"
                                                        >
                                                            <MdVisibility className="h-3.5 w-3.5" />
                                                            <span>Ver ficha y clases</span>
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {/* ================= TAB 3: DISPUTAS ================= */}
                {activeTab === "disputes" && (
                    <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                <MdReportProblem className="text-orange-600" /> Resolución de Disputas
                            </h2>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setDisputeScope("open")}
                                    className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                                        disputeScope === "open"
                                            ? "bg-orange-600 text-white"
                                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                    }`}
                                >
                                    Abiertas
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDisputeScope("all")}
                                    className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                                        disputeScope === "all"
                                            ? "bg-primary text-white"
                                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                    }`}
                                >
                                    Todas (incl. resueltas)
                                </button>
                            </div>
                        </div>

                        {disputes.length === 0 ? (
                            <p className="text-center py-12 text-gray-400 text-sm">
                                {disputeScope === "open"
                                    ? "No hay disputas abiertas en este momento."
                                    : "Todavía no se registró ninguna disputa en la plataforma."}
                            </p>
                        ) : (
                            <div className="space-y-4">
                                {disputes.map((d) => {
                                    const isOpen = d.status === "disputed";
                                    const isConfirming = confirmDisputeAction?.bookingId === d._id;
                                    const isBusy = busyId === d._id;

                                    return (
                                        <div
                                            key={d._id}
                                            className={`p-5 rounded-xl border space-y-3 ${
                                                isOpen
                                                    ? "border-orange-200 bg-orange-50/40"
                                                    : "border-gray-200 bg-gray-50/50"
                                            }`}
                                        >
                                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                                                <div className="space-y-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <h3 className="font-bold text-gray-900">
                                                            {capitalize(d.subject)} • {d.dayName} {formatShortDate(d.date)} {d.timeSlot} hs
                                                        </h3>
                                                        <span
                                                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                                                isOpen
                                                                    ? "bg-orange-100 text-orange-800"
                                                                    : d.status === "completed"
                                                                    ? "bg-emerald-100 text-emerald-800"
                                                                    : "bg-gray-200 text-gray-700"
                                                            }`}
                                                        >
                                                            {isOpen
                                                                ? "Abierta (Pago congelado)"
                                                                : d.status === "completed"
                                                                ? "Resuelta: Liberado al profe"
                                                                : "Resuelta: Reembolsado"}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-gray-600">
                                                        <strong>Alumno:</strong>{" "}
                                                        <button
                                                            type="button"
                                                            onClick={() => openUserDetail(d.student?._id)}
                                                            className="text-primary hover:underline cursor-pointer font-semibold"
                                                        >
                                                            {capitalize(d.student?.name)}
                                                        </button>{" "}
                                                        ({d.student?.email}) • <strong>Profesor:</strong>{" "}
                                                        <button
                                                            type="button"
                                                            onClick={() => openUserDetail(d.tutor?._id)}
                                                            className="text-primary hover:underline cursor-pointer font-semibold"
                                                        >
                                                            {capitalize(d.tutor?.name)}
                                                        </button>{" "}
                                                        ({d.tutor?.email})
                                                    </p>
                                                    {d.disputeOpenedBy && (
                                                        <p className="text-xs text-gray-500">
                                                            Reportada por: <strong>{capitalize(d.disputeOpenedBy.name)}</strong>{" "}
                                                            ({d.disputeOpenedBy.role === "tutor" ? "Profesor" : "Alumno"})
                                                            {d.disputeOpenedAt ? ` el ${formatDateTime(d.disputeOpenedAt)} hs` : ""}
                                                        </p>
                                                    )}
                                                </div>

                                                {d.payment && (
                                                    <div className="text-left md:text-right text-xs bg-white px-3.5 py-2 rounded-xl border border-gray-200">
                                                        <p className="font-bold text-primary">
                                                            Total: ${d.payment.grossAmount.toLocaleString("es-AR")}
                                                        </p>
                                                        <p className="text-gray-500">
                                                            Profe: ${d.payment.tutorAmount.toLocaleString("es-AR")} • Edessio: ${d.payment.commissionAmount.toLocaleString("es-AR")}
                                                        </p>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="bg-white rounded-xl p-3.5 border border-orange-100 text-sm text-gray-800 whitespace-pre-line break-words">
                                                <span className="block text-[11px] font-bold uppercase text-orange-700 mb-0.5">
                                                    Motivo del reporte
                                                </span>
                                                {d.disputeReason || "Sin detalle adicional."}
                                            </div>

                                            {isOpen ? (
                                                <div className="space-y-3 pt-1">
                                                    <textarea
                                                        rows={2}
                                                        placeholder="Escribí la resolución que recibirán ambas partes por correo..."
                                                        value={resolutionInputs[d._id] || ""}
                                                        onChange={(e) =>
                                                            setResolutionInputs((prev) => ({
                                                                ...prev,
                                                                [d._id]: e.target.value
                                                            }))
                                                        }
                                                        className="w-full p-3 text-sm bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                                                    />

                                                    {!isConfirming ? (
                                                        <div className="flex flex-wrap gap-2">
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() =>
                                                                    setConfirmDisputeAction({
                                                                        bookingId: d._id,
                                                                        decision: "release_to_tutor"
                                                                    })
                                                                }
                                                                className="px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                                                            >
                                                                Liberar pago al profesor (80%)
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() =>
                                                                    setConfirmDisputeAction({
                                                                        bookingId: d._id,
                                                                        decision: "refund_to_student"
                                                                    })
                                                                }
                                                                className="px-4 py-2 rounded-full bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer"
                                                            >
                                                                Reembolsar al alumno (100%)
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-xs">
                                                            <span className="font-semibold text-gray-800">
                                                                {confirmDisputeAction.decision === "release_to_tutor"
                                                                    ? "¿Confirmás liberar el pago al profesor y marcar la clase como completada?"
                                                                    : "¿Confirmás cancelar la clase y reembolsar el 100% al alumno?"}
                                                            </span>
                                                            <div className="flex gap-2">
                                                                <button
                                                                    type="button"
                                                                    disabled={isBusy}
                                                                    onClick={() =>
                                                                        handleResolveDispute(d._id, confirmDisputeAction.decision)
                                                                    }
                                                                    className="px-3.5 py-1.5 rounded-lg bg-primary text-white font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                                                >
                                                                    {isBusy ? "Procesando..." : "Confirmar decisión"}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setConfirmDisputeAction(null)}
                                                                    className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 font-semibold hover:bg-gray-200 cursor-pointer"
                                                                >
                                                                    Volver
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                d.disputeResolution && (
                                                    <div className="bg-emerald-50/70 rounded-xl p-3 border border-emerald-100 text-xs text-emerald-900">
                                                        <strong>Resolución enviada:</strong> {d.disputeResolution}
                                                    </div>
                                                )
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* ================= TAB 4: PAGOS Y COMISIONES ================= */}
                {activeTab === "payments" && (
                    <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                <MdPayment className="text-primary" /> Pagos y Comisiones
                            </h2>
                            <div className="flex flex-wrap gap-1.5">
                                {(
                                    [
                                        { value: "", label: "Todos" },
                                        { value: "held", label: "En custodia" },
                                        { value: "released", label: "Liberados" },
                                        { value: "frozen", label: "Congelados" },
                                        { value: "refunded", label: "Reembolsados" }
                                    ] as const
                                ).map((opt) => (
                                    <button
                                        key={opt.label}
                                        type="button"
                                        onClick={() => setPaymentFilter(opt.value)}
                                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                                            paymentFilter === opt.value
                                                ? "bg-primary text-white"
                                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {payments.length === 0 ? (
                            <p className="text-center py-12 text-gray-400 text-sm">
                                No hay pagos registrados para este filtro.
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[760px]">
                                    <thead>
                                        <tr className="border-b border-gray-200 text-gray-500 text-xs uppercase">
                                            <th className="py-3 pr-3">Comprobante</th>
                                            <th className="py-3 pr-3">Clase</th>
                                            <th className="py-3 pr-3">Alumno / Profe</th>
                                            <th className="py-3 pr-3">Tarjeta</th>
                                            <th className="py-3 pr-3 text-right">Total</th>
                                            <th className="py-3 pr-3 text-right">Comisión</th>
                                            <th className="py-3 pr-3 text-right">Neto profe</th>
                                            <th className="py-3 text-center">Estado</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {payments.map((p) => {
                                            const badge = PAYOUT_BADGE_MAP[p.payoutStatus];
                                            return (
                                                <tr key={p._id} className="hover:bg-slate-50/70">
                                                    <td className="py-3 pr-3 font-mono text-xs text-gray-700">
                                                        {p.transactionId}
                                                        <span className="block text-[10px] text-gray-400 font-sans">
                                                            {formatDateTime(p.paidAt)}
                                                        </span>
                                                    </td>
                                                    <td className="py-3 pr-3">
                                                        <span className="font-semibold text-gray-900">
                                                            {capitalize(p.booking?.subject || "Clase")}
                                                        </span>
                                                        <span className="block text-xs text-gray-500">
                                                            {p.booking?.dayName} {formatShortDate(p.booking?.date)} {p.booking?.timeSlot} hs
                                                        </span>
                                                    </td>
                                                    <td className="py-3 pr-3 text-xs">
                                                        <span className="block text-gray-800">
                                                            A:{" "}
                                                            {p.student?._id ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openUserDetail(p.student?._id)}
                                                                    className="hover:text-primary hover:underline cursor-pointer font-medium"
                                                                >
                                                                    {capitalize(p.student?.name)}
                                                                </button>
                                                            ) : (
                                                                capitalize(p.student?.name)
                                                            )}
                                                        </span>
                                                        <span className="block text-gray-500">
                                                            P:{" "}
                                                            {p.tutor?._id ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openUserDetail(p.tutor?._id)}
                                                                    className="hover:text-primary hover:underline cursor-pointer font-medium"
                                                                >
                                                                    {capitalize(p.tutor?.name)}
                                                                </button>
                                                            ) : (
                                                                capitalize(p.tutor?.name)
                                                            )}
                                                        </span>
                                                    </td>
                                                    <td className="py-3 pr-3 text-xs text-gray-600">
                                                        {p.cardBrand} •••• {p.cardLast4}
                                                    </td>
                                                    <td className="py-3 pr-3 text-right font-semibold text-gray-900">
                                                        ${p.grossAmount.toLocaleString("es-AR")}
                                                    </td>
                                                    <td className="py-3 pr-3 text-right font-semibold text-primary">
                                                        ${p.commissionAmount.toLocaleString("es-AR")}
                                                    </td>
                                                    <td className="py-3 pr-3 text-right font-semibold text-gray-700">
                                                        ${p.tutorAmount.toLocaleString("es-AR")}
                                                    </td>
                                                    <td className="py-3 text-center">
                                                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}>
                                                            {badge.label}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {/* ================= TAB 5: VERIFICACIÓN DE PROFESORES / CV ================= */}
                {activeTab === "tutors" && (
                    <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                <MdSchool className="text-primary" /> Validación de Profesores (CV)
                            </h2>
                            <div className="flex flex-wrap gap-1.5">
                                {(
                                    [
                                        { value: "", label: "Todos" },
                                        { value: "pending", label: "Pendientes" },
                                        { value: "approved", label: "Aprobados" },
                                        { value: "rejected", label: "Rechazados" }
                                    ] as const
                                ).map((opt) => (
                                    <button
                                        key={opt.label}
                                        type="button"
                                        onClick={() => setTutorFilter(opt.value)}
                                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                                            tutorFilter === opt.value
                                                ? "bg-primary text-white"
                                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {tutors.length === 0 ? (
                            <p className="text-center py-12 text-gray-400 text-sm">
                                No hay profesores para este filtro.
                            </p>
                        ) : (
                            <div className="space-y-4">
                                {tutors.map((t) => {
                                    const st: VerificationStatus = t.verificationStatus || "pending";
                                    const badge = VERIFICATION_BADGE_MAP[st];
                                    const cvLink = resolveFileUrl(t.cvUrl);
                                    const isRejecting = rejectTutorBox?.tutorId === t._id;
                                    const isBusy = busyId === t._id;

                                    return (
                                        <div
                                            key={t._id}
                                            className="p-4 sm:p-5 rounded-xl border border-gray-200 space-y-3"
                                        >
                                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                                <div className="flex items-start gap-3">
                                                    <img
                                                        src={
                                                            t.profilePicture ||
                                                            `https://ui-avatars.com/api/?name=${encodeURIComponent(t.name)}&background=random`
                                                        }
                                                        alt={t.name}
                                                        className="h-12 w-12 rounded-full object-cover border border-gray-200 flex-shrink-0"
                                                    />
                                                    <div className="space-y-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => openUserDetail(t._id)}
                                                                className="font-bold text-gray-900 hover:text-primary hover:underline cursor-pointer"
                                                            >
                                                                {capitalize(t.name)}
                                                            </button>
                                                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}>
                                                                {badge.label}
                                                            </span>
                                                        </div>
                                                        <p className="text-xs text-gray-500">
                                                            {t.email} • {translateModality(t.modality)}
                                                            {t.price ? ` • $${t.price.toLocaleString("es-AR")}/h` : ""}
                                                        </p>
                                                        {t.subjects && t.subjects.length > 0 && (
                                                            <div className="flex flex-wrap gap-1 pt-0.5">
                                                                {t.subjects.map((s) => (
                                                                    <span
                                                                        key={s._id}
                                                                        className="px-2 py-0.5 rounded-full bg-blue-50 text-primary text-[10px] font-semibold"
                                                                    >
                                                                        {capitalize(s.name)}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2 self-end lg:self-center">
                                                    <button
                                                        type="button"
                                                        onClick={() => openUserDetail(t._id)}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gray-100 text-gray-700 text-xs font-semibold hover:bg-gray-200 cursor-pointer"
                                                    >
                                                        <MdVisibility className="h-3.5 w-3.5" />
                                                        <span>Ver clases</span>
                                                    </button>

                                                    {cvLink ? (
                                                        <a
                                                            href={cvLink}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-50 text-primary border border-blue-100 text-xs font-semibold hover:bg-blue-100"
                                                        >
                                                            <MdOpenInNew className="h-3.5 w-3.5" />
                                                            <span>Ver CV</span>
                                                        </a>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gray-100 text-gray-400 text-xs">
                                                            <MdInfoOutline className="h-3.5 w-3.5" />
                                                            <span>Sin CV cargado</span>
                                                        </span>
                                                    )}

                                                    {st !== "approved" && (
                                                        <button
                                                            type="button"
                                                            disabled={isBusy}
                                                            onClick={() => handleVerifyTutor(t._id, "approved")}
                                                            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                                        >
                                                            <MdCheckCircle className="h-3.5 w-3.5" />
                                                            <span>Aprobar</span>
                                                        </button>
                                                    )}

                                                    {st !== "rejected" && (
                                                        <button
                                                            type="button"
                                                            disabled={isBusy}
                                                            onClick={() =>
                                                                setRejectTutorBox({ tutorId: t._id, reason: "" })
                                                            }
                                                            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-red-500 text-white text-xs font-bold hover:bg-red-600 disabled:opacity-50 cursor-pointer"
                                                        >
                                                            <MdCancel className="h-3.5 w-3.5" />
                                                            <span>Rechazar</span>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {isRejecting && (
                                                <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row gap-2">
                                                    <input
                                                        type="text"
                                                        placeholder="Motivo opcional para avisar al profesor por correo..."
                                                        value={rejectTutorBox.reason}
                                                        onChange={(e) =>
                                                            setRejectTutorBox({
                                                                ...rejectTutorBox,
                                                                reason: e.target.value
                                                            })
                                                        }
                                                        className="flex-grow px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                                                    />
                                                    <div className="flex gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={isBusy}
                                                            onClick={() =>
                                                                handleVerifyTutor(t._id, "rejected", rejectTutorBox.reason)
                                                            }
                                                            className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer"
                                                        >
                                                            Confirmar rechazo
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setRejectTutorBox(null)}
                                                            className="px-3 py-2 rounded-lg bg-gray-100 text-gray-600 text-xs font-semibold hover:bg-gray-200 cursor-pointer"
                                                        >
                                                            Volver
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* ================= MODAL: FICHA DETALLADA + REGISTRO DE CLASES ================= */}
            {selectedUserId && (
                <div
                    className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
                    onClick={closeUserDetail}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Encabezado fijo */}
                        <div className="bg-primary text-white p-5 flex items-start justify-between gap-4 flex-shrink-0">
                            {userDetail ? (
                                <div className="flex items-center gap-3.5 min-w-0">
                                    <img
                                        src={
                                            userDetail.user.profilePicture ||
                                            `https://ui-avatars.com/api/?name=${encodeURIComponent(userDetail.user.name)}&background=random`
                                        }
                                        alt={userDetail.user.name}
                                        className="h-14 w-14 rounded-full object-cover border-2 border-white/30 flex-shrink-0"
                                    />
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="text-xl font-extrabold truncate">
                                                {capitalize(userDetail.user.name)}
                                            </h3>
                                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/15 text-accent">
                                                {ROLE_BADGE_MAP[userDetail.user.role]?.label || userDetail.user.role}
                                            </span>
                                            {userDetail.user.role === "tutor" && (
                                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-secondary text-primary">
                                                    {VERIFICATION_BADGE_MAP[userDetail.user.verificationStatus || "pending"].label}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80">
                                            <span className="inline-flex items-center gap-1">
                                                <MdEmail className="h-3.5 w-3.5" />
                                                {userDetail.user.email}
                                            </span>
                                            {userDetail.user.location && (
                                                <span className="inline-flex items-center gap-1">
                                                    <MdLocationOn className="h-3.5 w-3.5" />
                                                    {capitalize(userDetail.user.location)}
                                                </span>
                                            )}
                                            <span>Registrado el {formatDateOnly(userDetail.user.createdAt)}</span>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <h3 className="text-lg font-bold">Detalle de usuario</h3>
                            )}

                            <button
                                type="button"
                                onClick={closeUserDetail}
                                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer flex-shrink-0"
                                aria-label="Cerrar ficha"
                            >
                                <MdClose className="h-5 w-5" />
                            </button>
                        </div>

                        {/* Cuerpo scrollable */}
                        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
                            {loadingDetail && (
                                <p className="text-center py-12 text-gray-500 text-sm">
                                    Cargando perfil e historial de clases...
                                </p>
                            )}

                            {!loadingDetail && detailError && (
                                <p className="text-center py-8 text-red-600 text-sm bg-red-50 rounded-xl border border-red-200">
                                    {detailError}
                                </p>
                            )}

                            {!loadingDetail && userDetail && (
                                <>
                                    {/* Datos del perfil */}
                                    <div className="bg-slate-50 border border-gray-200 rounded-xl p-4 space-y-3 text-xs sm:text-sm">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <h4 className="font-bold text-gray-800 uppercase tracking-wider text-xs">
                                                Información del perfil
                                            </h4>
                                            {userDetail.user.role === "tutor" && userDetail.user.cvUrl && (
                                                <a
                                                    href={resolveFileUrl(userDetail.user.cvUrl)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-50 text-primary border border-blue-200 text-xs font-semibold hover:bg-blue-100"
                                                >
                                                    <MdOpenInNew className="h-3.5 w-3.5" />
                                                    <span>Abrir CV cargado</span>
                                                </a>
                                            )}
                                        </div>

                                        {userDetail.user.role === "tutor" && (
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                                <div className="bg-white rounded-lg p-3 border border-gray-100">
                                                    <p className="text-gray-400">Modalidad</p>
                                                    <p className="font-semibold text-gray-800 mt-0.5">
                                                        {translateModality(userDetail.user.modality)}
                                                    </p>
                                                </div>
                                                <div className="bg-white rounded-lg p-3 border border-gray-100">
                                                    <p className="text-gray-400">Tarifa por hora</p>
                                                    <p className="font-semibold text-gray-800 mt-0.5">
                                                        {userDetail.user.price
                                                            ? `$${userDetail.user.price.toLocaleString("es-AR")}/h`
                                                            : "Sin definir"}
                                                    </p>
                                                </div>
                                                <div className="bg-white rounded-lg p-3 border border-gray-100">
                                                    <p className="text-gray-400">CV</p>
                                                    <p className="font-semibold text-gray-800 mt-0.5">
                                                        {userDetail.user.cvUrl ? "Adjuntado" : "Sin cargar"}
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {userDetail.user.role === "tutor" &&
                                            userDetail.user.subjects &&
                                            userDetail.user.subjects.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5 items-center">
                                                    <span className="text-xs text-gray-500 mr-1">Materias:</span>
                                                    {userDetail.user.subjects.map((s) => (
                                                        <span
                                                            key={s._id}
                                                            className="px-2.5 py-0.5 rounded-full bg-blue-50 text-primary text-xs font-semibold"
                                                        >
                                                            {capitalize(s.name)}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}

                                        {userDetail.user.role === "student" && userDetail.user.preferences && (
                                            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-gray-600">
                                                <span>
                                                    <strong>Modalidad preferida:</strong>{" "}
                                                    {!userDetail.user.preferences.modality ||
                                                    userDetail.user.preferences.modality === "any"
                                                        ? "Cualquiera"
                                                        : translateModality(userDetail.user.preferences.modality)}
                                                </span>
                                                {userDetail.user.preferences.maxPrice ? (
                                                    <span>
                                                        <strong>Presupuesto máx.:</strong> $
                                                        {userDetail.user.preferences.maxPrice.toLocaleString("es-AR")}/h
                                                    </span>
                                                ) : null}
                                                {userDetail.user.preferences.subjects &&
                                                    userDetail.user.preferences.subjects.length > 0 && (
                                                        <span>
                                                            <strong>Materias de interés:</strong>{" "}
                                                            {userDetail.user.preferences.subjects
                                                                .map((s) => capitalize(s.name))
                                                                .join(", ")}
                                                        </span>
                                                    )}
                                            </div>
                                        )}

                                        {userDetail.user.bio && (
                                            <p className="text-xs text-gray-700 bg-white rounded-lg p-3 border border-gray-100 whitespace-pre-line">
                                                <strong className="text-gray-500 block mb-0.5">Biografía:</strong>
                                                {userDetail.user.bio}
                                            </p>
                                        )}
                                    </div>

                                    {/* Resumen numérico de actividad */}
                                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-center">
                                        <div className="bg-slate-50 border border-gray-200 rounded-xl p-3">
                                            <p className="text-xl font-extrabold text-gray-900">
                                                {userDetail.summary.totalBookings}
                                            </p>
                                            <p className="text-[11px] font-semibold text-gray-500">Total clases</p>
                                        </div>
                                        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3">
                                            <p className="text-xl font-extrabold text-emerald-700">
                                                {userDetail.summary.completed}
                                            </p>
                                            <p className="text-[11px] font-semibold text-emerald-700">Completadas</p>
                                        </div>
                                        <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                                            <p className="text-xl font-extrabold text-primary">
                                                {userDetail.summary.active}
                                            </p>
                                            <p className="text-[11px] font-semibold text-primary">Activas / Pend.</p>
                                        </div>
                                        <div className="bg-orange-50 border border-orange-100 rounded-xl p-3">
                                            <p className="text-xl font-extrabold text-orange-700">
                                                {userDetail.summary.disputed}
                                            </p>
                                            <p className="text-[11px] font-semibold text-orange-700">En disputa</p>
                                        </div>
                                        <div className="bg-gray-100 border border-gray-200 rounded-xl p-3 col-span-2 sm:col-span-1">
                                            <p className="text-xl font-extrabold text-gray-700">
                                                {userDetail.summary.cancelled + userDetail.summary.rejected}
                                            </p>
                                            <p className="text-[11px] font-semibold text-gray-500">Canc. / Rechaz.</p>
                                        </div>
                                    </div>

                                    {userDetail.user.role !== "admin" && (
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                            {userDetail.user.role === "tutor" ? (
                                                <>
                                                    <div className="rounded-xl p-3.5 bg-emerald-50/70 border border-emerald-100">
                                                        <p className="text-emerald-700">Neto liberado (80%)</p>
                                                        <p className="text-lg font-extrabold text-emerald-800">
                                                            ${userDetail.summary.earnedReleased.toLocaleString("es-AR")}
                                                        </p>
                                                    </div>
                                                    <div className="rounded-xl p-3.5 bg-blue-50/70 border border-blue-100">
                                                        <p className="text-primary">En custodia / congelado</p>
                                                        <p className="text-lg font-extrabold text-primary">
                                                            ${userDetail.summary.earnedHeldOrFrozen.toLocaleString("es-AR")}
                                                        </p>
                                                    </div>
                                                    <div className="rounded-xl p-3.5 bg-slate-50 border border-gray-200">
                                                        <p className="text-gray-500">Comisión Edessio (20%)</p>
                                                        <p className="text-lg font-extrabold text-gray-800">
                                                            ${userDetail.summary.commissionGenerated.toLocaleString("es-AR")}
                                                        </p>
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    <div className="rounded-xl p-3.5 bg-blue-50/70 border border-blue-100">
                                                        <p className="text-primary">Total abonado (neto)</p>
                                                        <p className="text-lg font-extrabold text-primary">
                                                            ${userDetail.summary.totalSpent.toLocaleString("es-AR")}
                                                        </p>
                                                    </div>
                                                    <div className="rounded-xl p-3.5 bg-gray-50 border border-gray-200 sm:col-span-2">
                                                        <p className="text-gray-500">Total reembolsado</p>
                                                        <p className="text-lg font-extrabold text-gray-700">
                                                            ${userDetail.summary.totalRefunded.toLocaleString("es-AR")}
                                                        </p>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    )}

                                    {/* Registro histórico de clases */}
                                    <div className="space-y-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                            <h4 className="font-bold text-gray-900 flex items-center gap-2 text-base">
                                                <MdCalendarToday className="text-primary h-4 w-4" />
                                                Registro de clases ({filteredDetailBookings.length})
                                            </h4>

                                            <div className="flex flex-wrap gap-1.5">
                                                {(
                                                    [
                                                        { value: "all", label: "Todas" },
                                                        { value: "active", label: "Activas" },
                                                        { value: "completed", label: "Completadas" },
                                                        { value: "disputed", label: "En disputa" },
                                                        { value: "closed", label: "Canc./Rech." }
                                                    ] as const
                                                ).map((opt) => (
                                                    <button
                                                        key={opt.value}
                                                        type="button"
                                                        onClick={() => setDetailBookingFilter(opt.value)}
                                                        className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                                            detailBookingFilter === opt.value
                                                                ? "bg-primary text-white"
                                                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                                        }`}
                                                    >
                                                        {opt.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {filteredDetailBookings.length === 0 ? (
                                            <p className="text-center py-8 text-gray-400 text-sm bg-slate-50 rounded-xl border border-gray-100">
                                                Este usuario no tiene clases en esta categoría.
                                            </p>
                                        ) : (
                                            <div className="space-y-3">
                                                {filteredDetailBookings.map((b) => {
                                                    const isStudentInBooking =
                                                        String(b.student?._id) === String(userDetail.user._id);
                                                    const counterpart = isStudentInBooking ? b.tutor : b.student;
                                                    const statusBadge = BOOKING_STATUS_BADGE_MAP[b.status];
                                                    const payoutBadge = b.payment
                                                        ? PAYOUT_BADGE_MAP[b.payment.payoutStatus]
                                                        : null;
                                                    const classPrice = Number(
                                                        b.payment?.grossAmount || b.priceSnapshot || b.tutor?.price || 0
                                                    );

                                                    return (
                                                        <div
                                                            key={b._id}
                                                            className="p-4 rounded-xl border border-gray-200 bg-white space-y-2.5 text-xs"
                                                        >
                                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                                <div className="space-y-0.5">
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        <span className="font-bold text-gray-900 text-sm">
                                                                            {capitalize(b.subject)}
                                                                        </span>
                                                                        <span className="text-gray-500">
                                                                            {b.dayName} {formatShortDate(b.date)} • {b.timeSlot} hs
                                                                        </span>
                                                                        {classPrice > 0 && (
                                                                            <span className="font-semibold text-gray-700">
                                                                                • ${classPrice.toLocaleString("es-AR")}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <p className="text-gray-600">
                                                                        {isStudentInBooking ? "Profesor: " : "Alumno: "}
                                                                        {counterpart?._id ? (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => openUserDetail(counterpart._id)}
                                                                                className="font-semibold text-primary hover:underline cursor-pointer"
                                                                            >
                                                                                {capitalize(counterpart.name)}
                                                                            </button>
                                                                        ) : (
                                                                            <span>Usuario eliminado</span>
                                                                        )}
                                                                        {counterpart?.email && (
                                                                            <span className="text-gray-400">
                                                                                {" "}({counterpart.email})
                                                                            </span>
                                                                        )}
                                                                    </p>
                                                                </div>

                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span
                                                                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusBadge.cls}`}
                                                                    >
                                                                        {statusBadge.label}
                                                                    </span>
                                                                    {payoutBadge && (
                                                                        <span
                                                                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${payoutBadge.cls}`}
                                                                        >
                                                                            {payoutBadge.label}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>

                                                            {/* Detalles de cierre y comprobante de pago */}
                                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 pt-1 border-t border-gray-100">
                                                                {b.createdAt && (
                                                                    <span>Creada: {formatDateTime(b.createdAt)}</span>
                                                                )}
                                                                {b.completedBy && (
                                                                    <span className="text-emerald-700 font-medium">
                                                                        Cierre: {COMPLETED_BY_LABEL[b.completedBy] || b.completedBy}
                                                                    </span>
                                                                )}
                                                                {b.payment && (
                                                                    <span className="font-mono text-gray-600">
                                                                        {b.payment.transactionId} ({b.payment.cardBrand} •••• {b.payment.cardLast4})
                                                                    </span>
                                                                )}
                                                                {b.payment && (
                                                                    <span>
                                                                        Comisión: ${b.payment.commissionAmount.toLocaleString("es-AR")} • Neto profe: ${b.payment.tutorAmount.toLocaleString("es-AR")}
                                                                    </span>
                                                                )}
                                                            </div>

                                                            {b.reason && (
                                                                <p className="text-xs text-red-700 bg-red-50/70 border border-red-100 rounded-lg px-3 py-1.5">
                                                                    <strong>Motivo:</strong> {b.reason}
                                                                </p>
                                                            )}

                                                            {b.disputeReason && (
                                                                <div className="text-xs text-orange-800 bg-orange-50/80 border border-orange-100 rounded-lg px-3 py-1.5 space-y-0.5">
                                                                    <p>
                                                                        <strong>Reporte:</strong> {b.disputeReason}
                                                                    </p>
                                                                    {b.disputeResolution && (
                                                                        <p className="text-emerald-800">
                                                                            <strong>Resolución Admin:</strong> {b.disputeResolution}
                                                                        </p>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminPage;