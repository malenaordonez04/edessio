export type UserRole = "student" | "tutor" | "admin";
export type TeachingModality = "in-person" | "hybrid" | "remote";
export type VerificationStatus = "pending" | "approved" | "rejected";

export interface ISubject {
    _id: string;
    name: string;
}

export interface PayoutInfo {
    accountHolder?: string;
    cuitCuil?: string;
    cbuOrCvu?: string;
    alias?: string;
    bankName?: string;
    updatedAt?: string;
}

export interface Tutor {
    _id: string;
    name: string;
    email: string;
    role?: UserRole;
    location?: string;
    profilePicture?: string;
    bio?: string;
    subjects?: string[];
    price?: number;
    modality?: TeachingModality;
    averageRating?: number;
    reviewCount?: number;
    cvUrl?: string;
    verificationStatus?: VerificationStatus;
    payoutInfo?: PayoutInfo;
}

export interface Review {
    _id: string;
    student: PopulatedStudent;
    tutor: string;
    name: string;
    timeAgo: string;
    comment: string;
    rating: number;
    createdAt: string;
    updatedAt: string;
}

// Describimos qué debe recibir el frontend de la información del estudiante. Evita errores.
interface PopulatedStudent {
    _id: string;
    name: string;
    email: string;
}