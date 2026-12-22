import mongoose, { Schema, Document } from "mongoose";

// Ciclo de vida completo de una reserva en Edessio:
// 1. pending: recién solicitada por el alumno
// 2. awaiting_payment: el profesor la aceptó; falta que el alumno abone el 100%
// 3. confirmed: pagada en custodia; se habilita el chat y se genera el PIN de 4 dígitos
// 4. awaiting_confirmation: ya terminó la hora de la clase sin PIN; corre el plazo de 48 hs
// 5. completed: cerrada (por PIN, por el alumno, por vencimiento de 48 hs o por Admin) -> habilita reseña y libera pago
// 6. disputed: alguien reportó un problema -> frena el reloj de 48 hs y congela el pago
// 7. rejected: rechazada por el profesor antes de pagarse
// 8. cancelled: cancelada luego de haber avanzado (si tenía pago, pasa a refunded)
export type BookingStatus =
    | "pending"
    | "awaiting_payment"
    | "confirmed"
    | "awaiting_confirmation"
    | "completed"
    | "disputed"
    | "rejected"
    | "cancelled";

// Estados en los que ya hubo pago/match real: son los ÚNICOS que habilitan el chat entre alumno y profesor
export const ACTIVE_MATCH_STATUSES: BookingStatus[] = [
    "confirmed",
    "awaiting_confirmation",
    "completed",
    "disputed"
];

// Estados que mantienen bloqueado el día y la hora en el calendario para evitar doble reserva
export const OCCUPYING_SLOT_STATUSES: BookingStatus[] = [
    "pending",
    "awaiting_payment",
    "confirmed",
    "awaiting_confirmation",
    "completed",
    "disputed"
];

// Plantilla semanal fija de cada profesor (ej: Lunes -> ["09:00", "10:00"])
export interface IDaySchedule {
    day: string;
    slots: string[];
}

export interface IAvailability extends Document {
    tutor: mongoose.Types.ObjectId;
    schedule: IDaySchedule[];
}

const AvailabilitySchema = new Schema<IAvailability>(
    {
        // unique: true garantiza una sola plantilla semanal por profesor
        tutor: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
        schedule: [
            {
                day: { type: String, required: true },
                slots: [{ type: String }]
            }
        ]
    },
    { timestamps: true }
);

// Interfaz de cada reserva puntual
export interface IBooking extends Document {
    student: mongoose.Types.ObjectId;
    tutor: mongoose.Types.ObjectId;
    subject: string;
    date: string;                         // Formato "YYYY-MM-DD"
    dayName: string;                      // Ej: "Lunes"
    timeSlot: string;                     // Ej: "14:00"
    priceSnapshot: number;                // Foto del precio del profe al reservar (protege de cambios futuros)
    status: BookingStatus;
    reason?: string;                      // Motivo de rechazo, cancelación o reprogramación
    completionPin?: string;               // PIN secreto de 4 dígitos (solo lo ve el alumno)
    attendanceVerified: boolean;          // true si se verificó con el PIN real
    confirmationDeadline?: Date;          // Fecha/hora límite de las 48 hs para cierre automático
    completedAt?: Date;                   // Cuándo se cerró definitivamente la clase
    completedBy?: "pin" | "student" | "auto_48h" | "admin"; // Cómo se cerró (trazabilidad para auditoría)
    disputeReason?: string;               // Motivo del reclamo si se abre disputa
    disputeOpenedBy?: mongoose.Types.ObjectId;
    disputeOpenedAt?: Date;
    disputeResolution?: string;           // Nota del Admin al resolver una disputa
    awaitingConfirmationEmailSent: boolean;
    seenByTutor: boolean;                 // false = enciende el globito de notificación en el panel del profesor
    seenByStudent: boolean;               // false = enciende el globito de notificación en el panel del alumno
}

const BookingSchema = new Schema<IBooking>(
    {
        student: { type: Schema.Types.ObjectId, ref: "User", required: true },
        tutor: { type: Schema.Types.ObjectId, ref: "User", required: true },
        subject: { type: String, required: true },
        date: { type: String, required: true },
        dayName: { type: String, required: true },
        timeSlot: { type: String, required: true },
        priceSnapshot: { type: Number, default: 0 },
        status: {
            type: String,
            enum: [
                "pending",
                "awaiting_payment",
                "confirmed",
                "awaiting_confirmation",
                "completed",
                "disputed",
                "rejected",
                "cancelled"
            ],
            default: "pending"
        },
        reason: { type: String, default: "" },
        // CANDADO 1 DE SEGURIDAD: select: false hace que Mongoose NO devuelva este campo en consultas comunes.
        // Solo se trae cuando el controlador pide explícitamente .select("+completionPin").
        completionPin: { type: String, select: false },
        attendanceVerified: { type: Boolean, default: false },
        confirmationDeadline: { type: Date },
        completedAt: { type: Date },
        completedBy: { type: String, enum: ["pin", "student", "auto_48h", "admin"] },
        disputeReason: { type: String, default: "" },
        disputeOpenedBy: { type: Schema.Types.ObjectId, ref: "User" },
        disputeOpenedAt: { type: Date },
        disputeResolution: { type: String, default: "" },
        awaitingConfirmationEmailSent: { type: Boolean, default: false },
        // Al crearse la solicitud, el alumno ya la conoce (true) y el profesor todavía no (false)
        seenByTutor: { type: Boolean, default: false },
        seenByStudent: { type: Boolean, default: true }
    },
    { timestamps: true }
);

export const Availability = mongoose.model<IAvailability>("Availability", AvailabilitySchema);
export const Booking = mongoose.model<IBooking>("Booking", BookingSchema);