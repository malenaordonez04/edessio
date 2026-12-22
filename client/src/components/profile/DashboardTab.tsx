import React, { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import axios from "axios";
import { io } from "socket.io-client";
import type { RootState } from "../../app/store";
import { capitalize } from "../../utils/textFormatters";
import {
    MdCheckCircle,
    MdAccessTime,
    MdMessage,
    MdCalendarToday,
    MdArrowForward,
    MdAttachMoney,
    MdVerifiedUser,
    MdDoneAll,
    MdPeople,
    MdPayment,
    MdAccountBalance
} from "react-icons/md";
import { API_BASE_URL } from "../../config/api";

interface BookingItem {
    _id: string;
    subject: string;
    date: string;
    dayName: string;
    timeSlot: string;
    status:
        | "pending"
        | "awaiting_payment"
        | "confirmed"
        | "awaiting_confirmation"
        | "completed"
        | "disputed"
        | "rejected"
        | "cancelled";
    student: {
        _id: string;
        name: string;
        profilePicture?: string;
    };
    tutor: {
        _id: string;
        name: string;
        profilePicture?: string;
        price?: number;
    };
}

interface TutorStats {
    releasedThisMonth: number;
    totalReleased: number;
    heldAmount: number;
    frozenAmount: number;
    completedThisMonth: number;
    upcomingConfirmed: number;
    pendingRequests: number;
    uniqueStudents: number;
}

interface PayoutStatus {
    loaded: boolean;
    configured: boolean;
    destinationLabel: string;
}

interface DashboardTabProps {
    setActiveTab: (tab: string) => void;
}

const formatShortDate = (dateStr: string): string => {
    if (!dateStr) return "";
    const [, month, day] = dateStr.split("-");
    return `${day}/${month}`;
};

const getTodayString = (): string => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

const DashboardTab: React.FC<DashboardTabProps> = ({ setActiveTab }) => {
    const { token, user } = useSelector((state: RootState) => state.auth);
    const [bookings, setBookings] = useState<BookingItem[]>([]);
    const [conversationsCount, setConversationsCount] = useState<number>(0);
    const [tutorStats, setTutorStats] = useState<TutorStats | null>(null);
    const [payoutStatus, setPayoutStatus] = useState<PayoutStatus>({
        loaded: false,
        configured: false,
        destinationLabel: ""
    });
    const [loading, setLoading] = useState<boolean>(true);

    const isTutor = user?.role === "tutor";
    const myId = String((user as any)?._id || (user as any)?.id || "");
    const todayStr = getTodayString();

    const fetchDashboardData = useCallback(
        async (showSpinner = false) => {
            if (!token) return;
            if (showSpinner) setLoading(true);
            try {
                const config = { headers: { Authorization: `Bearer ${token}` } };

                const requests: Promise<any>[] = [
                    axios.get(API_BASE_URL + "/api/bookings/my-bookings", config),
                    axios.get(API_BASE_URL + "/api/messages/conversations", config)
                ];

                if (isTutor) {
                    requests.push(
                        axios.get(API_BASE_URL + "/api/bookings/tutor-stats", config),
                        axios.get(API_BASE_URL + "/api/profile", config)
                    );
                }

                const [bookingsRes, conversationsRes, statsRes, profileRes] = await Promise.all(requests);

                setBookings(Array.isArray(bookingsRes.data) ? bookingsRes.data : []);
                setConversationsCount(Array.isArray(conversationsRes.data) ? conversationsRes.data.length : 0);
                if (isTutor && statsRes?.data) {
                    setTutorStats(statsRes.data);
                }
                if (isTutor && profileRes?.data) {
                    const info = profileRes.data.payoutInfo;
                    const configured = Boolean(
                        info?.accountHolder && info?.cuitCuil && (info?.cbuOrCvu || info?.alias)
                    );
                    const label = info?.alias
                        ? info.alias
                        : info?.cbuOrCvu
                            ? `CBU ••••${String(info.cbuOrCvu).slice(-4)}`
                            : "";
                    setPayoutStatus({
                        loaded: true,
                        configured,
                        destinationLabel: label
                    });
                }
            } catch (error) {
                console.error("Error al cargar datos del dashboard:", error);
            } finally {
                setLoading(false);
            }
        },
        [token, isTutor]
    );

    useEffect(() => {
        fetchDashboardData(true);
    }, [fetchDashboardData]);

    useEffect(() => {
        if (!token || !myId) return;
        const socket = io(API_BASE_URL);
        socket.on("connect", () => {
            socket.emit("register", myId);
        });
        socket.on("booking_updated", () => {
            fetchDashboardData(false);
        });
        return () => {
            socket.disconnect();
        };
    }, [token, myId, fetchDashboardData]);

    const handleOpenChat = (counterpart?: { _id: string; name: string; profilePicture?: string }) => {
        if (!counterpart?._id) return;
        localStorage.setItem(
            "activeChatContact",
            JSON.stringify({
                _id: counterpart._id,
                name: counterpart.name,
                profilePicture: counterpart.profilePicture,
                role: isTutor ? "student" : "tutor"
            })
        );
        setActiveTab("messages");
    };

    const upcomingConfirmed = bookings
        .filter((b) => b.status === "confirmed" && b.date >= todayStr)
        .sort((a, b) => a.date.localeCompare(b.date) || a.timeSlot.localeCompare(b.timeSlot));

    const pendingBookings = bookings.filter((b) => b.status === "pending");
    const awaitingPaymentBookings = bookings.filter((b) => b.status === "awaiting_payment");

    if (loading) {
        return <div className="p-6 text-center text-gray-500">Cargando resumen de actividad...</div>;
    }

    const currentMonthName = new Date().toLocaleDateString("es-AR", { month: "long" });

    return (
        <div className="space-y-6">
            {/* Encabezado de bienvenida */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                <h2 className="text-2xl font-bold text-gray-800">
                    ¡Hola, {capitalize(user?.name || "Usuario")}!
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                    {isTutor
                        ? "Este es el resumen de tus ingresos, próximas clases, solicitudes pendientes y mensajes con alumnos."
                        : "Acá podés ver tus próximas clases confirmadas y el estado de tus solicitudes."}
                </p>
            </div>

            {/* Aviso si al profesor le falta cargar CBU/CVU o Alias */}
            {isTutor && payoutStatus.loaded && !payoutStatus.configured && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <p className="text-sm text-amber-900 flex items-center gap-2 font-medium">
                        <MdAccountBalance className="h-5 w-5 text-amber-600 flex-shrink-0" />
                        <span>
                            Todavía no cargaste tus datos de cobro (CBU/CVU o Alias). Configuralos para saber adónde liberar tus pagos.
                        </span>
                    </p>
                    <button
                        type="button"
                        onClick={() => setActiveTab("profile")}
                        className="text-sm font-bold text-amber-950 flex items-center gap-1 hover:underline cursor-pointer whitespace-nowrap"
                    >
                        Cargar datos <MdArrowForward />
                    </button>
                </div>
            )}

            {/* Métricas económicas y de desempeño (solo Profesor) */}
            {isTutor && tutorStats && (
                <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-400 px-1">
                        Tus métricas • {capitalize(currentMonthName)}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                        <div className="bg-primary text-white rounded-xl shadow-sm p-5 space-y-1">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-white/75">
                                    Ingresos liberados (mes)
                                </span>
                                <MdAttachMoney className="h-5 w-5 text-accent" />
                            </div>
                            <p className="text-2xl font-extrabold text-accent">
                                ${tutorStats.releasedThisMonth.toLocaleString("es-AR")}
                            </p>
                            <p className="text-[11px] text-white/65">
                                Neto 80% • Histórico: ${tutorStats.totalReleased.toLocaleString("es-AR")}
                            </p>
                            {payoutStatus.loaded && payoutStatus.configured && (
                                <p className="text-[11px] text-white/75 truncate">
                                    Destino: {payoutStatus.destinationLabel}
                                </p>
                            )}
                        </div>

                        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 space-y-1">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-gray-500">
                                    Saldo en custodia
                                </span>
                                <MdVerifiedUser className="h-5 w-5 text-primary" />
                            </div>
                            <p className="text-2xl font-extrabold text-gray-900">
                                ${tutorStats.heldAmount.toLocaleString("es-AR")}
                            </p>
                            {tutorStats.frozenAmount > 0 ? (
                                <p className="text-[11px] text-orange-600 font-medium">
                                    En revisión: ${tutorStats.frozenAmount.toLocaleString("es-AR")}
                                </p>
                            ) : (
                                <p className="text-[11px] text-gray-400">
                                    Se libera al validar PIN o 48 hs
                                </p>
                            )}
                        </div>

                        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 space-y-1">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-gray-500">
                                    Clases completadas (mes)
                                </span>
                                <MdDoneAll className="h-5 w-5 text-emerald-600" />
                            </div>
                            <p className="text-2xl font-extrabold text-gray-900">
                                {tutorStats.completedThisMonth}
                            </p>
                            <p className="text-[11px] text-gray-400">
                                Confirmadas por dar: {tutorStats.upcomingConfirmed}
                            </p>
                        </div>

                        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 space-y-1">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-gray-500">
                                    Alumnos atendidos
                                </span>
                                <MdPeople className="h-5 w-5 text-secondary" />
                            </div>
                            <p className="text-2xl font-extrabold text-gray-900">
                                {tutorStats.uniqueStudents}
                            </p>
                            <p className="text-[11px] text-gray-400">
                                Estudiantes con clases completadas
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Tarjetas de resumen rápido */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 flex items-center gap-4">
                    <div className="p-3 rounded-full bg-green-50 text-green-600">
                        <MdCheckCircle className="h-7 w-7" />
                    </div>
                    <div>
                        <p className="text-sm text-gray-500">Próximas clases</p>
                        <p className="text-2xl font-bold text-gray-900">{upcomingConfirmed.length}</p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => setActiveTab("agenda")}
                    className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 flex items-center gap-4 text-left hover:border-primary transition-colors cursor-pointer"
                >
                    <div className="p-3 rounded-full bg-yellow-50 text-yellow-600">
                        <MdAccessTime className="h-7 w-7" />
                    </div>
                    <div>
                        <p className="text-sm text-gray-500">
                            {isTutor ? "Solicitudes por aprobar" : "Por aprobar / pagar"}
                        </p>
                        <p className="text-2xl font-bold text-gray-900">
                            {isTutor
                                ? pendingBookings.length
                                : pendingBookings.length + awaitingPaymentBookings.length}
                        </p>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setActiveTab("messages")}
                    className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 flex items-center gap-4 text-left hover:border-primary transition-colors cursor-pointer"
                >
                    <div className="p-3 rounded-full bg-blue-50 text-primary">
                        <MdMessage className="h-7 w-7" />
                    </div>
                    <div>
                        <p className="text-sm text-gray-500">Chats activos</p>
                        <p className="text-2xl font-bold text-gray-900">{conversationsCount}</p>
                    </div>
                </button>
            </div>

            {/* Banner para alumnos si tienen clases aceptadas esperando pago */}
            {!isTutor && awaitingPaymentBookings.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <p className="text-sm text-amber-900 flex items-center gap-2 font-medium">
                        <MdPayment className="h-5 w-5 text-amber-600 flex-shrink-0" />
                        <span>
                            {awaitingPaymentBookings.length === 1
                                ? "Tenés 1 clase aceptada esperando tu pago para quedar confirmada."
                                : `Tenés ${awaitingPaymentBookings.length} clases aceptadas esperando tu pago para quedar confirmadas.`}
                        </span>
                    </p>
                    <button
                        type="button"
                        onClick={() => setActiveTab("agenda")}
                        className="text-sm font-bold text-amber-950 flex items-center gap-1 hover:underline cursor-pointer whitespace-nowrap"
                    >
                        Ir a Mis Reservas <MdArrowForward />
                    </button>
                </div>
            )}

            {/* Banner si hay solicitudes pendientes */}
            {pendingBookings.length > 0 && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <p className="text-sm text-yellow-800">
                        {isTutor
                            ? `Tenés ${pendingBookings.length} solicitud(es) de clase esperando tu confirmación.`
                            : `Tenés ${pendingBookings.length} solicitud(es) esperando que el profesor acepte el horario.`}
                    </p>
                    <button
                        type="button"
                        onClick={() => setActiveTab("agenda")}
                        className="text-sm font-semibold text-yellow-900 flex items-center gap-1 hover:underline cursor-pointer whitespace-nowrap"
                    >
                        {isTutor ? "Revisar en Agenda" : "Ver en Mis Reservas"} <MdArrowForward />
                    </button>
                </div>
            )}

            {/* Listado de próximas clases confirmadas */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                        <MdCalendarToday className="text-primary" /> Próximas Clases Confirmadas
                    </h3>
                    <button
                        type="button"
                        onClick={() => setActiveTab("agenda")}
                        className="text-sm text-primary font-medium hover:underline cursor-pointer"
                    >
                        Ver todas
                    </button>
                </div>

                {upcomingConfirmed.length === 0 ? (
                    <div className="text-center py-8 text-gray-400 text-sm">
                        {isTutor
                            ? "No tenés clases próximas confirmadas."
                            : "No tenés clases próximas confirmadas. Explorá profesores para reservar tu primera clase."}
                    </div>
                ) : (
                    <div className="divide-y divide-gray-100">
                        {upcomingConfirmed.map((booking) => {
                            const counterpart = isTutor ? booking.student : booking.tutor;

                            return (
                                <div
                                    key={booking._id}
                                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                    <div className="flex items-center gap-3">
                                        <img
                                            src={
                                                counterpart?.profilePicture ||
                                                `https://ui-avatars.com/api/?name=${encodeURIComponent(counterpart?.name || "U")}&background=random`
                                            }
                                            alt={counterpart?.name}
                                            className="h-11 w-11 rounded-full object-cover border border-gray-200"
                                        />
                                        <div>
                                            <p className="font-bold text-gray-900 text-sm">
                                                {capitalize(booking.subject)} —{" "}
                                                {isTutor
                                                    ? `Alumno: ${capitalize(counterpart?.name)}`
                                                    : `Profesor: ${capitalize(counterpart?.name)}`}
                                            </p>
                                            <p className="text-xs text-gray-500">
                                                {booking.dayName} {formatShortDate(booking.date)} a las {booking.timeSlot} hs
                                            </p>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => handleOpenChat(counterpart)}
                                        className="self-start sm:self-center inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 hover:bg-primary hover:text-white transition-colors cursor-pointer"
                                    >
                                        <MdMessage className="h-3.5 w-3.5" />
                                        <span>Enviar mensaje</span>
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

export default DashboardTab;