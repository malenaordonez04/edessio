import { Router } from "express";
import { getMessages, getConversations, getArchivedContacts, toggleArchiveContact } from "../controllers/message.controller";
import { protect } from "../middleware/auth.middleware";

const router = Router();

// Todas las rutas de mensajes requieren que el usuario esté logueado (protect)
router.get("/conversations", protect, getConversations);
router.get("/archived", protect, getArchivedContacts);
router.patch("/archived/:contactId", protect, toggleArchiveContact);
router.get("/:otherUserId", protect, getMessages);

export default router;