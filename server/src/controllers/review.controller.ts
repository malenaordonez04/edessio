import { Response } from "express";
import Review from "../models/review.model";
import { Booking, ACTIVE_MATCH_STATUSES, BookingStatus } from "../models/booking.model";
import { AuthRequest } from "../middleware/auth.middleware";
import { capitalizeSentence } from "../utils/textFormatters";

// Estados que se muestran en el aviso "Ya tenés una clase agendada" en el perfil del profesor
const SCHEDULED_STATUSES: BookingStatus[] = [
    "pending",
    "awaiting_payment",
    "confirmed",
    "awaiting_confirmation",
    "disputed"
];

// POST /api/reviews
export const createReview = async (req: AuthRequest, res: Response) => {
    const { tutorId, rating, comment } = req.body;
    const studentId = req.user!.id;
    const role = req.user?.role;

    if (role !== "student") {
        return res.status(403).json({
            message: "Solo los estudiantes pueden dejar reseñas."
        });
    }

    if (String(studentId) === String(tutorId)) {
        return res.status(400).json({ message: "No podés reseñar tu propio perfil." });
    }

    const formattedComment = capitalizeSentence(comment);

    if (!rating && !formattedComment) {
        return res.status(400).json({ message: "Se requiere una calificación o reseña." });
    }

    try {
        const completedBooking = await Booking.findOne({
            student: studentId,
            tutor: tutorId,
            status: "completed"
        });

        if (!completedBooking) {
            return res.status(403).json({
                message: "Solo podés dejar una reseña después de haber completado una clase con este profesor."
            });
        }

        const existingReview = await Review.findOne({
            student: studentId,
            tutor: tutorId
        });

        if (existingReview) {
            return res.status(400).json({
                message: "Ya dejaste una reseña para este profesor."
            });
        }

        const newReview = new Review({
            student: studentId,
            tutor: tutorId,
            rating,
            comment: formattedComment
        });

        await newReview.save();
        res.status(201).json({ message: "Reseña creada con éxito" });
    } catch (error) {
        res.status(500).json({ message: "Error en el servidor" });
    }
};

// GET /api/reviews/can-review/:tutorId (Protegida)
// Devuelve en una sola llamada los permisos de reseña, el permiso de chat y las clases agendadas
export const canReviewTutor = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.user!.id;
        const role = req.user?.role;
        const { tutorId } = req.params;

        if (role !== "student") {
            return res.status(200).json({
                canReview: false,
                hasCompletedClass: false,
                hasReviewed: false,
                hasActiveMatch: false,
                activeBookings: []
            });
        }

        const [completedBooking, existingReview, activeBookings] = await Promise.all([
            Booking.findOne({ student: userId, tutor: tutorId, status: "completed" }).select("_id"),
            Review.findOne({ student: userId, tutor: tutorId }).select("_id"),
            Booking.find({
                student: userId,
                tutor: tutorId,
                status: { $in: SCHEDULED_STATUSES }
            })
                .select("_id subject date dayName timeSlot status")
                .sort({ date: 1, timeSlot: 1 })
                .lean()
        ]);

        const hasActiveMatch =
            activeBookings.some((b: any) => ACTIVE_MATCH_STATUSES.includes(b.status)) ||
            Boolean(completedBooking);

        res.status(200).json({
            canReview: Boolean(completedBooking) && !existingReview,
            hasCompletedClass: Boolean(completedBooking),
            hasReviewed: Boolean(existingReview),
            hasActiveMatch,
            activeBookings
        });
    } catch (error) {
        res.status(500).json({ message: "Error en el servidor" });
    }
};

// GET /api/reviews/:tutorId (Pública)
export const getReviewsForTutor = async (req: AuthRequest, res: Response) => {
    try {
        const reviews = await Review.find({ tutor: req.params.tutorId }).populate("student", "name email");
        res.status(200).json(reviews);
    } catch (error) {
        res.status(500).json({ message: "Error en el servidor" });
    }
};