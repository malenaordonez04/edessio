const UPPERCASE_ACRONYMS = new Set([
    "CABA", "GBA", "UBA", "UTN", "UADE", "UP", "UCA", "CBC", "IGCSE", "IB", "SQL", "PHP", "HTML", "CSS", "JS"
]);

const LOWERCASE_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "da"]);

// Title Case para nombres, ubicaciones y materias
// Ej: "juan pérez" -> "Juan Pérez" | "palermo, caba" -> "Palermo, CABA" | "maría de la cruz" -> "María de la Cruz"
export const capitalize = (str?: string | null): string => {
    if (!str) return "";
    const cleaned = str.trim().replace(/\s+/g, " ");
    if (!cleaned) return "";

    return cleaned
        .split(" ")
        .map((rawWord, index) => {
            const match = rawWord.match(/^([^.,;:!?()]+)([.,;:!?()]*)$/);
            if (!match) return rawWord;
            const [, core, trailing] = match;

            const upper = core.toUpperCase();
            if (UPPERCASE_ACRONYMS.has(upper)) {
                return `${upper}${trailing}`;
            }

            const lower = core.toLowerCase();
            if (index > 0 && LOWERCASE_WORDS.has(lower)) {
                return `${lower}${trailing}`;
            }

            const capitalized = lower
                .split("-")
                .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
                .join("-");

            return `${capitalized}${trailing}`;
        })
        .join(" ");
};

// Sentence Case para biografías y reseñas (capitaliza el inicio y cada oración nueva)
export const capitalizeSentence = (str?: string | null): string => {
    if (!str) return "";
    const cleaned = str.trim();
    if (!cleaned) return "";

    return cleaned.replace(
        /(^|[.!?]+\s+|\n+\s*)([¡¿]*)([a-záéíóúüñ])/g,
        (_match, prefix: string, opener: string, letter: string) =>
            `${prefix}${opener}${letter.toUpperCase()}`
    );
};

export type Modality = "in-person" | "remote" | "hybrid";

export const translateModality = (modality?: Modality): string => {
    if (!modality) return "No especificada";

    switch (modality) {
        case "in-person":
            return "Presencial";
        case "hybrid":
            return "Híbrido";
        case "remote":
            return "Online";
        default:
            return "No especificada";
    }
};