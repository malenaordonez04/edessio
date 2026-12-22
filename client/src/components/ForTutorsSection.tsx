import React from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import type { RootState } from "../app/store";
import VerifiedBadge from "./VerifiedBadge";
import {
    MdArrowForward,
    MdCalendarToday,
    MdCheckCircle,
    MdDashboard,
    MdPayment,
    MdSchool,
    MdVerifiedUser
} from "react-icons/md";

const BENEFITS = [
    {
        Icon: MdPayment,
        title: "Te quedás con el 80% neto",
        text: "Sin suscripciones ni cuotas fijas. Solo aplicamos la comisión del 20% cuando concretás una clase paga."
    },
    {
        Icon: MdCheckCircle,
        title: "Cobro protegido y sin perseguir pagos",
        text: "El alumno abona por adelantado y el dinero queda en custodia. Se libera al validar el PIN o pasadas 48 hs sin reclamos."
    },
    {
        Icon: MdCalendarToday,
        title: "Tu agenda, tus materias y tu tarifa",
        text: "Elegís cuándo enseñar, si das online, presencial o híbrido, y decidís qué solicitudes aceptás."
    },
    {
        Icon: MdVerifiedUser,
        title: "Sello de Profesor Verificado",
        text: "Subí tu CV al registrarte o desde tu perfil para destacarte primero en el buscador y generar más confianza."
    }
];

const ForTutorsSection: React.FC = () => {
    const { user } = useSelector((state: RootState) => state.auth);

    return (
        <section className="py-16 px-4 bg-white">
            <div className="container mx-auto max-w-6xl">
                <div className="relative overflow-hidden bg-primary text-white rounded-3xl shadow-2xl p-8 sm:p-10 lg:p-12">
                    <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-secondary/20 blur-3xl pointer-events-none" />
                    <div className="absolute -bottom-24 -left-24 w-64 h-64 rounded-full bg-accent/10 blur-3xl pointer-events-none" />

                    <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                        <div className="lg:col-span-7 space-y-6">
                            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 text-accent text-xs font-bold uppercase tracking-wider">
                                <MdSchool className="h-4 w-4" />
                                <span>Para profesores</span>
                            </span>

                            <div className="space-y-3">
                                <h2 className="text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight">
                                    Dá clases a tu ritmo y{" "}
                                    <span className="text-accent">cobrá cada hora asegurada</span>
                                </h2>
                                <p className="text-sm sm:text-base text-white/80 max-w-xl leading-relaxed">
                                    Publicá tu perfil en minutos, organizá tu disponibilidad semanal y recibí pagos protegidos sin abonos mensuales ni intermediaciones informales.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                                {BENEFITS.map(({ Icon, title, text }) => (
                                    <div key={title} className="flex items-start gap-3">
                                        <div className="h-9 w-9 rounded-xl bg-white/10 text-secondary flex items-center justify-center flex-shrink-0 mt-0.5">
                                            <Icon className="h-5 w-5" />
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-bold text-white">{title}</h3>
                                            <p className="text-xs text-white/70 mt-0.5 leading-relaxed">
                                                {text}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="pt-2 flex flex-wrap items-center gap-4">
                                {user?.role === "tutor" ? (
                                    <Link
                                        to="/profile?tab=dashboard"
                                        className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-secondary text-primary font-extrabold text-sm sm:text-base hover:opacity-90 transition-opacity shadow-lg"
                                    >
                                        <MdDashboard className="h-5 w-5" />
                                        <span>Ir a mi panel docente</span>
                                    </Link>
                                ) : user?.role === "student" ? (
                                    <p className="text-xs sm:text-sm text-white/80 bg-white/10 border border-white/15 rounded-2xl px-4 py-3">
                                        ¿También enseñás? Cerrá sesión y creá tu cuenta como profesor para publicar tus clases y subir tu CV.
                                    </p>
                                ) : (
                                    <>
                                        <Link
                                            to="/register?role=tutor"
                                            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-secondary text-primary font-extrabold text-sm sm:text-base hover:opacity-90 transition-opacity shadow-lg"
                                        >
                                            <span>Empezar a dar clases gratis</span>
                                            <MdArrowForward className="h-5 w-5" />
                                        </Link>
                                        <span className="text-xs text-white/70">
                                            Alta gratuita · Sin cuota mensual
                                        </span>
                                    </>
                                )}
                            </div>
                        </div>

                        <div className="lg:col-span-5">
                            <div className="bg-white text-gray-900 rounded-2xl p-6 shadow-xl space-y-5 max-w-sm mx-auto lg:ml-auto lg:mr-0">
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                                            Ejemplo ilustrativo de clase
                                        </p>
                                        <h3 className="text-lg font-extrabold text-gray-900 mt-0.5">
                                            Análisis Matemático · 1 h
                                        </h3>
                                    </div>
                                    <VerifiedBadge variant="pill" label="Verificado" />
                                </div>

                                <div className="bg-slate-50 border border-gray-200 rounded-xl p-4 space-y-2.5 text-sm">
                                    <div className="flex justify-between text-gray-600">
                                        <span>Abonado por el alumno</span>
                                        <span className="font-semibold text-gray-900">$15.000</span>
                                    </div>
                                    <div className="flex justify-between text-gray-500 text-xs">
                                        <span>Comisión Edessio (20%)</span>
                                        <span>-$3.000</span>
                                    </div>
                                    <div className="flex justify-between items-baseline pt-2.5 border-t border-gray-200">
                                        <span className="font-bold text-primary">Tu ingreso neto (80%)</span>
                                        <span className="text-2xl font-extrabold text-emerald-700">
                                            $12.000
                                        </span>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3.5 py-2.5">
                                    <span className="font-semibold flex items-center gap-1.5">
                                        <MdCheckCircle className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                                        Pago liberado al validar PIN
                                    </span>
                                    <span className="font-bold">Seguro</span>
                                </div>

                                <p className="text-[11px] text-gray-400 text-center leading-snug">
                                    Los profesores con CV aprobado aparecen primero en el buscador y en la página principal.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default ForTutorsSection;