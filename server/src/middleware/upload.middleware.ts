import type { Request, Response, NextFunction } from "express";
import multer from "multer";

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_SIZE_BYTES },
    fileFilter: (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
        if (ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Formato de imagen no válido. Subí JPG, PNG, WEBP o GIF."));
        }
    }
});

// Envuelve upload.single("profilePicture") para devolver JSON claro (400) en lugar de un 500 HTML
export const handleProfilePictureUpload = (
    req: Request,
    res: Response,
    next: NextFunction
): void => {
    upload.single("profilePicture")(req, res, (err: any) => {
        if (!err) {
            next();
            return;
        }
        if (err instanceof multer.MulterError) {
            if (err.code === "LIMIT_FILE_SIZE") {
                res.status(400).json({
                    message: "La imagen supera el tamaño máximo permitido de 5 MB."
                });
                return;
            }
            res.status(400).json({
                message: "Error al procesar la imagen subida."
            });
            return;
        }
        res.status(400).json({
            message: err.message || "No se pudo subir la imagen."
        });
    });
};