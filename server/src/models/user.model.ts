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

// Datos bancarios privados del profesor para liberar su saldo (nunca públicos)
export interface IPayoutInfo {
    accountHolder?: string;
    cuitCuil?: string;
    cbuOrCvu?: string;
    alias?: string;
    bankName?: string;
    updatedAt?: Date;
}

// Interfaz de TypeScript: asegura el tipo real de cada campo en los controladores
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
    // Datos de cobro (solo se traen si se pide .select("+payoutInfo"))
    payoutInfo?: IPayoutInfo;
    // Preferencias opcionales del alumno
    preferences?: IUserPreferences;
    // Recuperación de contraseña (solo se traen si se pide .select("+resetPasswordCode"))
    resetPasswordCode?: string;
    resetPasswordExpires?: Date;
    createdAt?: Date;
    updatedAt?: Date;
    archivedContacts?: Types.ObjectId[];
}

const payoutInfoSchema = new Schema<IPayoutInfo>(
    {
        accountHolder: { type: String, trim: true, default: "" },
        cuitCuil: { type: String, trim: true, default: "" },
        cbuOrCvu: { type: String, trim: true, default: "" },
        alias: { type: String, trim: true, lowercase: true, default: "" },
        bankName: { type: String, trim: true, default: "" },
        updatedAt: { type: Date },
    },
    { _id: false }
);

const userSchema = new Schema<IUser>(
    {
        email: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
        },
        password: {
            type: String,
            required: true,
        },
        role: {
            type: String,
            required: true,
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
            required: false,
        },
        bio: {
            type: String,
            trim: true,
            default: "",
        },
        subjects: {
            type: [{ type: Schema.Types.ObjectId, ref: "Subject" }],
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
            required: false,
        },
        // --- Datos de cobro para profesores (ocultos por defecto) ---
        payoutInfo: {
            type: payoutInfoSchema,
            default: undefined,
            select: false,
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
        timestamps: true,
    }
);

const User = model<IUser>("User", userSchema);

export default User;