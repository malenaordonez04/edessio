import React from "react";
import { MdVerifiedUser } from "react-icons/md";

interface VerifiedBadgeProps {
    variant?: "icon" | "pill";
    label?: string;
    className?: string;
}

const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
    variant = "pill",
    label = "Verificado",
    className = ""
}) => {
    if (variant === "icon") {
        return (
            <span
                title="Profesor verificado por Edessio"
                aria-label="Profesor verificado por Edessio"
                className={`inline-flex items-center flex-shrink-0 text-emerald-600 ${className}`}
            >
                <MdVerifiedUser className="h-4 w-4" />
            </span>
        );
    }

    return (
        <span
            title="Documentación revisada y aprobada por Edessio"
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap ${className}`}
        >
            <MdVerifiedUser className="h-3.5 w-3.5 flex-shrink-0" />
            <span>{label}</span>
        </span>
    );
};

export default VerifiedBadge;