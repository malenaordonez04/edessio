import mongoose, { Schema, Document } from "mongoose";

// Estados posibles del dinero retenido por Edessio (custodia / escrow):
// - held: el alumno pagó el 100%, la plata está retenida esperando el cierre de la clase
// - released: la clase se completó y la parte del profe (80%) quedó liberada
// - frozen: alguien abrió una disputa y el dinero quedó congelado hasta revisión del Admin
// - refunded: la clase se canceló y el pago quedó marcado para reembolso del 100%
export type PayoutStatus = "held" | "released" | "frozen" | "refunded";

// Interfaz para el los campos que tiene que recibir el documento Payment. Ayuda a programar.
export interface IPayment extends Document {
    booking: mongoose.Types.ObjectId;
    student: mongoose.Types.ObjectId;
    tutor: mongoose.Types.ObjectId;
    grossAmount: number;       // Total cobrado al alumno (100%)
    commissionRate: number;    // Tasa aplicada al momento del pago (ej: 0.20)
    commissionAmount: number;  // Ganancia de Edessio (ej: 20% del total)
    tutorAmount: number;       // Neto para el profesor (ej: 80% del total)
    currency: string;
    cardBrand: string;         // Solo guardamos la marca (Visa, Mastercard...)
    cardLast4: string;         // Solo guardamos los últimos 4 dígitos (por seguridad, nunca tarjeta entera ni CVV)
    transactionId: string;     // Código único de comprobante generado por el servidor
    payoutStatus: PayoutStatus;
    paidAt: Date;
    releasedAt?: Date;
    refundedAt?: Date;
}

//Estructura que le mandamos a la BDD
const PaymentSchema = new Schema<IPayment>(
    {
        // unique: true impide registrar dos pagos distintos para la misma reserva
        booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true, unique: true },
        student: { type: Schema.Types.ObjectId, ref: "User", required: true },
        tutor: { type: Schema.Types.ObjectId, ref: "User", required: true },
        grossAmount: { type: Number, required: true, min: 0 },
        commissionRate: { type: Number, required: true, default: 0.2 },
        commissionAmount: { type: Number, required: true, min: 0 },
        tutorAmount: { type: Number, required: true, min: 0 },
        currency: { type: String, default: "ARS" },
        cardBrand: { type: String, default: "Tarjeta" },
        cardLast4: { type: String, required: true },
        // unique: true evita comprobantes duplicados
        transactionId: { type: String, required: true, unique: true },
        payoutStatus: {
            type: String,
            enum: ["held", "released", "frozen", "refunded"],
            default: "held"
        },
        paidAt: { type: Date, default: Date.now },
        releasedAt: { type: Date },
        refundedAt: { type: Date }
    },
    // timestamps: true agrega automáticamente createdAt y updatedAt
    { timestamps: true }
);

export const Payment = mongoose.model<IPayment>("Payment", PaymentSchema);