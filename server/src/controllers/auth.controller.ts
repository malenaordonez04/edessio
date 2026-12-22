import fs from "fs";
import { Request, Response } from "express";
import { Types } from "mongoose";
import User from "../models/user.model";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { capitalize, capitalizeSentence } from "../utils/textFormatters";
import { sendEmail } from "../services/email.service";

const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

const isStrongPassword = (password: string): boolean => {
    return (
        password.length >= 8 &&
        /[A-ZÁÉÍÓÚÑ]/.test(password) &&
        /\d/.test(password)
    );
};

// Borra el archivo temporal si la validación falla o si un alumno adjuntó un archivo
const cleanupUploadedFile = (file?: Express.Multer.File) => {
    if (file?.path && fs.existsSync(file.path)) {
        try {
            fs.unlinkSync(file.path);
        } catch (err) {
            console.warn("No se pudo eliminar el archivo temporal de CV:", err);
        }
    }
};

// En FormData, un array de 1 solo elemento llega como string en lugar de array
const parseSubjectIds = (raw: unknown): string[] => {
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

export const registerUser = async (req: Request, res: Response) => {
    try {
        const {
            email,
            password,
            role,
            name,
            location,
            modality,
            bio,
            price,
            subjects
        } = req.body || {};

        // Seguridad: nadie puede auto-registrarse con rol "admin" desde el frontend
        const safeRole = role === "tutor" ? "tutor" : "student";
        if (safeRole !== "tutor" && req.file) {
            cleanupUploadedFile(req.file);
        }

        const safeName = String(name || "").trim();
        const normalizedEmail = String(email || "").trim().toLowerCase();
        const safePassword = String(password || "");

        if (!safeName || !normalizedEmail || !safePassword) {
            cleanupUploadedFile(req.file);
            return res.status(400).json({ message: "Completá todos los campos obligatorios." });
        }

        if (!EMAIL_REGEX.test(normalizedEmail)) {
            cleanupUploadedFile(req.file);
            return res.status(400).json({ message: "Ingresá un correo electrónico válido." });
        }

        if (!isStrongPassword(safePassword)) {
            cleanupUploadedFile(req.file);
            return res.status(400).json({
                message: "La contraseña debe tener al menos 8 caracteres, una mayúscula y un número."
            });
        }

        const userExists = await User.findOne({ email: normalizedEmail });
        if (userExists) {
            cleanupUploadedFile(req.file);
            return res.status(400).json({ message: "El email ya está en uso." });
        }

        const parsedSubjectIds = parseSubjectIds(subjects);
        const parsedPrice = Number(price);
        const safeBio = String(bio || "").trim();
        const safeLocation = String(location || "").trim();
        const safeModality =
            modality === "in-person" || modality === "hybrid" || modality === "remote"
                ? modality
                : "remote";

        if (safeRole === "tutor") {
            if (parsedSubjectIds.length === 0) {
                cleanupUploadedFile(req.file);
                return res.status(400).json({
                    message: "Seleccioná al menos una materia del listado para enseñar."
                });
            }
            if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
                cleanupUploadedFile(req.file);
                return res.status(400).json({ message: "Ingresá un precio por hora mayor a $0." });
            }
            if (!safeBio) {
                cleanupUploadedFile(req.file);
                return res.status(400).json({
                    message: "Completá una breve descripción sobre tus clases."
                });
            }
            if (safeModality !== "remote" && !safeLocation) {
                cleanupUploadedFile(req.file);
                return res.status(400).json({
                    message: "Indicá tu ubicación para clases presenciales o híbridas."
                });
            }
        }

        const cvUrl =
            safeRole === "tutor" && req.file
                ? `${req.protocol}://${req.get("host")}/uploads/cvs/${req.file.filename}`
                : "";

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(safePassword, salt);

        const newUser = new User({
            email: normalizedEmail,
            password: hashedPassword,
            role: safeRole,
            name: capitalize(safeName),
            location: safeRole === "tutor" && safeModality !== "remote" ? capitalize(safeLocation) : "",
            ...(safeRole === "tutor" && {
                modality: safeModality,
                bio: capitalizeSentence(safeBio),
                price: parsedPrice,
                subjects: parsedSubjectIds,
                cvUrl,
                verificationStatus: "pending"
            })
        });

        await newUser.save();

        const payload = { id: newUser._id, role: newUser.role };
        const token = jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: "1d" });

        res.status(201).json({
            message: "¡Cuenta creada con éxito!",
            token,
            user: {
                _id: newUser._id,
                email: newUser.email,
                name: newUser.name,
                role: newUser.role,
                ...(safeRole === "tutor" && {
                    cvUrl: newUser.cvUrl,
                    verificationStatus: newUser.verificationStatus
                })
            }
        });
    } catch (error) {
        cleanupUploadedFile(req.file);
        console.error(error);
        res.status(500).json({ message: "Error en el servidor.", error });
    }
};

export const loginUser = async (req: Request, res: Response) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email: email?.trim().toLowerCase() });
        if (!user) {
            return res.status(400).json({ message: "Credenciales inválidas." });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: "Credenciales inválidas." });
        }

        const payload = { id: user._id, role: user.role };
        const token = jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: "1d" });

        res.status(200).json({
            token,
            user: {
                _id: user._id,
                email: user.email,
                name: user.name,
                role: user.role
            }
        });
    } catch (error) {
        res.status(500).json({ message: "Error en el servidor.", error });
    }
};

// POST /api/auth/forgot-password
export const requestPasswordReset = async (req: Request, res: Response) => {
    try {
        const normalizedEmail = String(req.body.email || "").trim().toLowerCase();
        if (!normalizedEmail) {
            return res.status(400).json({ message: "Ingresá tu correo electrónico." });
        }

        const user = await User.findOne({ email: normalizedEmail });
        if (!user) {
            return res.status(404).json({ message: "No encontramos una cuenta con ese correo." });
        }

        const code = String(Math.floor(100000 + Math.random() * 900000));
        user.resetPasswordCode = code;
        user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
        await user.save();

        const isRealEmail =
            (process.env.EMAIL_MODE === "resend" && Boolean(process.env.RESEND_API_KEY)) ||
            (process.env.EMAIL_MODE === "brevo" &&
                Boolean(process.env.BREVO_API_KEY) &&
                Boolean(process.env.EMAIL_FROM));

        const emailPayload = {
            to: user.email,
            subject: "Edessio: Código para recuperar tu contraseña",
            text: `Hola ${user.name},\n\nTu código de verificación es: ${code}\nVence en 15 minutos. Si no pediste este cambio, ignorá este mensaje.`
        };

        // En modo real enviamos en segundo plano para responder 200 al instante sin esperar a Brevo/Resend
        if (isRealEmail) {
            void sendEmail(emailPayload).catch((err) =>
                console.error("[EMAIL ERROR - Reset Password]:", err)
            );
        } else {
            await sendEmail(emailPayload);
        }

        res.status(200).json({
            message: isRealEmail
                ? "Te enviamos un código de 6 dígitos a tu correo."
                : "Código generado (modo demo: también se imprimió en la consola del servidor).",
            ...(!isRealEmail && { demoCode: code })
        });
    } catch (error) {
        console.error("Error al solicitar recuperación de contraseña:", error);
        res.status(500).json({ message: "Error al procesar la solicitud." });
    }
};

// POST /api/auth/reset-password
export const resetPassword = async (req: Request, res: Response) => {
    try {
        const normalizedEmail = String(req.body.email || "").trim().toLowerCase();
        const code = String(req.body.code || "").trim();
        const newPassword = String(req.body.newPassword || "");

        if (!normalizedEmail || !code || !newPassword) {
            return res.status(400).json({ message: "Completá el correo, el código y la nueva contraseña." });
        }

        if (!isStrongPassword(newPassword)) {
            return res.status(400).json({
                message: "La nueva contraseña debe tener al menos 8 caracteres, una mayúscula y un número."
            });
        }

        const user = await User.findOne({ email: normalizedEmail })
            .select("+resetPasswordCode +resetPasswordExpires");

        if (
            !user ||
            !user.resetPasswordCode ||
            !user.resetPasswordExpires ||
            user.resetPasswordCode !== code ||
            user.resetPasswordExpires.getTime() < Date.now()
        ) {
            return res.status(400).json({ message: "El código ingresado es inválido o ya venció." });
        }

        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        user.resetPasswordCode = undefined;
        user.resetPasswordExpires = undefined;
        await user.save();

        res.status(200).json({ message: "¡Contraseña actualizada! Ya podés iniciar sesión." });
    } catch (error) {
        console.error("Error al restablecer contraseña:", error);
        res.status(500).json({ message: "Error al actualizar la contraseña." });
    }
};