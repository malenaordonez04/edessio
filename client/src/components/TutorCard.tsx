import React from "react";
import { Link } from "react-router-dom";
import { MdArrowForward, MdVideocam, MdLocationOn } from "react-icons/md";
import type { Tutor } from "../types";
import { translateModality, capitalize } from "../utils/textFormatters";
import StarRating from "./StarRating";
import VerifiedBadge from "./VerifiedBadge";

type TutorCardProps = {
    tutor: Tutor;
};

const TutorCard: React.FC<TutorCardProps> = ({ tutor }) => {
    const isRemote = tutor.modality === "remote";
    const averageRating = tutor.averageRating || 0;
    const reviewCount = tutor.reviewCount || 0;

    return (
        <div className="group h-full bg-white border border-gray-200 rounded-2xl shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between overflow-hidden">
            <div>
                {/* Foto superior con alto fijo (h-64) y object-cover para no deformar la imagen */}
                <div className="w-full h-64 bg-gray-100 overflow-hidden">
                    <img
                        src={
                            tutor.profilePicture ||
                            `https://ui-avatars.com/api/?name=${encodeURIComponent(tutor.name)}&size=400&background=random`
                        }
                        alt={`Foto de perfil de ${tutor.name}`}
                        className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    />
                </div>

                {/* CONTENIDO DE LA CARD */}
                <div className="p-5 flex flex-col gap-3.5">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <h3 className="text-lg font-bold text-gray-900 group-hover:text-primary transition-colors truncate">
                                    {capitalize(tutor.name)}
                                </h3>
                                {tutor.verificationStatus === "approved" && (
                                    <VerifiedBadge variant="icon" />
                                )}
                            </div>
                            <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5 truncate">
                                {isRemote ? (
                                    <MdVideocam className="text-primary flex-shrink-0" />
                                ) : (
                                    <MdLocationOn className="text-primary flex-shrink-0" />
                                )}
                                <span className="truncate">
                                    {translateModality(tutor.modality)}
                                    {tutor.location && !isRemote ? ` · ${capitalize(tutor.location)}` : ""}
                                </span>
                            </p>
                        </div>

                        <span className="bg-green-50 text-green-700 font-bold text-sm px-3 py-1 rounded-full whitespace-nowrap flex-shrink-0">
                            ${tutor.price?.toLocaleString("es-AR") || 0}/h
                        </span>
                    </div>

                    {/* Píldoras de materias */}
                    <div className="flex gap-1.5 flex-wrap">
                        {tutor.subjects &&
                            tutor.subjects.slice(0, 3).map((subject: any) => {
                                const subjectName = typeof subject === "string" ? subject : subject.name;
                                const subjectKey = typeof subject === "string" ? subject : subject._id;

                                return (
                                    <span
                                        key={subjectKey}
                                        className="bg-blue-50 text-primary text-xs font-semibold px-2.5 py-0.5 rounded-full"
                                    >
                                        {capitalize(subjectName)}
                                    </span>
                                );
                            })}

                        {tutor.subjects && tutor.subjects.length > 3 && (
                            <span className="bg-gray-100 text-gray-600 text-xs font-semibold px-2.5 py-0.5 rounded-full">
                                +{tutor.subjects.length - 3}
                            </span>
                        )}
                    </div>

                    {/* Biografía limitada a 2 líneas */}
                    <p className="text-sm text-gray-600 line-clamp-2">
                        {tutor.bio || "Profesor particular disponible para clases personalizadas."}
                    </p>
                </div>
            </div>

            {/* PIE DE TARJETA */}
            <div className="px-5 pb-5">
                <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                    <div className="flex items-center gap-1.5">
                        <StarRating rating={averageRating} />
                        {reviewCount > 0 ? (
                            <span className="text-gray-600 text-xs font-medium">
                                {averageRating.toFixed(1)} <span className="text-gray-400">({reviewCount})</span>
                            </span>
                        ) : (
                            <span className="text-gray-400 text-xs">Sin reseñas</span>
                        )}
                    </div>

                    <Link
                        to={`/tutor/${tutor._id}`}
                        className="text-sm font-semibold text-primary group-hover:text-secondary transition-colors flex items-center gap-1"
                    >
                        <span>Ver perfil</span>
                        <MdArrowForward />
                    </Link>
                </div>
            </div>
        </div>
    );
};

export default TutorCard;