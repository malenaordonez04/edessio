import React, { useEffect, useState, useRef } from "react";
import { useSelector } from "react-redux";
import { io, Socket } from "socket.io-client";
import axios from "axios";
import { API_BASE_URL } from "../config/api";
import type { RootState } from "../app/store";
import {
    MdSend,
    MdChat,
    MdErrorOutline,
    MdClose,
    MdArchive,
    MdUnarchive,
    MdExpandMore,
    MdExpandLess
} from "react-icons/md";
import { capitalize } from "../utils/textFormatters";

interface Message {
    _id?: string;
    sender: string;
    receiver: string;
    content: string;
    createdAt?: string;
}

interface Contact {
    _id: string;
    name: string;
    profilePicture?: string;
    role: string;
}

interface ChatTabProps {
    currentUserId?: string;
}

const ChatTab: React.FC<ChatTabProps> = ({ currentUserId }) => {
    const { token, user } = useSelector((state: RootState) => state.auth);
    const myId = String(currentUserId || (user as any)?._id || (user as any)?.id || "");

    const [socket, setSocket] = useState<Socket | null>(null);
    const [conversations, setConversations] = useState<Contact[]>([]);
    const [archivedIds, setArchivedIds] = useState<string[]>([]);
    const [showArchived, setShowArchived] = useState(false);
    const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    const [newMessage, setNewMessage] = useState("");
    const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
    const [socketError, setSocketError] = useState("");
    const messagesEndRef = useRef<HTMLDivElement | null>(null);

    const pendingContactRef = useRef<Contact | null>(null);
    const pendingTutorIdRef = useRef<string | null>(null);

    useEffect(() => {
        if (!myId) return;
        const newSocket = io(API_BASE_URL);
        setSocket(newSocket);

        newSocket.on("connect", () => {
            newSocket.emit("register", myId);
        });

        newSocket.on("online_users", (users: string[]) => {
            setOnlineUsers(users);
        });

        return () => {
            newSocket.disconnect();
        };
    }, [myId]);

    useEffect(() => {
        let isCancelled = false;

        const pendingContactRaw = localStorage.getItem("activeChatContact");
        if (pendingContactRaw) {
            localStorage.removeItem("activeChatContact");
            try {
                pendingContactRef.current = JSON.parse(pendingContactRaw);
            } catch (e) {
                console.error("Error al leer activeChatContact:", e);
            }
        }

        const pendingTutorId = localStorage.getItem("activeChatTutorId");
        if (pendingTutorId) {
            localStorage.removeItem("activeChatTutorId");
            pendingTutorIdRef.current = pendingTutorId;
        }

        const fetchConversations = async () => {
            if (!token) return;
            const authConfig = { headers: { Authorization: `Bearer ${token}` } };

            try {
                const res = await axios.get(API_BASE_URL + "/api/messages/conversations", authConfig);
                if (isCancelled) return;

                let loadedArchived: string[] = [];
                try {
                    const archRes = await axios.get(API_BASE_URL + "/api/messages/archived", authConfig);
                    if (Array.isArray(archRes.data)) {
                        loadedArchived = archRes.data.map(String);
                    }
                } catch {
                    // Si la ruta /archived aún no está registrada, sigue mostrando las conversaciones normalmente
                }

                if (isCancelled) return;
                setArchivedIds(loadedArchived);

                let chats: Contact[] = Array.isArray(res.data) ? res.data : [];
                let contactToSelect: Contact | null = null;

                if (pendingContactRef.current) {
                    const targetContact = pendingContactRef.current;
                    const existingChat = chats.find((c) => c._id === targetContact._id);
                    if (existingChat) {
                        contactToSelect = existingChat;
                    } else {
                        chats = [targetContact, ...chats];
                        contactToSelect = targetContact;
                    }
                } else if (pendingTutorIdRef.current) {
                    const tutorId = pendingTutorIdRef.current;
                    const existingChat = chats.find((c) => c._id === tutorId);
                    if (existingChat) {
                        contactToSelect = existingChat;
                    } else {
                        const tutorRes = await axios.get(`${API_BASE_URL}/api/tutors/${tutorId}`);
                        if (isCancelled) return;

                        if (tutorRes.data) {
                            const newContact: Contact = {
                                _id: tutorRes.data._id,
                                name: tutorRes.data.name,
                                profilePicture: tutorRes.data.profilePicture,
                                role: "tutor"
                            };
                            chats = [newContact, ...chats];
                            contactToSelect = newContact;
                        }
                    }
                }

                setConversations(chats);

                if (contactToSelect) {
                    setSelectedContact(contactToSelect);
                    if (loadedArchived.includes(contactToSelect._id)) {
                        setShowArchived(true);
                    }
                } else {
                    const firstActive = chats.find((c) => !loadedArchived.includes(c._id));
                    if (firstActive) {
                        setSelectedContact((prev) => prev || firstActive);
                    }
                }
            } catch (error) {
                console.error("Error al cargar conversaciones:", error);
            }
        };

        fetchConversations();

        return () => {
            isCancelled = true;
        };
    }, [token]);

    useEffect(() => {
        const fetchMessages = async () => {
            if (!token || !selectedContact) return;
            setSocketError("");
            try {
                const res = await axios.get(`${API_BASE_URL}/api/messages/${selectedContact._id}`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                setMessages(res.data);
            } catch (error) {
                console.error("Error al cargar historial de mensajes:", error);
            }
        };
        fetchMessages();
    }, [token, selectedContact]);

    useEffect(() => {
        if (!socket) return;

        const handleReceiveMessage = (message: Message) => {
            // Si me llega un mensaje nuevo en un chat archivado, vuelve solo a la lista principal
            // (coincide con el $pull que hace el servidor sobre receiverId)
            if (String(message.receiver) === myId) {
                const senderId = String(message.sender);
                setArchivedIds((prev) => prev.filter((id) => id !== senderId));
            }

            if (
                selectedContact &&
                (String(message.sender) === String(selectedContact._id) ||
                    String(message.receiver) === String(selectedContact._id))
            ) {
                setMessages((prev) => [...prev, message]);
                setConversations((prev) =>
                    prev.some((c) => c._id === selectedContact._id) ? prev : [selectedContact, ...prev]
                );
                pendingContactRef.current = null;
                pendingTutorIdRef.current = null;
                setSocketError("");
            }
        };

        const handleMessageError = (payload: { message?: string }) => {
            setSocketError(payload?.message || "No se pudo enviar el mensaje.");
        };

        socket.on("receive_message", handleReceiveMessage);
        socket.on("message_error", handleMessageError);

        return () => {
            socket.off("receive_message", handleReceiveMessage);
            socket.off("message_error", handleMessageError);
        };
    }, [socket, selectedContact, myId]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

    const handleSendMessage = (e: React.FormEvent) => {
        e.preventDefault();
        if (!newMessage.trim() || !selectedContact || !myId || !socket) return;

        setSocketError("");
        socket.emit("send_message", {
            sender: myId,
            receiver: selectedContact._id,
            content: newMessage.trim()
        });

        setNewMessage("");
    };

    const handleToggleArchive = async (contact: Contact, archive: boolean, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (!token) return;

        try {
            const res = await axios.patch(
                `${API_BASE_URL}/api/messages/archived/${contact._id}`,
                { archived: archive },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            const nextArchived: string[] = Array.isArray(res.data)
                ? res.data.map(String)
                : archive
                ? [...archivedIds, contact._id]
                : archivedIds.filter((id) => id !== contact._id);

            setArchivedIds(nextArchived);

            if (archive && selectedContact?._id === contact._id) {
                const nextActive = conversations.find(
                    (c) => c._id !== contact._id && !nextArchived.includes(c._id)
                );
                setSelectedContact(nextActive || null);
                setMessages([]);
            }
        } catch (error) {
            console.error("Error al archivar/desarchivar conversación:", error);
            setSocketError("No se pudo actualizar el estado de la conversación.");
        }
    };

    const activeConversations = conversations.filter((c) => !archivedIds.includes(c._id));
    const archivedConversations = conversations.filter((c) => archivedIds.includes(c._id));

    const isSelectedContactOnline = selectedContact ? onlineUsers.includes(selectedContact._id) : false;
    const isSelectedArchived = selectedContact ? archivedIds.includes(selectedContact._id) : false;

    const renderContactRow = (contact: Contact, isArchivedRow: boolean) => {
        const isOnline = onlineUsers.includes(contact._id);
        return (
            <div
                key={contact._id}
                onClick={() => {
                    pendingContactRef.current = null;
                    pendingTutorIdRef.current = null;
                    setSelectedContact(contact);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                        pendingContactRef.current = null;
                        pendingTutorIdRef.current = null;
                        setSelectedContact(contact);
                    }
                }}
                className={`group w-full p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    selectedContact?._id === contact._id
                        ? "bg-blue-50/80 border-l-4 border-primary"
                        : isArchivedRow
                        ? "bg-gray-50/80 hover:bg-gray-100/80"
                        : "hover:bg-gray-100/60 bg-white"
                }`}
            >
                <div className="flex items-center gap-3 min-w-0">
                    <div className="relative flex-shrink-0">
                        <img
                            src={
                                contact.profilePicture ||
                                `https://ui-avatars.com/api/?name=${encodeURIComponent(contact.name)}&background=random`
                            }
                            alt={contact.name}
                            className="h-11 w-11 rounded-full object-cover border border-gray-200"
                        />
                        <span
                            className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${
                                isOnline ? "bg-green-500" : "bg-gray-300"
                            }`}
                        />
                    </div>
                    <div className="overflow-hidden">
                        <p className="font-bold text-gray-900 text-sm truncate">
                            {capitalize(contact.name)}
                        </p>
                        <p className="text-xs text-gray-500">
                            {contact.role === "tutor" ? "Profesor" : "Estudiante"}
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={(e) => handleToggleArchive(contact, !isArchivedRow, e)}
                    title={isArchivedRow ? "Desarchivar chat" : "Archivar chat"}
                    aria-label={isArchivedRow ? "Desarchivar chat" : "Archivar chat"}
                    className="p-1.5 rounded-full text-gray-400 hover:text-primary hover:bg-blue-50 transition-colors cursor-pointer flex-shrink-0 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"
                >
                    {isArchivedRow ? (
                        <MdUnarchive className="h-4 w-4" />
                    ) : (
                        <MdArchive className="h-4 w-4" />
                    )}
                </button>
            </div>
        );
    };

    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden flex flex-col md:flex-row h-[600px]">
            {/* Lista de conversaciones (incluye acordeón "Archivados" adentro) */}
            <div className="w-full md:w-1/3 border-r border-gray-100 flex flex-col bg-gray-50/50">
                <div className="p-4 border-b border-gray-100 bg-white">
                    <h2 className="font-bold text-gray-800 flex items-center gap-2">
                        <MdChat className="text-primary" /> Mensajes
                    </h2>
                </div>

                <div className="overflow-y-auto flex-grow divide-y divide-gray-100">
                    {conversations.length === 0 ? (
                        <div className="p-6 text-center text-gray-400 text-sm">
                            No tenés conversaciones activas todavía. El chat se habilita cuando confirmás y abonás una clase.
                        </div>
                    ) : (
                        <>
                            {activeConversations.length === 0 && (
                                <div className="p-5 text-center text-gray-400 text-xs">
                                    Todos tus chats están archivados.
                                </div>
                            )}

                            {activeConversations.map((contact) => renderContactRow(contact, false))}

                            {/* Acordeón colapsable dentro del mismo panel */}
                            {archivedConversations.length > 0 && (
                                <div className="bg-gray-50">
                                    <button
                                        type="button"
                                        onClick={() => setShowArchived((prev) => !prev)}
                                        className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-gray-500 hover:bg-gray-100 transition-colors cursor-pointer"
                                    >
                                        <span className="inline-flex items-center gap-2">
                                            <MdArchive className="h-4 w-4 text-gray-400" />
                                            <span>Archivados ({archivedConversations.length})</span>
                                        </span>
                                        {showArchived ? (
                                            <MdExpandLess className="h-4 w-4" />
                                        ) : (
                                            <MdExpandMore className="h-4 w-4" />
                                        )}
                                    </button>
                                    {showArchived && (
                                        <div className="divide-y divide-gray-100 border-t border-gray-100">
                                            {archivedConversations.map((contact) =>
                                                renderContactRow(contact, true)
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Ventana de chat */}
            <div className="w-full md:w-2/3 flex flex-col bg-white h-full">
                {selectedContact ? (
                    <>
                        <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-3 bg-white shadow-2xs">
                            <div className="flex items-center gap-3 min-w-0">
                                <img
                                    src={
                                        selectedContact.profilePicture ||
                                        `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedContact.name)}&background=random`
                                    }
                                    alt={selectedContact.name}
                                    className="h-10 w-10 rounded-full object-cover border border-gray-200 flex-shrink-0"
                                />
                                <div className="min-w-0">
                                    <h3 className="font-bold text-gray-900 text-sm truncate">
                                        {capitalize(selectedContact.name)}
                                    </h3>
                                    {isSelectedContactOnline ? (
                                        <p className="text-xs text-green-600 font-medium flex items-center gap-1.5">
                                            <span className="h-2 w-2 rounded-full bg-green-500"></span>
                                            En línea
                                        </p>
                                    ) : (
                                        <p className="text-xs text-gray-400 font-medium flex items-center gap-1.5">
                                            <span className="h-2 w-2 rounded-full bg-gray-300"></span>
                                            Desconectado
                                        </p>
                                    )}
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => handleToggleArchive(selectedContact, !isSelectedArchived)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-gray-600 bg-gray-100 hover:bg-blue-50 hover:text-primary transition-colors cursor-pointer flex-shrink-0"
                            >
                                {isSelectedArchived ? (
                                    <>
                                        <MdUnarchive className="h-4 w-4" />
                                        <span className="hidden sm:inline">Desarchivar</span>
                                    </>
                                ) : (
                                    <>
                                        <MdArchive className="h-4 w-4" />
                                        <span className="hidden sm:inline">Archivar</span>
                                    </>
                                )}
                            </button>
                        </div>

                        <div className="flex-grow p-4 overflow-y-auto space-y-3 bg-gray-50/30">
                            {messages.length === 0 ? (
                                <div className="text-center text-gray-400 text-sm mt-20">
                                    Iniciá la conversación con {capitalize(selectedContact.name)} enviando un mensaje abajo.
                                </div>
                            ) : (
                                messages.map((msg, index) => {
                                    const isMe = String(msg.sender) === myId;
                                    return (
                                        <div
                                            key={msg._id || index}
                                            className={`flex ${isMe ? "justify-end" : "justify-start"}`}
                                        >
                                            <div
                                                className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm shadow-2xs ${
                                                    isMe
                                                        ? "bg-primary text-white rounded-br-none"
                                                        : "bg-white text-gray-800 border border-gray-100 rounded-bl-none"
                                                }`}
                                            >
                                                <p className="break-words">{msg.content}</p>
                                                <span
                                                    className={`block text-[10px] mt-1 text-right ${
                                                        isMe ? "text-blue-100" : "text-gray-400"
                                                    }`}
                                                >
                                                    {msg.createdAt
                                                        ? new Date(msg.createdAt).toLocaleTimeString([], {
                                                              hour: "2-digit",
                                                              minute: "2-digit"
                                                          })
                                                        : ""}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                            <div ref={messagesEndRef} />
                        </div>

                        {socketError && (
                            <div className="mx-3 mt-2 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5">
                                    <MdErrorOutline className="h-4 w-4 flex-shrink-0" />
                                    {socketError}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setSocketError("")}
                                    className="p-0.5 hover:bg-red-100 rounded-full cursor-pointer"
                                    aria-label="Cerrar aviso"
                                >
                                    <MdClose className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        )}

                        <form onSubmit={handleSendMessage} className="p-3 border-t border-gray-100 bg-white flex gap-2">
                            <input
                                type="text"
                                placeholder="Escribe un mensaje..."
                                value={newMessage}
                                onChange={(e) => {
                                    setNewMessage(e.target.value);
                                    if (socketError) setSocketError("");
                                }}
                                className="flex-grow px-4 py-2.5 text-sm bg-gray-50 border border-gray-200 rounded-full focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            <button
                                type="submit"
                                aria-label="Enviar mensaje"
                                className="bg-primary text-white p-2.5 rounded-full hover:opacity-90 transition-opacity flex items-center justify-center cursor-pointer"
                            >
                                <MdSend className="h-5 w-5" />
                            </button>
                        </form>
                    </>
                ) : (
                    <div className="flex-grow flex items-center justify-center text-gray-400 text-sm p-6 text-center">
                        Seleccioná una conversación de la izquierda para comenzar a chatear.
                    </div>
                )}
            </div>
        </div>
    );
};

export default ChatTab;