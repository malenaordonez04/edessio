import { Request, Response } from "express";
import Subject from "../models/subject.model";
import User from "../models/user.model";

// Evita errores de sintaxis en MongoDB si el nombre incluye caracteres especiales como "+", "(" o "."
const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/subjects
// - Sin query: orden alfabético en español (para desplegables y selectores).
// - Con ?sort=popular: ordena primero las materias con más profesores (para la Home).
export const getAllSubjects = async (req: Request, res: Response) => {
    try {
        const sortByPopular = req.query.sort === "popular";

        if (!sortByPopular) {
            const subjects = await Subject.find().lean();
            subjects.sort((a: any, b: any) =>
                String(a.name || "").localeCompare(String(b.name || ""), "es")
            );
            return res.status(200).json(subjects);
        }

        const [subjects, tutorCounts] = await Promise.all([
            Subject.find().lean(),
            User.aggregate([
                // Si más adelante ocultás profesores rechazados en el buscador, sumá:
                // verificationStatus: { $ne: "rejected" }
                { $match: { role: "tutor" } },
                // $unwind omite automáticamente tutores sin materias asignadas
                { $unwind: "$subjects" },
                {
                    $group: {
                        _id: "$subjects",
                        count: { $sum: 1 }
                    }
                }
            ])
        ]);

        const countMap = new Map<string, number>(
            tutorCounts
                .filter((item) => item._id)
                .map((item) => [String(item._id), item.count])
        );

        const sortedSubjects = (subjects as any[])
            .map((subj) => ({
                ...subj,
                tutorCount: countMap.get(String(subj._id)) || 0
            }))
            .sort((a, b) => {
                // 1° más profesores primero
                if (b.tutorCount !== a.tutorCount) {
                    return b.tutorCount - a.tutorCount;
                }
                // 2° empate: orden alfabético en español
                return String(a.name || "").localeCompare(String(b.name || ""), "es");
            });

        res.status(200).json(sortedSubjects);
    } catch (error) {
        console.error("Error al obtener materias:", error);
        res.status(500).json({ message: "Error al obtener materias" });
    }
};

// export const createSubject = async (req: Request, res: Response) => {
//     try {
//         const rawName = String(req.body.name || "").trim();
//         if (!rawName) {
//             return res.status(400).json({ message: "El nombre de la materia es obligatorio." });
//         }

//         // Capitalizamos la primera letra (ej: "física" -> "Física")
//         const formattedName = rawName.charAt(0).toUpperCase() + rawName.slice(1);

//         // Si ya existe en MongoDB (ignorando mayúsculas/minúsculas), la devolvemos sin duplicar
//         const existing = await Subject.findOne({
//             name: { $regex: new RegExp(`^${escapeRegex(formattedName)}$`, "i") }
//         });

//         if (existing) {
//             return res.status(200).json(existing);
//         }

//         const newSubject = await Subject.create({ name: formattedName });
//         res.status(201).json(newSubject);
//     } catch (error) {
//         console.error("Error al crear la materia:", error);
//         res.status(500).json({ message: "Error al crear la materia", error });
//     }
// };