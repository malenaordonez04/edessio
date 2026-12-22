import { Router } from "express";
import {
    updateUserProfile,
    getUserProfile,
    changePassword,
    updatePayoutInfo
} from "../controllers/profile.controller";
import { uploadTutorCv } from "../controllers/cv.controller";
import { protect, isTutor } from "../middleware/auth.middleware";
import { handleProfilePictureUpload } from "../middleware/upload.middleware";
import { handleCvUpload } from "../middleware/uploadCv.middleware";

const router = Router();

// Rutas del perfil del usuario logueado (todas requieren JWT válido vía protect)
router.get("/", protect, getUserProfile);
router.put("/", protect, handleProfilePictureUpload, updateUserProfile);
router.put("/password", protect, changePassword);

// Datos bancarios privados del profesor (solo profesores)
router.put("/payout", protect, isTutor, updatePayoutInfo);

// Subida o reemplazo del CV (isTutor corre ANTES de handleCvUpload para no guardar archivos de alumnos/admins)
router.post("/cv", protect, isTutor, handleCvUpload, uploadTutorCv);

export default router;