import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import axios from "axios";
import { io } from "socket.io-client";
import { logout } from "../features/auth/authSlice";
import { type RootState } from "../app/store";
import EdessioLogo from "../assets/icons/edessio_logo_lettering.svg";
import Modal from "./Modal";
import { FaTimes } from "react-icons/fa";
import { IoMenu } from "react-icons/io5";
import { MdLogout } from "react-icons/md";
import { capitalize } from "../utils/textFormatters";
import { API_BASE_URL } from "../config/api";

interface NavItem {
    to: string;
    text: string;
    show: "guest" | "student" | "tutor" | "admin" | "public-or-student";
    styleType?: "primary" | "secondary";
    showBadge?: boolean;
}

const Navbar = () => {
    const { user, token } = useSelector((state: RootState) => state.auth);

    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();

    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
    const [unreadBookingsCount, setUnreadBookingsCount] = useState(0);

    const userId = String(user?._id || (user as any)?.id || "");

    const fetchUnreadCount = useCallback(async () => {
        if (!token || !user || (user.role !== "student" && user.role !== "tutor")) {
            setUnreadBookingsCount(0);
            return;
        }
        try {
            const res = await axios.get(API_BASE_URL + "/api/bookings/my-bookings", {
                headers: { Authorization: `Bearer ${token}` }
            });
            const isTutor = user.role === "tutor";
            const unread = Array.isArray(res.data)
                ? res.data.filter((b: any) => (isTutor ? !b.seenByTutor : !b.seenByStudent)).length
                : 0;
            setUnreadBookingsCount(unread);
        } catch (error) {
            console.error("Error al contar notificaciones en Navbar:", error);
        }
    }, [token, user]);

    useEffect(() => {
        fetchUnreadCount();
    }, [fetchUnreadCount]);

    // Escucha actualizaciones en vivo (Socket.io) y el apagado instantáneo al abrir Agenda/Mis Reservas
    useEffect(() => {
        const handleBookingsSeen = () => setUnreadBookingsCount(0);
        window.addEventListener("bookings_seen", handleBookingsSeen);

        let socket: ReturnType<typeof io> | null = null;
        if (token && userId && user && (user.role === "student" || user.role === "tutor")) {
            socket = io(API_BASE_URL);
            socket.on("connect", () => {
                socket?.emit("register", userId);
            });
            socket.on("booking_updated", () => {
                fetchUnreadCount();
            });
        }

        return () => {
            window.removeEventListener("bookings_seen", handleBookingsSeen);
            socket?.disconnect();
        };
    }, [token, userId, user, fetchUnreadCount]);

    const navLinks: NavItem[] = [
        { to: "/find-tutor", text: "Buscar Profesores", show: "public-or-student" },

        // Alumno
        { to: "/profile?tab=agenda", text: "Mis Reservas", show: "student", showBadge: true },
        { to: "/profile?tab=messages", text: "Mensajes", show: "student" },
        { to: "/profile?tab=dashboard", text: "Mi Perfil", show: "student" },

        // Profesor
        { to: "/profile?tab=agenda", text: "Mi Agenda", show: "tutor", showBadge: true },
        { to: "/profile?tab=availability", text: "Mis Horarios", show: "tutor" },
        { to: "/profile?tab=messages", text: "Mensajes", show: "tutor" },
        ...(userId
            ? [{ to: `/tutor/${userId}`, text: "Ver Perfil Público", show: "tutor" as const }]
            : []),
        { to: "/profile?tab=dashboard", text: "Mi Panel", show: "tutor" },

        // Invitados
        { to: "/login", text: "Iniciar Sesión", show: "guest", styleType: "secondary" },
        { to: "/register", text: "Registrarse", show: "guest", styleType: "primary" },

        // Administrador
        { to: "/admin", text: "Panel Admin", show: "admin" },
    ];

    const visibleLinks = navLinks.filter((link) => {
        if (link.show === "guest" && !user) return true;
        if (link.show === "public-or-student" && (!user || user.role === "student")) return true;
        if (link.show === "admin" && user?.role === "admin") return true;
        if (link.show === "student" && user?.role === "student") return true;
        if (link.show === "tutor" && user?.role === "tutor") return true;
        return false;
    });

    const handleOpenLogoutConfirm = () => {
        setIsMenuOpen(false);
        setIsLogoutModalOpen(true);
    };

    const handleConfirmLogout = () => {
        setIsLogoutModalOpen(false);
        setUnreadBookingsCount(0);
        dispatch(logout());
        navigate("/");
    };

    const handleLinkClick = () => {
        setIsMenuOpen(false);
    };

    const isLinkActive = (to: string) => {
        const currentFullPath = `${location.pathname}${location.search}`;
        return (
            currentFullPath === to ||
            (to === "/profile?tab=dashboard" && location.pathname === "/profile" && !location.search)
        );
    };

    const getButtonClasses = (link: NavItem) => {
        switch (link.styleType) {
            case "primary":
                return "px-4 py-2 rounded-full text-sm font-semibold text-primary bg-secondary hover:bg-accent transition duration-200";
            case "secondary":
                return "px-4 py-2 rounded-full text-sm font-medium text-white border border-white/30 hover:border-accent hover:text-accent transition duration-200";
            default: {
                const active = isLinkActive(link.to);
                return `inline-flex items-center gap-1.5 px-2 py-1 text-sm font-medium transition duration-200 border-b-2 ${
                    active
                        ? "text-accent border-accent font-semibold"
                        : "text-white border-transparent hover:text-accent"
                }`;
            }
        }
    };

    const badgeText = unreadBookingsCount > 9 ? "9+" : String(unreadBookingsCount);

    return (
        <>
            <nav className="bg-primary shadow-sm sticky top-0 z-40">
                <div className="w-full mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="flex justify-between items-center h-16">
                        <Link to="/" onClick={handleLinkClick} className="flex-shrink-0">
                            <h1>
                                <img src={EdessioLogo} alt="Logo de Edessio" className="size-32 sm:size-40" />
                            </h1>
                        </Link>

                        {/* Navegación Desktop */}
                        <div className="hidden md:flex items-center space-x-5">
                            {visibleLinks.map((link) => (
                                <Link
                                    key={`${link.to}-${link.text}`}
                                    to={link.to}
                                    className={getButtonClasses(link)}
                                >
                                    <span>{link.text}</span>
                                    {link.showBadge && unreadBookingsCount > 0 && (
                                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold inline-flex items-center justify-center leading-none shadow-xs">
                                            {badgeText}
                                        </span>
                                    )}
                                </Link>
                            ))}

                            {user && (
                                <button
                                    type="button"
                                    onClick={handleOpenLogoutConfirm}
                                    className="px-3.5 py-1.5 rounded-full text-sm font-medium text-accent bg-transparent border border-accent hover:bg-accent hover:text-primary transition duration-200 cursor-pointer"
                                >
                                    Cerrar Sesión
                                </button>
                            )}
                        </div>

                        {/* Botón hamburguesa Mobile (muestra puntito si hay notificaciones) */}
                        <div className="md:hidden flex items-center">
                            <button
                                type="button"
                                onClick={() => setIsMenuOpen(!isMenuOpen)}
                                aria-label="Abrir menú"
                                className="relative text-secondary hover:text-accent focus:outline-none cursor-pointer"
                            >
                                {isMenuOpen ? <FaTimes size={24} /> : <IoMenu size={32} />}
                                {!isMenuOpen && unreadBookingsCount > 0 && (
                                    <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-red-500 border-2 border-primary" />
                                )}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Menú desplegable Mobile */}
                {isMenuOpen && (
                    <div className="md:hidden absolute top-16 left-0 w-full bg-white shadow-xl border-t border-gray-100 z-50">
                        <div className="px-4 pt-3 pb-4 space-y-1">
                            {user && (
                                <div className="px-3 py-2 mb-2 border-b border-gray-100 text-left">
                                    <p className="text-xs text-gray-400 uppercase font-bold">Conectado como</p>
                                    <p className="text-sm font-semibold text-gray-800">
                                        {capitalize(user.name)}
                                    </p>
                                </div>
                            )}

                            {visibleLinks.map((link) => (
                                <Link
                                    key={`${link.to}-${link.text}`}
                                    to={link.to}
                                    onClick={handleLinkClick}
                                    className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-base font-medium transition-colors ${
                                        isLinkActive(link.to)
                                            ? "bg-blue-50 text-primary font-semibold"
                                            : "text-gray-700 hover:bg-gray-100 hover:text-primary"
                                    }`}
                                >
                                    <span>{link.text}</span>
                                    {link.showBadge && unreadBookingsCount > 0 && (
                                        <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-red-500 text-white text-xs font-bold inline-flex items-center justify-center">
                                            {badgeText}
                                        </span>
                                    )}
                                </Link>
                            ))}

                            {user && (
                                <button
                                    type="button"
                                    onClick={handleOpenLogoutConfirm}
                                    className="w-full text-left px-3 py-2.5 mt-2 rounded-lg text-base font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                    Cerrar Sesión
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </nav>

            <Modal isOpen={isLogoutModalOpen} onClose={() => setIsLogoutModalOpen(false)}>
                <div className="text-center sm:text-left">
                    <div className="flex flex-col sm:flex-row items-center gap-4">
                        <div className="h-12 w-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center flex-shrink-0">
                            <MdLogout className="h-6 w-6" />
                        </div>
                        <div>
                            <h3 className="text-xl font-bold text-gray-900">¿Cerrar sesión?</h3>
                            <p className="text-sm text-gray-500 mt-1">
                                Vas a salir de tu cuenta en Edessio. Podés volver a iniciar sesión en cualquier momento.
                            </p>
                        </div>
                    </div>

                    <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-3">
                        <button
                            type="button"
                            onClick={() => setIsLogoutModalOpen(false)}
                            className="px-5 py-2.5 rounded-full text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors cursor-pointer"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={handleConfirmLogout}
                            className="px-5 py-2.5 rounded-full text-sm font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors shadow-sm cursor-pointer"
                        >
                            Sí, cerrar sesión
                        </button>
                    </div>
                </div>
            </Modal>
        </>
    );
};

export default Navbar;