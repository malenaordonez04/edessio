import { Router } from "express";
import {
    getTutorAvailability,
    getMyAvailability,
    updateAvailability,
    createBooking,
    getMyBookings,
    getTutorStats,
    updateBookingStatus,
    payBooking,
    verifyCompletionPin,
    confirmClassCompletion,
    disputeBooking,
    markBookingsAsSeen,
    deletePendingBooking
} from "../controllers/booking.controller";
import { protect } from "../middleware/auth.middleware";

const router = Router();

// Plantilla semanal del profesor logueado (mantenemos "/availability" para no romper AvailabilityTab)
router.get("/availability", protect, getMyAvailability);        // Profesor obtiene su plantilla semanal
router.put("/availability", protect, updateAvailability);       // Profesor guarda/actualiza su plantilla semanal

// Ruta pública: devuelve los turnos reales libres de los próximos 7 días para un profesor
router.get("/availability/:tutorId", getTutorAvailability);

// Rutas fijas protegidas (van arriba de "/:id" para que Express no confunda texto con un ID)
router.post("/", protect, createBooking);                       // Alumno crea solicitud de reserva (pending)
router.get("/my-bookings", protect, getMyBookings);             // Lista reservas y ejecuta sync de 48 hs
router.get("/tutor-stats", protect, getTutorStats);             // Métricas económicas y de actividad del profesor
router.patch("/mark-seen", protect, markBookingsAsSeen);        // Apaga el globito de aviso al abrir Agenda / Mis Reservas

// Acciones del ciclo de vida de una reserva específica
router.patch("/:id/status", protect, updateBookingStatus);                // Aceptar (awaiting_payment), rechazar o cancelar
router.post("/:id/pay", protect, payBooking);                             // Pasarela simulada en custodia (80/20 + PIN)
router.post("/:id/verify-pin", protect, verifyCompletionPin);             // Profesor valida el PIN y libera el pago
router.patch("/:id/confirm-completion", protect, confirmClassCompletion); // Alumno confirma clase sin esperar 48 hs
router.post("/:id/dispute", protect, disputeBooking);                     // Abre disputa y congela el pago para el Admin

// Borrado físico (solo permitido mientras la solicitud sigue en "pending")
router.delete("/:id", protect, deletePendingBooking);

export default router;