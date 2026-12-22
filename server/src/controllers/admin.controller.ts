import { Response } from "express";
import { Types } from "mongoose";
import User from "../models/user.model";
import { Booking } from "../models/booking.model";
import { Payment } from "../models/payment.model";
import { AuthRequest } from "../middleware/auth.middleware";
import { syncBookingStatuses } from "./booking.controller";
import { sendEmail } from "../services/email.service";
import { emitBookingRefresh } from "../utils/socketManager";

const formatShortDate = (dateStr?: string): string => {
    if (!dateStr || !dateStr.includes("-")) return "";
    const [, m, d] = dateStr.split("-");
    return `${d}/${m}`;
};

// Evita errores de sintaxis en MongoDB si la búsqueda incluye caracteres especiales como "+", "(" o "."
const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/admin/metrics
// Sincroniza vencimientos de 48 hs y calcula métricas generales de usuarios, clases y finanzas
export const getAdminMetrics = async (_req: AuthRequest, res: Response): Promise<void> => {
    try {
        await syncBookingStatuses();

        const [users, bookings, payments] = await Promise.all([
            User.find().select("role verificationStatus").lean(),
            Booking.find().select("status").lean(),
            Payment.find().lean()
        ]);

        const userStats = {
            total: users.length,
            students: 0,
            tutors: 0,
            admins: 0,
            tutorsPending: 0,
            tutorsApproved: 0,
            tutorsRejected: 0
        };

        for (const u of users as any[]) {
            if (u.role === "student") userStats.students += 1;
            else if (u.role === "admin") userStats.admins += 1;
            else if (u.role === "tutor") {
                userStats.tutors += 1;
                if (u.verificationStatus === "approved") userStats.tutorsApproved += 1;
                else if (u.verificationStatus === "rejected") userStats.tutorsRejected += 1;
                else userStats.tutorsPending += 1; // Incluye registros sin valor definido
            }
        }

        const bookingStats = {
            total: bookings.length,
            pending: 0,
            awaiting_payment: 0,
            confirmed: 0,
            awaiting_confirmation: 0,
            completed: 0,
            disputed: 0,
            rejected: 0,
            cancelled: 0
        };

        for (const b of bookings as any[]) {
            const st = b.status as keyof typeof bookingStats;
            if (st in bookingStats) {
                bookingStats[st] += 1;
            }
        }

        const paymentStats = {
            count: payments.length,
            totalCollected: 0,
            heldGross: 0,
            heldCommission: 0,
            heldTutor: 0,
            releasedGross: 0,
            releasedCommission: 0,
            releasedTutor: 0,
            frozenGross: 0,
            frozenCommission: 0,
            frozenTutor: 0,
            refundedGross: 0
        };

        for (const p of payments as any[]) {
            const gross = Number(p.grossAmount || 0);
            const commission = Number(p.commissionAmount || 0);
            const tutorAmt = Number(p.tutorAmount || 0);

            paymentStats.totalCollected += gross;

            if (p.payoutStatus === "held") {
                paymentStats.heldGross += gross;
                paymentStats.heldCommission += commission;
                paymentStats.heldTutor += tutorAmt;
            } else if (p.payoutStatus === "released") {
                paymentStats.releasedGross += gross;
                paymentStats.releasedCommission += commission;
                paymentStats.releasedTutor += tutorAmt;
            } else if (p.payoutStatus === "frozen") {
                paymentStats.frozenGross += gross;
                paymentStats.frozenCommission += commission;
                paymentStats.frozenTutor += tutorAmt;
            } else if (p.payoutStatus === "refunded") {
                paymentStats.refundedGross += gross;
            }
        }

        res.json({
            users: userStats,
            bookings: bookingStats,
            payments: paymentStats
        });
    } catch (error) {
        console.error("Error al obtener métricas de administración:", error);
        res.status(500).json({ message: "Error al obtener métricas de administración." });
    }
};

// GET /api/admin/users?role=student|tutor|admin&search=texto
// Devuelve todos los usuarios (sin password) enriquecidos con sus métricas de clases y pagos
export const getAdminUsers = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        await syncBookingStatuses();

        const roleFilter = String(req.query.role || "").trim();
        const searchQuery = String(req.query.search || "").trim();

        const userFilter: Record<string, any> = {};
        if (["student", "tutor", "admin"].includes(roleFilter)) {
            userFilter.role = roleFilter;
        }
        if (searchQuery) {
            const safeRegex = new RegExp(escapeRegex(searchQuery), "i");
            userFilter.$or = [{ name: safeRegex }, { email: safeRegex }];
        }

        const [users, bookings, payments] = await Promise.all([
            User.find(userFilter)
                .select("-password")
                .populate("subjects", "name")
                .populate("preferences.subjects", "name")
                .sort({ createdAt: -1 })
                .lean(),
            Booking.find().select("student tutor status date createdAt").lean(),
            Payment.find()
                .select("student tutor grossAmount commissionAmount tutorAmount payoutStatus")
                .lean()
        ]);

        const createEmptyStats = () => ({
            totalBookings: 0,
            completedBookings: 0,
            activeBookings: 0,
            disputedBookings: 0,
            cancelledOrRejectedBookings: 0,
            totalSpent: 0,
            totalRefunded: 0,
            totalEarnedReleased: 0,
            totalEarnedHeld: 0,
            lastActivityAt: ""
        });

        const statsMap = new Map<string, ReturnType<typeof createEmptyStats>>();
        const getOrCreate = (id: string) => {
            let entry = statsMap.get(id);
            if (!entry) {
                entry = createEmptyStats();
                statsMap.set(id, entry);
            }
            return entry;
        };

        const ACTIVE_STATUSES = ["pending", "awaiting_payment", "confirmed", "awaiting_confirmation"];

        const registerBookingForUser = (userId: string, b: any) => {
            const entry = getOrCreate(userId);
            entry.totalBookings += 1;
            if (b.status === "completed") entry.completedBookings += 1;
            else if (ACTIVE_STATUSES.includes(b.status)) entry.activeBookings += 1;
            else if (b.status === "disputed") entry.disputedBookings += 1;
            else if (b.status === "cancelled" || b.status === "rejected") {
                entry.cancelledOrRejectedBookings += 1;
            }

            const activityIso = b.createdAt ? new Date(b.createdAt).toISOString() : "";
            if (activityIso && activityIso > entry.lastActivityAt) {
                entry.lastActivityAt = activityIso;
            }
        };

        for (const b of bookings as any[]) {
            const studentId = b.student ? String(b.student) : "";
            const tutorId = b.tutor ? String(b.tutor) : "";
            if (studentId) registerBookingForUser(studentId, b);
            if (tutorId && tutorId !== studentId) registerBookingForUser(tutorId, b);
        }

        for (const p of payments as any[]) {
            const gross = Number(p.grossAmount || 0);
            const tutorNet = Number(p.tutorAmount || 0);
            const studentId = p.student ? String(p.student) : "";
            const tutorId = p.tutor ? String(p.tutor) : "";

            if (studentId) {
                const sStats = getOrCreate(studentId);
                if (p.payoutStatus === "refunded") {
                    sStats.totalRefunded += gross;
                } else {
                    sStats.totalSpent += gross;
                }
            }

            if (tutorId) {
                const tStats = getOrCreate(tutorId);
                if (p.payoutStatus === "released") {
                    tStats.totalEarnedReleased += tutorNet;
                } else if (p.payoutStatus === "held" || p.payoutStatus === "frozen") {
                    tStats.totalEarnedHeld += tutorNet;
                }
            }
        }

        const enrichedUsers = (users as any[]).map((u) => ({
            ...u,
            stats: statsMap.get(String(u._id)) || createEmptyStats()
        }));

        res.json(enrichedUsers);
    } catch (error) {
        console.error("Error al listar usuarios:", error);
        res.status(500).json({ message: "Error al obtener el listado de usuarios." });
    }
};

// GET /api/admin/users/:userId
// Devuelve el perfil detallado de un usuario y su registro completo de clases con pagos (sin exponer completionPin)
export const getAdminUserDetail = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { userId } = req.params;
        if (!Types.ObjectId.isValid(userId)) {
            res.status(400).json({ message: "ID de usuario inválido." });
            return;
        }

        await syncBookingStatuses();

        const user = await User.findById(userId)
            .select("-password")
            .populate("subjects", "name")
            .populate("preferences.subjects", "name")
            .lean();

        if (!user) {
            res.status(404).json({ message: "Usuario no encontrado." });
            return;
        }

        const bookings = await Booking.find({
            $or: [{ student: userId }, { tutor: userId }]
        })
            .populate("student", "name email profilePicture")
            .populate("tutor", "name email profilePicture price")
            .populate("disputeOpenedBy", "name email role")
            .sort({ createdAt: -1 })
            .lean();

        const bookingIds = bookings.map((b: any) => b._id);
        const payments =
            bookingIds.length > 0
                ? await Payment.find({ booking: { $in: bookingIds } }).lean()
                : [];

        const paymentMap = new Map<string, any>();
        payments.forEach((p: any) => paymentMap.set(String(p.booking), p));

        const ACTIVE_STATUSES = ["pending", "awaiting_payment", "confirmed", "awaiting_confirmation"];
        const summary = {
            totalBookings: bookings.length,
            completed: 0,
            active: 0,
            disputed: 0,
            cancelled: 0,
            rejected: 0,
            totalSpent: 0,
            totalRefunded: 0,
            earnedReleased: 0,
            earnedHeldOrFrozen: 0,
            commissionGenerated: 0
        };

        const enrichedBookings = (bookings as any[]).map((b) => {
            if (b.status === "completed") summary.completed += 1;
            else if (ACTIVE_STATUSES.includes(b.status)) summary.active += 1;
            else if (b.status === "disputed") summary.disputed += 1;
            else if (b.status === "cancelled") summary.cancelled += 1;
            else if (b.status === "rejected") summary.rejected += 1;

            const payment = paymentMap.get(String(b._id)) || null;
            if (payment) {
                const isStudentInBooking = String(b.student?._id || b.student) === String(userId);
                const gross = Number(payment.grossAmount || 0);
                const tutorNet = Number(payment.tutorAmount || 0);
                const commission = Number(payment.commissionAmount || 0);

                if (isStudentInBooking) {
                    if (payment.payoutStatus === "refunded") summary.totalRefunded += gross;
                    else summary.totalSpent += gross;
                } else {
                    if (payment.payoutStatus === "released") {
                        summary.earnedReleased += tutorNet;
                        summary.commissionGenerated += commission;
                    } else if (payment.payoutStatus === "held" || payment.payoutStatus === "frozen") {
                        summary.earnedHeldOrFrozen += tutorNet;
                    }
                }
            }

            return { ...b, payment };
        });

        res.json({
            user,
            summary,
            bookings: enrichedBookings
        });
    } catch (error) {
        console.error("Error al obtener detalle de usuario:", error);
        res.status(500).json({ message: "Error al obtener el detalle del usuario." });
    }
};

// GET /api/admin/payments?status=held|released|frozen|refunded
export const getAdminPayments = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        await syncBookingStatuses();

        const statusFilter = String(req.query.status || "").trim();
        const allowedStatuses = ["held", "released", "frozen", "refunded"];
        const query = allowedStatuses.includes(statusFilter)
            ? { payoutStatus: statusFilter }
            : {};

        const payments = await Payment.find(query)
            .populate("booking", "subject date dayName timeSlot status completedBy")
            .populate("student", "name email")
            .populate("tutor", "name email")
            .sort({ createdAt: -1 })
            .lean();

        res.json(payments);
    } catch (error) {
        console.error("Error al listar pagos:", error);
        res.status(500).json({ message: "Error al obtener el listado de pagos." });
    }
};

// GET /api/admin/disputes?scope=open|all
export const getAdminDisputes = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const scope = String(req.query.scope || "open");
        const query =
            scope === "all"
                ? { $or: [{ status: "disputed" }, { disputeResolution: { $nin: ["", null] } }] }
                : { status: "disputed" };

        const bookings = await Booking.find(query)
            .populate("student", "name email profilePicture")
            .populate("tutor", "name email profilePicture")
            .populate("disputeOpenedBy", "name email role")
            .sort({ disputeOpenedAt: -1, updatedAt: -1 })
            .lean();

        if (bookings.length === 0) {
            res.json([]);
            return;
        }

        const bookingIds = bookings.map((b: any) => b._id);
        const payments = await Payment.find({ booking: { $in: bookingIds } }).lean();
        const paymentMap = new Map<string, any>();
        payments.forEach((p: any) => paymentMap.set(String(p.booking), p));

        const enriched = bookings.map((b: any) => ({
            ...b,
            payment: paymentMap.get(String(b._id)) || null
        }));

        res.json(enriched);
    } catch (error) {
        console.error("Error al listar disputas:", error);
        res.status(500).json({ message: "Error al obtener disputas." });
    }
};

// PATCH /api/admin/disputes/:bookingId/resolve
// Body: { decision: "release_to_tutor" | "refund_to_student", resolution: string }
export const resolveDispute = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { bookingId } = req.params;
        const { decision, resolution } = req.body;

        if (!Types.ObjectId.isValid(bookingId)) {
            res.status(400).json({ message: "ID de reserva inválido." });
            return;
        }

        if (decision !== "release_to_tutor" && decision !== "refund_to_student") {
            res.status(400).json({ message: "Decisión inválida. Elegí liberar al profesor o reembolsar al alumno." });
            return;
        }

        const cleanResolution = String(resolution || "").trim();
        if (!cleanResolution) {
            res.status(400).json({ message: "Escribí una breve justificación para la resolución." });
            return;
        }

        const booking = await Booking.findById(bookingId)
            .populate("student", "name email")
            .populate("tutor", "name email");

        if (!booking) {
            res.status(404).json({ message: "Reserva no encontrada." });
            return;
        }

        if (booking.status !== "disputed") {
            res.status(400).json({ message: "Esta reserva no se encuentra en estado de disputa." });
            return;
        }

        const now = new Date();
        const student: any = booking.student;
        const tutor: any = booking.tutor;

        if (decision === "release_to_tutor") {
            booking.status = "completed";
            booking.completedAt = now;
            booking.completedBy = "admin";
            booking.disputeResolution = cleanResolution;
            booking.seenByStudent = false;
            booking.seenByTutor = false;
            await booking.save();

            await Payment.findOneAndUpdate(
                { booking: booking._id, payoutStatus: { $in: ["frozen", "held"] } },
                { payoutStatus: "released", releasedAt: now }
            );

            await Promise.all([
                student?.email
                    ? sendEmail({
                          to: student.email,
                          subject: `Edessio: Resolución de tu reclamo (${booking.subject})`,
                          text: `Hola ${student.name},\n\nUn administrador revisó la disputa por tu clase de ${booking.subject} (${booking.dayName} ${formatShortDate(booking.date)} ${booking.timeSlot} hs) y resolvió liberar el pago al profesor.\nDetalle: "${cleanResolution}"`
                      })
                    : Promise.resolve(),
                tutor?.email
                    ? sendEmail({
                          to: tutor.email,
                          subject: `Edessio: Disputa resuelta a tu favor (${booking.subject})`,
                          text: `Hola ${tutor.name},\n\nUn administrador revisó la disputa por la clase de ${booking.subject} con ${student?.name} y liberó tu pago correspondiente (80%).\nDetalle: "${cleanResolution}"`
                      })
                    : Promise.resolve()
            ]);
        } else {
            booking.status = "cancelled";
            booking.disputeResolution = cleanResolution;
            booking.reason = `Reembolso por resolución de disputa: ${cleanResolution}`;
            booking.seenByStudent = false;
            booking.seenByTutor = false;
            await booking.save();

            await Payment.findOneAndUpdate(
                { booking: booking._id, payoutStatus: { $in: ["frozen", "held"] } },
                { payoutStatus: "refunded", refundedAt: now }
            );

            await Promise.all([
                student?.email
                    ? sendEmail({
                          to: student.email,
                          subject: `Edessio: Reclamo resuelto — Reembolso aprobado (${booking.subject})`,
                          text: `Hola ${student.name},\n\nUn administrador revisó tu disputa por la clase de ${booking.subject} (${booking.dayName} ${formatShortDate(booking.date)} ${booking.timeSlot} hs) y aprobó el reembolso del 100%.\nDetalle: "${cleanResolution}"`
                      })
                    : Promise.resolve(),
                tutor?.email
                    ? sendEmail({
                          to: tutor.email,
                          subject: `Edessio: Disputa resuelta — Clase reembolsada (${booking.subject})`,
                          text: `Hola ${tutor.name},\n\nUn administrador revisó la disputa por la clase de ${booking.subject} con ${student?.name} y resolvió cancelar la clase y reembolsar el pago al alumno.\nDetalle: "${cleanResolution}"`
                      })
                    : Promise.resolve()
            ]);
        }

        if (student?._id && tutor?._id) {
            emitBookingRefresh(String(student._id), String(tutor._id), String(booking._id));
        }

        res.json({
            message:
                decision === "release_to_tutor"
                    ? "Disputa resuelta: pago liberado al profesor."
                    : "Disputa resuelta: clase cancelada y pago reembolsado al alumno.",
            bookingId: String(booking._id),
            newStatus: booking.status
        });
    } catch (error) {
        console.error("Error al resolver disputa:", error);
        res.status(500).json({ message: "Error al resolver la disputa." });
    }
};

// GET /api/admin/tutors?status=pending|approved|rejected
export const getAdminTutors = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const statusFilter = String(req.query.status || "").trim();
        let query: Record<string, any> = { role: "tutor" };

        if (statusFilter === "pending") {
            query = {
                role: "tutor",
                $or: [
                    { verificationStatus: "pending" },
                    { verificationStatus: { $exists: false } },
                    { verificationStatus: null }
                ]
            };
        } else if (statusFilter === "approved" || statusFilter === "rejected") {
            query = { role: "tutor", verificationStatus: statusFilter };
        }

        const tutors = await User.find(query)
            .select("-password")
            .populate("subjects", "name")
            .sort({ createdAt: -1 })
            .lean();

        // Ordena primero los pendientes para que el administrador los vea arriba de todo
        const priority: Record<string, number> = { pending: 0, rejected: 1, approved: 2 };
        const sorted = tutors.sort((a: any, b: any) => {
            const pA = priority[a.verificationStatus || "pending"] ?? 0;
            const pB = priority[b.verificationStatus || "pending"] ?? 0;
            return pA - pB;
        });

        res.json(sorted);
    } catch (error) {
        console.error("Error al listar profesores:", error);
        res.status(500).json({ message: "Error al obtener el listado de profesores." });
    }
};

// PATCH /api/admin/tutors/:tutorId/verify
// Body: { status: "approved" | "rejected", reason?: string }
export const updateTutorVerification = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { tutorId } = req.params;
        const { status, reason } = req.body;

        if (!Types.ObjectId.isValid(tutorId)) {
            res.status(400).json({ message: "ID de profesor inválido." });
            return;
        }

        if (status !== "approved" && status !== "rejected") {
            res.status(400).json({ message: "Estado de verificación inválido." });
            return;
        }

        const tutor = await User.findById(tutorId).select("name email role verificationStatus cvUrl");
        if (!tutor || tutor.role !== "tutor") {
            res.status(404).json({ message: "Profesor no encontrado." });
            return;
        }

        tutor.verificationStatus = status;
        await tutor.save();

        const cleanReason = String(reason || "").trim();
        if (tutor.email) {
            if (status === "approved") {
                await sendEmail({
                    to: tutor.email,
                    subject: "Edessio: ¡Tu perfil de profesor fue verificado!",
                    text: `Hola ${tutor.name},\n\nRevisamos tu documentación y tu perfil de profesor en Edessio fue aprobado. ¡Gracias por formar parte de la comunidad!`
                });
            } else {
                await sendEmail({
                    to: tutor.email,
                    subject: "Edessio: Actualización sobre la verificación de tu perfil",
                    text: `Hola ${tutor.name},\n\nRevisamos tu solicitud de verificación pero no pudimos aprobarla en esta instancia.${cleanReason ? `\nMotivo: "${cleanReason}"` : ""}\n\nPodés cargar un nuevo CV actualizado desde tu sección de Perfil para que lo volvamos a revisar.`
                });
            }
        }

        res.json({
            message: status === "approved" ? "Profesor aprobado correctamente." : "Verificación rechazada.",
            tutorId: String(tutor._id),
            verificationStatus: tutor.verificationStatus
        });
    } catch (error) {
        console.error("Error al verificar profesor:", error);
        res.status(500).json({ message: "Error al actualizar la verificación del profesor." });
    }
};