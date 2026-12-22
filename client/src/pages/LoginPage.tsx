import React, { useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { login } from "../features/auth/authSlice";
import InputField from "../components/InputField";
import Button from "../components/Button";
import { MdArrowBack, MdCheckCircle, MdRadioButtonUnchecked } from "react-icons/md";
import { API_BASE_URL } from "../config/api";

type ResetStep = "none" | "email" | "code";

const LoginPage: React.FC = () => {
    const [formData, setFormData] = useState({ email: "", password: "" });
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [messageType, setMessageType] = useState<"success" | "error" | "">("");

    // Estados del flujo "¿Olvidaste tu contraseña?"
    const [resetStep, setResetStep] = useState<ResetStep>("none");
    const [resetEmail, setResetEmail] = useState("");
    const [resetCode, setResetCode] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmNewPassword, setConfirmNewPassword] = useState("");
    const [demoCode, setDemoCode] = useState<string | null>(null);
    const [resetLoading, setResetLoading] = useState(false);
    const [resetMessage, setResetMessage] = useState("");
    const [resetMessageType, setResetMessageType] = useState<"success" | "error" | "">("");

    const navigate = useNavigate();
    const dispatch = useDispatch();

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleLoginSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setMessage("");
        setMessageType("");
        setLoading(true);

        try {
            const response = await axios.post(API_BASE_URL + "/api/auth/login", {
                email: formData.email.trim(),
                password: formData.password
            });

            const { token, user } = response.data;
            dispatch(login({ user, token }));

            // Redirección directa al panel según rol (no a la landing)
            if (user?.role === "admin") {
                navigate("/admin");
            } else {
                navigate("/profile");
            }
        } catch (error) {
            setMessageType("error");
            if (axios.isAxiosError(error) && error.response) {
                setMessage(error.response.data.message || "Credenciales inválidas.");
            } else {
                setMessage("Ocurrió un error al conectar con el servidor.");
            }
        } finally {
            setLoading(false);
        }
    };

    // Validación en vivo de la nueva contraseña
    const passwordChecks = {
        minLength: newPassword.length >= 8,
        hasUppercase: /[A-ZÁÉÍÓÚÑ]/.test(newPassword),
        hasNumber: /\d/.test(newPassword)
    };
    const isNewPasswordValid =
        passwordChecks.minLength && passwordChecks.hasUppercase && passwordChecks.hasNumber;

    const handleRequestResetCode = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (resetLoading) return; // Evita doble envío que sobrescribe el código anterior

        setResetMessage("");
        setResetMessageType("");
        setDemoCode(null);
        setResetLoading(true);

        try {
            const res = await axios.post(
                API_BASE_URL + "/api/auth/forgot-password",
                { email: resetEmail.trim() },
                { timeout: 15000 }
            );

            setDemoCode(res.data?.demoCode || null);
            setResetStep("code");
            setResetMessage(res.data?.message || "Te enviamos un código de 6 dígitos.");
            setResetMessageType("success");
        } catch (error) {
            setResetMessageType("error");
            if (axios.isAxiosError(error) && error.code === "ECONNABORTED") {
                setResetMessage(
                    "El servidor tardó demasiado en responder. Revisá tu correo o intentá nuevamente."
                );
            } else if (axios.isAxiosError(error) && error.response) {
                setResetMessage(error.response.data.message || "No se pudo enviar el código.");
            } else {
                setResetMessage("Error al conectar con el servidor.");
            }
        } finally {
            setResetLoading(false);
        }
    };

    const handleResetPasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (resetLoading) return;

        setResetMessage("");
        setResetMessageType("");

        if (!isNewPasswordValid) {
            setResetMessage("La contraseña debe tener al menos 8 caracteres, una mayúscula y un número.");
            setResetMessageType("error");
            return;
        }

        if (newPassword !== confirmNewPassword) {
            setResetMessage("Las contraseñas no coinciden.");
            setResetMessageType("error");
            return;
        }

        setResetLoading(true);
        try {
            const res = await axios.post(API_BASE_URL + "/api/auth/reset-password", {
                email: resetEmail.trim(),
                code: resetCode.trim(),
                newPassword
            });

            setFormData({ email: resetEmail.trim(), password: "" });
            setResetStep("none");
            setResetCode("");
            setNewPassword("");
            setConfirmNewPassword("");
            setDemoCode(null);
            setMessage(res.data?.message || "¡Contraseña actualizada! Ya podés iniciar sesión.");
            setMessageType("success");
        } catch (error) {
            setResetMessageType("error");
            if (axios.isAxiosError(error) && error.response) {
                setResetMessage(error.response.data.message || "No se pudo cambiar la contraseña.");
            } else {
                setResetMessage("Error al conectar con el servidor.");
            }
        } finally {
            setResetLoading(false);
        }
    };

    const openForgotPassword = () => {
        setResetEmail(formData.email);
        setResetCode("");
        setNewPassword("");
        setConfirmNewPassword("");
        setDemoCode(null);
        setResetMessage("");
        setResetMessageType("");
        setResetStep("email");
    };

    return (
        <div className="min-h-screen w-full bg-primary flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
            <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
                <span className="inline-block bg-white/10 text-accent text-xs font-bold px-3.5 py-1 rounded-full uppercase tracking-wider mb-3">
                    Comunidad Edessio
                </span>
                <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                    {resetStep === "none" ? "Iniciá sesión" : "Recuperar contraseña"}
                </h2>
                <p className="mt-2 text-sm text-white/75">
                    {resetStep === "none"
                        ? "Ingresá a tu panel para gestionar tus clases y mensajes."
                        : "Te enviamos un código de verificación para restablecer tu acceso."}
                </p>
            </div>

            <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
                <div className="bg-white/5 backdrop-blur-xs border border-white/15 rounded-2xl p-6 sm:p-8 shadow-xl">
                    {/* ============ FORMULARIO DE LOGIN ============ */}
                    {resetStep === "none" && (
                        <form className="flex flex-col gap-4 text-white" onSubmit={handleLoginSubmit}>
                            <InputField
                                label="Correo Electrónico"
                                name="email"
                                type="email"
                                value={formData.email}
                                onChange={handleChange}
                                required
                            />

                            <InputField
                                label="Contraseña"
                                name="password"
                                type="password"
                                value={formData.password}
                                onChange={handleChange}
                                required
                            />

                            <div className="flex justify-end -mt-1">
                                <button
                                    type="button"
                                    onClick={openForgotPassword}
                                    className="text-xs text-accent hover:underline cursor-pointer"
                                >
                                    ¿Olvidaste tu contraseña?
                                </button>
                            </div>

                            {message && (
                                <p
                                    className={`text-start text-sm p-3.5 rounded-xl font-medium ${
                                        messageType === "success"
                                            ? "text-primary bg-green-400"
                                            : "text-white bg-red-500/90 border border-red-400"
                                    }`}
                                >
                                    {message}
                                </p>
                            )}

                            <div className="pt-2 space-y-3">
                                <Button type="submit">
                                    {loading ? "Ingresando..." : "Iniciar sesión"}
                                </Button>

                                <div className="relative flex py-1 items-center">
                                    <div className="flex-grow border-t border-white/15" />
                                    <span className="flex-shrink mx-3 text-xs text-white/50">
                                        ¿Todavía no tenés cuenta?
                                    </span>
                                    <div className="flex-grow border-t border-white/15" />
                                </div>

                                <Link
                                    to="/register"
                                    className="block w-full bg-transparent text-accent border border-secondary/70 text-center font-medium hover:bg-accent hover:text-primary rounded-xl p-3 transition duration-300 ease-in-out"
                                >
                                    Crear cuenta
                                </Link>
                            </div>
                        </form>
                    )}

                    {/* ============ RECUPERACIÓN PASO 1: EMAIL ============ */}
                    {resetStep === "email" && (
                        <form className="flex flex-col gap-4 text-white" onSubmit={handleRequestResetCode}>
                            <button
                                type="button"
                                onClick={() => setResetStep("none")}
                                className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white w-fit cursor-pointer"
                            >
                                <MdArrowBack className="h-4 w-4" /> Volver a iniciar sesión
                            </button>

                            <InputField
                                label="Correo de tu cuenta"
                                name="resetEmail"
                                type="email"
                                value={resetEmail}
                                onChange={(e) => setResetEmail(e.target.value)}
                                required
                            />

                            {resetMessage && (
                                <p
                                    className={`text-sm p-3 rounded-xl font-medium ${
                                        resetMessageType === "success"
                                            ? "text-primary bg-green-400"
                                            : "text-white bg-red-500/90 border border-red-400"
                                    }`}
                                >
                                    {resetMessage}
                                </p>
                            )}

                            <Button type="submit">
                                {resetLoading ? "Enviando código..." : "Enviar código"}
                            </Button>
                        </form>
                    )}

                    {/* ============ RECUPERACIÓN PASO 2: CÓDIGO + NUEVA CONTRASEÑA ============ */}
                    {resetStep === "code" && (
                        <form className="flex flex-col gap-4 text-white" onSubmit={handleResetPasswordSubmit}>
                            <button
                                type="button"
                                onClick={() => setResetStep("email")}
                                className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white w-fit cursor-pointer"
                            >
                                <MdArrowBack className="h-4 w-4" /> Cambiar correo
                            </button>

                            {demoCode && (
                                <div className="bg-secondary/20 border border-secondary/50 rounded-xl p-3 text-xs text-white">
                                    <span className="font-semibold text-accent">Entorno demo:</span> tu código de verificación es{" "}
                                    <strong className="font-mono text-sm tracking-widest ml-1">{demoCode}</strong>
                                </div>
                            )}

                            <InputField
                                label="Código de 6 dígitos"
                                name="resetCode"
                                type="text"
                                value={resetCode}
                                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                required
                            />

                            <InputField
                                label="Nueva contraseña"
                                name="newPassword"
                                type="password"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                required
                            />

                            <InputField
                                label="Confirmar nueva contraseña"
                                name="confirmNewPassword"
                                type="password"
                                value={confirmNewPassword}
                                onChange={(e) => setConfirmNewPassword(e.target.value)}
                                required
                            />

                            <div className="bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                                <span
                                    className={`inline-flex items-center gap-1 ${
                                        passwordChecks.minLength ? "text-green-300 font-medium" : "text-white/60"
                                    }`}
                                >
                                    {passwordChecks.minLength ? (
                                        <MdCheckCircle className="h-3.5 w-3.5 text-green-400" />
                                    ) : (
                                        <MdRadioButtonUnchecked className="h-3.5 w-3.5" />
                                    )}
                                    Mínimo 8 caracteres
                                </span>
                                <span
                                    className={`inline-flex items-center gap-1 ${
                                        passwordChecks.hasUppercase ? "text-green-300 font-medium" : "text-white/60"
                                    }`}
                                >
                                    {passwordChecks.hasUppercase ? (
                                        <MdCheckCircle className="h-3.5 w-3.5 text-green-400" />
                                    ) : (
                                        <MdRadioButtonUnchecked className="h-3.5 w-3.5" />
                                    )}
                                    1 mayúscula
                                </span>
                                <span
                                    className={`inline-flex items-center gap-1 ${
                                        passwordChecks.hasNumber ? "text-green-300 font-medium" : "text-white/60"
                                    }`}
                                >
                                    {passwordChecks.hasNumber ? (
                                        <MdCheckCircle className="h-3.5 w-3.5 text-green-400" />
                                    ) : (
                                        <MdRadioButtonUnchecked className="h-3.5 w-3.5" />
                                    )}
                                    1 número
                                </span>
                            </div>

                            {resetMessage && (
                                <p
                                    className={`text-sm p-3 rounded-xl font-medium ${
                                        resetMessageType === "success"
                                            ? "text-primary bg-green-400"
                                            : "text-white bg-red-500/90 border border-red-400"
                                    }`}
                                >
                                    {resetMessage}
                                </p>
                            )}

                            <Button type="submit">
                                {resetLoading ? "Actualizando..." : "Cambiar contraseña"}
                            </Button>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
};

export default LoginPage;