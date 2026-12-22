import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import axios from "axios";
import {
    MdSearch,
    MdVerifiedUser,
    MdSchool,
    MdBolt,
    MdStar,
    MdArrowForward,
    MdVideocam,
    MdLocationOn,
    MdChatBubbleOutline,
    MdCheckCircle,
    MdEventAvailable,
    MdFormatQuote
} from "react-icons/md";
import type { ISubject } from "../types";
import type { RootState } from "../app/store";
import VerifiedBadge from "../components/VerifiedBadge";
import ForTutorsSection from "../components/ForTutorsSection";
import { capitalize, translateModality } from "../utils/textFormatters";
import { API_BASE_URL } from "../config/api";

const FALLBACK_TUTORS: any[] = [
    {
        _id: "demo-1",
        name: "Tomás",
        price: 6000,
        modality: "remote",
        subjects: [{ _id: "s1", name: "Programación" }],
        bio: "Profesor con más de 15 años de experiencia en programación y desarrollo web.",
        averageRating: 4.8,
        reviewCount: 3
    },
    {
        _id: "demo-2",
        name: "María",
        price: 6000,
        modality: "in-person",
        location: "CABA",
        subjects: [{ _id: "s2", name: "Lengua" }, { _id: "s3", name: "Literatura" }],
        bio: "Soy una apasionada por la Lengua y Literatura, doy clases personalizadas para todos los niveles.",
        averageRating: 4.9,
        reviewCount: 3
    },
    {
        _id: "demo-3",
        name: "Lucas",
        price: 5500,
        modality: "hybrid",
        location: "Palermo, CABA",
        subjects: [{ _id: "s4", name: "Matemática" }],
        bio: "Ingeniero y docente universitario. Preparación de parciales, finales e ingreso.",
        averageRating: 5.0,
        reviewCount: 7
    }
];

const TESTIMONIALS = [
    {
        name: "Cecilia",
        role: "Alumna",
        subject: "Bioquímica",
        rating: 5,
        text: "Encontré a mi profe ideal para bioquímica en minutos. La interfaz es súper clara y me encantó poder elegir entre clases virtuales o presenciales."
    },
    {
        name: "Juan",
        role: "Profesor",
        subject: "Docente verificado",
        rating: 5,
        text: "Me gusta dar clases por Edessio porque me permite mostrar mi perfil profesional con libertad y tener mayor visibilidad con mis alumnos."
    },
    {
        name: "Martín",
        role: "Alumno",
        subject: "Programación",
        rating: 5,
        text: "EDESSIO me salvó con programación. Lo mejor es que sólo pago las clases que necesito, sin suscripciones raras."
    },
    {
        name: "Malena",
        role: "Alumna",
        subject: "Clases personalizadas",
        rating: 5,
        text: "Plataformas hay muchas, pero esta me pareció mucho más humana. Me gusta que se valore la comunicación y que sea fácil adaptarse a lo que uno necesita."
    }
];

const STEPS = [
    {
        number: "01",
        title: "Elegí tu profe y solicitá un horario",
        description: "Filtrá por materia, modalidad, profesores verificados y tarifa, y enviá tu solicitud para un turno real disponible en los próximos 7 días.",
        badge: "Sin suscripciones ni cargos iniciales",
        previewTitle: "Solicitud enviada • Jueves 18:00 hs",
        previewSubtitle: "Elegiste materia, día y hora. Todavía no se te cobra nada hasta que el profesor confirme.",
        previewTag: "Paso 1 • Solicitud"
    },
    {
        number: "02",
        title: "El profesor acepta tu clase",
        description: "El docente recibe tu pedido al instante y confirma que puede darte la clase en ese día y horario.",
        badge: "Confirmación rápida por correo y en la app",
        previewTitle: "Aceptada • Esperando pago",
        previewSubtitle: "Tu profe confirmó disponibilidad. Te llega un aviso para avanzar desde Mis Reservas.",
        previewTag: "Paso 2 • Aceptación"
    },
    {
        number: "03",
        title: "Pagás con protección y se abre el chat",
        description: "Abonás el valor de la clase con tu dinero retenido de forma segura. Recién ahí se confirma el turno y se habilita el chat directo.",
        badge: "Tu pago queda protegido en custodia",
        previewTitle: "Clase confirmada • Chat habilitado",
        previewSubtitle: "El monto no se libera todavía. Ya podés escribirle a tu profe y recibís tu PIN de 4 dígitos.",
        previewTag: "Paso 3 • Pago protegido"
    },
    {
        number: "04",
        title: "Tomás la clase, validás con PIN y reseñás",
        description: "Al terminar el encuentro le pasás tu PIN al profe para liberar el pago (o se cierra solo a las 48 hs sin reclamos) y ya podés calificar.",
        badge: "Reseñas reales solo tras clases completadas",
        previewTitle: "PIN verificado • Clase completada",
        previewSubtitle: "Si hubo algún inconveniente podés reportarlo antes de liberar el pago. Si todo salió bien, dejá tu reseña.",
        previewTag: "Paso 4 • Cierre y reseña"
    }
];

const HomePage: React.FC = () => {
    const navigate = useNavigate();
    const { user } = useSelector((state: RootState) => state.auth);

    const [searchInput, setSearchInput] = useState("");
    const [selectedSubject, setSelectedSubject] = useState("");
    const [subjects, setSubjects] = useState<ISubject[]>([]);
    const [hasMoreSubjects, setHasMoreSubjects] = useState(false);
    const [featuredTutors, setFeaturedTutors] = useState<any[]>([]);
    const [loadingTutors, setLoadingTutors] = useState(true);
    const [activeStep, setActiveStep] = useState(0);

    // Traemos las materias ordenadas por cantidad de profesores y mostramos solo las 4 principales
    useEffect(() => {
        const fetchSubjects = async () => {
            try {
                const res = await axios.get(API_BASE_URL + "/api/subjects?sort=popular");
                const all = Array.isArray(res.data) ? res.data : [];
                setSubjects(all.slice(0, 4));
                setHasMoreSubjects(all.length > 4);
            } catch (error) {
                console.error("Error cargando materias en Home:", error);
            }
        };
        fetchSubjects();
    }, []);

    // Destacados globales: verificados primero y luego mejor calificación
    useEffect(() => {
        const fetchFeaturedTutors = async () => {
            setLoadingTutors(true);
            try {
                const params = new URLSearchParams();
                if (selectedSubject) params.append("subject", selectedSubject);

                const res = await axios.get(API_BASE_URL + "/api/tutors", { params });
                if (res.data && res.data.length > 0) {
                    setFeaturedTutors(res.data.slice(0, 3));
                } else {
                    setFeaturedTutors(FALLBACK_TUTORS);
                }
            } catch {
                setFeaturedTutors(FALLBACK_TUTORS);
            } finally {
                setLoadingTutors(false);
            }
        };
        fetchFeaturedTutors();
    }, [selectedSubject]);

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const query = searchInput.trim() ? `?search=${encodeURIComponent(searchInput.trim())}` : "";
        navigate(`/find-tutor${query}`);
    };

    return (
        <div className="min-h-screen flex flex-col bg-white text-gray-800">
            {/* ================= 1. HERO CON FONDO TEXTURIZADO Y CAPAS ================= */}
            <section className="relative overflow-hidden bg-slate-50 border-b border-gray-200/70">
                <div
                    className="absolute inset-0 opacity-45 pointer-events-none"
                    style={{
                        backgroundImage: "radial-gradient(#cbd5e1 1.25px, transparent 1.25px)",
                        backgroundSize: "24px 24px"
                    }}
                />
                <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-200/40 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute top-1/2 -right-24 w-96 h-96 bg-indigo-200/40 rounded-full blur-3xl pointer-events-none" />

                <div className="relative container mx-auto px-4 py-16 md:py-24 max-w-6xl">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
                        <div className="lg:col-span-7 space-y-6 text-left">
                            <div className="inline-flex items-center gap-2 bg-white border border-gray-200 px-3.5 py-1.5 rounded-full shadow-sm">
                                <span className="h-2 w-2 rounded-full bg-secondary animate-pulse" />
                                <span className="text-xs font-bold text-primary uppercase tracking-wider">
                                    Clases particulares 1 a 1
                                </span>
                            </div>

                            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-gray-900 leading-[1.1] tracking-tight">
                                Un mundo de{" "}
                                <span className="relative inline-block text-secondary">
                                    conocimiento
                                    <span className="absolute bottom-1 left-0 w-full h-3 bg-secondary/15 -z-10 rounded" />
                                </span>{" "}
                                a tu alcance.
                            </h1>

                            <p className="text-lg sm:text-xl text-gray-600 font-normal max-w-xl leading-relaxed">
                                Hacemos que el aprendizaje sea más que un camino, una aventura. Conectá con profesores particulares sin suscripciones ni vueltas.
                            </p>

                            <form onSubmit={handleSearchSubmit} className="max-w-xl">
                                <div className="flex items-center bg-white border border-gray-200 rounded-full p-1.5 shadow-lg shadow-gray-200/60 focus-within:ring-2 focus-within:ring-primary transition-all">
                                    <input
                                        type="text"
                                        placeholder="Encontrá tu profesor ideal (ej. Matemática, React...)"
                                        className="flex-grow px-4 py-3 text-gray-700 bg-transparent focus:outline-none text-sm sm:text-base"
                                        value={searchInput}
                                        onChange={(e) => setSearchInput(e.target.value)}
                                    />
                                    <button
                                        type="submit"
                                        aria-label="Buscar profesor"
                                        className="flex items-center gap-2 bg-primary text-white px-6 py-3 rounded-full hover:opacity-90 transition-all font-semibold text-sm shadow-sm cursor-pointer"
                                    >
                                        <MdSearch className="h-5 w-5" />
                                        <span>Buscar</span>
                                    </button>
                                </div>
                            </form>

                            <div className="flex flex-wrap items-center gap-2 pt-1 text-sm text-gray-500">
                                <span className="font-semibold text-gray-700 text-xs uppercase tracking-wide">
                                    Búsquedas rápidas:
                                </span>
                                {["Matemática", "Programación", "Inglés", "Lengua"].map((tag) => (
                                    <button
                                        key={tag}
                                        type="button"
                                        onClick={() => navigate(`/find-tutor?search=${encodeURIComponent(tag)}`)}
                                        className="px-3.5 py-1 rounded-full bg-white/90 border border-gray-200 hover:border-primary hover:text-primary transition-colors text-xs font-medium shadow-2xs cursor-pointer"
                                    >
                                        {tag}
                                    </button>
                                ))}
                            </div>

                            {/* Línea rápida de confianza: verificación docente y pago protegido */}
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs sm:text-sm text-gray-600">
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                    <MdVerifiedUser className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                                    <span>Profesores verificados con CV revisado</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                    <MdCheckCircle className="h-4 w-4 text-primary flex-shrink-0" />
                                    <span>Pago retenido hasta completar la clase</span>
                                </span>
                            </div>
                        </div>

                        <div className="hidden lg:block lg:col-span-5 relative">
                            <div className="absolute inset-0 bg-primary rounded-2xl rotate-3 opacity-10 scale-105" />

                            <div className="relative bg-white p-6 rounded-2xl shadow-xl border border-gray-100 space-y-5">
                                <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                                    <div className="flex items-center gap-3">
                                        <img
                                            src="https://ui-avatars.com/api/?name=Tomas+P&background=0D8ABC&color=fff"
                                            alt="Tutor"
                                            className="h-12 w-12 rounded-full object-cover"
                                        />
                                        <div>
                                            <p className="font-bold text-gray-900">Tomás • Programación</p>
                                            <p className="text-xs text-green-600 font-semibold flex items-center gap-1">
                                                <span className="h-2 w-2 rounded-full bg-green-500" />
                                                Disponible hoy
                                            </p>
                                        </div>
                                    </div>
                                    <span className="bg-blue-50 text-primary font-bold text-xs px-3 py-1 rounded-full">
                                        $6.000/h
                                    </span>
                                </div>

                                <div className="space-y-2.5 text-sm">
                                    <div className="bg-gray-50 p-3 rounded-xl rounded-tl-none text-gray-700 border border-gray-100">
                                        “¡Hola! Contame qué temas necesitás preparar y armamos un plan a tu ritmo.”
                                    </div>
                                    <div className="bg-primary text-white p-3 rounded-xl rounded-tr-none ml-8">
                                        “Genial, necesito ayuda con React y TypeScript para el viernes.”
                                    </div>
                                </div>

                                <div className="pt-2 flex items-center justify-between text-xs text-gray-500">
                                    <span className="flex items-center gap-1 font-medium text-gray-700">
                                        <MdStar className="text-yellow-400 h-4 w-4" /> 4.9 (24 reseñas)
                                    </span>
                                    <Link
                                        to="/find-tutor"
                                        className="font-bold text-primary hover:underline flex items-center gap-1"
                                    >
                                        Explorar tutores <MdArrowForward />
                                    </Link>
                                </div>
                            </div>

                            <div className="absolute -top-5 -right-4 bg-white px-4 py-2.5 rounded-xl shadow-lg border border-gray-100 flex items-center gap-2.5">
                                <div className="h-8 w-8 rounded-lg bg-green-100 text-green-600 flex items-center justify-center">
                                    <MdCheckCircle className="h-5 w-5" />
                                </div>
                                <div>
                                    <p className="text-xs font-bold text-gray-900">Sin suscripciones</p>
                                    <p className="text-[11px] text-gray-500">Pagás por clase tomada</p>
                                </div>
                            </div>

                            <div className="absolute -bottom-5 -left-5 bg-primary text-white px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2.5">
                                <MdChatBubbleOutline className="h-5 w-5 text-secondary" />
                                <span className="text-xs font-semibold">Chat en tiempo real</span>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ================= 2. PROFESORES DEL MOMENTO ================= */}
            <section className="py-16 bg-white">
                <div className="container mx-auto px-4 max-w-6xl">
                    <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
                        <div>
                            <span className="text-xs font-bold uppercase tracking-wider text-secondary">
                                Destacados
                            </span>
                            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mt-1">
                                ¡Nuestros profesores del momento!
                            </h2>
                            <p className="text-xs text-gray-500 mt-1.5 flex items-center gap-1.5">
                                <VerifiedBadge variant="icon" />
                                <span>
                                    El sello verde identifica a docentes cuya documentación fue revisada por Edessio.
                                </span>
                            </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => setSelectedSubject("")}
                                className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                                    selectedSubject === ""
                                        ? "bg-primary text-white shadow-sm"
                                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                }`}
                            >
                                Todos
                            </button>
                            {subjects.map((subj) => (
                                <button
                                    key={subj._id}
                                    type="button"
                                    onClick={() => setSelectedSubject(subj._id)}
                                    className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                                        selectedSubject === subj._id
                                            ? "bg-primary text-white shadow-sm"
                                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                    }`}
                                >
                                    {subj.name}
                                </button>
                            ))}
                            {hasMoreSubjects && (
                                <Link
                                    to="/find-tutor"
                                    className="px-4 py-1.5 rounded-full text-sm font-semibold text-primary border border-primary/25 hover:bg-blue-50 transition-colors inline-flex items-center gap-1"
                                >
                                    <span>Más materias</span>
                                    <MdArrowForward className="h-4 w-4" />
                                </Link>
                            )}
                        </div>
                    </div>

                    {loadingTutors ? (
                        <div className="flex justify-center py-12">
                            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary"></div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {featuredTutors.map((tutor: any) => {
                                const isRemote = tutor.modality === "remote" || tutor.modality === "online";
                                const reviewCount = Number(tutor.reviewCount || 0);
                                const avgRating = Number(tutor.averageRating || 0);
                                const tutorPrice = Number(tutor.price || 0);

                                return (
                                    <div
                                        key={tutor._id}
                                        className="group bg-white border border-gray-200 rounded-2xl p-5 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between"
                                    >
                                        <div>
                                            <div className="flex items-start justify-between gap-3 mb-4">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <img
                                                        src={
                                                            tutor.profilePicture ||
                                                            `https://ui-avatars.com/api/?name=${encodeURIComponent(tutor.name)}&background=random`
                                                        }
                                                        alt={tutor.name}
                                                        className="h-14 w-14 rounded-full object-cover border-2 border-gray-100 flex-shrink-0"
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <h3 className="text-lg font-bold text-gray-900 group-hover:text-primary transition-colors truncate">
                                                                {capitalize(tutor.name)}
                                                            </h3>
                                                            {tutor.verificationStatus === "approved" && (
                                                                <VerifiedBadge variant="icon" />
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5 truncate">
                                                            {isRemote ? (
                                                                <MdVideocam className="text-primary flex-shrink-0" />
                                                            ) : (
                                                                <MdLocationOn className="text-primary flex-shrink-0" />
                                                            )}
                                                            <span className="truncate">
                                                                {translateModality(
                                                                    tutor.modality === "online" ? "remote" : tutor.modality
                                                                )}
                                                                {tutor.location && !isRemote
                                                                    ? ` - ${capitalize(tutor.location)}`
                                                                    : ""}
                                                            </span>
                                                        </p>
                                                    </div>
                                                </div>

                                                <span className="bg-green-50 text-green-700 font-bold text-sm px-3 py-1 rounded-full whitespace-nowrap flex-shrink-0">
                                                    {tutorPrice > 0
                                                        ? `$${tutorPrice.toLocaleString("es-AR")}/h`
                                                        : "Consultar"}
                                                </span>
                                            </div>

                                            <div className="flex flex-wrap gap-1.5 mb-3">
                                                {tutor.subjects?.slice(0, 3).map((subj: any, i: number) => (
                                                    <span
                                                        key={i}
                                                        className="bg-blue-50 text-primary text-xs font-semibold px-2.5 py-0.5 rounded-full"
                                                    >
                                                        {capitalize(typeof subj === "string" ? subj : subj.name)}
                                                    </span>
                                                ))}
                                            </div>

                                            <p className="text-sm text-gray-600 line-clamp-2 mb-4">
                                                {tutor.bio || "Profesor particular disponible para clases personalizadas."}
                                            </p>
                                        </div>

                                        <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                                            <div className="flex items-center gap-1 text-sm text-gray-600">
                                                {reviewCount > 0 ? (
                                                    <>
                                                        <MdStar className="text-yellow-400 h-5 w-5" />
                                                        <span className="font-semibold">
                                                            {avgRating.toFixed(1)}
                                                        </span>
                                                        <span className="text-gray-400 text-xs">
                                                            ({reviewCount})
                                                        </span>
                                                    </>
                                                ) : (
                                                    <span className="text-gray-400 text-xs">Sin reseñas</span>
                                                )}
                                            </div>

                                            <Link
                                                to={tutor._id.startsWith("demo-") ? "/find-tutor" : `/tutor/${tutor._id}`}
                                                className="text-sm font-semibold text-primary group-hover:text-secondary transition-colors flex items-center gap-1"
                                            >
                                                <span>Ver perfil</span>
                                                <MdArrowForward />
                                            </Link>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <div className="text-center mt-10">
                        <Link
                            to="/find-tutor"
                            className="inline-flex items-center gap-2 px-7 py-3 rounded-full bg-primary text-white font-semibold hover:opacity-90 transition-opacity shadow-sm"
                        >
                            <span>Explorar todos los profesores</span>
                            <MdArrowForward />
                        </Link>
                    </div>
                </div>
            </section>

            {/* ================= 3. ¿POR QUÉ EDESSIO? (BENTO ASIMÉTRICO) ================= */}
            <section className="py-16 bg-slate-50 border-y border-gray-200/70">
                <div className="container mx-auto px-4 max-w-6xl">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                        <div className="lg:col-span-5 bg-primary text-white rounded-3xl p-8 sm:p-10 flex flex-col justify-between shadow-lg">
                            <div className="space-y-4">
                                <span className="inline-block bg-white/10 text-secondary text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                                    Por qué elegirnos
                                </span>
                                <h2 className="text-3xl sm:text-4xl font-bold leading-tight">
                                    ¿Por qué EDESSIO es la mejor opción?
                                </h2>
                                <p className="text-blue-100 text-sm sm:text-base leading-relaxed">
                                    Diseñamos una plataforma transparente donde alumnos y profesores se conectan directo, sin ataduras ni letra chica.
                                </p>
                            </div>

                            <div className="mt-8 pt-6 border-t border-white/15 flex items-start gap-4">
                                <div className="h-12 w-12 rounded-2xl bg-secondary text-primary flex items-center justify-center flex-shrink-0">
                                    <MdVerifiedUser className="h-6 w-6" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold">Pago protegido</h3>
                                    <p className="text-blue-100 text-sm mt-1">
                                        Pagás solo por las clases que tomás, y tu dinero queda retenido hasta que el encuentro se completa.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
                            <div className="bg-white p-8 rounded-3xl border border-gray-200/80 shadow-sm flex flex-col sm:flex-row items-start gap-5 flex-1">
                                <div className="h-14 w-14 rounded-2xl bg-blue-50 text-primary flex items-center justify-center flex-shrink-0">
                                    <MdSchool className="h-7 w-7" />
                                </div>
                                <div className="space-y-2">
                                    <h3 className="text-xl font-bold text-gray-900">
                                        Profesores verificados y con reseñas reales
                                    </h3>
                                    <p className="text-gray-600 text-sm sm:text-base leading-relaxed">
                                        Revisamos el CV y la documentación académica de los docentes para otorgar el sello de{" "}
                                        <strong className="text-emerald-700">Profesor verificado</strong>. Además, cada perfil muestra sus materias, modalidad, tarifa por hora y reseñas reales de otros alumnos.
                                    </p>
                                </div>
                            </div>

                            <div className="bg-white p-8 rounded-3xl border border-gray-200/80 shadow-sm flex flex-col sm:flex-row items-start gap-5 flex-1">
                                <div className="h-14 w-14 rounded-2xl bg-blue-50 text-primary flex items-center justify-center flex-shrink-0">
                                    <MdBolt className="h-7 w-7" />
                                </div>
                                <div className="space-y-2">
                                    <h3 className="text-xl font-bold text-gray-900">Sencillo y eficaz</h3>
                                    <p className="text-gray-600 text-sm sm:text-base leading-relaxed">
                                        Filtrá en segundos por materia, presupuesto y modalidad, reservá un horario real disponible y coordiná los detalles por el chat interno una vez confirmada tu clase.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ================= 4. ¿CÓMO FUNCIONA? (PASOS INTERACTIVOS + PREVIEW) ================= */}
            <section className="py-20 bg-white">
                <div className="container mx-auto px-4 max-w-6xl">
                    <div className="max-w-2xl mb-12">
                        <span className="text-xs font-bold uppercase tracking-wider text-secondary">
                            Paso a paso
                        </span>
                        <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mt-1">
                            ¿Cómo funciona?
                        </h2>
                        <p className="text-gray-500 mt-2">
                            Seleccioná cada paso para ver cómo es la experiencia dentro de Edessio.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                        <div className="lg:col-span-7 space-y-3">
                            {STEPS.map((step, index) => {
                                const isActive = activeStep === index;
                                return (
                                    <button
                                        key={step.number}
                                        type="button"
                                        onClick={() => setActiveStep(index)}
                                        onMouseEnter={() => setActiveStep(index)}
                                        className={`w-full text-left p-5 rounded-2xl border transition-all flex items-start gap-5 cursor-pointer ${
                                            isActive
                                                ? "bg-blue-50/70 border-primary shadow-sm"
                                                : "bg-white border-gray-100 hover:border-gray-200 hover:bg-gray-50/60"
                                        }`}
                                    >
                                        <span
                                            className={`text-2xl font-black tracking-tighter ${
                                                isActive ? "text-primary" : "text-gray-300"
                                            }`}
                                        >
                                            {step.number}
                                        </span>
                                        <div className="space-y-1">
                                            <h3
                                                className={`text-lg font-bold ${
                                                    isActive ? "text-primary" : "text-gray-900"
                                                }`}
                                            >
                                                {step.title}
                                            </h3>
                                            <p className="text-sm text-gray-600 leading-relaxed">
                                                {step.description}
                                            </p>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="lg:col-span-5">
                            <div className="bg-slate-900 text-white rounded-3xl p-8 shadow-xl relative overflow-hidden min-h-[300px] flex flex-col justify-between">
                                <div className="absolute -right-10 -top-10 w-40 h-40 bg-secondary/20 rounded-full blur-2xl" />

                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase tracking-wider text-secondary bg-white/10 px-3 py-1 rounded-full">
                                        {STEPS[activeStep].previewTag}
                                    </span>
                                    <MdEventAvailable className="h-6 w-6 text-secondary" />
                                </div>

                                <div className="my-8 bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-5 space-y-2">
                                    <p className="font-bold text-lg text-white">
                                        {STEPS[activeStep].previewTitle}
                                    </p>
                                    <p className="text-sm text-slate-300 leading-relaxed">
                                        {STEPS[activeStep].previewSubtitle}
                                    </p>
                                </div>

                                <div className="flex items-center justify-between text-xs text-slate-300 pt-2 border-t border-white/10">
                                    <span>{STEPS[activeStep].badge}</span>
                                    <Link
                                        to="/register"
                                        className="text-secondary font-bold hover:underline flex items-center gap-1"
                                    >
                                        Probar ahora <MdArrowForward />
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ================= 5. PROPUESTA DE VALOR Y CTA PARA PROFESORES ================= */}
            <ForTutorsSection />

            {/* ================= 6. TESTIMONIOS (GRILLA EDITORIAL 2x2) ================= */}
            <section className="py-16 bg-slate-50 border-t border-gray-200/70">
                <div className="container mx-auto px-4 max-w-5xl">
                    <div className="text-center max-w-xl mx-auto mb-12">
                        <span className="text-xs font-bold uppercase tracking-wider text-secondary">
                            Comunidad Edessio
                        </span>
                        <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mt-1">
                            ¿Qué dicen de nosotros?
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {TESTIMONIALS.map((item) => (
                            <div
                                key={item.name}
                                className="bg-white p-7 rounded-2xl shadow-sm border border-gray-200/70 flex flex-col justify-between space-y-5 relative"
                            >
                                <MdFormatQuote className="h-10 w-10 text-gray-100 absolute top-5 right-6" />

                                <p className="text-gray-700 text-base leading-relaxed relative z-10">
                                    “{item.text}”
                                </p>

                                <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                                    <div className="flex items-center gap-3">
                                        <div className="h-10 w-10 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-sm">
                                            {item.name.charAt(0)}
                                        </div>
                                        <div>
                                            <p className="font-bold text-gray-900 text-sm">{item.name}</p>
                                            <p className="text-xs text-gray-500">
                                                {item.role} • {item.subject}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-0.5">
                                        {Array.from({ length: item.rating }).map((_, idx) => (
                                            <MdStar key={idx} className="text-yellow-400 h-4 w-4" />
                                        ))}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ================= 7. BANNER CTA FINAL ================= */}
            <section className="py-16 bg-primary text-white">
                <div className="container mx-auto px-4 max-w-4xl text-center space-y-6">
                    <h2 className="text-3xl md:text-4xl font-bold">
                        ¿Listo para dar el siguiente paso?
                    </h2>
                    <p className="text-blue-100 text-lg font-light">
                        Ya sea que busques aprobar tu próxima materia o compartir lo que sabés dando clases, Edessio es tu lugar.
                    </p>
                    <div className="flex flex-col sm:flex-row justify-center gap-4 pt-2">
                        <Link
                            to="/find-tutor"
                            className="px-8 py-3.5 rounded-full bg-secondary text-primary font-bold hover:opacity-90 transition-opacity shadow-md"
                        >
                            Buscar mi profesor
                        </Link>
                        {user?.role === "tutor" ? (
                            <Link
                                to="/profile?tab=dashboard"
                                className="px-8 py-3.5 rounded-full border border-white/40 text-white font-semibold hover:bg-white/10 transition-colors"
                            >
                                Ir a mi panel docente
                            </Link>
                        ) : (
                            <Link
                                to="/register?role=tutor"
                                className="px-8 py-3.5 rounded-full border border-white/40 text-white font-semibold hover:bg-white/10 transition-colors"
                            >
                                Quiero dar clases
                            </Link>
                        )}
                    </div>
                </div>
            </section>
        </div>
    );
};

export default HomePage;