import { Schema, model, Types, Document } from "mongoose";

// Tipos reutilizables para mantener exactamente los mismos valores en todo el backend
export type UserRole = "student" | "tutor" | "admin";
export type TeachingModality = "in-person" | "remote" | "hybrid";
export type VerificationStatus = "pending" | "approved" | "rejected";

// Preferencias opcionales del estudiante para recomendar profesores acordes
export interface IUserPreferences {
    modality?: TeachingModality | "any";
    maxPrice?: number;
    subjects?: Types.ObjectId[];
}

// Interfaz de TypeScript: asegura el tipo real de cada campo en los controladores
// (elimina errores como "Type 'unknown' is not assignable to type 'string'")
export interface IUser extends Document {
    _id: Types.ObjectId;
    email: string;
    password: string;
    role: UserRole;
    name: string;
    location: string;
    modality?: TeachingModality;
    bio: string;
    subjects: Types.ObjectId[];
    profilePicture: string;
    price: number;
    // Validación docente (CV + revisión del Admin)
    cvUrl?: string;
    verificationStatus?: VerificationStatus;
    // Preferencias opcionales del alumno
    preferences?: IUserPreferences;
    // Recuperación de contraseña (solo se traen si se pide .select("+resetPasswordCode"))
    resetPasswordCode?: string;
    resetPasswordExpires?: Date;
    createdAt?: Date;
    updatedAt?: Date;
    archivedContacts?: Types.ObjectId[];
}

const userSchema = new Schema<IUser>(
    {
        email: {
            type: String,
            required: true,
            unique: true,
            trim: true,      // Elimina espacios en blanco al inicio y al final
            lowercase: true, // Guarda siempre el email en minúsculas
        },
        password: {
            type: String,
            required: true,
            // Sin select: false para no romper bcrypt.compare en loginUser()
        },
        role: {
            type: String,
            required: true,
            // Sumamos "admin" para el panel de métricas, pagos y aprobaciones
            enum: ["student", "tutor", "admin"],
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        location: {
            type: String,
            required: false,
            default: "",
            trim: true,
        },
        modality: {
            type: String,
            enum: ["in-person", "remote", "hybrid"],
            required: false, // Opcional para que no sea obligatorio en alumnos
        },
        bio: {
            type: String,
            trim: true,
            default: "",
        },
        subjects: {
            type: [{ type: Schema.Types.ObjectId, ref: "Subject" }], // Referencias a Subject
            default: [],
        },
        profilePicture: {
            type: String,
            default: "",
        },
        price: {
            type: Number,
            default: 0,
        },
        // --- Validación para cuentas de profesores ---
        cvUrl: {
            type: String,
            default: "",
        },
        verificationStatus: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            required: false, // Se asigna "pending" desde auth.controller solo cuando role === "tutor"
        },
        // --- Preferencias opcionales para alumnos ---
        preferences: {
            modality: {
                type: String,
                enum: ["in-person", "remote", "hybrid", "any"],
                default: "any",
            },
            maxPrice: {
                type: Number,
                min: 0,
            },
            subjects: {
                type: [{ type: Schema.Types.ObjectId, ref: "Subject" }],
                default: [],
            },
        },
        archivedContacts: {
                type: [{ type: Schema.Types.ObjectId, ref: "User" }],
                default: [],
        },
        // --- Recuperación de contraseña (ocultos por defecto) ---
        resetPasswordCode: {
            type: String,
            select: false,
        },
        resetPasswordExpires: {
            type: Date,
            select: false,
        },
    },
    {
        // Mongoose crea y actualiza automáticamente createdAt y updatedAt
        timestamps: true,
    }
);

// Conectamos la interfaz IUser (TypeScript) con userSchema (Mongoose/MongoDB)
const User = model<IUser>("User", userSchema);

export default User;