import type { Request, Response, NextFunction } from "express";
import multer from "multer";

const ALLOWED_CV_TYPES = [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp"
];
const ALLOWED_CV_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png", ".webp"];
const MAX_CV_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const cvMulter = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_CV_SIZE_BYTES },
    fileFilter: (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
        const lowerName = file.originalname.toLowerCase();
        const hasValidExt = ALLOWED_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
        const hasValidMime = ALLOWED_CV_TYPES.includes(file.mimetype);

        if (hasValidExt && hasValidMime) {
            cb(null, true);
        } else {
            cb(new Error("Formato no válido. Subí un archivo PDF, JPG, PNG o WEBP."));
        }
    }
});

// Envuelve upload.single("cv") para devolver mensajes claros en JSON (400) en lugar de un 500
export const handleCvUpload = (req: Request, res: Response, next: NextFunction): void => {
    cvMulter.single("cv")(req, res, (err: any) => {
        if (!err) {
            next();
            return;
        }
        if (err instanceof multer.MulterError) {
            if (err.code === "LIMIT_FILE_SIZE") {
                res.status(400).json({
                    message: "El archivo supera el tamaño máximo permitido de 5 MB."
                });
                return;
            }
            res.status(400).json({ message: "Error al procesar el archivo subido." });
            return;
        }
        res.status(400).json({
            message: err.message || "Error al procesar el archivo adjunto."
        });
    });
};