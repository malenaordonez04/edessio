import { Request, Response } from "express";
import { Types } from "mongoose";
import User from "../models/user.model";
import Review from "../models/review.model";

// Evita errores de sintaxis en MongoDB si la búsqueda incluye caracteres especiales como "+", "(" o "."
const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Orden global: aprobados primero, pendientes en el medio, rechazados al final
const getVerificationRank = (status?: string): number => {
    if (status === "approved") return 0;
    if (status === "rejected") return 2;
    return 1; // "pending" o cuentas antiguas sin el campo
};

// Compatibilidad de modalidad para filtros manuales:
// 2 = coincidencia exacta, 1 = compatible vía "hybrid", 0 = incompatible
const getModalityCompatibility = (tutorModality?: string, targetModality?: string): 0 | 1 | 2 => {
    if (!targetModality || !tutorModality) return 0;
    if (tutorModality === targetModality) return 2;
    if (
        tutorModality === "hybrid" &&
        (targetModality === "remote" || targetModality === "in-person")
    ) {
        return 1;
    }
    return 0;
};

// Campos sensibles/privados que nunca se exponen en endpoints públicos
const PUBLIC_EXCLUDED_FIELDS = "-password -cvUrl -archivedContacts -preferences";

// GET /api/tutors
// Lista pública filtrable: verificados primero y luego mejor calificación promedio.
// Con filtro manual "remote" o "in-person", incluye también "hybrid" (poniendo primero la exacta).
export const getTutors = async (req: Request, res: Response) => {
    try {
        const { search, subject, minPrice, maxPrice, modality, verified } = req.query;

        const query: any = { role: "tutor" };

        if (search && typeof search === "string" && search.trim() !== "") {
            query.name = new RegExp(escapeRegex(search.trim()), "i");
        }

        const manualModality =
            modality === "remote" || modality === "in-person" || modality === "hybrid"
                ? modality
                : "";

        if (manualModality === "remote" || manualModality === "in-person") {
            query.modality = { $in: [manualModality, "hybrid"] };
        } else if (manualModality === "hybrid") {
            query.modality = "hybrid";
        }

        if (verified === "true") {
            query.verificationStatus = "approved";
        }

        const hasMin = minPrice !== undefined && String(minPrice).trim() !== "" && !Number.isNaN(Number(minPrice));
        const hasMax = maxPrice !== undefined && String(maxPrice).trim() !== "" && !Number.isNaN(Number(maxPrice));
        if (hasMin || hasMax) {
            query.price = {};
            if (hasMin) query.price.$gte = Number(minPrice);
            if (hasMax) query.price.$lte = Number(maxPrice);
        }

        if (subject && typeof subject === "string" && subject.trim() !== "") {
            query.subjects = subject.trim();
        }

        const [tutors, ratings] = await Promise.all([
            User.find(query).select(PUBLIC_EXCLUDED_FIELDS).populate("subjects", "name"),
            Review.aggregate([
                {
                    $group: {
                        _id: { $ifNull: ["$tutor", "$tutorId"] },
                        averageRating: { $avg: "$rating" },
                        reviewCount: { $sum: 1 }
                    }
                }
            ])
        ]);

        const ratingsMap = new Map(
            ratings
                .filter((r) => r._id)
                .map((r) => [
                    r._id.toString(),
                    {
                        averageRating: Number(r.averageRating.toFixed(1)),
                        reviewCount: r.reviewCount
                    }
                ])
        );

        const tutorWithRatings = tutors.map((tutor) => {
            const obj = tutor.toObject() as any;
            const stats = ratingsMap.get(String(obj._id));

            return {
                ...obj,
                averageRating: stats ? stats.averageRating : 0,
                reviewCount: stats ? stats.reviewCount : 0,
                _manualModalityCompat: manualModality
                    ? getModalityCompatibility(obj.modality, manualModality)
                    : 0
            };
        });

        tutorWithRatings.sort((a: any, b: any) => {
            // 1° Si hay filtro manual de modalidad, la coincidencia exacta va antes que "hybrid"
            if (manualModality) {
                const exactDiff = b._manualModalityCompat - a._manualModalityCompat;
                if (exactDiff !== 0) return exactDiff;
            }
            // 2° Profesores verificados primero
            const rankDiff =
                getVerificationRank(a.verificationStatus) - getVerificationRank(b.verificationStatus);
            if (rankDiff !== 0) return rankDiff;
            // 3° Mejor calificación promedio
            return b.averageRating - a.averageRating;
        });

        const finalTutors = tutorWithRatings.map(({ _manualModalityCompat, ...rest }: any) => rest);

        res.status(200).json(finalTutors);
    } catch (error) {
        console.error("Error al obtener profesores:", error);
        res.status(500).json({ message: "Error en el servidor" });
    }
};

// GET /api/tutors/:id
// Detalle público de un profesor (sin exponer CV ni otros campos privados)
export const getTutorById = async (req: Request, res: Response) => {
    try {
        const tutorId = req.params.id;

        if (!Types.ObjectId.isValid(tutorId)) {
            return res.status(404).json({ message: "No se encontró el profesor" });
        }

        const tutor = await User.findOne({ _id: tutorId, role: "tutor" })
            .select(PUBLIC_EXCLUDED_FIELDS)
            .populate("subjects", "name");

        if (!tutor) {
            return res.status(404).json({ message: "No se encontró el profesor" });
        }

        res.status(200).json(tutor);
    } catch (error) {
        console.error("Error al obtener profesor por ID:", error);
        res.status(500).json({ message: "Error en el servidor" });
    }
};