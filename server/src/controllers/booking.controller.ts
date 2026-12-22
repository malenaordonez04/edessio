import { Request, Response } from "express";
import {
    Availability,
    Booking,
    OCCUPYING_SLOT_STATUSES
} from "../models/booking.model";
import { Payment } from "../models/payment.model";
import User from "../models/user.model";
import Review from "../models/review.model";
import { sendEmail } from "../services/email.service";
import { emitBookingRefresh } from "../utils/socketManager";

// Días ordenados igual que Date.getDay() en JavaScript (0 = Domingo ... 6 = Sábado)
const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

// Leemos comisión (20%) y ventana de confirmación (48 hs) desde .env
const COMMISSION_RATE =
    process.env.COMMISSION_RATE !== undefined ? Number(process.env.COMMISSION_RATE) : 0.2;
const CONFIRM_WINDOW_HOURS =
    process.env.CONFIRM_WINDOW_HOURS !== undefined ? Number(process.env.CONFIRM_WINDOW_HOURS) : 48;

// Helpers para extraer id y rol que dejó el middleware JWT en req.user
const getUserId = (req: Request): string => {
    const user = (req as any).user;
    return String(user?.id || user?._id || "");
};

const getUserRole = (req: Request): string => {
    return String((req as any).user?.role || "");
};

// Convierte Date local a "YYYY-MM-DD" sin corrimientos de zona horaria UTC
const formatLocalDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

// Pasa "2026-12-20" a "20/12" para usar en correos y textos
const formatShortDate = (dateStr: string): string => {
    const [, m, d] = dateStr.split("-");
    return `${d}/${m}`;
};

// Reconstruye la fecha y hora exacta de inicio de una clase en hora local
const parseClassStartDate = (dateStr: string, timeSlot: string): Date => {
    const [y, m, d] = dateStr.split("-").map(Number);
    const [hh, mm] = timeSlot.split(":").map(Number);
    return new Date(y, m - 1, d, hh, mm, 0, 0);
};

// Calcula cuándo termina la clase (duración estándar de 60 minutos)
const parseClassEndDate = (dateStr: string, timeSlot: string): Date => {
    const start = parseClassStartDate(dateStr, timeSlot);
    return new Date(start.getTime() + 60 * 60 * 1000);
};

// Genera un código aleatorio de 4 dígitos (entre 1000 y 9999)
const generatePin = (): string => {
    return String(Math.floor(1000 + Math.random() * 9000));
};

// Identifica la marca de la tarjeta por los primeros dígitos para mostrar en el comprobante
const detectCardBrand = (digits: string): string => {
    if (digits.startsWith("4")) return "Visa";
    if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
    if (/^3[47]/.test(digits)) return "American Express";
    return "Tarjeta";
};

// Algoritmo estándar de Luhn: rechaza secuencias aleatorias como 1111 1111 1111 1111 o puros ceros
const passesLuhn = (digits: string): boolean => {
    if (!digits || /^0+$/.test(digits)) return false;
    let sum = 0;
    let shouldDouble = false;
    for (let i = digits.length - 1; i >= 0; i--) {
        let n = Number(digits[i]);
        if (shouldDouble) {
            n *= 2;
            if (n > 9) n -= 9;
        }
        sum += n;
        shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
};

// Valida MM/AA y que no esté vencida respecto al mes y año actual
const isValidFutureExpiry = (expiry: string): boolean => {
    const match = expiry.trim().match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
    if (!match) return false;
    const expMonth = Number(match[1]);
    const expYear = 2000 + Number(match[2]);
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    return expYear > currentYear || (expYear === currentYear && expMonth >= currentMonth);
};

// Prepara las reservas antes de mandarlas al frontend:
// 1. Adjunta el pago correspondiente de la colección Payment
// 2. Indica si el alumno ya reseñó a ese profesor (hasReviewed)
// 3. CANDADO 2 DE SEGURIDAD: borra completionPin del JSON si quien consulta NO es el alumno
const serializeBookingsForUser = async (bookings: any[], viewerId: string) => {
    if (bookings.length === 0) return [];

    // Buscamos todos los pagos de esas reservas y las reseñas hechas por este usuario en paralelo
    const bookingIds = bookings.map((b) => b._id);
    const [payments, myReviews] = await Promise.all([
        Payment.find({ booking: { $in: bookingIds } }).lean(),
        Review.find({ student: viewerId }).select("tutor").lean()
    ]);

    // Creamos un Map para cruzar cada bookingId con su Payment en O(1)
    const paymentMap = new Map<string, any>();
    payments.forEach((p: any) => paymentMap.set(String(p.booking), p));

    // Set de IDs de profesores que este alumno ya calificó
    const reviewedTutors = new Set<string>(myReviews.map((r: any) => String(r.tutor)));

    return bookings.map((raw) => {
        // Hacemos una copia plana del documento para modificarla sin alterar la base de datos
        const obj = typeof raw.toObject === "function" ? raw.toObject() : { ...raw };
        const studentId = String(obj.student?._id || obj.student);
        const tutorId = String(obj.tutor?._id || obj.tutor);
        const isStudentViewer = studentId === viewerId;

        // Si quien pide la respuesta es el profesor, eliminamos el PIN de la copia JSON
        if (!isStudentViewer) {
            delete obj.completionPin;
        }

        return {
            ...obj,
            payment: paymentMap.get(String(obj._id)) || null,
            hasReviewed: isStudentViewer ? reviewedTutors.has(tutorId) : false
        };
    });
};

// Helper para devolver una sola reserva recién actualizada con todos los datos poblados y filtrados
const getPopulatedBooking = async (bookingId: string, viewerId: string) => {
    const doc = await Booking.findById(bookingId)
        .select("+completionPin") // Lo traemos en memoria porque serializeBookingsForUser decide si se muestra
        .populate("student", "name email profilePicture")
        .populate("tutor", "name email profilePicture price modality");

    if (!doc) return null;
    const [serialized] = await serializeBookingsForUser([doc], viewerId);
    return serialized;
};

// ──────────────────────────────────────────────────────────────────────────
// SINCRONIZACIÓN AUTOMÁTICA BAJO DEMANDA ("lazy sync")
// En vez de depender de un cron job (que puede fallar en hostings gratuitos que se duermen),
// revisamos vencimientos cada vez que alguien consulta sus reservas o las métricas Admin/Profesor.
// ──────────────────────────────────────────────────────────────────────────
export const syncBookingStatuses = async (): Promise<void> => {
    const now = new Date();

    // PASO 1: Pasar clases "confirmed" cuya hora de fin ya pasó -> "awaiting_confirmation" (abre ventana de 48 hs)
    const confirmedBookings = await Booking.find({ status: "confirmed" })
        .populate("student", "name email")
        .populate("tutor", "name email");

    for (const b of confirmedBookings) {
        const classEnd = parseClassEndDate(b.date, b.timeSlot);
        if (classEnd <= now) {
            const deadline = new Date(classEnd.getTime() + CONFIRM_WINDOW_HOURS * 60 * 60 * 1000);

            // Incluimos status: "confirmed" en el filtro para que dos peticiones simultáneas no dupliquen el correo
            const updated = await Booking.findOneAndUpdate(
                { _id: b._id, status: "confirmed" },
                {
                    status: "awaiting_confirmation",
                    confirmationDeadline: deadline,
                    awaitingConfirmationEmailSent: true,
                    seenByStudent: false,
                    seenByTutor: false
                },
                { new: true }
            );

            if (updated) {
                const student: any = b.student;
                const tutor: any = b.tutor;
                await sendEmail({
                    to: student?.email,
                    subject: `Edessio: Confirmá tu clase de ${b.subject} con ${tutor?.name}`,
                    text: `Hola ${student?.name},\n\nTu clase de ${b.subject} (${b.dayName} ${formatShortDate(b.date)} ${b.timeSlot} hs) ya finalizó.\nSi se realizó con normalidad, confirmala desde la sección Mis Reservas (o pasale tu PIN al profesor). Si hubo algún inconveniente, reportalo dentro de las próximas ${CONFIRM_WINDOW_HOURS} hs; vencido ese plazo, el pago se libera automáticamente.`
                });
                if (student?._id && tutor?._id) {
                    emitBookingRefresh(String(student._id), String(tutor._id), String(b._id));
                }
            }
        }
    }

    // PASO 2: Pasar clases "awaiting_confirmation" vencidas sin disputa -> "completed" + libera el pago
    const expiredBookings = await Booking.find({
        status: "awaiting_confirmation",
        confirmationDeadline: { $lte: now }
    })
        .populate("student", "name email")
        .populate("tutor", "name email");

    for (const b of expiredBookings) {
        // Solo actualiza si sigue en "awaiting_confirmation" (si alguien abrió disputa justo antes, no la toca)
        const updated = await Booking.findOneAndUpdate(
            { _id: b._id, status: "awaiting_confirmation" },
            {
                status: "completed",
                completedAt: now,
                completedBy: "auto_48h",
                seenByStudent: false,
                seenByTutor: false
            },
            { new: true }
        );

        if (updated) {
            // Liberamos el dinero retenido en custodia
            await Payment.findOneAndUpdate(
                { booking: b._id, payoutStatus: "held" },
                { payoutStatus: "released", releasedAt: now }
            );

            const student: any = b.student;
            const tutor: any = b.tutor;
            await Promise.all([
                sendEmail({
                    to: student?.email,
                    subject: `Edessio: Clase de ${b.subject} finalizada`,
                    text: `Hola ${student?.name},\n\nPasadas las ${CONFIRM_WINDOW_HOURS} hs sin reclamos, tu clase de ${b.subject} con ${tutor?.name} quedó registrada como completada. Ya podés dejar tu reseña desde la sección Mis Reservas o el perfil del profesor.`
                }),
                sendEmail({
                    to: tutor?.email,
                    subject: `Edessio: Pago liberado por tu clase de ${b.subject}`,
                    text: `Hola ${tutor?.name},\n\nTu clase de ${b.subject} con ${student?.name} quedó completada automáticamente tras cumplirse el plazo de confirmación. Tu parte del pago (80%) fue marcada como liberada.`
                })
            ]);
            if (student?._id && tutor?._id) {
                emitBookingRefresh(String(student._id), String(tutor._id), String(b._id));
            }
        }
    }
};

// GET /api/bookings/availability/:tutorId (Público)
// Cruza la plantilla semanal del profe con las reservas que ocupan turno para devolver fechas libres de los próximos 14 días
export const getTutorAvailability = async (req: Request, res: Response) => {
    try {
        const { tutorId } = req.params;

        const availability = await Availability.findOne({ tutor: tutorId });
        if (!availability || availability.schedule.length === 0) {
            return res.json([]);
        }

        const now = new Date();
        const todayStr = formatLocalDate(now);
        const currentMinutes = now.getHours() * 60 + now.getMinutes();

        // Traemos solo las reservas que efectivamente bloquean un horario (OCCUPYING_SLOT_STATUSES)
        const activeBookings = await Booking.find({
            tutor: tutorId,
            date: { $gte: todayStr },
            status: { $in: OCCUPYING_SLOT_STATUSES }
        });

        // Armamos un Set con formato "YYYY-MM-DD|HH:MM" para buscar turnos ocupados en un instante
        const occupiedSlots = new Set(activeBookings.map((b) => `${b.date}|${b.timeSlot}`));
        const upcomingAvailability: { date: string; dayName: string; slots: string[] }[] = [];

        // Recorremos desde hoy (i = 0) hasta dentro de 13 días (total 14 días)
        for (let i = 0; i < 7; i++) {
            const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
            const dateStr = formatLocalDate(targetDate);
            const dayName = DAY_NAMES[targetDate.getDay()];

            const dayTemplate = availability.schedule.find((d) => d.day === dayName);
            if (!dayTemplate || dayTemplate.slots.length === 0) continue;

            const freeSlots = dayTemplate.slots.filter((slot) => {
                // Ocultamos turnos ya ocupados por otra reserva activa o completada
                if (occupiedSlots.has(`${dateStr}|${slot}`)) return false;

                // Si el día evaluado es HOY, ocultamos horarios cuya hora ya pasó
                if (i === 0) {
                    const [hours, minutes] = slot.split(":").map(Number);
                    if (hours * 60 + minutes <= currentMinutes) return false;
                }
                return true;
            });

            if (freeSlots.length > 0) {
                upcomingAvailability.push({ date: dateStr, dayName, slots: freeSlots });
            }
        }

        res.json(upcomingAvailability);
    } catch (error) {
        res.status(500).json({ message: "Error al obtener la disponibilidad", error });
    }
};

// GET /api/bookings/availability (Privado: plantilla semanal del profesor logueado)
export const getMyAvailability = async (req: Request, res: Response) => {
    try {
        const tutorId = getUserId(req);
        const availability = await Availability.findOne({ tutor: tutorId });
        res.json(availability ? availability.schedule : []);
    } catch (error) {
        res.status(500).json({ message: "Error al obtener tu plantilla de disponibilidad", error });
    }
};

// PUT /api/bookings/availability (Privado: crea o pisa la plantilla semanal del profesor)
export const updateAvailability = async (req: Request, res: Response) => {
    try {
        const tutorId = getUserId(req);
        const { schedule } = req.body;

        // upsert: true crea el documento si es la primera vez que el profesor configura horarios
        const updated = await Availability.findOneAndUpdate(
            { tutor: tutorId },
            { tutor: tutorId, schedule },
            { new: true, upsert: true }
        );

        res.json(updated.schedule);
    } catch (error) {
        res.status(500).json({ message: "Error al actualizar disponibilidad", error });
    }
};

// POST /api/bookings (Solo estudiantes)
// Crea una solicitud en estado "pending" y guarda una foto del precio del profesor (priceSnapshot)
export const createBooking = async (req: Request, res: Response) => {
    try {
        const studentId = getUserId(req);
        const role = getUserRole(req);
        const { tutorId, subject, date, dayName, timeSlot } = req.body;

        // 1. Validamos por rol en el servidor (aunque el frontend oculte el botón, acá bloqueamos igual)
        if (role !== "student") {
            return res.status(403).json({
                message: "Solo las cuentas de estudiante pueden solicitar clases."
            });
        }

        if (!tutorId || !subject || !date || !timeSlot) {
            return res.status(400).json({ message: "Faltan datos obligatorios para agendar la clase." });
        }

        // 2. Evitamos auto-reservas
        if (studentId === String(tutorId)) {
            return res.status(400).json({ message: "No podés reservar una clase con vos mismo." });
        }

        // 3. Traemos alumno y profesor en paralelo para validar existencia y leer precio/emails
        const [studentUser, tutorUser] = await Promise.all([
            User.findById(studentId).select("name email"),
            User.findById(tutorId).select("name email role price")
        ]);

        if (!tutorUser || tutorUser.role !== "tutor") {
            return res.status(404).json({ message: "El profesor seleccionado no existe." });
        }

        // 4. Doble chequeo por si dos alumnos pidieron exactamente el mismo turno al mismo tiempo
        const existing = await Booking.findOne({
            tutor: tutorId,
            date,
            timeSlot,
            status: { $in: OCCUPYING_SLOT_STATUSES }
        });

        if (existing) {
            return res.status(400).json({ message: "Este horario acaba de ser reservado por otro estudiante." });
        }

        // 5. Calculamos el nombre del día del lado servidor para asegurar consistencia
        const startDate = parseClassStartDate(date, timeSlot);
        const computedDayName = dayName || DAY_NAMES[startDate.getDay()];

        // 6. Creamos la reserva congelando el precio actual del profesor en priceSnapshot
        const newBooking = await Booking.create({
            student: studentId,
            tutor: tutorId,
            subject,
            date,
            dayName: computedDayName,
            timeSlot,
            priceSnapshot: tutorUser.price || 0,
            status: "pending",
            seenByTutor: false,
            seenByStudent: true
        });

        // 7. Avisamos por correo al profesor que tiene una nueva solicitud
        if (tutorUser.email) {
            await sendEmail({
                to: String(tutorUser.email),
                subject: `Edessio: Nueva solicitud de clase (${subject})`,
                text: `Hola ${String(tutorUser.name || "")},\n\n${String(studentUser?.name || "Un alumno")} solicitó una clase de ${subject} para el ${computedDayName} ${formatShortDate(date)} a las ${timeSlot} hs.\nIngresá a tu Agenda en Edessio para aceptarla o rechazarla.`
            });
        }

        // 8. Avisamos en vivo al profesor y al alumno para refrescar Agenda/Mis Reservas y globitos
        emitBookingRefresh(studentId, String(tutorId), String(newBooking._id));

        res.status(201).json(newBooking);
    } catch (error) {
        res.status(500).json({ message: "Error al crear la reserva", error });
    }
};

// GET /api/bookings/my-bookings
// Primero sincroniza estados vencidos (48 hs) y luego devuelve las reservas del usuario logueado
export const getMyBookings = async (req: Request, res: Response) => {
    try {
        await syncBookingStatuses();

        const userId = getUserId(req);
        const bookings = await Booking.find({
            $or: [{ student: userId }, { tutor: userId }]
        })
            .select("+completionPin") // Lo cargamos aquí; serializeBookingsForUser se lo borra al profesor
            .populate("student", "name email profilePicture")
            .populate("tutor", "name email profilePicture price modality")
            .sort({ createdAt: -1 });

        const serialized = await serializeBookingsForUser(bookings, userId);
        res.json(serialized);
    } catch (error) {
        res.status(500).json({ message: "Error al obtener las reservas", error });
    }
};

// GET /api/bookings/tutor-stats (Solo profesores)
// Devuelve ingresos liberados del mes, saldo en custodia, clases completadas y próximos turnos
export const getTutorStats = async (req: Request, res: Response) => {
    try {
        await syncBookingStatuses();
        const tutorId = getUserId(req);
        const role = getUserRole(req);

        if (role !== "tutor") {
            return res.status(403).json({ message: "Solo disponible para cuentas de profesor." });
        }

        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        const [payments, bookings] = await Promise.all([
            Payment.find({ tutor: tutorId }).lean(),
            Booking.find({ tutor: tutorId }).select("student status completedAt").lean()
        ]);

        let releasedThisMonth = 0;
        let totalReleased = 0;
        let heldAmount = 0;
        let frozenAmount = 0;

        for (const p of payments as any[]) {
            const net = Number(p.tutorAmount || 0);
            if (p.payoutStatus === "released") {
                totalReleased += net;
                if (p.releasedAt && new Date(p.releasedAt) >= startOfMonth) {
                    releasedThisMonth += net;
                }
            } else if (p.payoutStatus === "held") {
                heldAmount += net;
            } else if (p.payoutStatus === "frozen") {
                frozenAmount += net;
            }
        }

        const completedThisMonth = (bookings as any[]).filter(
            (b) => b.status === "completed" && b.completedAt && new Date(b.completedAt) >= startOfMonth
        ).length;
        const upcomingConfirmed = (bookings as any[]).filter((b) => b.status === "confirmed").length;
        const pendingRequests = (bookings as any[]).filter((b) => b.status === "pending").length;
        const uniqueStudents = new Set(
            (bookings as any[])
                .filter((b) => b.status === "completed")
                .map((b) => String(b.student))
        ).size;

        res.json({
            releasedThisMonth,
            totalReleased,
            heldAmount,
            frozenAmount,
            completedThisMonth,
            upcomingConfirmed,
            pendingRequests,
            uniqueStudents
        });
    } catch (error) {
        res.status(500).json({ message: "Error al obtener estadísticas del profesor.", error });
    }
};

// PATCH /api/bookings/:id/status
// Permite: aceptar (pending -> awaiting_payment), rechazar (pending -> rejected) o cancelar (-> cancelled)
// NOTA: NO deja pasar directo a "confirmed"; eso ocurre únicamente tras pagar en payBooking.
export const updateBookingStatus = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { status, reason } = req.body;
        const userId = getUserId(req);

        if (!["awaiting_payment", "rejected", "cancelled"].includes(status)) {
            return res.status(400).json({
                message: "Transición de estado no válida. Para confirmar una clase, el alumno debe completar el pago."
            });
        }

        const booking = await Booking.findById(id)
            .populate("student", "name email")
            .populate("tutor", "name email");

        if (!booking) {
            return res.status(404).json({ message: "Reserva no encontrada." });
        }

        const student: any = booking.student;
        const tutor: any = booking.tutor;
        const isTutor = String(tutor._id) === userId;
        const isStudent = String(student._id) === userId;

        // 1. Solo participan el alumno o el profesor dueño de esa reserva
        if (!isTutor && !isStudent) {
            return res.status(403).json({ message: "No tenés permiso para modificar esta reserva." });
        }

        // 2. Solo el profesor puede aceptar o rechazar solicitudes pendientes
        if (status === "awaiting_payment" || status === "rejected") {
            if (!isTutor) {
                return res.status(403).json({ message: "Solo el profesor puede aceptar o rechazar solicitudes." });
            }
            if (booking.status !== "pending") {
                return res.status(400).json({ message: "Solo podés aceptar o rechazar solicitudes pendientes." });
            }
        }

        // 3. No se puede cancelar una clase ya completada, disputada, rechazada o previamente cancelada
        if (status === "cancelled") {
            if (!["pending", "awaiting_payment", "confirmed", "awaiting_confirmation"].includes(booking.status)) {
                return res.status(400).json({ message: "Esta reserva no puede cancelarse en su estado actual." });
            }
        }

        // 4. Actualizamos estado, motivo opcional y banderas de globito para avisar a la otra persona
        booking.status = status;
        if (reason !== undefined) {
            booking.reason = reason;
        }

        if (isTutor) {
            booking.seenByStudent = false;
            booking.seenByTutor = true;
        } else {
            booking.seenByTutor = false;
            booking.seenByStudent = true;
        }

        await booking.save();

        // 5. Si la clase ya estaba paga y retenida/congelada, al cancelar marcamos reembolso del 100%
        if (status === "cancelled") {
            await Payment.findOneAndUpdate(
                { booking: booking._id, payoutStatus: { $in: ["held", "frozen"] } },
                { payoutStatus: "refunded", refundedAt: new Date() }
            );
        }

        // 6. Disparamos el mail correspondiente a cada cambio
        if (status === "awaiting_payment") {
            await sendEmail({
                to: student.email,
                subject: `Edessio: ${tutor.name} aceptó tu clase — Completá el pago`,
                text: `Hola ${student.name},\n\n¡Buenas noticias! ${tutor.name} aceptó tu clase de ${booking.subject} para el ${booking.dayName} ${formatShortDate(booking.date)} a las ${booking.timeSlot} hs.\n\nPara confirmar el turno y habilitar el chat directo, aboná el valor de la clase en custodia desde la sección Mis Reservas en Edessio.`
            });
        } else if (status === "rejected") {
            await sendEmail({
                to: student.email,
                subject: `Edessio: Tu solicitud de clase con ${tutor.name} no fue aceptada`,
                text: `Hola ${student.name},\n\n${tutor.name} no pudo aceptar tu solicitud de ${booking.subject} (${booking.dayName} ${formatShortDate(booking.date)} ${booking.timeSlot} hs).${reason ? `\nMotivo: "${reason}"` : ""}\n\nPodés elegir otro horario o buscar otro profesor disponible.`
            });
        } else if (status === "cancelled") {
            const recipient = isTutor ? student : tutor;
            const actorName = isTutor ? tutor.name : student.name;
            await sendEmail({
                to: recipient.email,
                subject: `Edessio: Clase de ${booking.subject} cancelada`,
                text: `Hola ${recipient.name},\n\n${actorName} canceló la clase de ${booking.subject} programada para el ${booking.dayName} ${formatShortDate(booking.date)} a las ${booking.timeSlot} hs.${reason ? `\nMotivo: "${reason}"` : ""}\nSi ya había un pago en custodia, fue marcado para reembolso del 100%.`
            });
        }

        // 7. Sincronizamos en vivo la pantalla de la otra persona
        emitBookingRefresh(String(student._id), String(tutor._id), id);

        const populatedBooking = await getPopulatedBooking(id, userId);
        res.json(populatedBooking);
    } catch (error) {
        res.status(500).json({ message: "Error al actualizar la reserva", error });
    }
};

// POST /api/bookings/:id/pay
// Pasarela de pago simulada: valida tarjeta con Luhn/vencimiento/CVV, cobra el 100% en custodia,
// calcula 20% Edessio / 80% profe, genera el PIN de 4 dígitos y pasa la clase a "confirmed".
export const payBooking = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { cardNumber, cardHolder, expiry, cvv } = req.body;
        const userId = getUserId(req);

        const booking = await Booking.findById(id)
            .populate("student", "name email")
            .populate("tutor", "name email price");

        if (!booking) {
            return res.status(404).json({ message: "Reserva no encontrada." });
        }

        const student: any = booking.student;
        const tutor: any = booking.tutor;

        // 1. Solo el estudiante titular puede pagar su reserva y solo si está en "awaiting_payment"
        if (String(student._id) !== userId) {
            return res.status(403).json({ message: "Solo el estudiante titular puede abonar esta reserva." });
        }

        if (booking.status !== "awaiting_payment") {
            return res.status(400).json({ message: "Esta reserva no está pendiente de pago." });
        }

        // 2. Validación reforzada de tarjeta (sin guardar número completo ni CVV en la BDD)
        const cleanDigits = String(cardNumber || "").replace(/\D/g, "");
        const cleanCvv = String(cvv || "").replace(/\D/g, "");
        const cleanHolder = String(cardHolder || "").trim();
        const brand = detectCardBrand(cleanDigits);

        const isAmex = brand === "American Express";
        const validLength = isAmex
            ? cleanDigits.length === 15
            : cleanDigits.length === 13 || cleanDigits.length === 16 || cleanDigits.length === 19;

        if (!validLength || !passesLuhn(cleanDigits)) {
            return res.status(400).json({
                message: "Número de tarjeta inválido. Revisá los dígitos ingresados."
            });
        }
        if (!/^[a-zA-ZÀ-ÿ\s'-]{4,}$/.test(cleanHolder) || cleanHolder.split(/\s+/).length < 2) {
            return res.status(400).json({
                message: "Ingresá nombre y apellido tal como figuran en la tarjeta."
            });
        }
        if (!isValidFutureExpiry(String(expiry || ""))) {
            return res.status(400).json({
                message: "La fecha de vencimiento es inválida o la tarjeta ya está vencida."
            });
        }
        const expectedCvvLength = isAmex ? 4 : 3;
        if (cleanCvv.length !== expectedCvvLength) {
            return res.status(400).json({
                message: `El código de seguridad (CVV) debe tener ${expectedCvvLength} dígitos.`
            });
        }

        // Tarjeta de prueba para demostrar rechazo bancario en vivo (pasa Luhn)
        if (cleanDigits === "4000000000000002") {
            return res.status(402).json({
                message: "Pago rechazado por el banco emisor (fondos insuficientes). Probá con otra tarjeta."
            });
        }

        // 3. Tomamos el monto desde priceSnapshot en el servidor (nunca confiamos en un precio mandado por el frontend)
        const grossAmount = Number(booking.priceSnapshot || tutor.price || 0);
        if (grossAmount <= 0) {
            return res.status(400).json({ message: "No se pudo determinar el importe de la clase." });
        }

        // Evitamos cobrar dos veces si el usuario hizo doble clic
        const existingPayment = await Payment.findOne({ booking: booking._id });
        if (existingPayment) {
            return res.status(400).json({ message: "Esta clase ya fue abonada." });
        }

        // 4. Desglose económico: 20% comisión Edessio / 80% neto profesor
        const commissionAmount = Math.round(grossAmount * COMMISSION_RATE);
        const tutorAmount = grossAmount - commissionAmount;
        const pin = generatePin();
        const transactionId = `ED-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

        // 5. Creamos el registro financiero con payoutStatus: "held" (retenido hasta confirmar la clase)
        await Payment.create({
            booking: booking._id,
            student: student._id,
            tutor: tutor._id,
            grossAmount,
            commissionRate: COMMISSION_RATE,
            commissionAmount,
            tutorAmount,
            currency: "ARS",
            cardBrand: brand,
            cardLast4: cleanDigits.slice(-4), // Solo últimos 4 dígitos
            transactionId,
            payoutStatus: "held",
            paidAt: new Date()
        });

        // 6. Pasamos la reserva a "confirmed", guardamos el PIN y encendemos globito para el profesor
        booking.status = "confirmed";
        booking.completionPin = pin;
        booking.seenByTutor = false;
        booking.seenByStudent = true;
        await booking.save();

        // 7. Enviamos mails en paralelo: el PIN va ÚNICAMENTE al alumno
        await Promise.all([
            sendEmail({
                to: student.email,
                subject: `Edessio: Pago recibido y clase confirmada (${booking.subject})`,
                text: `Hola ${student.name},\n\nRecibimos tu pago en custodia por $${grossAmount.toLocaleString("es-AR")} (Comprobante ${transactionId}).\nTu clase de ${booking.subject} con ${tutor.name} quedó CONFIRMADA para el ${booking.dayName} ${formatShortDate(booking.date)} a las ${booking.timeSlot} hs.\n\nYa se habilitó el chat interno con el profesor.\nTU PIN DE FINALIZACIÓN ES: ${pin}\nCompartíselo al profesor recién cuando la clase termine.`
            }),
            sendEmail({
                to: tutor.email,
                subject: `Edessio: Clase confirmada y abonada con ${student.name}`,
                text: `Hola ${tutor.name},\n\n${student.name} abonó el 100% de la clase de ${booking.subject} (${booking.dayName} ${formatShortDate(booking.date)} ${booking.timeSlot} hs).\nEl monto permanece retenido en custodia en Edessio (tu neto a recibir es $${tutorAmount.toLocaleString("es-AR")}) y ya tenés habilitado el chat.\nAl finalizar la clase, pedile el PIN de 4 dígitos al alumno para liberar tu pago al instante.`
            })
        ]);

        // 8. Avisamos en vivo al profesor (sin mandarle el PIN por socket)
        emitBookingRefresh(String(student._id), String(tutor._id), id);

        const populatedBooking = await getPopulatedBooking(id, userId);
        res.json(populatedBooking);
    } catch (error) {
        console.error("Error al procesar pago simulado:", error);
        res.status(500).json({ message: "Error al procesar el pago.", error });
    }
};

// POST /api/bookings/:id/verify-pin (Solo profesor)
// Valida el PIN que le dictó el alumno al terminar la clase: pasa a "completed" y libera el 80% al profe
export const verifyCompletionPin = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { pin } = req.body;
        const userId = getUserId(req);

        // Acá sí pedimos .select("+completionPin") para poder compararlo en el servidor
        const booking = await Booking.findById(id)
            .select("+completionPin")
            .populate("student", "name email")
            .populate("tutor", "name email");

        if (!booking) {
            return res.status(404).json({ message: "Reserva no encontrada." });
        }

        const student: any = booking.student;
        const tutor: any = booking.tutor;

        if (String(tutor._id) !== userId) {
            return res.status(403).json({ message: "Solo el profesor puede validar el código PIN de la clase." });
        }

        if (!["confirmed", "awaiting_confirmation"].includes(booking.status)) {
            return res.status(400).json({ message: "Esta reserva no admite validación de PIN en su estado actual." });
        }

        // En producción (PIN_ALWAYS_ENABLED=false), bloqueamos el ingreso hasta 15 min antes del inicio
        if (process.env.PIN_ALWAYS_ENABLED !== "true") {
            const classStart = parseClassStartDate(booking.date, booking.timeSlot);
            const fifteenMinBefore = classStart.getTime() - 15 * 60 * 1000;
            if (Date.now() < fifteenMinBefore) {
                return res.status(400).json({
                    message: "El código PIN se habilita 15 minutos antes del inicio de la clase."
                });
            }
        }

        // Comparamos el código escrito por el profe contra el guardado en MongoDB
        const submittedPin = String(pin || "").trim();
        if (!booking.completionPin || submittedPin !== booking.completionPin) {
            return res.status(400).json({
                message: "Código PIN incorrecto. Pedile al alumno el código de 4 dígitos que aparece en su sección Mis Reservas."
            });
        }

        // Si coincide: cerramos la clase, marcamos asistencia verificada y liberamos el pago
        const now = new Date();
        booking.status = "completed";
        booking.attendanceVerified = true;
        booking.completedAt = now;
        booking.completedBy = "pin";
        booking.seenByStudent = false;
        booking.seenByTutor = true;
        await booking.save();

        await Payment.findOneAndUpdate(
            { booking: booking._id, payoutStatus: "held" },
            { payoutStatus: "released", releasedAt: now }
        );

        await Promise.all([
            sendEmail({
                to: student.email,
                subject: `Edessio: ¡Clase completada! Dejá tu reseña para ${tutor.name}`,
                text: `Hola ${student.name},\n\nSe verificó tu asistencia con el PIN para la clase de ${booking.subject} con ${tutor.name}. Ya podés calificar tu experiencia desde la sección Mis Reservas o desde el perfil del profesor.`
            }),
            sendEmail({
                to: tutor.email,
                subject: `Edessio: PIN verificado — Pago liberado`,
                text: `Hola ${tutor.name},\n\nEl código PIN fue validado correctamente para la clase de ${booking.subject} con ${student.name}. Tu pago (80%) ya quedó liberado.`
            })
        ]);

        emitBookingRefresh(String(student._id), String(tutor._id), id);

        // Al volver a pasar por serializeBookingsForUser, el PIN no vuelve en la respuesta al profe
        const populatedBooking = await getPopulatedBooking(id, userId);
        res.json(populatedBooking);
    } catch (error) {
        res.status(500).json({ message: "Error al verificar el código PIN.", error });
    }
};

// PATCH /api/bookings/:id/confirm-completion (Solo alumno)
// Permite que el alumno confirme manualmente que la clase se dio sin esperar a que venzan las 48 hs
export const confirmClassCompletion = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const userId = getUserId(req);

        const booking = await Booking.findById(id)
            .populate("student", "name email")
            .populate("tutor", "name email");

        if (!booking) {
            return res.status(404).json({ message: "Reserva no encontrada." });
        }

        const student: any = booking.student;
        const tutor: any = booking.tutor;

        if (String(student._id) !== userId) {
            return res.status(403).json({ message: "Solo el alumno puede confirmar la finalización manual." });
        }

        if (!["confirmed", "awaiting_confirmation"].includes(booking.status)) {
            return res.status(400).json({ message: "Esta reserva no se puede confirmar en su estado actual." });
        }

        const now = new Date();
        booking.status = "completed";
        booking.completedAt = now;
        booking.completedBy = "student";
        booking.seenByTutor = false;
        booking.seenByStudent = true;
        await booking.save();

        await Payment.findOneAndUpdate(
            { booking: booking._id, payoutStatus: "held" },
            { payoutStatus: "released", releasedAt: now }
        );

        await sendEmail({
            to: tutor.email,
            subject: `Edessio: ${student.name} confirmó la clase de ${booking.subject}`,
            text: `Hola ${tutor.name},\n\n${student.name} confirmó que la clase de ${booking.subject} se realizó con éxito. Tu pago (80%) quedó liberado.`
        });

        emitBookingRefresh(String(student._id), String(tutor._id), id);

        const populatedBooking = await getPopulatedBooking(id, userId);
        res.json(populatedBooking);
    } catch (error) {
        res.status(500).json({ message: "Error al confirmar la clase.", error });
    }
};

// POST /api/bookings/:id/dispute (Alumno o Profesor)
// Abre un reclamo: frena el reloj automático de 48 hs y congela el pago hasta intervención del Admin
export const disputeBooking = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { reason } = req.body;
        const userId = getUserId(req);

        if (!reason || !String(reason).trim()) {
            return res.status(400).json({ message: "Describí brevemente el motivo del inconveniente." });
        }

        const booking = await Booking.findById(id)
            .populate("student", "name email")
            .populate("tutor", "name email");

        if (!booking) {
            return res.status(404).json({ message: "Reserva no encontrada." });
        }

        const student: any = booking.student;
        const tutor: any = booking.tutor;
        const isTutor = String(tutor._id) === userId;
        const isStudent = String(student._id) === userId;

        if (!isTutor && !isStudent) {
            return res.status(403).json({ message: "No tenés permiso para reportar esta reserva." });
        }

        if (!["confirmed", "awaiting_confirmation"].includes(booking.status)) {
            return res.status(400).json({
                message: "Solo podés abrir un reclamo sobre clases confirmadas o en espera de cierre."
            });
        }

        booking.status = "disputed";
        booking.disputeReason = String(reason).trim();
        booking.disputeOpenedBy = userId as any;
        booking.disputeOpenedAt = new Date();
        // Quitamos confirmationDeadline para que el contador de 48 hs quede anulado mientras dure la disputa
        booking.set("confirmationDeadline", undefined);
        booking.seenByTutor = isTutor;
        booking.seenByStudent = isStudent;
        await booking.save();

        // Congelamos el pago (no se libera ni se devuelve automáticamente)
        await Payment.findOneAndUpdate(
            { booking: booking._id, payoutStatus: "held" },
            { payoutStatus: "frozen" }
        );

        const counterpart = isTutor ? student : tutor;
        await sendEmail({
            to: counterpart.email,
            subject: `Edessio: Se abrió una revisión sobre tu clase de ${booking.subject}`,
            text: `Hola ${counterpart.name},\n\nLa otra parte reportó un problema en la clase de ${booking.subject} (${booking.dayName} ${formatShortDate(booking.date)} ${booking.timeSlot} hs).\nMotivo: "${booking.disputeReason}"\n\nEl pago quedó temporalmente congelado hasta que un administrador de Edessio revise el caso.`
        });

        emitBookingRefresh(String(student._id), String(tutor._id), id);

        const populatedBooking = await getPopulatedBooking(id, userId);
        res.json(populatedBooking);
    } catch (error) {
        res.status(500).json({ message: "Error al registrar el reclamo.", error });
    }
};


// PATCH /api/bookings/mark-seen
// Apaga los globitos de notificación cuando el usuario abre su Agenda / Mis Reservas
export const markBookingsAsSeen = async (req: Request, res: Response) => {
    try {
        const userId = getUserId(req);
        await Promise.all([
            Booking.updateMany({ tutor: userId, seenByTutor: false }, { seenByTutor: true }),
            Booking.updateMany({ student: userId, seenByStudent: false }, { seenByStudent: true })
        ]);
        res.json({ message: "Notificaciones marcadas como leídas" });
    } catch (error) {
        res.status(500).json({ message: "Error al marcar reservas como vistas", error });
    }
};

// DELETE /api/bookings/:id
// Borrado físico permitido SOLO si la solicitud sigue "pending" (cuando aún no hubo pago ni aceptación)
export const deletePendingBooking = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const userId = getUserId(req);

        const booking = await Booking.findById(id);
        if (!booking) {
            return res.status(404).json({ message: "Reserva no encontrada." });
        }

        if (booking.student.toString() !== userId) {
            return res.status(403).json({ message: "No tenés permiso para cancelar esta solicitud." });
        }

        if (booking.status !== "pending") {
            return res.status(400).json({
                message: "La clase ya fue procesada por el profesor; usá la opción de cancelar reserva."
            });
        }

        await Booking.findByIdAndDelete(id);
        emitBookingRefresh(String(booking.student), String(booking.tutor), id);

        res.json({ message: "Solicitud eliminada correctamente", deletedId: id });
    } catch (error) {
        res.status(500).json({ message: "Error al eliminar la solicitud pendiente", error });
    }
};