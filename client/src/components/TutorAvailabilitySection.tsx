import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import type { RootState } from "../app/store";
import { API_BASE_URL } from "../config/api";

interface AvailableDay {
    date: string;    // Ej: "2026-12-22"
    dayName: string; // Ej: "Martes"
    slots: string[]; // Ej: ["10:00", "14:00"]
}

interface TutorAvailabilitySectionProps {
    tutorId: string;
    subjects?: Array<{ _id?: string; name: string } | string>;
}

const formatShortDate = (dateStr: string): string => {
    const [, month, day] = dateStr.split("-");
    return `${day}/${month}`;
};

const TutorAvailabilitySection: React.FC<TutorAvailabilitySectionProps> = ({ tutorId, subjects = [] }) => {
    const { token, user } = useSelector((state: RootState) => state.auth);
    const navigate = useNavigate();

    const subjectNames = subjects.map((s) => (typeof s === "string" ? s : s.name));

    const [schedule, setSchedule] = useState<AvailableDay[]>([]);
    const [selectedSubject, setSelectedSubject] = useState<string>("");
    const [selectedDate, setSelectedDate] = useState<string>("");
    const [selectedSlot, setSelectedSlot] = useState<string>("");
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (subjectNames.length > 0 && !selectedSubject) {
            setSelectedSubject(subjectNames[0]);
        }
    }, [subjects]);

    useEffect(() => {
        const fetchAvailability = async () => {
            setLoading(true);
            try {
                const res = await axios.get(`${API_BASE_URL}/api/bookings/availability/${tutorId}`);
                const activeDays: AvailableDay[] = res.data || [];
                setSchedule(activeDays);

                if (activeDays.length > 0) {
                    setSelectedDate(activeDays[0].date);
                }
            } catch (error) {
                console.error("Error al obtener disponibilidad del profesor:", error);
            } finally {
                setLoading(false);
            }
        };
        fetchAvailability();
    }, [tutorId]);

    const handleBookClass = async () => {
        if (!user || !token) {
            navigate("/login");
            return;
        }
        if (!selectedDate || !selectedSlot) return;

        const chosenDayObj = schedule.find((d) => d.date === selectedDate);
        if (!chosenDayObj) return;

        setSubmitting(true);
        setFeedback(null);
        try {
            await axios.post(
                API_BASE_URL + "/api/bookings",
                {
                    tutorId,
                    subject: selectedSubject || "Clase particular",
                    date: selectedDate,
                    dayName: chosenDayObj.dayName,
                    timeSlot: selectedSlot
                },
                { headers: { Authorization: `Bearer ${token}` } }
            );

            setFeedback({
                type: "success",
                text: `¡Solicitud enviada para el ${chosenDayObj.dayName} ${formatShortDate(selectedDate)} a las ${selectedSlot} hs! Cuando el profesor la acepte, vas a ver el botón "Pagar clase" en "Mis Reservas": recién al completar el pago la clase queda confirmada y se habilita el chat.`
            });

            const updatedSchedule = schedule
                .map((dayItem) => {
                    if (dayItem.date !== selectedDate) return dayItem;
                    return {
                        ...dayItem,
                        slots: dayItem.slots.filter((s) => s !== selectedSlot)
                    };
                })
                .filter((dayItem) => dayItem.slots.length > 0);

            setSchedule(updatedSchedule);

            if (!updatedSchedule.some((d) => d.date === selectedDate)) {
                setSelectedDate(updatedSchedule[0]?.date || "");
            }

            setSelectedSlot("");
        } catch (error: any) {
            setFeedback({
                type: "error",
                text: error.response?.data?.message || "No se pudo realizar la reserva."
            });
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return <p className="text-gray-400 text-sm py-2">Cargando horarios disponibles...</p>;
    }

    if (schedule.length === 0) {
        return (
            <p className="text-gray-500 text-sm py-2">
                Este profesor no tiene horarios disponibles en los próximos 7 días. Podés consultarle por mensaje directo.
            </p>
        );
    }

    const currentDaySlots = schedule.find((d) => d.date === selectedDate)?.slots || [];

    return (
        <div className="w-full text-left space-y-6">
            {/* Paso 1: Elegir materia (si dicta más de una) */}
            {subjectNames.length > 1 && (
                <div>
                    <p className="text-sm font-medium text-gray-600 mb-3">1. Elegí la materia:</p>
                    <div className="flex flex-wrap gap-2.5">
                        {subjectNames.map((subj) => (
                            <button
                                key={subj}
                                type="button"
                                onClick={() => setSelectedSubject(subj)}
                                className={`px-4 py-2.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                                    selectedSubject === subj
                                        ? "bg-primary text-white shadow-2xs"
                                        : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                }`}
                            >
                                {subj}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Paso 2: Días disponibles (próximos 7 días) */}
            <div>
                <p className="text-sm font-medium text-gray-600 mb-3">
                    {subjectNames.length > 1 ? "2. Elegí una fecha disponible:" : "1. Elegí una fecha disponible:"}
                </p>

                <div className="bg-white border-2 border-primary/20 rounded-2xl p-4 sm:p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-secondary" />
                            <span className="text-sm font-bold text-primary tracking-tight">
                                Próximos 7 días
                            </span>
                        </div>

                        <span className="text-[11px] font-semibold bg-blue-50 text-primary px-2.5 py-0.5 rounded-full">
                            Disponibilidad actual
                        </span>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 sm:gap-3">
                        {schedule.map((item) => {
                            const isSelected = selectedDate === item.date;
                            return (
                                <button
                                    key={item.date}
                                    type="button"
                                    onClick={() => {
                                        setSelectedDate(item.date);
                                        setSelectedSlot("");
                                        setFeedback(null);
                                    }}
                                    className={`px-4 py-3 min-h-[46px] rounded-xl text-sm font-semibold transition-all cursor-pointer text-center ${
                                        isSelected
                                            ? "bg-primary text-white shadow-sm"
                                            : "bg-slate-50 text-gray-800 border border-gray-200 hover:border-primary hover:bg-white"
                                    }`}
                                >
                                    {item.dayName} {formatShortDate(item.date)}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Paso 3: Elegir horario libre */}
            {currentDaySlots.length > 0 && (
                <div>
                    <p className="text-sm font-medium text-gray-600 mb-3">
                        {subjectNames.length > 1 ? "3. Seleccioná el horario:" : "2. Seleccioná el horario:"}
                    </p>
                    <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-2.5 sm:gap-3">
                        {currentDaySlots.map((slot) => {
                            const isSelected = selectedSlot === slot;
                            return (
                                <button
                                    key={slot}
                                    type="button"
                                    onClick={() => setSelectedSlot(slot)}
                                    className={`px-4 py-3 min-h-[46px] rounded-xl text-sm font-semibold border transition-all cursor-pointer text-center ${
                                        isSelected
                                            ? "bg-accent border-primary text-primary font-bold shadow-2xs"
                                            : "bg-white border-gray-200 text-gray-700 hover:border-primary"
                                    }`}
                                >
                                    {slot} hs
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Cartel de confirmación o error */}
            {feedback && (
                <div
                    className={`p-4 rounded-xl text-sm font-medium text-center ${
                        feedback.type === "success"
                            ? "bg-green-50 text-green-700 border border-green-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                    }`}
                >
                    {feedback.text}
                </div>
            )}

            {/* Botón final de reserva */}
            {selectedSlot && (
                <div className="pt-1">
                    {user && user.role !== "student" ? (
                        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-medium">
                            Las cuentas de {user.role === "tutor" ? "profesor" : "administrador"} no pueden solicitar clases. Iniciá sesión como estudiante para reservar.
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={handleBookClass}
                            disabled={submitting}
                            className="w-full sm:w-auto bg-primary text-white font-semibold px-7 py-3.5 rounded-full hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer shadow-sm"
                        >
                            {submitting
                                ? "Reservando..."
                                : `Solicitar clase (${formatShortDate(selectedDate)} - ${selectedSlot} hs)`}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default TutorAvailabilitySection;