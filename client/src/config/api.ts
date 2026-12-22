const rawApiUrl = import.meta.env.VITE_API_URL || "http://localhost:5001";

// Quitamos barras finales por si la variable en el hosting termina en "/"
export const API_BASE_URL = rawApiUrl.replace(/\/+$/, "");