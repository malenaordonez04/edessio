import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { MdArrowBack, MdHome, MdSearch } from "react-icons/md";

const NotFoundPage: React.FC = () => {
    const navigate = useNavigate();

    return (
        <section className="relative overflow-hidden bg-slate-50 py-20 sm:py-28 px-4">
            <div
                className="absolute inset-0 opacity-45 pointer-events-none"
                style={{
                    backgroundImage: "radial-gradient(#cbd5e1 1.25px, transparent 1.25px)",
                    backgroundSize: "24px 24px"
                }}
            />

            <div className="relative container mx-auto max-w-2xl text-center">
                <div className="bg-white border border-gray-200/80 rounded-3xl p-8 sm:p-12 shadow-sm space-y-6">
                    <div className="inline-flex items-center gap-2 bg-slate-100 text-primary px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider">
                        <span className="h-2 w-2 rounded-full bg-secondary" />
                        <span>Error 404</span>
                    </div>

                    <div className="space-y-2">
                        <p className="text-6xl sm:text-7xl font-black tracking-tight text-primary">
                            404
                        </p>
                        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">
                            Esta página no existe o se movió
                        </h1>
                        <p className="text-sm sm:text-base text-gray-600 max-w-md mx-auto leading-relaxed">
                            Revisá la dirección escrita o volvé a la pantalla principal para seguir buscando profesores en Edessio.
                        </p>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                        <Link
                            to="/"
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-primary text-white font-semibold text-sm hover:opacity-90 transition-opacity shadow-sm"
                        >
                            <MdHome className="h-4 w-4" />
                            <span>Ir al inicio</span>
                        </Link>

                        <Link
                            to="/find-tutor"
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-gray-200 bg-white text-gray-800 font-semibold text-sm hover:border-primary hover:text-primary transition-colors"
                        >
                            <MdSearch className="h-4 w-4" />
                            <span>Explorar profesores</span>
                        </Link>

                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-gray-600 hover:text-primary font-medium text-sm transition-colors cursor-pointer"
                        >
                            <MdArrowBack className="h-4 w-4" />
                            <span>Volver</span>
                        </button>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default NotFoundPage;