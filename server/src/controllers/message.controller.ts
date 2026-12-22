import { Response } from "express";
import { Types } from "mongoose";
import Message from "../models/message.model";
import User from "../models/user.model";
import { AuthRequest } from "../middleware/auth.middleware";

// Obtener los mensajes entre el usuario logueado y otro usuario específico
export const getMessages = async (req: AuthRequest, res: Response) => {
    try {
        const myId = req.user?.id;
        const { otherUserId } = req.params;

        const messages = await Message.find({
            $or: [
                { sender: myId, receiver: otherUserId },
                { sender: otherUserId, receiver: myId }
            ]
        }).sort({ createdAt: 1 }); // Ordenados del más antiguo al más reciente

        res.json(messages);
    } catch (error) {
        console.error("Error al obtener mensajes:", error);
        res.status(500).json({ message: "Error al obtener los mensajes" });
    }
};

// Obtener la lista de usuarios con los que tengo chats (para armar la barra lateral de contactos)
export const getConversations = async (req: AuthRequest, res: Response) => {
    try {
        const myId = String(req.user?.id);

        // Buscamos todos los mensajes donde participo ordenados del más reciente al más antiguo
        const messages = await Message.find({
            $or: [{ sender: myId }, { receiver: myId }]
        })
            .sort({ createdAt: -1 })
            .populate("sender receiver", "name profilePicture role");

        const contactMap = new Map();

        messages.forEach((msg: any) => {
            if (!msg.sender || !msg.receiver) return;

            const senderId = String(msg.sender._id);
            const otherUser = senderId === myId ? msg.receiver : msg.sender;

            if (otherUser && otherUser._id && !contactMap.has(String(otherUser._id))) {
                contactMap.set(String(otherUser._id), otherUser);
            }
        });

        res.json(Array.from(contactMap.values()));
    } catch (error) {
        console.error("Error al obtener conversaciones:", error);
        res.status(500).json({ message: "Error al obtener las conversaciones" });
    }
};

// GET /api/messages/archived
// Devuelve los IDs de contactos que este usuario archivó (solo afecta su propia vista)
export const getArchivedContacts = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.user?.id;
        if (!userId) {
            return res.status(401).json({ message: "No autorizado." });
        }

        const user = await User.findById(userId).select("archivedContacts").lean();
        const archivedIds = (user?.archivedContacts || []).map((id) => String(id));
        res.json(archivedIds);
    } catch (error) {
        console.error("Error al obtener chats archivados:", error);
        res.status(500).json({ message: "Error al obtener los chats archivados" });
    }
};

// PATCH /api/messages/archived/:contactId  (body: { archived: boolean })
// Archiva o desarchiva un contacto en la lista personal del usuario logueado
export const toggleArchiveContact = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.user?.id;
        const { contactId } = req.params;
        const { archived } = req.body;

        if (!userId) {
            return res.status(401).json({ message: "No autorizado." });
        }

        if (!Types.ObjectId.isValid(contactId)) {
            return res.status(400).json({ message: "ID de contacto inválido." });
        }

        if (String(contactId) === String(userId)) {
            return res.status(400).json({ message: "No podés archivar una conversación con vos mismo." });
        }

        if (typeof archived !== "boolean") {
            return res.status(400).json({ message: "Falta indicar si se debe archivar o desarchivar (true/false)." });
        }

        const contactObjectId = new Types.ObjectId(contactId);

        // $addToSet evita IDs duplicados; $pull lo quita si existe
        const update = archived
            ? { $addToSet: { archivedContacts: contactObjectId } }
            : { $pull: { archivedContacts: contactObjectId } };

        const updated = await User.findByIdAndUpdate(userId, update, { new: true })
            .select("archivedContacts")
            .lean();

        const archivedIds = (updated?.archivedContacts || []).map((id) => String(id));
        res.json(archivedIds);
    } catch (error) {
        console.error("Error al archivar/desarchivar chat:", error);
        res.status(500).json({ message: "Error al actualizar el estado del chat" });
    }
};