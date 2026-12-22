import { Response } from "express";
import User from "../models/user.model";
import { AuthRequest } from "../middleware/auth.middleware";
import { uploadCvToCloudinary, deleteFromCloudinary } from "../config/cloudinary";

// Extrae resourceType y public_id de una URL de Cloudinary para borrar el CV previo al reemplazarlo
const deletePreviousCloudinaryCv = async (oldUrl?: string): Promise<void> => {
    if (!oldUrl) return;

    const cleanUrl = oldUrl.split(/[?#]/)[0];
    const match = cleanUrl.match(
        /res\.cloudinary\.com\/[^/]+\/(image|raw)\/upload\/(?:v\d+\/)?(.+)$/
    );
    if (!match) return;

    const resourceType = match[1] as "image" | "raw";
    const rawPublicId = match[2];
    // En Cloudinary, los recursos "image" se borran sin extensión y los "raw" (PDF) la conservan
    const publicId =
        resourceType === "image" ? rawPublicId.replace(/\.[^/.]+$/, "") : rawPublicId;

    await deleteFromCloudinary(publicId, resourceType);
};

// POST /api/profile/cv  (FormData con campo "cv")
export const uploadTutorCv = async (req: AuthRequest, res: Response): Promise<void> => {
    let uploadedCv: { publicId: string; resourceType: "image" | "raw" } | null = null;

    try {
        const userId = req.user?.id;
        if (!userId) {
            res.status(401).json({ message: "No autorizado." });
            return;
        }

        if (!req.file) {
            res.status(400).json({ message: "Seleccioná un archivo PDF o imagen para subir." });
            return;
        }

        const user = await User.findById(userId).select("cvUrl role verificationStatus");
        if (!user || user.role !== "tutor") {
            res.status(403).json({ message: "Solo las cuentas de profesor pueden subir un CV." });
            return;
        }

        const oldCvUrl = user.cvUrl;
        const uploaded = await uploadCvToCloudinary(req.file);
        uploadedCv = {
            publicId: uploaded.publicId,
            resourceType: uploaded.resourceType
        };

        user.cvUrl = uploaded.url;
        // Al cargar un nuevo CV siempre vuelve a cola de revisión del Admin
        user.verificationStatus = "pending";
        await user.save();

        if (oldCvUrl && oldCvUrl !== uploaded.url) {
            await deletePreviousCloudinaryCv(oldCvUrl);
        }

        res.status(200).json({
            message: "CV subido correctamente. Quedó pendiente de revisión por el equipo de Edessio.",
            cvUrl: user.cvUrl,
            verificationStatus: user.verificationStatus
        });
    } catch (error) {
        if (uploadedCv) {
            await deleteFromCloudinary(uploadedCv.publicId, uploadedCv.resourceType);
        }
        console.error("Error al guardar CV:", error);
        res.status(500).json({ message: "Error al guardar el CV en el servidor." });
    }
};