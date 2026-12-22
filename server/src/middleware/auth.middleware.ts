import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import User, { UserRole } from "../models/user.model";

// Extendemos Request para que TypeScript sepa que req.user trae id y role
export interface AuthRequest extends Request {
    user?: {
        id: string;
        role: UserRole;
    };
}

export const protect = async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
): Promise<void> => {
    const authHeader = req.headers.authorization;

    // 1. Verificamos que llegue la cabecera con formato "Bearer <token>"
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        res.status(401).json({ message: "No hay token, autorización denegada" });
        return;
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
        res.status(401).json({ message: "No hay token, autorización denegada" });
        return;
    }

    try {
        // 2. Verificamos la firma del token usando JWT_SECRET
        const decoded = jwt.verify(token, process.env.JWT_SECRET!) as { id: string };

        // 3. Traemos _id y role actualizados desde MongoDB
        const dbUser = await User.findById(decoded.id).select("_id role");
        if (!dbUser) {
            res.status(401).json({ message: "Usuario no encontrado, iniciá sesión nuevamente" });
            return;
        }

        // 4. Guardamos id y role en req.user para todos los controladores protegidos
        req.user = {
            id: dbUser._id.toString(),
            role: dbUser.role
        };

        next();
    } catch (error) {
        res.status(401).json({ message: "Token no válido, autorización denegada" });
        return;
    }
};

// Permite el paso únicamente a usuarios con rol "admin" (se usa siempre DESPUÉS de protect)
export const isAdmin = (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || req.user.role !== "admin") {
        res.status(403).json({ message: "Acceso denegado: se requieren permisos de administrador." });
        return;
    }
    next();
};

// Permite el paso únicamente a usuarios con rol "tutor" (útil para rutas exclusivas del profesor)
export const isTutor = (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || req.user.role !== "tutor") {
        res.status(403).json({ message: "Solo las cuentas de profesor pueden realizar esta acción." });
        return;
    }
    next();
};