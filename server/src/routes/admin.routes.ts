import { Router } from "express";
import {
    getAdminMetrics,
    getAdminUsers,
    getAdminUserDetail,
    getAdminPayments,
    getAdminDisputes,
    resolveDispute,
    getAdminTutors,
    updateTutorVerification
} from "../controllers/admin.controller";
import { protect, isAdmin } from "../middleware/auth.middleware";

const router = Router();

// Todas las rutas de administración exigen sesión válida (protect) + rol "admin" (isAdmin)
router.use(protect, isAdmin);

router.get("/metrics", getAdminMetrics);
router.get("/users", getAdminUsers);
router.get("/users/:userId", getAdminUserDetail);
router.get("/payments", getAdminPayments);
router.get("/disputes", getAdminDisputes);
router.patch("/disputes/:bookingId/resolve", resolveDispute);
router.get("/tutors", getAdminTutors);
router.patch("/tutors/:tutorId/verify", updateTutorVerification);

export default router;