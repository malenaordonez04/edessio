import React from "react";
import EdessioLogo from "../assets/icons/edessio_logo_lettering.svg";
import { Link } from "react-router-dom";

const Footer: React.FC = () => {
    return (
        <footer className="bg-gray-900 text-gray-400 py-8 mt-auto">
            <div className="w-full px-6 sm:px-10 flex flex-col sm:flex-row items-center justify-between gap-4">
            <Link to="/" className="flex items-center">
            <img
                src={EdessioLogo}
                alt="Logo de Edessio"
                className="h-8 sm:h-6 w-auto object-contain"
            />
            </Link>
            <p className="text-xs text-center sm:text-right">
            Copyright © 2026 Edessio. Todos los derechos reservados.
            </p>
            </div>
        </footer>
    );
};

export default Footer;