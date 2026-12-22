import { Router } from "express";
import {
    registerUser,
    loginUser,
    requestPasswordReset,
    resetPassword
} from "../controllers/auth.controller";
import { handleCvUpload } from "../middleware/uploadCv.middleware";

const router = Router();

router.post("/register", handleCvUpload, registerUser);
router.post("/login", loginUser);
router.post("/forgot-password", requestPasswordReset);
router.post("/reset-password", resetPassword);

export default router;