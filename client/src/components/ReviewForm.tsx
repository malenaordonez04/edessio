import React, { useState } from "react";
import { FaStar } from "react-icons/fa";
import axios from "axios";
import { useSelector } from "react-redux";
import type { RootState } from "../app/store";
import { API_BASE_URL } from "../config/api";

type ReviewFormProps = {
    tutorId: string;
    onReviewSubmit: () => void;
};

const ReviewForm: React.FC<ReviewFormProps> = ({ tutorId, onReviewSubmit }) => {
    const { token } = useSelector((state: RootState) => state.auth);
    const [rating, setRating] = useState(0);
    const [hover, setHover] = useState(0);
    const [comment, setComment] = useState("");
    const [message, setMessage] = useState("");
    const [messageType, setMessageType] = useState<"success" | "error" | "">("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (rating === 0 && !comment.trim()) {
            setMessage("Por favor, seleccioná una calificación o escribí un comentario.");
            setMessageType("error");
            return;
        }

        try {
            const config = { headers: { Authorization: `Bearer ${token}` } };
            const reviewData = { tutorId, rating, comment: comment.trim() };
            await axios.post(API_BASE_URL + "/api/reviews", reviewData, config);
            setMessage("¡Gracias por tu reseña!");
            setMessageType("success");
            setRating(0);
            setComment("");
            onReviewSubmit();

            setTimeout(() => {
                setMessage("");
                setMessageType("");
            }, 3500);
        } catch (error) {
            const backendMessage =
                axios.isAxiosError(error) && error.response?.data?.message
                    ? error.response.data.message
                    : "Error al enviar la reseña. Intentá nuevamente.";
            setMessage(backendMessage);
            setMessageType("error");
        }
    };

    return (
        <div className="w-full max-w-2xl mx-auto py-2">
            <h3 className="text-xl sm:text-2xl font-bold text-gray-900 text-center">
                ¿Querés dejar tu reseña?
            </h3>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <div className="flex items-center justify-center">
                    {[...Array(5)].map((_, index) => {
                        const starValue = index + 1;
                        return (
                            <label key={starValue} className="cursor-pointer p-1">
                                <input
                                    type="radio"
                                    name="rating"
                                    value={starValue}
                                    onClick={() => setRating(starValue)}
                                    className="hidden"
                                />
                                <FaStar
                                    size={28}
                                    color={starValue <= (hover || rating) ? "#ffc107" : "#e4e5e9"}
                                    onMouseEnter={() => setHover(starValue)}
                                    onMouseLeave={() => setHover(0)}
                                />
                            </label>
                        );
                    })}

                    {rating > 0 && (
                        <button
                            type="button"
                            onClick={() => setRating(0)}
                            className="ml-3 text-xs font-medium text-gray-500 hover:text-red-500 cursor-pointer"
                        >
                            Limpiar
                        </button>
                    )}
                </div>

                <div>
                    <textarea
                        name="comment"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Escribí tu comentario acá... (opcional)"
                        rows={3}
                        className="w-full p-4 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-secondary resize-none"
                    />
                </div>

                <div className="flex justify-center">
                    <button
                        type="submit"
                        className="w-full sm:w-auto px-8 py-3 rounded-full bg-primary text-white font-semibold text-sm hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
                    >
                        Enviar Reseña
                    </button>
                </div>

                {message && (
                    <div
                        className={`p-3.5 rounded-xl text-sm font-medium text-center ${
                            messageType === "success"
                                ? "bg-green-50 text-green-700 border border-green-200"
                                : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                    >
                        {message}
                    </div>
                )}
            </form>
        </div>
    );
};

export default ReviewForm;