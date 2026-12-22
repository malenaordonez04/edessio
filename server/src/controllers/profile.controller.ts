import { Response } from "express";
import { Types } from "mongoose";
import bcrypt from "bcryptjs";
import User from "../models/user.model";
import { AuthRequest } from "../middleware/auth.middleware";
import { capitalize, capitalizeSentence } from "../utils/textFormatters";
import {
    uploadProfilePictureToCloudinary,
    deleteFromCloudinary
} from "../config/cloudinary";

const ALLOWED_TUTOR_MODALITIES = ["remote", "in-person", "hybrid"] as const;

const isStrongPassword = (password: string): boolean => {
    return (
        password.length >= 8 &&
        /[A-ZÁÉÍÓÚÑ]/.test(password) &&
        /\d/.test(password)
    );
};

// Elimina campos sensibles antes de devolver el usuario al frontend
const stripSensitiveFields = (doc: Record<string, any>) => {
    const {
        password: _password,
        resetPasswordCode: _resetCode,
        resetPasswordExpires: _resetExpires,
        preferences: _preferences,
        ...safeUser
    } = doc;

    if (safeUser.role !== "tutor") {
        delete safeUser.payoutInfo;
    }

    return safeUser;
};

// En FormData, un array de materias viaja como JSON string (o string simple si hay 1 sola)
const parseSubjectsFromBody = (raw: unknown): string[] => {
    let items: string[] = [];
    if (Array.isArray(raw)) {
        items = raw.map((item) => String(item).trim());
    } else if (typeof raw === "string" && raw.trim()) {
        try {
            const parsed = JSON.parse(raw);
            items = Array.isArray(parsed)
                ? parsed.map((item) => String(item).trim())
                : [raw.trim()];
        } catch {
            items = [raw.trim()];
        }
    }
    return Array.from(new Set(items.filter((id) => Types.ObjectId.isValid(id))));
};

// GET /api/profile
export const getUserProfile = async (req: AuthRequest, res: Response) => {
    try {
        if (!req.user?.id) {
            return res.status(401).json({ message: "No autorizado." });
        }

        const user = await User.findById(req.user.id)
            .select("-password -resetPasswordCode -resetPasswordExpires -preferences +payoutInfo")
            .populate("subjects", "name");

        if (!user) {
            return res.status(404).json({ message: "Usuario no encontrado." });
        }

        res.json(stripSensitiveFields(user.toObject()));
    } catch (error) {
        console.error("Error al obtener perfil:", error);
        res.status(500).json({ message: "Error en el servidor." });
    }
};

// PUT /api/profile
export const updateUserProfile = async (req: AuthRequest, res: Response) => {
    let uploadedAvatarPublicId: string | null = null;

    try {
        if (!req.user?.id) {
            return res.status(401).json({ message: "No autorizado." });
        }

        const user = await User.findById(req.user.id).select("+payoutInfo");
        if (!user) {
            return res.status(404).json({ message: "Usuario no encontrado." });
        }

        if (typeof req.body.name === "string" && req.body.name.trim()) {
            user.name = capitalize(req.body.name.trim());
        }
        if (typeof req.body.location === "string" && req.body.location.trim()) {
            user.location = capitalize(req.body.location.trim());
        }
        if (typeof req.body.bio === "string" && req.body.bio.trim()) {
            user.bio = capitalizeSentence(req.body.bio.trim());
        }

        if (req.file) {
            const uploaded = await uploadProfilePictureToCloudinary(req.file);
            uploadedAvatarPublicId = uploaded.publicId;
            user.profilePicture = uploaded.url;
        } else if (typeof req.body.profilePicture === "string" && req.body.profilePicture.trim()) {
            user.profilePicture = req.body.profilePicture.trim();
        }

        if (user.role === "tutor") {
            if (req.body.subjects !== undefined) {
                user.subjects = parseSubjectsFromBody(req.body.subjects) as any;
            }
            if (req.body.price !== undefined) {
                const parsedPrice = Number(req.body.price);
                if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
                    user.price = parsedPrice;
                }
            }
            if (
                typeof req.body.modality === "string" &&
                ALLOWED_TUTOR_MODALITIES.includes(req.body.modality as any)
            ) {
                user.modality = req.body.modality as (typeof ALLOWED_TUTOR_MODALITIES)[number];
            }
        }

        const updatedUser = await user.save();
        await updatedUser.populate("subjects", "name");

        res.json(stripSensitiveFields(updatedUser.toObject()));
    } catch (error) {
        if (uploadedAvatarPublicId) {
            await deleteFromCloudinary(uploadedAvatarPublicId, "image");
        }
        console.error("Error al actualizar perfil:", error);
        res.status(500).json({ message: "Error en el servidor." });
    }
};

// PUT /api/profile/payout (Solo profesores)
export const updatePayoutInfo = async (req: AuthRequest, res: Response) => {
    try {
        if (!req.user?.id) {
            return res.status(401).json({ message: "No autorizado." });
        }

        const user = await User.findById(req.user.id).select("+payoutInfo");
        if (!user) {
            return res.status(404).json({ message: "Usuario no encontrado." });
        }

        if (user.role !== "tutor") {
            return res.status(403).json({
                message: "Solo las cuentas de profesor pueden cargar datos de cobro."
            });
        }

        const accountHolder = String(req.body.accountHolder || "").trim();
        const cleanCuit = String(req.body.cuitCuil || "").replace(/\D/g, "");
        const cleanCbu = String(req.body.cbuOrCvu || "").replace(/\D/g, "");
        const cleanAlias = String(req.body.alias || "").trim().toLowerCase();
        const bankName = String(req.body.bankName || "").trim();

        if (accountHolder.length < 4 || accountHolder.split(/\s+/).length < 2) {
            return res.status(400).json({
                message: "Ingresá nombre y apellido (o razón social) del titular de la cuenta."
            });
        }

        if (!/^(20|23|24|27|30|33|34)\d{9}$/.test(cleanCuit)) {
            return res.status(400).json({
                message: "Ingresá un CUIT/CUIL válido de 11 dígitos (ej. 20-12345678-9)."
            });
        }

        if (!cleanCbu && !cleanAlias) {
            return res.status(400).json({
                message: "Cargá al menos tu CBU/CVU (22 dígitos) o tu Alias."
            });
        }

        if (cleanCbu && !/^\d{22}$/.test(cleanCbu)) {
            return res.status(400).json({
                message: "El CBU/CVU debe tener exactamente 22 dígitos numéricos."
            });
        }

        if (cleanAlias && !/^[a-z0-9.-]{6,20}$/.test(cleanAlias)) {
            return res.status(400).json({
                message: "El Alias debe tener entre 6 y 20 caracteres (letras, números, punto o guion)."
            });
        }

        if (bankName.length > 60) {
            return res.status(400).json({
                message: "El nombre del banco o billetera no puede superar los 60 caracteres."
            });
        }

        user.payoutInfo = {
            accountHolder,
            cuitCuil: cleanCuit,
            cbuOrCvu: cleanCbu,
            alias: cleanAlias,
            bankName,
            updatedAt: new Date(),
        };
        user.markModified("payoutInfo");
        await user.save();

        res.json({
            message: "Datos de cobro guardados correctamente.",
            payoutInfo: user.payoutInfo,
        });
    } catch (error) {
        console.error("Error al actualizar datos de cobro:", error);
        res.status(500).json({ message: "Error en el servidor al guardar datos de cobro." });
    }
};

// PUT /api/profile/password
export const changePassword = async (req: AuthRequest, res: Response) => {
    try {
        if (!req.user?.id) {
            return res.status(401).json({ message: "No autorizado." });
        }

        const { currentPassword, newPassword } = req.body;

        if (
            typeof currentPassword !== "string" ||
            typeof newPassword !== "string" ||
            !currentPassword ||
            !newPassword
        ) {
            return res.status(400).json({ message: "Completá la contraseña actual y la nueva." });
        }

        if (!isStrongPassword(newPassword)) {
            return res.status(400).json({
                message: "La nueva contraseña debe tener al menos 8 caracteres, una mayúscula y un número."
            });
        }

        const user = await User.findById(req.user.id);
        if (!user || typeof user.password !== "string") {
            return res.status(404).json({ message: "Usuario no encontrado." });
        }

        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: "La contraseña actual es incorrecta." });
        }

        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        await user.save();

        res.json({ message: "Contraseña actualizada correctamente." });
    } catch (error) {
        console.error("Error al cambiar contraseña:", error);
        res.status(500).json({ message: "Error en el servidor al cambiar la contraseña." });
    }
};