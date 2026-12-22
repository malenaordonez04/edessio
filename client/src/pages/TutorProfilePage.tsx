import React, { useState, useEffect, useRef, useCallback } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import axios from "axios";
import { io } from "socket.io-client";
import type { RootState } from "../app/store";
import { capitalize, capitalizeSentence, translateModality } from "../utils/textFormatters";
import type { Tutor, Review } from "../types";
import {
    MdLocationOn,
    MdVideocam,
    MdMessage,
    MdLogin,
    MdStarBorder,
    MdCalendarToday,
    MdCheckCircle,
    MdSchool,
    MdLock
} from "react-icons/md";

import ReviewCard from "../components/ReviewCard";
import ReviewForm from "../components/ReviewForm";
import StarRating from "../components/StarRating";
import TutorAvailabilitySection from "../components/TutorAvailabilitySection";
import VerifiedBadge from "../components/VerifiedBadge";
import { API_BASE_URL } from "../config/api";

type ActiveBookingStatus =
    | "pending"
    | "awaiting_payment"
    | "confirmed"
    | "awaiting_confirmation"
    | "disputed";

interface ActiveBookingSummary {
    _id: string;
    subject: string;
    date: string;
    dayName: string;
    timeSlot: string;
    status: ActiveBookingStatus;
}

interface ReviewAccess {
    canReview: boolean;
    hasCompletedClass: boolean;
    hasReviewed: boolean;
    hasActiveMatch: boolean;
    activeBookings?: ActiveBookingSummary[];
}

const BOOKING_STATUS_META: Record<ActiveBookingStatus, { label: string; cls: string }> = {
    pending: { label: "Pendiente de respuesta", cls: "text-amber-700" },
    awaiting_payment: { label: "Aceptada — Esperando pago", cls: "text-amber-700 font-bold" },
    confirmed: { label: "Confirmada", cls: "text-emerald-700" },
    awaiting_confirmation: { label: "Por confirmar (48 hs)", cls: "text-primary" },
    disputed: { label: "En revisión", cls: "text-orange-700" }
};

const formatShortDate = (dateStr?: string): string => {
    if (!dateStr || !dateStr.includes("-")) return "";
    const [, month, day] = dateStr.split("-");
    return `${day}/${month}`;
};

const TutorProfilePage: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const availabilityRef = useRef<HTMLDivElement | null>(null);

    const [tutor, setTutor] = useState<Tutor | null>(null);
    const [loading, setLoading] = useState(true);

    const [reviews, setReviews] = useState<Review[]>([]);
    const [loadingReviews, setLoadingReviews] = useState(true);

    // Permisos reales del usuario frente a este profesor (chat, reseña y clases agendadas)
    const [reviewAccess, setReviewAccess] = useState<ReviewAccess | null>(null);
    const [checkingAccess, setCheckingAccess] = useState(false);

    const { user, token } = useSelector((state: RootState) => state.auth);
    const currentUserId = String((user as any)?._id || (user as any)?.id || "");

    useEffect(() => {
        const fetchTutor = async () => {
            setLoading(true);
            try {
                const response = await axios.get(`${API_BASE_URL}/api/tutors/${id}`);
                setTutor(response.data);
            } catch (error) {
                console.error("Error al obtener el perfil del profesor", error);
            } finally {
                setLoading(false);
            }
        };

        if (id) {
            fetchTutor();
        }
    }, [id]);

    const fetchReviews = async () => {
        if (!id) return;
        setLoadingReviews(true);
        try {
            const response = await axios.get(`${API_BASE_URL}/api/reviews/${id}`);
            setReviews(response.data);
        } catch (error) {
            console.error("Error al cargar las reseñas:", error);
        } finally {
            setLoadingReviews(false);
        }
    };

    useEffect(() => {
        fetchReviews();
    }, [id]);

    // Consulta si el alumno logueado tiene match activo (chat), clase completada sin reseña y reservas agendadas
    const checkAccess = useCallback(
        async (showSpinner = true) => {
            if (!token || !user || user.role !== "student" || !id) {
                setReviewAccess(null);
                return;
            }
            if (showSpinner) setCheckingAccess(true);
            try {
                const res = await axios.get(`${API_BASE_URL}/api/reviews/can-review/${id}`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                setReviewAccess(res.data);
            } catch (error) {
                console.error("Error al verificar permisos de reseña y chat:", error);
                setReviewAccess(null);
            } finally {
                if (showSpinner) setCheckingAccess(false);
            }
        },
        [token, user, id]
    );

    useEffect(() => {
        checkAccess(true);
    }, [checkAccess]);

    // Mantiene el banner de reservas, el botón de chat y el permiso de reseña sincronizados en tiempo real
    useEffect(() => {
        if (!token || !user || user.role !== "student" || !id || !currentUserId) return;

        const socket = io(API_BASE_URL);

        socket.on("connect", () => {
            socket.emit("register", currentUserId);
        });

        socket.on("booking_updated", () => {
            checkAccess(false);
        });

        return () => {
            socket.disconnect();
        };
    }, [token, user, id, currentUserId, checkAccess]);

    const handleContactTutor = () => {
        if (!user) {
            navigate("/login");
            return;
        }
        if (!tutor) return;

        localStorage.setItem(
            "activeChatContact",
            JSON.stringify({
                _id: tutor._id,
                name: tutor.name,
                profilePicture: tutor.profilePicture,
                role: "tutor"
            })
        );
        navigate("/profile?tab=messages");
    };

    const scrollToAvailability = () => {
        availabilityRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    if (loading) {
        return <p className="text-center py-20 text-gray-500">Cargando perfil del profesor...</p>;
    }
    if (!tutor) {
        return <p className="text-center py-20 text-gray-500">No se encontró al profesor.</p>;
    }

    // Promediamos solo las reseñas que efectivamente tienen estrellas (rating > 0)
    const ratedReviews = reviews.filter((review) => (review.rating || 0) > 0);
    const averageRating =
        ratedReviews.length > 0
            ? ratedReviews.reduce((acc, review) => acc + (review.rating || 0), 0) / ratedReviews.length
            : 0;

    const isOwnProfile = Boolean(user && currentUserId === String(tutor._id));
    const isNonStudentAccount = Boolean(user && user.role !== "student");
    const canChatNow = user?.role === "student" && Boolean(reviewAccess?.hasActiveMatch);
    const activeBookings = reviewAccess?.activeBookings ?? [];

    return (
        <div className="bg-slate-50 min-h-screen pb-24 lg:pb-16">
            <div className="container mx-auto max-w-6xl px-4 pt-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                    {/* ================= COLUMNA IZQUIERDA (4 cols): CREDENCIAL DOCENTE STICKY ================= */}
                    <aside className="lg:col-span-4 lg:sticky lg:top-24">
                        <div className="bg-primary text-white rounded-3xl shadow-xl overflow-hidden relative">
                            {/* Detalle decorativo sutil */}
                            <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-secondary/15 blur-2xl pointer-events-none" />

                            <div className="p-6 sm:p-7 flex flex-col items-center text-center relative z-10">
                                {/* Badge superior de modalidad */}
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-white/10 text-accent mb-5">
                                    {tutor.modality === "remote" ? (
                                        <MdVideocam className="h-3.5 w-3.5" />
                                    ) : (
                                        <MdLocationOn className="h-3.5 w-3.5" />
                                    )}
                                    {translateModality(tutor.modality)}
                                </span>

                                {/* Foto cuadrada redondeada con proporción fija */}
                                <img
                                    src={
                                        tutor.profilePicture ||
                                        `https://ui-avatars.com/api/?name=${encodeURIComponent(tutor.name)}&size=256&background=random`
                                    }
                                    alt={`Foto de perfil de ${tutor.name}`}
                                    className="w-32 h-32 sm:w-36 sm:h-36 rounded-3xl object-cover flex-shrink-0 border-4 border-secondary/80 shadow-lg bg-white"
                                />

                                {/* Nombre y sello de profesor verificado */}
                                <h1 className="mt-4 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                                    {capitalize(tutor.name)}
                                </h1>

                                {tutor.verificationStatus === "approved" && (
                                    <div className="mt-2">
                                        <VerifiedBadge variant="pill" label="Profesor verificado" />
                                    </div>
                                )}

                                {tutor.location && tutor.modality !== "remote" && (
                                    <p className="mt-1.5 text-xs sm:text-sm text-white/75 flex items-center justify-center gap-1">
                                        <MdLocationOn className="text-secondary h-4 w-4" />
                                        <span>{capitalize(tutor.location)}</span>
                                    </p>
                                )}

                                {/* Calificación */}
                                <div className="mt-3 inline-flex items-center gap-2 bg-white/10 px-3.5 py-1.5 rounded-full">
                                    {averageRating > 0 ? (
                                        <>
                                            <StarRating rating={averageRating} size={16} />
                                            <span className="text-xs font-bold text-white">
                                                {averageRating.toFixed(1)}
                                            </span>
                                        </>
                                    ) : (
                                        <span className="text-xs text-white/70">Nuevo en Edessio</span>
                                    )}
                                    <span className="text-xs text-white/60">({reviews.length})</span>
                                </div>

                                {/* Bloque destacado de tarifa */}
                                <div className="w-full mt-6 pt-5 border-t border-white/15 flex items-center justify-between">
                                    <span className="text-xs uppercase tracking-wider font-semibold text-white/70">
                                        Valor por hora
                                    </span>
                                    <div>
                                        <span className="text-2xl sm:text-3xl font-extrabold text-accent">
                                            ${tutor.price ? tutor.price.toLocaleString("es-AR") : "Consultar"}
                                        </span>
                                        <span className="text-xs text-white/60"> /h</span>
                                    </div>
                                </div>

                                {/* Botones de acción (Desktop) */}
                                <div className="hidden lg:flex flex-col w-full gap-2.5 mt-6">
                                    {isOwnProfile ? (
                                        <p className="w-full py-3 px-4 rounded-2xl bg-white/10 text-white/80 text-xs leading-relaxed">
                                            Estás viendo tu propio perfil público.
                                        </p>
                                    ) : isNonStudentAccount ? (
                                        <p className="w-full py-3 px-4 rounded-2xl bg-white/10 text-white/80 text-xs leading-relaxed">
                                            Iniciá sesión con una cuenta de estudiante para reservar clases o enviar mensajes.
                                        </p>
                                    ) : canChatNow ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={handleContactTutor}
                                                className="w-full py-3 px-4 rounded-2xl bg-secondary text-primary font-bold text-sm hover:opacity-90 transition-opacity flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                                            >
                                                <MdMessage className="h-4 w-4" />
                                                <span>Contactá al profesor</span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={scrollToAvailability}
                                                className="w-full py-2.5 px-4 rounded-2xl bg-white/10 text-white font-semibold text-sm hover:bg-white/20 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                                            >
                                                <MdCalendarToday className="h-4 w-4 text-accent" />
                                                <span>Elegir otro horario</span>
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={scrollToAvailability}
                                                className="w-full py-3 px-4 rounded-2xl bg-secondary text-primary font-bold text-sm hover:opacity-90 transition-opacity flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                                            >
                                                <MdCalendarToday className="h-4 w-4" />
                                                <span>Elegir horario</span>
                                            </button>

                                            <div className="w-full py-2.5 px-3.5 rounded-2xl bg-white/10 text-white/75 text-xs flex items-start gap-2 text-left leading-relaxed">
                                                <MdLock className="h-4 w-4 text-accent flex-shrink-0 mt-0.5" />
                                                <span>
                                                    El chat directo se habilita cuando el profe acepta y confirmás el pago de tu clase.
                                                </span>
                                            </div>
                                        </>
                                    )}
                                </div>

                                {/* Garantía rápida */}
                                <p className="mt-5 text-[11px] text-white/65 flex items-center justify-center gap-1.5">
                                    <MdCheckCircle className="text-secondary h-3.5 w-3.5 flex-shrink-0" />
                                    <span>Pago protegido en custodia • Sin suscripciones</span>
                                </p>
                            </div>
                        </div>
                    </aside>

                    {/* ================= COLUMNA DERECHA (8 cols): AVISO RESERVA, MATERIAS, BIO, AGENDA Y RESEÑAS ================= */}
                    <div className="lg:col-span-8 space-y-6">
                        {/* Aviso si el alumno ya tiene clases agendadas o pendientes con este profesor */}
                        {user?.role === "student" && activeBookings.length > 0 && (
                            <div className="bg-blue-50 border border-primary/25 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="space-y-1.5 min-w-0">
                                    <p className="text-sm font-bold text-primary flex items-center gap-1.5">
                                        <MdCalendarToday className="h-4 w-4 flex-shrink-0" />
                                        <span>
                                            {activeBookings.length === 1
                                                ? "Ya tenés una clase agendada con este profesor"
                                                : `Ya tenés ${activeBookings.length} clases agendadas con este profesor`}
                                        </span>
                                    </p>
                                    <div className="space-y-0.5">
                                        {activeBookings.slice(0, 3).map((b) => {
                                            const statusMeta = BOOKING_STATUS_META[b.status] || {
                                                label: b.status,
                                                cls: "text-primary"
                                            };
                                            return (
                                                <p key={b._id} className="text-xs text-gray-700">
                                                    <span className="font-semibold">{capitalize(b.subject)}</span> •{" "}
                                                    {b.dayName} {formatShortDate(b.date)} a las {b.timeSlot} hs —{" "}
                                                    <span className={`font-semibold ${statusMeta.cls}`}>
                                                        {statusMeta.label}
                                                    </span>
                                                </p>
                                            );
                                        })}
                                        {activeBookings.length > 3 && (
                                            <p className="text-[11px] text-gray-500 pt-0.5">
                                                + {activeBookings.length - 3} reserva{activeBookings.length - 3 > 1 ? "s" : ""} más en Mis Reservas.
                                            </p>
                                        )}
                                    </div>
                                </div>
                                <Link
                                    to="/profile?tab=agenda"
                                    className="inline-flex items-center justify-center px-4 py-2 rounded-full bg-primary text-white text-xs font-bold hover:opacity-90 transition-opacity whitespace-nowrap self-start sm:self-center"
                                >
                                    Ver en Mis Reservas
                                </Link>
                            </div>
                        )}

                        {/* 1. Materias y Sobre mí */}
                        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8 text-left space-y-6">
                            {tutor.subjects && tutor.subjects.length > 0 && (
                                <div>
                                    <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3 flex items-center gap-1.5">
                                        <MdSchool className="text-primary h-4 w-4" />
                                        <span>Materias que dicta</span>
                                    </h2>
                                    <div className="flex flex-wrap gap-2">
                                        {tutor.subjects.map((subject: any) => (
                                            <span
                                                key={subject._id}
                                                className="text-primary bg-blue-50/90 border border-blue-100 text-xs sm:text-sm font-bold px-4 py-1.5 rounded-full"
                                            >
                                                {capitalize(subject.name)}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {tutor.bio && (
                                <div className={tutor.subjects?.length ? "pt-6 border-t border-gray-100" : ""}>
                                    <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 mb-2">
                                        Sobre mí y mis clases
                                    </h2>
                                    <p className="text-gray-600 text-sm sm:text-base leading-relaxed whitespace-pre-line">
                                        {capitalizeSentence(tutor.bio)}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* 2. Disponibilidad horaria */}
                        <div
                            ref={availabilityRef}
                            className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8 text-left"
                        >
                            <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 mb-4 flex items-center gap-2">
                                <MdCalendarToday className="text-primary h-5 w-5" />
                                <span>Disponibilidad horaria</span>
                            </h2>
                            <TutorAvailabilitySection tutorId={tutor._id} subjects={tutor.subjects} />
                        </div>

                        {/* 3. Reseñas de alumnos */}
                        <div className="bg-primary/5 border border-primary/10 rounded-3xl p-6 sm:p-8 text-left">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-lg sm:text-xl font-extrabold text-gray-900">
                                    Reseñas de alumnos ({reviews.length})
                                </h2>
                            </div>

                            {loadingReviews ? (
                                <p className="text-gray-500 text-center py-6">Cargando reseñas...</p>
                            ) : (
                                <div className="flex overflow-x-auto space-x-4 pb-3 snap-x snap-mandatory">
                                    {reviews.length === 0 ? (
                                        <p className="text-gray-500 text-sm">
                                            Este profesor todavía no tiene reseñas.
                                        </p>
                                    ) : (
                                        reviews.map((review) => (
                                            <ReviewCard key={review._id} review={review} />
                                        ))
                                    )}
                                </div>
                            )}
                        </div>

                        {/* 4. Formulario de reseña condicional o invitación a iniciar sesión */}
                        {user && user.role === "student" && (
                            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8">
                                {checkingAccess ? (
                                    <p className="text-sm text-gray-400 text-center py-2">
                                        Verificando permisos para reseñar...
                                    </p>
                                ) : reviewAccess?.canReview ? (
                                    <ReviewForm
                                        tutorId={id!}
                                        onReviewSubmit={() => {
                                            fetchReviews();
                                            setReviewAccess((prev) => ({
                                                canReview: false,
                                                hasCompletedClass: true,
                                                hasReviewed: true,
                                                hasActiveMatch: prev?.hasActiveMatch ?? true,
                                                activeBookings: prev?.activeBookings ?? []
                                            }));
                                        }}
                                    />
                                ) : reviewAccess?.hasReviewed ? (
                                    <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-2xl p-4 text-center font-medium">
                                        Ya dejaste una reseña para este profesor. ¡Gracias por compartir tu experiencia!
                                    </p>
                                ) : (
                                    <p className="text-sm text-gray-500 bg-slate-50 border border-gray-100 rounded-2xl p-4 text-center flex items-center justify-center gap-2">
                                        <MdLock className="h-4 w-4 text-gray-400 flex-shrink-0" />
                                        <span>
                                            Las reseñas se habilitan únicamente después de completar una clase con {capitalize(tutor.name)}.
                                        </span>
                                    </p>
                                )}
                            </div>
                        )}

                        {isNonStudentAccount && !isOwnProfile && (
                            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8 text-center">
                                <p className="text-sm text-gray-500">
                                    Solo las cuentas de estudiante pueden dejar reseñas tras completar una clase.
                                </p>
                            </div>
                        )}

                        {!user && (
                            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8 text-center">
                                <div className="max-w-md mx-auto space-y-3">
                                    <div className="w-11 h-11 rounded-full bg-blue-50 text-primary flex items-center justify-center mx-auto">
                                        <MdStarBorder className="h-6 w-6" />
                                    </div>
                                    <h3 className="text-base sm:text-lg font-bold text-gray-900">
                                        ¿Tomaste clases con {capitalize(tutor.name)}?
                                    </h3>
                                    <p className="text-xs sm:text-sm text-gray-500">
                                        Iniciá sesión con tu cuenta de estudiante para compartir tu experiencia una vez finalizada tu clase.
                                    </p>
                                    <div className="pt-1">
                                        <Link
                                            to="/login"
                                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-white text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity"
                                        >
                                            <MdLogin className="h-4 w-4" />
                                            <span>Iniciar sesión</span>
                                        </Link>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* BARRA INFERIOR STICKY SOLO EN MOBILE / TABLET */}
            {!isOwnProfile && !isNonStudentAccount && (
                <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 px-4 py-3 flex items-center justify-between gap-3 shadow-lg">
                    <div>
                        <span className="block text-[10px] uppercase font-semibold text-gray-400">
                            Valor por hora
                        </span>
                        <span className="text-base font-extrabold text-gray-900">
                            ${tutor.price ? tutor.price.toLocaleString("es-AR") : "Consultar"}
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        {canChatNow ? (
                            <>
                                <button
                                    type="button"
                                    onClick={scrollToAvailability}
                                    className="px-4 py-2.5 rounded-full border border-primary text-primary font-bold text-xs sm:text-sm cursor-pointer"
                                >
                                    Horarios
                                </button>
                                <button
                                    type="button"
                                    onClick={handleContactTutor}
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-secondary text-primary font-bold text-xs sm:text-sm cursor-pointer"
                                >
                                    <MdMessage className="h-4 w-4" />
                                    <span>Contactar</span>
                                </button>
                            </>
                        ) : (
                            <button
                                type="button"
                                onClick={scrollToAvailability}
                                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-secondary text-primary font-bold text-xs sm:text-sm cursor-pointer"
                            >
                                <MdCalendarToday className="h-4 w-4" />
                                <span>Elegir horario</span>
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default TutorProfilePage;