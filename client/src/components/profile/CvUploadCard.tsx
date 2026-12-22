import React, { useRef, useState } from "react";
import { useSelector } from "react-redux";
import axios from "axios";
import type { RootState } from "../../app/store";
import {
    MdUploadFile,
    MdCheckCircle,
    MdAccessTime,
    MdCancel,
    MdOpenInNew,
    MdDescription
} from "react-icons/md";
import { API_BASE_URL } from "../../config/api";

type VerificationStatus = "pending" | "approved" | "rejected";

interface CvUploadCardProps {
    cvUrl?: string;
    verificationStatus?: VerificationStatus;
    onUploaded?: (data: { cvUrl: string; verificationStatus: VerificationStatus }) => void;
}

const API_BASE = API_BASE_URL;
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const resolveFileUrl = (url?: string): string => {
    if (!url) return "";
    return url.startsWith("http") ? url : `${API_BASE}${url}`;
};

const CvUploadCard: React.FC<CvUploadCardProps> = ({
    cvUrl,
    verificationStatus,
    onUploaded
}) => {
    const { token } = useSelector((state: RootState) => state.auth);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const [uploading, setUploading] = useState(false);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

    const status: VerificationStatus = verificationStatus || "pending";
    const statusMeta =
        status === "approved"
            ? {
                  label: "Verificado por Edessio",
                  cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
                  Icon: MdCheckCircle
              }
            : status === "rejected"
            ? {
                  label: "Rechazado — subí uno nuevo",
                  cls: "bg-red-50 text-red-700 border-red-200",
                  Icon: MdCancel
              }
            : {
                  label: cvUrl ? "En revisión" : "Pendiente de carga",
                  cls: "bg-amber-50 text-amber-800 border-amber-200",
                  Icon: MdAccessTime
              };

    const StatusIcon = statusMeta.Icon;

    const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !token) return;

        setFeedback(null);

        if (file.size > MAX_SIZE_BYTES) {
            setFeedback({ type: "error", text: "El archivo supera el máximo permitido de 5 MB." });
            if (inputRef.current) inputRef.current.value = "";
            return;
        }

        const formData = new FormData();
        formData.append("cv", file);

        setUploading(true);
        try {
            const res = await axios.post(`${API_BASE}/api/profile/cv`, formData, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "multipart/form-data"
                }
            });
            setFeedback({ type: "success", text: res.data.message || "CV subido correctamente." });
            onUploaded?.({
                cvUrl: res.data.cvUrl,
                verificationStatus: res.data.verificationStatus
            });
        } catch (error: any) {
            setFeedback({
                type: "error",
                text: error.response?.data?.message || "No se pudo subir el archivo."
            });
        } finally {
            setUploading(false);
            if (inputRef.current) inputRef.current.value = "";
        }
    };

    const fullCvUrl = resolveFileUrl(cvUrl);

    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                        <MdDescription className="text-primary" /> Validación Docente (CV)
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                        Subí tu CV o comprobante académico (PDF, JPG, PNG o WEBP — máx. 5 MB) para que un administrador verifique tu perfil.
                    </p>
                </div>

                <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border self-start sm:self-center whitespace-nowrap ${statusMeta.cls}`}
                >
                    <StatusIcon className="h-4 w-4" />
                    {statusMeta.label}
                </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <input
                    ref={inputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    onChange={handleFileSelected}
                    className="hidden"
                />

                <button
                    type="button"
                    disabled={uploading}
                    onClick={() => inputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                    <MdUploadFile className="h-5 w-5" />
                    <span>{uploading ? "Subiendo..." : fullCvUrl ? "Reemplazar CV" : "Subir CV"}</span>
                </button>

                {fullCvUrl && (
                    <a
                        href={fullCvUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-50 text-primary border border-blue-100 text-xs font-semibold hover:bg-blue-100"
                    >
                        <MdOpenInNew className="h-4 w-4" />
                        <span>Ver mi CV actual</span>
                    </a>
                )}
            </div>

            {feedback && (
                <div
                    className={`p-3 rounded-xl text-xs font-medium border ${
                        feedback.type === "success"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-red-50 text-red-700 border-red-200"
                    }`}
                >
                    {feedback.text}
                </div>
            )}
        </div>
    );
};

export default CvUploadCard;