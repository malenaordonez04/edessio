import React, { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import axios from "axios";
import { io } from "socket.io-client";
import type { RootState } from "../../app/store";
import {
    MdCalendarToday,
    MdCheck,
    MdClose,
    MdInfoOutline,
    MdMessage,
    MdLock,
    MdPayment,
    MdPin,
    MdReportProblem,
    MdStar,
    MdStarBorder,
    MdVerifiedUser,
    MdCreditCard
} from "react-icons/md";
import { API_BASE_URL } from "../../config/api";

type BookingStatus =
    | "pending"
    | "awaiting_payment"
    | "confirmed"
    | "awaiting_confirmation"
    | "completed"
    | "disputed"
    | "rejected"
    | "cancelled";

interface PaymentInfo {
    _id: string;
    grossAmount: number;
    commissionRate: number;
    commissionAmount: number;
    tutorAmount: number;
    cardBrand: string;
    cardLast4: string;
    transactionId: string;
    payoutStatus: "held" | "released" | "frozen" | "refunded";
}

interface BookingItem {
    _id: string;
    subject: string;
    date: string;
    dayName: string;
    timeSlot: string;
    priceSnapshot?: number;
    status: BookingStatus;
    reason?: string;
    completionPin?: string;
    attendanceVerified?: boolean;
    confirmationDeadline?: string;
    completedBy?: "pin" | "student" | "auto_48h" | "admin";
    disputeReason?: string;
    disputeResolution?: string;
    hasReviewed?: boolean;
    payment?: PaymentInfo | null;
    seenByTutor: boolean;
    seenByStudent: boolean;
    student: {
        _id: string;
        name: string;
        email: string;
        profilePicture?: string;
    };
    tutor: {
        _id: string;
        name: string;
        email: string;
        profilePicture?: string;
        price?: number;
    };
}

interface AgendaTabProps {
    onBookingsSeen?: () => void;
    setActiveTab?: (tab: string) => void;
}

const CHAT_UNLOCKED_STATUSES: BookingStatus[] = [
    "confirmed",
    "awaiting_confirmation",
    "completed",
    "disputed"
];

const formatShortDate = (dateStr: string): string => {
    if (!dateStr) return "";
    const [, month, day] = dateStr.split("-");
    return `${day}/${month}`;
};

const formatDeadline = (isoDate?: string): string => {
    if (!isoDate) return "";
    const d = new Date(isoDate);
    return d.toLocaleString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
};

// Helpers de tarjeta (mismas reglas que el backend)
const detectCardBrand = (digits: string): string => {
    if (digits.startsWith("4")) return "Visa";
    if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
    if (/^3[47]/.test(digits)) return "American Express";
    return "";
};

const formatCardNumber = (raw: string): string => {
    const digits = raw.replace(/\D/g, "");
    if (/^3[47]/.test(digits)) {
        const capped = digits.slice(0, 15);
        return capped.replace(/^(\d{0,4})(\d{0,6})(\d{0,5}).*$/, (_, a, b, c) =>
            [a, b, c].filter(Boolean).join(" ")
        );
    }
    const capped = digits.slice(0, 16);
    return capped.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
};

const formatExpiry = (raw: string): string => {
    const digits = raw.replace(/\D/g, "").slice(0, 4);
    if (digits.length >= 3) {
        return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    return digits;
};

const passesLuhn = (digits: string): boolean => {
    if (!digits || /^0+$/.test(digits)) return false;
    let sum = 0;
    let shouldDouble = false;
    for (let i = digits.length - 1; i >= 0; i--) {
        let n = Number(digits[i]);
        if (shouldDouble) {
            n *= 2;
            if (n > 9) n -= 9;
        }
        sum += n;
        shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
};

const isValidFutureExpiry = (expiry: string): boolean => {
    const match = expiry.trim().match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
    if (!match) return false;
    const expMonth = Number(match[1]);
    const expYear = 2000 + Number(match[2]);
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    return expYear > currentYear || (expYear === currentYear && expMonth >= currentMonth);
};

// Componente para motivos/reportes largos con botón "Ver más / Ver menos"
const ExpandableText: React.FC<{ label: string; text: string; maxLength?: number }> = ({
    label,
    text,
    maxLength = 95
}) => {
    const [expanded, setExpanded] = useState(false);
    const isLong = text.length > maxLength;
    const displayText = isLong && !expanded ? `${text.slice(0, maxLength).trimEnd()}...` : text;

    return (
        <div className="mt-0.5 break-words">
            <span>
                {label}: "{displayText}"
            </span>
            {isLong && (
                <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    className="ml-1.5 font-semibold underline cursor-pointer hover:opacity-80"
                >
                    {expanded ? "Ver menos" : "Agrandar"}
                </button>
            )}
        </div>
    );
};

const AgendaTab: React.FC<AgendaTabProps> = ({ onBookingsSeen, setActiveTab }) => {
    const { token, user } = useSelector((state: RootState) => state.auth);
    const myId = String((user as any)?._id || (user as any)?.id || "");
    const isTutor = user?.role === "tutor";

    const [bookings, setBookings] = useState<BookingItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

    // Motivo de rechazo o cancelación
    const [activeReasonBox, setActiveReasonBox] = useState<{
        bookingId: string;
        targetStatus: "rejected" | "cancelled";
    } | null>(null);
    const [reasonText, setReasonText] = useState("");

    // Confirmación inline para borrar solicitud pending
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

    // Disputa
    const [disputeBox, setDisputeBox] = useState<{
        bookingId: string;
        reason: string;
    } | null>(null);

    // PIN del profesor por reserva
    const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
    const [pinLoadingId, setPinLoadingId] = useState<string | null>(null);

    // Modal pasarela de pago
    const [payModalBooking, setPayModalBooking] = useState<BookingItem | null>(null);
    const [cardType, setCardType] = useState<"debit" | "credit">("debit");
    const [cardHolder, setCardHolder] = useState("");
    const [cardNumber, setCardNumber] = useState("");
    const [cardExpiry, setCardExpiry] = useState("");
    const [cardCvv, setCardCvv] = useState("");
    const [payError, setPayError] = useState("");
    const [paySubmitting, setPaySubmitting] = useState(false);

    // Modal de reseña
    const [reviewModalBooking, setReviewModalBooking] = useState<BookingItem | null>(null);
    const [reviewRating, setReviewRating] = useState(0);
    const [reviewComment, setReviewComment] = useState("");
    const [reviewError, setReviewError] = useState("");
    const [reviewSubmitting, setReviewSubmitting] = useState(false);

    const showToast = (type: "success" | "error", text: string) => {
        setToast({ type, text });
        setTimeout(() => setToast(null), 4500);
    };

    const replaceBooking = (updated: BookingItem) => {
        setBookings((prev) => prev.map((b) => (b._id === updated._id ? updated : b)));
    };

    const fetchBookingsAndMarkSeen = useCallback(
        async (showSpinner = false) => {
            if (!token) return;
            if (showSpinner) setLoading(true);
            try {
                const config = { headers: { Authorization: `Bearer ${token}` } };
                const res = await axios.get(API_BASE_URL + "/api/bookings/my-bookings", config);
                const loadedBookings: BookingItem[] = res.data;
                setBookings(loadedBookings);

                const hasUnread = loadedBookings.some((b) =>
                    isTutor ? !b.seenByTutor : !b.seenByStudent
                );

                if (hasUnread) {
                    await axios.patch(API_BASE_URL + "/api/bookings/mark-seen", {}, config);
                    onBookingsSeen?.();
                }
            } catch (error) {
                console.error("Error al cargar reservas:", error);
            } finally {
                setLoading(false);
            }
        },
        [token, isTutor, onBookingsSeen]
    );

    useEffect(() => {
        fetchBookingsAndMarkSeen(true);
    }, [fetchBookingsAndMarkSeen]);

    // Sincronización en tiempo real entre pestañas/sesiones (sin exponer PIN al profesor)
    useEffect(() => {
        if (!myId || !token) return;
        const socket = io(API_BASE_URL);

        socket.on("connect", () => {
            socket.emit("register", myId);
        });

        socket.on("booking_updated", () => {
            fetchBookingsAndMarkSeen(false);
        });

        return () => {
            socket.disconnect();
        };
    }, [myId, token, fetchBookingsAndMarkSeen]);

    const handleOpenChat = (counterpart?: { _id: string; name: string; profilePicture?: string }) => {
        if (!counterpart?._id || !setActiveTab) return;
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

    const handleStatusChange = async (
        bookingId: string,
        status: "awaiting_payment" | "rejected" | "cancelled",
        reason?: string
    ) => {
        if (!token) return;
        try {
            const res = await axios.patch(
                `${API_BASE_URL}/api/bookings/${bookingId}/status`,
                { status, reason },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            replaceBooking(res.data);
            setActiveReasonBox(null);
            setReasonText("");

            if (status === "awaiting_payment") {
                showToast("success", "Solicitud aceptada. Esperando el pago del alumno para confirmar el turno.");
            } else if (status === "cancelled") {
                showToast("success", "Clase cancelada y notificación enviada por correo.");
            } else {
                showToast("success", "Solicitud rechazada.");
            }
        } catch (error: any) {
            showToast("error", error.response?.data?.message || "No se pudo actualizar la reserva.");
        }
    };

    const handleCancelPending = async (bookingId: string) => {
        if (!token) return;
        try {
            await axios.delete(`${API_BASE_URL}/api/bookings/${bookingId}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            setBookings((prev) => prev.filter((b) => b._id !== bookingId));
            setConfirmDeleteId(null);
            showToast("success", "Solicitud eliminada.");
        } catch (error: any) {
            showToast("error", error.response?.data?.message || "Error al eliminar la solicitud.");
        }
    };

    const handleOpenPayment = (booking: BookingItem) => {
        setPayModalBooking(booking);
        setCardType("debit");
        setCardHolder("");
        setCardNumber("");
        setCardExpiry("");
        setCardCvv("");
        setPayError("");
    };

    const handlePaySubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token || !payModalBooking) return;

        const cleanDigits = cardNumber.replace(/\D/g, "");
        const brand = detectCardBrand(cleanDigits);
        const isAmex = brand === "American Express";
        const validLength = isAmex
            ? cleanDigits.length === 15
            : cleanDigits.length === 13 || cleanDigits.length === 16 || cleanDigits.length === 19;

        if (!validLength) {
            setPayError(
                isAmex
                    ? "El número de American Express debe tener 15 dígitos."
                    : "El número de tarjeta debe tener 16 dígitos (o 13/19 según el emisor)."
            );
            return;
        }
        if (!passesLuhn(cleanDigits)) {
            setPayError("Número de tarjeta inválido. Revisá los dígitos ingresados.");
            return;
        }
        if (cardHolder.trim().split(/\s+/).length < 2) {
            setPayError("Ingresá nombre y apellido tal como figuran en la tarjeta.");
            return;
        }
        if (!isValidFutureExpiry(cardExpiry)) {
            setPayError("La fecha de vencimiento es inválida o la tarjeta está vencida.");
            return;
        }
        const expectedCvv = isAmex ? 4 : 3;
        if (cardCvv.replace(/\D/g, "").length !== expectedCvv) {
            setPayError(`El CVV debe tener ${expectedCvv} dígitos.`);
            return;
        }

        setPaySubmitting(true);
        setPayError("");
        try {
            const res = await axios.post(
                `${API_BASE_URL}/api/bookings/${payModalBooking._id}/pay`,
                {
                    cardHolder: cardHolder.trim(),
                    cardNumber: cleanDigits,
                    expiry: cardExpiry.trim(),
                    cvv: cardCvv.trim()
                },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            replaceBooking(res.data);
            setPayModalBooking(null);
            showToast(
                "success",
                "¡Pago retenido de forma segura! Tu clase quedó confirmada y el chat ya está habilitado."
            );
        } catch (error: any) {
            setPayError(error.response?.data?.message || "No se pudo procesar el pago.");
        } finally {
            setPaySubmitting(false);
        }
    };

    const handleVerifyPin = async (bookingId: string) => {
        if (!token) return;
        const pin = (pinInputs[bookingId] || "").trim();
        if (pin.length !== 4) {
            showToast("error", "Ingresá los 4 dígitos del código PIN.");
            return;
        }

        setPinLoadingId(bookingId);
        try {
            const res = await axios.post(
                `${API_BASE_URL}/api/bookings/${bookingId}/verify-pin`,
                { pin },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            replaceBooking(res.data);
            setPinInputs((prev) => ({ ...prev, [bookingId]: "" }));
            showToast("success", "¡PIN verificado! Clase completada y tu pago (80%) fue liberado.");
        } catch (error: any) {
            showToast("error", error.response?.data?.message || "PIN incorrecto.");
        } finally {
            setPinLoadingId(null);
        }
    };

    const handleManualConfirm = async (bookingId: string) => {
        if (!token) return;
        try {
            const res = await axios.patch(
                `${API_BASE_URL}/api/bookings/${bookingId}/confirm-completion`,
                {},
                { headers: { Authorization: `Bearer ${token}` } }
            );
            replaceBooking(res.data);
            showToast("success", "¡Gracias por confirmar! Ya podés dejar tu reseña.");
        } catch (error: any) {
            showToast("error", error.response?.data?.message || "No se pudo confirmar la clase.");
        }
    };

    const handleDisputeSubmit = async (bookingId: string) => {
        if (!token || !disputeBox?.reason.trim()) {
            showToast("error", "Describí el inconveniente antes de enviar el reporte.");
            return;
        }
        try {
            const res = await axios.post(
                `${API_BASE_URL}/api/bookings/${bookingId}/dispute`,
                { reason: disputeBox.reason.trim() },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            replaceBooking(res.data);
            setDisputeBox(null);
            showToast("success", "Reclamo enviado. El pago quedó congelado para revisión de un administrador.");
        } catch (error: any) {
            showToast("error", error.response?.data?.message || "No se pudo registrar el reclamo.");
        }
    };

    const handleReviewSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token || !reviewModalBooking) return;
        if (reviewRating === 0 && !reviewComment.trim()) {
            setReviewError("Seleccioná una puntuación o escribí un comentario.");
            return;
        }

        setReviewSubmitting(true);
        setReviewError("");
        try {
            await axios.post(
                API_BASE_URL + "/api/reviews",
                {
                    tutorId: reviewModalBooking.tutor._id,
                    rating: reviewRating,
                    comment: reviewComment.trim()
                },
                { headers: { Authorization: `Bearer ${token}` } }
            );

            const targetTutorId = reviewModalBooking.tutor._id;
            setBookings((prev) =>
                prev.map((b) =>
                    b.tutor._id === targetTutorId ? { ...b, hasReviewed: true } : b
                )
            );
            setReviewModalBooking(null);
            setReviewRating(0);
            setReviewComment("");
            showToast("success", "¡Gracias por dejar tu reseña!");
        } catch (error: any) {
            setReviewError(error.response?.data?.message || "No se pudo enviar la reseña.");
        } finally {
            setReviewSubmitting(false);
        }
    };

    const getStatusBadge = (status: BookingStatus) => {
        const styles: Record<BookingStatus, { label: string; cls: string }> = {
            pending: { label: "Pendiente", cls: "bg-yellow-100 text-yellow-800" },
            awaiting_payment: { label: "Esperando pago", cls: "bg-amber-100 text-amber-800" },
            confirmed: { label: "Confirmada", cls: "bg-green-100 text-green-700" },
            awaiting_confirmation: { label: "Por confirmar (48 hs)", cls: "bg-blue-100 text-primary" },
            completed: { label: "Completada", cls: "bg-emerald-100 text-emerald-800" },
            disputed: { label: "En revisión", cls: "bg-orange-100 text-orange-800" },
            rejected: { label: "No aceptada", cls: "bg-red-100 text-red-700" },
            cancelled: { label: "Cancelada", cls: "bg-gray-200 text-gray-700" }
        };
        const cfg = styles[status];
        return (
            <span className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${cfg.cls}`}>
                {cfg.label}
            </span>
        );
    };

    const getPayoutBadge = (payoutStatus?: PaymentInfo["payoutStatus"]) => {
        if (!payoutStatus) return null;
        const map = {
            held: { text: "Pago en custodia", cls: "bg-blue-50 text-primary border-blue-100" },
            released: { text: "Pago liberado", cls: "bg-emerald-50 text-emerald-700 border-emerald-100" },
            frozen: { text: "Pago congelado", cls: "bg-orange-50 text-orange-700 border-orange-100" },
            refunded: { text: "Reembolsado", cls: "bg-gray-100 text-gray-600 border-gray-200" }
        };
        const item = map[payoutStatus];
        return (
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${item.cls}`}>
                <MdVerifiedUser className="h-3 w-3" />
                {item.text}
            </span>
        );
    };

    if (loading) {
        return (
            <div className="p-6 text-center text-gray-500">
                {isTutor ? "Cargando tu agenda..." : "Cargando tus reservas..."}
            </div>
        );
    }

    const modalPrice = Number(payModalBooking?.priceSnapshot || payModalBooking?.tutor?.price || 0);
    const liveDigits = cardNumber.replace(/\D/g, "");
    const liveBrand = detectCardBrand(liveDigits);
    const liveIsAmex = liveBrand === "American Express";

    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2 mb-6">
                <MdCalendarToday className="text-primary" /> {isTutor ? "Agenda de Clases" : "Mis Reservas"}
            </h2>

            {toast && (
                <div
                    className={`mb-4 p-3.5 rounded-xl text-sm font-medium text-center ${
                        toast.type === "success"
                            ? "bg-green-50 text-green-700 border border-green-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                    }`}
                >
                    {toast.text}
                </div>
            )}

            {bookings.length === 0 ? (
                <div className="text-center py-12 text-gray-400 text-sm">
                    Todavía no tenés clases agendadas ni solicitudes pendientes.
                </div>
            ) : (
                <div className="space-y-4">
                    {bookings.map((booking) => {
                        const counterpart = isTutor ? booking.student : booking.tutor;
                        const wasUnread = isTutor ? !booking.seenByTutor : !booking.seenByStudent;
                        const isEditingReason = activeReasonBox?.bookingId === booking._id;
                        const isDisputing = disputeBox?.bookingId === booking._id;
                        const isConfirmingDelete = confirmDeleteId === booking._id;
                        const canChat = CHAT_UNLOCKED_STATUSES.includes(booking.status);
                        const classPrice = Number(booking.priceSnapshot || booking.tutor?.price || 0);

                        return (
                            <div
                                key={booking._id}
                                className={`p-4 sm:p-5 rounded-xl border transition-colors ${
                                    wasUnread
                                        ? "border-primary/40 bg-blue-50/30"
                                        : "border-gray-100 hover:bg-gray-50/40"
                                }`}
                            >
                                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                                    <div className="flex items-center gap-3">
                                        <img
                                            src={
                                                counterpart?.profilePicture ||
                                                `https://ui-avatars.com/api/?name=${encodeURIComponent(counterpart?.name || "U")}&background=random`
                                            }
                                            alt={counterpart?.name}
                                            className="h-12 w-12 rounded-full object-cover border border-gray-200 flex-shrink-0"
                                        />
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="font-bold text-gray-900">
                                                    {isTutor
                                                        ? `Alumno: ${counterpart?.name}`
                                                        : `Profesor: ${counterpart?.name}`}
                                                </p>
                                                {wasUnread && (
                                                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary text-white">
                                                        Nuevo
                                                    </span>
                                                )}
                                                {getPayoutBadge(booking.payment?.payoutStatus)}
                                            </div>
                                            <p className="text-sm text-gray-600 mt-0.5">
                                                Materia: <span className="font-semibold">{booking.subject}</span> •{" "}
                                                <span className="font-semibold">
                                                    {booking.dayName} {formatShortDate(booking.date)}
                                                </span>{" "}
                                                a las <span className="font-semibold">{booking.timeSlot} hs</span>
                                                {classPrice > 0 && (
                                                    <span className="text-gray-500">
                                                        {" "}• ${classPrice.toLocaleString("es-AR")}
                                                    </span>
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 self-end lg:self-center">
                                        {setActiveTab && counterpart?._id && (
                                            canChat ? (
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenChat(counterpart)}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 hover:bg-primary hover:text-white transition-colors cursor-pointer"
                                                >
                                                    <MdMessage className="h-3.5 w-3.5" />
                                                    <span>Mensaje</span>
                                                </button>
                                            ) : (
                                                <span
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-gray-100 text-gray-400"
                                                    title="El chat se habilita cuando la reserva esté abonada"
                                                >
                                                    <MdLock className="h-3 w-3" />
                                                    <span>Chat al pagar</span>
                                                </span>
                                            )
                                        )}

                                        {getStatusBadge(booking.status)}

                                        {/* PROFESOR: Aceptar o rechazar */}
                                        {isTutor && booking.status === "pending" && (
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    onClick={() => handleStatusChange(booking._id, "awaiting_payment")}
                                                    className="p-2 bg-green-600 text-white rounded-full hover:bg-green-700 transition-colors cursor-pointer"
                                                    title="Aceptar y habilitar pago al alumno"
                                                >
                                                    <MdCheck className="h-4 w-4" />
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        setActiveReasonBox({ bookingId: booking._id, targetStatus: "rejected" });
                                                        setReasonText("");
                                                    }}
                                                    className="p-2 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors cursor-pointer"
                                                    title="Rechazar solicitud"
                                                >
                                                    <MdClose className="h-4 w-4" />
                                                </button>
                                            </div>
                                        )}

                                        {/* ALUMNO: Borrar solicitud pending con confirmación */}
                                        {!isTutor && booking.status === "pending" && !isConfirmingDelete && (
                                            <button
                                                type="button"
                                                onClick={() => setConfirmDeleteId(booking._id)}
                                                className="text-xs text-red-500 hover:underline cursor-pointer"
                                            >
                                                Borrar solicitud
                                            </button>
                                        )}

                                        {/* ALUMNO: Pagar clase */}
                                        {!isTutor && booking.status === "awaiting_payment" && (
                                            <button
                                                type="button"
                                                onClick={() => handleOpenPayment(booking)}
                                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-secondary text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer shadow-xs"
                                            >
                                                <MdPayment className="h-4 w-4" />
                                                <span>Pagar clase</span>
                                            </button>
                                        )}

                                        {/* Cancelar clase (abre caja con botón rojo "Confirmar cancelación") */}
                                        {["awaiting_payment", "confirmed"].includes(booking.status) && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActiveReasonBox({ bookingId: booking._id, targetStatus: "cancelled" });
                                                    setReasonText("");
                                                }}
                                                className="text-xs text-gray-500 hover:text-red-500 hover:underline cursor-pointer"
                                            >
                                                Cancelar clase
                                            </button>
                                        )}

                                        {/* ALUMNO: Dejar reseña recién en completed */}
                                        {!isTutor && booking.status === "completed" && !booking.hasReviewed && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setReviewModalBooking(booking);
                                                    setReviewRating(0);
                                                    setReviewComment("");
                                                    setReviewError("");
                                                }}
                                                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full text-xs font-bold bg-primary text-white hover:opacity-90 cursor-pointer"
                                            >
                                                <MdStar className="h-3.5 w-3.5 text-yellow-300" />
                                                <span>Dejar reseña</span>
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Confirmación inline al borrar solicitud pending */}
                                {isConfirmingDelete && (
                                    <div className="mt-3 pt-3 border-t border-red-100 flex flex-wrap items-center justify-between gap-2 bg-red-50/60 px-3 py-2.5 rounded-lg">
                                        <p className="text-xs text-red-800 font-medium">
                                            ¿Seguro que querés borrar esta solicitud de clase?
                                        </p>
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleCancelPending(booking._id)}
                                                className="px-3.5 py-1.5 bg-red-500 text-white text-xs font-semibold rounded-lg hover:bg-red-600 cursor-pointer"
                                            >
                                                Sí, borrar
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setConfirmDeleteId(null)}
                                                className="px-3 py-1.5 bg-white text-gray-600 border border-gray-200 text-xs font-semibold rounded-lg hover:bg-gray-100 cursor-pointer"
                                            >
                                                Volver
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* BLOQUE PIN / CIERRE DE CLASE */}
                                {(booking.status === "confirmed" || booking.status === "awaiting_confirmation") && (
                                    <div className="mt-4 pt-3.5 border-t border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                                        {!isTutor ? (
                                            <div className="flex flex-wrap items-center gap-3">
                                                {booking.completionPin && (
                                                    <div className="inline-flex items-center gap-2 bg-primary text-white px-3.5 py-1.5 rounded-xl text-xs">
                                                        <MdPin className="h-4 w-4 text-accent" />
                                                        <span className="text-white/80">Tu PIN de clase:</span>
                                                        <span className="font-mono font-extrabold text-base tracking-widest text-accent">
                                                            {booking.completionPin}
                                                        </span>
                                                    </div>
                                                )}
                                                <span className="text-xs text-gray-500">
                                                    Compartíselo al profe recién al terminar la clase.
                                                    {booking.status === "awaiting_confirmation" && booking.confirmationDeadline && (
                                                        <strong className="text-primary ml-1">
                                                            Cierre automático: {formatDeadline(booking.confirmationDeadline)} hs.
                                                        </strong>
                                                    )}
                                                </span>
                                            </div>
                                        ) : (
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                                                    <MdPin className="h-4 w-4 text-primary" />
                                                    PIN de finalización:
                                                </span>
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    maxLength={4}
                                                    placeholder="Ej: 4821"
                                                    value={pinInputs[booking._id] || ""}
                                                    onChange={(e) =>
                                                        setPinInputs((prev) => ({
                                                            ...prev,
                                                            [booking._id]: e.target.value.replace(/\D/g, "")
                                                        }))
                                                    }
                                                    className="w-24 px-3 py-1.5 text-sm font-mono text-center border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                                                />
                                                <button
                                                    type="button"
                                                    disabled={pinLoadingId === booking._id}
                                                    onClick={() => handleVerifyPin(booking._id)}
                                                    className="px-3.5 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                                >
                                                    {pinLoadingId === booking._id ? "Validando..." : "Validar PIN"}
                                                </button>
                                            </div>
                                        )}

                                        <div className="flex flex-wrap items-center gap-2">
                                            {!isTutor && booking.status === "awaiting_confirmation" && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleManualConfirm(booking._id)}
                                                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                                                >
                                                    Confirmar clase realizada
                                                </button>
                                            )}

                                            <button
                                                type="button"
                                                onClick={() => setDisputeBox({ bookingId: booking._id, reason: "" })}
                                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-orange-200 text-orange-700 bg-orange-50 text-xs font-semibold hover:bg-orange-100 cursor-pointer"
                                            >
                                                <MdReportProblem className="h-3.5 w-3.5" />
                                                <span>Reportar problema</span>
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Cuadro desplegable: "Rechazar" si es rejected, "Confirmar cancelación" si es cancelled */}
                                {isEditingReason && (
                                    <div className="mt-4 pt-3 border-t border-gray-100 flex flex-col sm:flex-row gap-2">
                                        <input
                                            type="text"
                                            value={reasonText}
                                            onChange={(e) => setReasonText(e.target.value)}
                                            placeholder={
                                                activeReasonBox.targetStatus === "rejected"
                                                    ? "Motivo opcional para el alumno..."
                                                    : "Motivo de la cancelación (ej: Surgió un imprevisto)..."
                                            }
                                            className="flex-grow px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                                        />
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleStatusChange(
                                                        booking._id,
                                                        activeReasonBox.targetStatus,
                                                        reasonText.trim()
                                                    )
                                                }
                                                className="px-4 py-2 bg-red-500 text-white text-xs font-semibold rounded-lg hover:bg-red-600 cursor-pointer"
                                            >
                                                {activeReasonBox.targetStatus === "rejected" ? "Rechazar" : "Confirmar cancelación"}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setActiveReasonBox(null)}
                                                className="px-3 py-2 bg-gray-100 text-gray-600 text-xs font-semibold rounded-lg hover:bg-gray-200 cursor-pointer"
                                            >
                                                Volver
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Cuadro desplegable para abrir disputa */}
                                {isDisputing && (
                                    <div className="mt-4 pt-3 border-t border-orange-100 flex flex-col sm:flex-row gap-2">
                                        <input
                                            type="text"
                                            value={disputeBox.reason}
                                            onChange={(e) =>
                                                setDisputeBox({ ...disputeBox, reason: e.target.value })
                                            }
                                            placeholder="Contanos qué ocurrió (ej: El profe no se conectó, problema técnico...)"
                                            className="flex-grow px-3 py-2 text-sm border border-orange-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400"
                                        />
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleDisputeSubmit(booking._id)}
                                                className="px-4 py-2 bg-orange-600 text-white text-xs font-semibold rounded-lg hover:bg-orange-700 cursor-pointer"
                                            >
                                                Enviar reporte
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDisputeBox(null)}
                                                className="px-3 py-2 bg-gray-100 text-gray-600 text-xs font-semibold rounded-lg hover:bg-gray-200 cursor-pointer"
                                            >
                                                Volver
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Aviso de disputa abierta con botón "Agrandar" si el texto es largo */}
                                {booking.status === "disputed" && (
                                    <div className="mt-3 p-3 rounded-lg bg-orange-50 border border-orange-200 flex items-start gap-2 text-xs text-orange-800">
                                        <MdReportProblem className="h-4 w-4 text-orange-600 flex-shrink-0 mt-0.5" />
                                        <div className="min-w-0 flex-1">
                                            <p className="font-semibold">
                                                Esta clase está en revisión por un administrador (pago congelado).
                                            </p>
                                            {booking.disputeReason && (
                                                <ExpandableText label="Reporte" text={booking.disputeReason} />
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Aviso de rechazo o cancelación con botón "Agrandar" si el texto es largo */}
                                {(booking.status === "rejected" || booking.status === "cancelled") && (
                                    <div className="mt-3 p-3 rounded-lg bg-red-50/70 border border-red-100 flex items-start gap-2 text-xs text-red-800">
                                        <MdInfoOutline className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                                        <div className="min-w-0 flex-1">
                                            <p className="font-semibold">
                                                {booking.status === "rejected"
                                                    ? "El profesor no pudo aceptar este horario."
                                                    : "Esta clase fue cancelada."}
                                            </p>
                                            {booking.reason && (
                                                <ExpandableText label="Motivo" text={booking.reason} />
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Desglose de comisión visible ÚNICAMENTE para el profesor */}
                                {isTutor && booking.payment && (
                                    <p className="mt-2.5 text-[11px] text-gray-400">
                                        Total abonado: ${booking.payment.grossAmount.toLocaleString("es-AR")} • Comisión Edessio (20%): ${booking.payment.commissionAmount.toLocaleString("es-AR")} • Tu neto (80%): <strong className="text-gray-600">${booking.payment.tutorAmount.toLocaleString("es-AR")}</strong>
                                    </p>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ================= MODAL PASARELA DE PAGO (SIN MOSTRAR COMISIÓN AL ALUMNO) ================= */}
            {payModalBooking && (
                <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
                        <div className="bg-primary text-white p-5 flex items-center justify-between">
                            <div>
                                <p className="text-[11px] uppercase tracking-wider text-accent font-semibold">
                                    Pago protegido
                                </p>
                                <h3 className="text-lg font-bold">
                                    Abonar clase de {payModalBooking.subject}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setPayModalBooking(null)}
                                className="p-1 rounded-full hover:bg-white/10 cursor-pointer"
                            >
                                <MdClose className="h-5 w-5" />
                            </button>
                        </div>

                        <form onSubmit={handlePaySubmit} className="p-5 space-y-4">
                            {/* Resumen limpio: solo lo que paga el alumno */}
                            <div className="bg-slate-50 border border-gray-200 rounded-xl p-3.5 text-xs space-y-1.5">
                                <div className="flex justify-between text-gray-600">
                                    <span>Profesor</span>
                                    <span className="font-semibold text-gray-900">{payModalBooking.tutor.name}</span>
                                </div>
                                <div className="flex justify-between text-gray-600">
                                    <span>Fecha y hora</span>
                                    <span className="font-semibold text-gray-900">
                                        {payModalBooking.dayName} {formatShortDate(payModalBooking.date)} • {payModalBooking.timeSlot} hs
                                    </span>
                                </div>
                                <div className="flex justify-between text-sm font-extrabold text-primary pt-2 border-t border-gray-200">
                                    <span>Total a abonar</span>
                                    <span>${modalPrice.toLocaleString("es-AR")}</span>
                                </div>
                            </div>

                            {/* Selector Débito / Crédito */}
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setCardType("debit")}
                                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                                        cardType === "debit"
                                            ? "bg-primary text-white border-primary"
                                            : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                                    }`}
                                >
                                    Tarjeta de débito
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCardType("credit")}
                                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                                        cardType === "credit"
                                            ? "bg-primary text-white border-primary"
                                            : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                                    }`}
                                >
                                    Tarjeta de crédito
                                </button>
                            </div>

                            <div className="space-y-3">
                                <input
                                    type="text"
                                    required
                                    placeholder="Nombre y apellido como figuran en la tarjeta"
                                    value={cardHolder}
                                    onChange={(e) => setCardHolder(e.target.value)}
                                    className="w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary"
                                />

                                <div className="relative">
                                    <MdCreditCard className="h-5 w-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        required
                                        inputMode="numeric"
                                        maxLength={liveIsAmex ? 17 : 19}
                                        placeholder="Número de tarjeta"
                                        value={cardNumber}
                                        onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                                        className="w-full pl-10 pr-24 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary font-mono"
                                    />
                                    {liveBrand && (
                                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-50 text-primary">
                                            {liveBrand}
                                        </span>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <input
                                        type="text"
                                        required
                                        inputMode="numeric"
                                        maxLength={5}
                                        placeholder="MM/AA"
                                        value={cardExpiry}
                                        onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                                        className="w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary font-mono"
                                    />
                                    <input
                                        type="password"
                                        required
                                        inputMode="numeric"
                                        maxLength={liveIsAmex ? 4 : 3}
                                        placeholder={liveIsAmex ? "CVV (4 dígitos)" : "CVV (3 dígitos)"}
                                        value={cardCvv}
                                        onChange={(e) =>
                                            setCardCvv(e.target.value.replace(/\D/g, "").slice(0, liveIsAmex ? 4 : 3))
                                        }
                                        className="w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary font-mono"
                                    />
                                </div>
                            </div>

                            {payError && (
                                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-2.5 text-center">
                                    {payError}
                                </p>
                            )}

                            <p className="text-[11px] text-gray-500 text-center flex items-center justify-center gap-1.5 leading-snug">
                                <MdVerifiedUser className="h-4 w-4 text-primary flex-shrink-0" />
                                <span>
                                    Tu dinero queda retenido de forma segura y se libera al profesor recién cuando la clase se completa (por PIN o pasadas 48 hs sin reclamos).
                                </span>
                            </p>

                            <div className="flex gap-2.5 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setPayModalBooking(null)}
                                    className="flex-1 py-2.5 rounded-full bg-gray-100 text-gray-700 text-sm font-semibold hover:bg-gray-200 cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={paySubmitting}
                                    className="flex-1 py-2.5 rounded-full bg-primary text-white text-sm font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                >
                                    {paySubmitting
                                        ? "Validando pago..."
                                        : `Pagar $${modalPrice.toLocaleString("es-AR")}`}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ================= MODAL RESEÑA ================= */}
            {reviewModalBooking && (
                <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
                        <div className="flex items-start justify-between">
                            <div>
                                <h3 className="text-lg font-bold text-gray-900">
                                    Calificá tu clase con {reviewModalBooking.tutor.name}
                                </h3>
                                <p className="text-xs text-gray-500">
                                    {reviewModalBooking.subject} • {formatShortDate(reviewModalBooking.date)}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setReviewModalBooking(null)}
                                className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                            >
                                <MdClose className="h-5 w-5" />
                            </button>
                        </div>

                        <form onSubmit={handleReviewSubmit} className="space-y-4">
                            <div className="flex justify-center gap-1.5">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                        key={star}
                                        type="button"
                                        onClick={() => setReviewRating(star)}
                                        className="cursor-pointer p-0.5"
                                    >
                                        {star <= reviewRating ? (
                                            <MdStar className="h-8 w-8 text-yellow-400" />
                                        ) : (
                                            <MdStarBorder className="h-8 w-8 text-gray-300" />
                                        )}
                                    </button>
                                ))}
                            </div>

                            <textarea
                                rows={3}
                                value={reviewComment}
                                onChange={(e) => setReviewComment(e.target.value)}
                                placeholder="Contá cómo fue tu experiencia..."
                                className="w-full p-3 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                            />

                            {reviewError && (
                                <p className="text-xs text-red-600 text-center">{reviewError}</p>
                            )}

                            <div className="flex gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setReviewModalBooking(null)}
                                    className="flex-1 py-2.5 rounded-full bg-gray-100 text-gray-700 text-sm font-semibold cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={reviewSubmitting}
                                    className="flex-1 py-2.5 rounded-full bg-primary text-white text-sm font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                >
                                    {reviewSubmitting ? "Enviando..." : "Publicar reseña"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AgendaTab;