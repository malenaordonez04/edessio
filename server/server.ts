import express, { Express, Request, Response } from "express";
import dotenv from "dotenv";
import cors from "cors";
import connectDB from "./src/config/db";
import authRoutes from "./src/routes/auth.routes";
import tutorRoutes from "./src/routes/tutor.routes";
import profileRoutes from "./src/routes/profile.routes";
import reviewRoutes from "./src/routes/review.routes";
import subjectRoutes from "./src/routes/subject.routes";
import messageRoutes from "./src/routes/message.routes";
import bookingRoutes from "./src/routes/booking.routes";
import adminRoutes from "./src/routes/admin.routes";
import User from "./src/models/user.model";
import {
    setIO,
    registerUserSocket,
    unregisterSocket,
    getOnlineUserIds,
    emitToUser
} from "./src/utils/socketManager";
import Message from "./src/models/message.model";
import { Booking, ACTIVE_MATCH_STATUSES } from "./src/models/booking.model";

import { createServer } from "http";
import { Server } from "socket.io";

// 1. Cargamos las variables de entorno del archivo .env
dotenv.config();

const app: Express = express();
const port = Number(process.env.PORT) || 5001;

// Necesario detrás del proxy HTTPS de Render/Railway
app.set("trust proxy", 1);

// Acepta una URL o varias separadas por coma en CLIENT_URL y quita barras finales
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean);

const checkCorsOrigin = (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void
) => {
    // Permite peticiones sin Origin (health checks del hosting, Postman, curl)
    if (!origin) return callback(null, true);

    const normalizedOrigin = origin.replace(/\/+$/, "");
    if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
    }

    return callback(new Error(`Origen no permitido por CORS: ${origin}`));
};

// 2. Creamos un servidor HTTP que envuelve a Express para compartir el mismo puerto con Socket.io
const httpServer = createServer(app);

// 3. Configuramos Socket.io con la misma política CORS del frontend
const io = new Server(httpServer, {
    cors: {
        origin: checkCorsOrigin,
        methods: ["GET", "POST"],
        credentials: true
    }
});

const startServer = async () => {
    try {
        // 4. Esperamos a que MongoDB se conecte antes de abrir el puerto
        await connectDB();

        // Guardamos la instancia de io en socketManager para poder emitir desde los controladores
        setIO(io);

        // 5. Middlewares globales
        app.use(cors({ origin: checkCorsOrigin, credentials: true }));
        app.use(express.json());

        // Ruta de verificación rápida (health check)
        app.get("/", (_req: Request, res: Response) => {
            res.send("¡La API de Edessio está funcionando correctamente!");
        });

        // 6. Registro de rutas REST
        app.use("/api/auth", authRoutes);
        app.use("/api/tutors", tutorRoutes);
        app.use("/api/profile", profileRoutes);
        app.use("/api/reviews", reviewRoutes);
        app.use("/api/subjects", subjectRoutes);
        app.use("/api/messages", messageRoutes);
        app.use("/api/bookings", bookingRoutes);
        app.use("/api/admin", adminRoutes);

        // 7. Eventos en tiempo real con Socket.io (centralizados en socketManager)
        io.on("connection", (socket) => {
            console.log(`Usuario conectado al chat: ${socket.id}`);

            socket.on("register", (userId: string) => {
                if (userId) {
                    registerUserSocket(userId, socket.id);
                    console.log(`Usuario registrado en Socket.io: ID ${userId} -> Socket ${socket.id}`);
                    io.emit("online_users", getOnlineUserIds());
                }
            });

            // Envío de mensajes privados con reglas anti-bypass en el servidor
            socket.on("send_message", async (data: { sender: string; receiver: string; content: string }) => {
                try {
                    const senderId = String(data.sender || "");
                    const receiverId = String(data.receiver || "");
                    const content = String(data.content || "").trim();

                    if (!senderId || !receiverId || !content) return;

                    // Candado A: nadie puede enviarse mensajes a sí mismo
                    if (senderId === receiverId) {
                        socket.emit("message_error", { message: "No podés enviarte mensajes a vos mismo." });
                        return;
                    }

                    // Candado B (anti-bypass de comisión): solo con reserva confirmada y abonada
                    const hasMatch = await Booking.exists({
                        $or: [
                            { student: senderId, tutor: receiverId },
                            { student: receiverId, tutor: senderId }
                        ],
                        status: { $in: ACTIVE_MATCH_STATUSES }
                    });

                    if (!hasMatch) {
                        socket.emit("message_error", {
                            message: "El chat se habilita recién cuando la reserva esté confirmada y abonada."
                        });
                        return;
                    }

                    const newMessage = await Message.create({
                        sender: senderId,
                        receiver: receiverId,
                        content
                    });

                    await User.updateOne(
                        { _id: receiverId },
                        { $pull: { archivedContacts: senderId } }
                    );

                    emitToUser(receiverId, "receive_message", newMessage);
                    socket.emit("receive_message", newMessage);
                } catch (error) {
                    console.error("Error al enviar mensaje por socket:", error);
                }
            });

            socket.on("disconnect", () => {
                const removedUserId = unregisterSocket(socket.id);
                if (removedUserId) {
                    console.log(`Usuario desconectado: ID ${removedUserId}`);
                    io.emit("online_users", getOnlineUserIds());
                }
            });
        });

        // 8. Arrancamos el servidor híbrido en 0.0.0.0 para contenedores en la nube
        httpServer.listen(port, "0.0.0.0", () => {
            console.log(`Servidor (HTTP + Socket) funcionando en el puerto ${port}`);
        });
    } catch (error) {
        console.error("No se pudo iniciar el servidor", error);
        process.exit(1);
    }
};

startServer();