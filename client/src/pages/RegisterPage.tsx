import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { login } from "../features/auth/authSlice";
import InputField from "../components/InputField";
import Button from "../components/Button";
import RoleToggle from "../components/RoleToggle";
import type { ISubject } from "../types";
import {
    MdSearch,
    MdClose,
    MdCheck,
    MdCheckCircle,
    MdRadioButtonUnchecked,
    MdUploadFile,
    MdDescription
} from "react-icons/md";
import { API_BASE_URL } from "../config/api";

type ModalityOption = "remote" | "in-person" | "hybrid";

type DataToSend = {
    name: string;
    email: string;
    password: string;
    location: string;
    role: "student" | "tutor";
    modality?: ModalityOption;
    price?: number;
    bio?: string;
    subjects?: string[];
};

const MODALITY_OPTIONS: Array<{ value: ModalityOption; label: string }> = [
    { value: "remote", label: "Online" },
    { value: "in-person", label: "Presencial" },
    { value: "hybrid", label: "Híbrido" }
];

const ALLOWED_CV_TYPES = [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp"
];
const ALLOWED_CV_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png", ".webp"];
const MAX_CV_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const formatFileSize = (bytes: number): string => {
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const normalizeText = (text: string) =>
    text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();

// Filtra materias ignorando tildes/mayúsculas y prioriza las que empiezan con el texto tipeado
const getFilteredSubjects = (
    allSubjects: ISubject[],
    selectedIds: string[],
    rawQuery: string
): ISubject[] => {
    const q = normalizeText(rawQuery);
    if (!q) {
        return allSubjects.filter((s) => !selectedIds.includes(s._id));
    }

    const startsWithMatches: ISubject[] = [];
    const includesMatches: ISubject[] = [];

    for (const subj of allSubjects) {
        const norm = normalizeText(subj.name);
        if (norm.startsWith(q)) {
            startsWithMatches.push(subj);
        } else if (norm.includes(q)) {
            includesMatches.push(subj);
        }
    }

    return [...startsWithMatches, ...includesMatches];
};

const RegisterPage: React.FC = () => {
    const [searchParams] = useSearchParams();
    const roleParam = searchParams.get("role");
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const [formData, setFormData] = useState({
        name: "",
        email: "",
        password: "",
        confirmPassword: "",
        location: "",
        modality: "remote" as ModalityOption,
        price: "",
        bio: "",
        subjects: [] as string[]
    });

    const [role, setRole] = useState<"student" | "tutor">(() =>
        roleParam === "tutor" ? "tutor" : "student"
    );

    const [allSubjects, setAllSubjects] = useState<ISubject[]>([]);
    const [subjectSearch, setSubjectSearch] = useState("");
    const [isSubjectDropdownOpen, setIsSubjectDropdownOpen] = useState(false);
    const subjectBoxRef = useRef<HTMLDivElement>(null);

    // CV opcional para profesores durante el alta
    const [cvFile, setCvFile] = useState<File | null>(null);
    const [cvError, setCvError] = useState("");
    const cvInputRef = useRef<HTMLInputElement>(null);

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [messageType, setMessageType] = useState<"success" | "error" | "">("");

    useEffect(() => {
        if (roleParam === "tutor" || roleParam === "student") {
            setRole(roleParam);
        }
    }, [roleParam]);

    useEffect(() => {
        const fetchSubjects = async () => {
            try {
                const res = await axios.get(API_BASE_URL + "/api/subjects");
                setAllSubjects(Array.isArray(res.data) ? res.data : []);
            } catch (error) {
                console.error("Error al cargar materias:", error);
            }
        };
        fetchSubjects();
    }, []);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (
                subjectBoxRef.current &&
                e.target instanceof Node &&
                !subjectBoxRef.current.contains(e.target)
            ) {
                setIsSubjectDropdownOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleRoleChange = (newRole: "student" | "tutor") => {
        setRole(newRole);
        if (newRole === "student") {
            setCvFile(null);
            setCvError("");
            if (cvInputRef.current) cvInputRef.current.value = "";
        }
    };

    const handleChange = (
        e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
    ) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleCvSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setCvError("");

        const lowerName = file.name.toLowerCase();
        const hasValidExt = ALLOWED_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
        const hasValidMime = ALLOWED_CV_TYPES.includes(file.type);

        if (!hasValidExt || !hasValidMime) {
            setCvError("Formato no válido. Subí un archivo PDF, JPG, PNG o WEBP.");
            if (cvInputRef.current) cvInputRef.current.value = "";
            return;
        }

        if (file.size > MAX_CV_SIZE_BYTES) {
            setCvError("El archivo supera el tamaño máximo permitido de 5 MB.");
            if (cvInputRef.current) cvInputRef.current.value = "";
            return;
        }

        setCvFile(file);
    };

    const handleRemoveCv = () => {
        setCvFile(null);
        setCvError("");
        if (cvInputRef.current) cvInputRef.current.value = "";
    };

    const toggleSubject = (subjectId: string) => {
        setFormData((prev) => ({
            ...prev,
            subjects: prev.subjects.includes(subjectId)
                ? prev.subjects.filter((id) => id !== subjectId)
                : [...prev.subjects, subjectId]
        }));
    };

    const selectedSubjectObjects = formData.subjects
        .map((id) => allSubjects.find((s) => s._id === id))
        .filter((s): s is ISubject => Boolean(s));

    const filteredSuggestions = getFilteredSubjects(allSubjects, formData.subjects, subjectSearch);
    const hasSubjectQuery = Boolean(normalizeText(subjectSearch));

    const requiresLocation = role === "tutor" && formData.modality !== "remote";

    // Validación en vivo de contraseña (mismas reglas que LoginPage, profile.controller y auth.controller)
    const passwordChecks = {
        minLength: formData.password.length >= 8,
        hasUppercase: /[A-ZÁÉÍÓÚÑ]/.test(formData.password),
        hasNumber: /\d/.test(formData.password)
    };
    const isPasswordValid =
        passwordChecks.minLength && passwordChecks.hasUppercase && passwordChecks.hasNumber;

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setMessage("");
        setMessageType("");

        if (!isPasswordValid) {
            setMessage("La contraseña debe tener al menos 8 caracteres, una mayúscula y un número.");
            setMessageType("error");
            return;
        }

        if (formData.password !== formData.confirmPassword) {
            setMessage("Las contraseñas no coinciden.");
            setMessageType("error");
            return;
        }

        if (requiresLocation && !formData.location.trim()) {
            setMessage("Por favor, completá tu ubicación.");
            setMessageType("error");
            return;
        }

        if (role === "tutor") {
            if (formData.subjects.length === 0) {
                setMessage("Seleccioná al menos una materia del listado para enseñar.");
                setMessageType("error");
                return;
            }
            if (!formData.price || Number(formData.price) <= 0) {
                setMessage("Ingresá un precio por hora válido mayor a $0.");
                setMessageType("error");
                return;
            }
            if (!formData.bio.trim()) {
                setMessage("Escribí una breve descripción sobre tu experiencia y clases.");
                setMessageType("error");
                return;
            }
        }

        setLoading(true);
        try {
            let response;

            if (role === "tutor" && cvFile) {
                const payload = new FormData();
                payload.append("name", formData.name.trim());
                payload.append("email", formData.email.trim());
                payload.append("password", formData.password);
                payload.append("location", requiresLocation ? formData.location.trim() : "");
                payload.append("role", role);
                payload.append("modality", formData.modality);
                payload.append("price", String(Number(formData.price)));
                payload.append("bio", formData.bio.trim());
                formData.subjects.forEach((subjectId) => payload.append("subjects", subjectId));
                payload.append("cv", cvFile);

                response = await axios.post(
                    API_BASE_URL + "/api/auth/register",
                    payload
                );
            } else {
                const dataToSend: DataToSend = {
                    name: formData.name.trim(),
                    email: formData.email.trim(),
                    password: formData.password,
                    location: requiresLocation ? formData.location.trim() : "",
                    role
                };

                if (role === "tutor") {
                    dataToSend.modality = formData.modality;
                    dataToSend.price = Number(formData.price);
                    dataToSend.bio = formData.bio.trim();
                    dataToSend.subjects = formData.subjects;
                }

                response = await axios.post(
                    API_BASE_URL + "/api/auth/register",
                    dataToSend
                );
            }

            const { token, user } = response.data || {};
            if (token && user) {
                localStorage.removeItem("activeChatContact");
                localStorage.removeItem("activeChatTutorId");

                dispatch(login({ user, token }));
                navigate("/profile", { replace: true });
                return;
            }

            setMessage(response.data.message || "¡Cuenta creada con éxito! Redirigiendo...");
            setMessageType("success");
            setTimeout(() => {
                navigate("/login");
            }, 1200);
        } catch (error) {
            setMessageType("error");
            if (axios.isAxiosError(error) && error.response) {
                setMessage(error.response.data.message || "No se pudo completar el registro.");
            } else {
                setMessage("Ocurrió un error inesperado al conectar con el servidor.");
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen w-full bg-primary flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
            <div className="sm:mx-auto sm:w-full sm:max-w-lg text-center">
                <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                    Creá tu cuenta
                </h2>
                <p className="mt-2 text-sm text-white/75">
                    Elegí cómo querés participar y empezá a conectar 1 a 1.
                </p>
            </div>

            <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-lg">
                <div className="bg-white/5 backdrop-blur-xs border border-white/15 rounded-2xl p-6 sm:p-8 shadow-xl">
                    <form className="flex flex-col gap-4 text-white" onSubmit={handleSubmit}>
                        <div className="mb-1">
                            <RoleToggle
                                selectedRole={role}
                                onRoleChange={handleRoleChange}
                            />
                        </div>

                        <InputField
                            label="Nombre completo"
                            name="name"
                            type="text"
                            value={formData.name}
                            onChange={handleChange}
                            required
                        />

                        <InputField
                            label="Correo Electrónico"
                            name="email"
                            type="email"
                            value={formData.email}
                            onChange={handleChange}
                            required
                        />

                        <div className="space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <InputField
                                    label="Contraseña"
                                    name="password"
                                    type="password"
                                    value={formData.password}
                                    onChange={handleChange}
                                    required
                                />

                                <InputField
                                    label="Confirmar Contraseña"
                                    name="confirmPassword"
                                    type="password"
                                    value={formData.confirmPassword}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            {/* Checklist en vivo */}
                            <div className="bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                                <span
                                    className={`inline-flex items-center gap-1 ${
                                        passwordChecks.minLength
                                            ? "text-green-300 font-medium"
                                            : "text-white/60"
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
                                        passwordChecks.hasUppercase
                                            ? "text-green-300 font-medium"
                                            : "text-white/60"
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
                                        passwordChecks.hasNumber
                                            ? "text-green-300 font-medium"
                                            : "text-white/60"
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
                        </div>

                        {/* Campos exclusivos para Profesores */}
                        {role === "tutor" && (
                            <div className="pt-2 space-y-4 border-t border-white/15">
                                <div>
                                    <label className="block mb-2 text-sm font-semibold text-white/90">
                                        Modalidad de tus clases
                                    </label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {MODALITY_OPTIONS.map((opt) => {
                                            const isSelected = formData.modality === opt.value;
                                            return (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() =>
                                                        setFormData({ ...formData, modality: opt.value })
                                                    }
                                                    className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                                                        isSelected
                                                            ? "bg-secondary text-primary border-secondary shadow-sm"
                                                            : "bg-white/5 text-white/80 border-white/20 hover:bg-white/10 hover:text-white"
                                                    }`}
                                                >
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {formData.modality !== "remote" && (
                                    <InputField
                                        label="Ubicación (zona o barrio)"
                                        name="location"
                                        type="text"
                                        value={formData.location}
                                        onChange={handleChange}
                                        required
                                    />
                                )}

                                <InputField
                                    label="Precio por hora (ARS)"
                                    name="price"
                                    type="number"
                                    value={formData.price}
                                    onChange={handleChange}
                                    required
                                />

                                {/* Buscador rápido de materias del catálogo */}
                                <div className="space-y-2" ref={subjectBoxRef}>
                                    <div className="flex items-center justify-between">
                                        <label className="block text-sm font-semibold text-white/90">
                                            Materias que enseñás *
                                        </label>
                                        <span className="text-xs text-white/60">
                                            {selectedSubjectObjects.length} seleccionada
                                            {selectedSubjectObjects.length === 1 ? "" : "s"}
                                        </span>
                                    </div>

                                    {selectedSubjectObjects.length > 0 && (
                                        <div className="flex flex-wrap gap-2">
                                            {selectedSubjectObjects.map((subject) => (
                                                <span
                                                    key={subject._id}
                                                    className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full text-xs font-semibold bg-secondary text-primary"
                                                >
                                                    <span>{subject.name}</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSubject(subject._id)}
                                                        aria-label={`Quitar ${subject.name}`}
                                                        className="p-0.5 rounded-full hover:bg-black/10 transition-colors cursor-pointer"
                                                    >
                                                        <MdClose className="h-3.5 w-3.5" />
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    <div className="relative">
                                        <div className="relative flex items-center">
                                            <MdSearch className="h-4 w-4 text-white/50 absolute left-3.5 pointer-events-none" />
                                            <input
                                                type="text"
                                                value={subjectSearch}
                                                onFocus={() => setIsSubjectDropdownOpen(true)}
                                                onChange={(e) => {
                                                    setSubjectSearch(e.target.value);
                                                    setIsSubjectDropdownOpen(true);
                                                }}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Enter") {
                                                        e.preventDefault();
                                                        const firstUnselected = filteredSuggestions.find(
                                                            (s) => !formData.subjects.includes(s._id)
                                                        );
                                                        if (firstUnselected) {
                                                            toggleSubject(firstUnselected._id);
                                                            setSubjectSearch("");
                                                            setIsSubjectDropdownOpen(false);
                                                        }
                                                    }
                                                }}
                                                placeholder="Escribí para buscar (ej. Matemática, Python, Inglés...)"
                                                className="w-full pl-9 pr-8 py-2.5 text-sm bg-white/10 text-white placeholder-white/50 border border-white/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-secondary"
                                            />
                                            {subjectSearch && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSubjectSearch("")}
                                                    aria-label="Limpiar búsqueda"
                                                    className="absolute right-3 text-white/60 hover:text-white cursor-pointer"
                                                >
                                                    <MdClose className="h-4 w-4" />
                                                </button>
                                            )}
                                        </div>

                                        {isSubjectDropdownOpen && (
                                            <div className="mt-1.5 bg-white text-gray-800 border border-gray-200 rounded-xl shadow-lg max-h-56 overflow-y-auto">
                                                <div className="sticky top-0 px-3.5 py-1.5 text-[11px] font-semibold text-gray-500 bg-gray-50 border-b border-gray-100">
                                                    {hasSubjectQuery
                                                        ? `${filteredSuggestions.length} coincidencia${filteredSuggestions.length === 1 ? "" : "s"}`
                                                        : `${filteredSuggestions.length} materias disponibles — escribí o deslizá`}
                                                </div>

                                                <div className="divide-y divide-gray-100">
                                                    {filteredSuggestions.map((subj) => {
                                                        const isSelected = formData.subjects.includes(subj._id);
                                                        return (
                                                            <button
                                                                key={subj._id}
                                                                type="button"
                                                                onClick={() => {
                                                                    toggleSubject(subj._id);
                                                                    setSubjectSearch("");
                                                                    setIsSubjectDropdownOpen(false);
                                                                }}
                                                                className="w-full px-3.5 py-2.5 text-left text-xs flex items-center justify-between hover:bg-blue-50 transition-colors cursor-pointer"
                                                            >
                                                                <span className="font-medium text-gray-800">
                                                                    {subj.name}
                                                                </span>
                                                                {isSelected ? (
                                                                    <span className="inline-flex items-center gap-1 text-primary font-semibold">
                                                                        <MdCheck className="h-4 w-4" /> Seleccionada
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-gray-400">+ Agregar</span>
                                                                )}
                                                            </button>
                                                        );
                                                    })}

                                                    {filteredSuggestions.length === 0 && (
                                                        <p className="px-3.5 py-3 text-xs text-gray-500">
                                                            {hasSubjectQuery
                                                                ? `No encontramos "${subjectSearch.trim()}". Probá con otra palabra o el área general (ej. Programación, Matemática o Lengua).`
                                                                : "Ya agregaste todas las materias disponibles."}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Descripción / Bio */}
                                <div>
                                    <div className="flex justify-between items-center mb-1.5">
                                        <label htmlFor="bio" className="text-sm font-semibold text-white/90">
                                            Sobre vos y tus clases *
                                        </label>
                                        <span className="text-[11px] text-white/60">
                                            {formData.bio.length}/300
                                        </span>
                                    </div>
                                    <textarea
                                        id="bio"
                                        name="bio"
                                        value={formData.bio}
                                        onChange={handleChange}
                                        maxLength={300}
                                        rows={3}
                                        required
                                        placeholder="Contá tu experiencia, nivel al que enseñás y metodología..."
                                        className="w-full p-3 text-sm bg-white/10 text-white placeholder-white/50 border border-white/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-secondary resize-none"
                                    />
                                </div>

                                {/* CV / Comprobante académico (opcional al registrarse) */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-sm font-semibold text-white/90 flex items-center gap-1.5">
                                            <MdDescription className="h-4 w-4 text-secondary" />
                                            CV o comprobante académico
                                        </label>
                                        <span className="text-[11px] text-white/60">Opcional</span>
                                    </div>

                                    <input
                                        ref={cvInputRef}
                                        type="file"
                                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                                        onChange={handleCvSelected}
                                        className="hidden"
                                    />

                                    {!cvFile ? (
                                        <button
                                            type="button"
                                            onClick={() => cvInputRef.current?.click()}
                                            className="w-full px-4 py-3 rounded-xl border border-dashed border-white/30 bg-white/5 hover:bg-white/10 hover:border-secondary transition-colors flex items-center justify-center gap-2 text-xs sm:text-sm text-white/85 cursor-pointer"
                                        >
                                            <MdUploadFile className="h-5 w-5 text-secondary flex-shrink-0" />
                                            <span>Adjuntar CV (PDF, JPG, PNG o WEBP — máx. 5 MB)</span>
                                        </button>
                                    ) : (
                                        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white/10 border border-secondary/50 text-xs">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <MdDescription className="h-5 w-5 text-secondary flex-shrink-0" />
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-white truncate">
                                                        {cvFile.name}
                                                    </p>
                                                    <p className="text-[11px] text-white/65">
                                                        {formatFileSize(cvFile.size)}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleRemoveCv}
                                                aria-label="Quitar archivo"
                                                className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/10 cursor-pointer flex-shrink-0"
                                            >
                                                <MdClose className="h-4 w-4" />
                                            </button>
                                        </div>
                                    )}

                                    {cvError && (
                                        <p className="text-xs text-red-200 bg-red-500/30 border border-red-400/50 rounded-lg px-3 py-2">
                                            {cvError}
                                        </p>
                                    )}

                                    <p className="text-[11px] text-white/60 leading-snug">
                                        Sirve para verificar tu perfil en el panel de administración. También podés subirlo o cambiarlo más adelante desde tu perfil.
                                    </p>
                                </div>
                            </div>
                        )}

                        {message && (
                            <p
                                className={`my-1 text-start text-sm p-3.5 rounded-xl font-medium ${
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
                                {loading ? "Creando cuenta..." : "Registrarse"}
                            </Button>

                            <div className="relative flex py-1 items-center">
                                <div className="flex-grow border-t border-white/15" />
                                <span className="flex-shrink mx-3 text-xs text-white/50">
                                    ¿Ya tenés cuenta?
                                </span>
                                <div className="flex-grow border-t border-white/15" />
                            </div>

                            <Link
                                to="/login"
                                className="block w-full bg-transparent text-accent border border-secondary/70 text-center font-medium hover:bg-accent hover:text-primary rounded-xl p-3 transition duration-300 ease-in-out"
                            >
                                Iniciar sesión
                            </Link>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
};

export default RegisterPage;