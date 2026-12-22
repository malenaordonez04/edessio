import type { Server } from "socket.io";

let ioInstance: Server | null = null;
// Soportamos múltiples pestañas/ventanas conectadas para un mismo usuario
const activeUsers = new Map<string, Set<string>>();

export const setIO = (io: Server) => {
    ioInstance = io;
};

export const registerUserSocket = (userId: string, socketId: string) => {
    const key = String(userId);
    if (!activeUsers.has(key)) {
        activeUsers.set(key, new Set());
    }
    activeUsers.get(key)!.add(socketId);
};

export const unregisterSocket = (socketId: string): string | null => {
    for (const [userId, sockets] of activeUsers.entries()) {
        if (sockets.has(socketId)) {
            sockets.delete(socketId);
            if (sockets.size === 0) {
                activeUsers.delete(userId);
            }
            return userId;
        }
    }
    return null;
};

export const getOnlineUserIds = (): string[] => {
    return Array.from(activeUsers.keys());
};

export const emitToUser = (userId: string, event: string, payload: unknown) => {
    if (!ioInstance) return;
    const sockets = activeUsers.get(String(userId));
    if (!sockets) return;
    sockets.forEach((socketId) => {
        ioInstance!.to(socketId).emit(event, payload);
    });
};

// Avisa a alumno y profesor que hubo un cambio en una reserva para refrescar Agenda y globitos
export const emitBookingRefresh = (studentId: string, tutorId: string, bookingId?: string) => {
    const payload = {
        bookingId: bookingId ? String(bookingId) : undefined,
        timestamp: Date.now()
    };
    emitToUser(String(studentId), "booking_updated", payload);
    emitToUser(String(tutorId), "booking_updated", payload);
};