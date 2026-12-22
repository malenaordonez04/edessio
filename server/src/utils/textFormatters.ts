const UPPERCASE_ACRONYMS = new Set([
    "CABA", "GBA", "UBA", "UTN", "UADE", "UP", "UCA", "CBC", "IGCSE", "IB", "SQL", "PHP", "HTML", "CSS", "JS"
]);

const LOWERCASE_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "da"]);

// Title Case seguro para nombres, ubicaciones y materias (ej: "palermo, caba" -> "Palermo, CABA")
export const capitalize = (value?: string | null): string => {
    if (!value) return "";
    const cleaned = value.trim().replace(/\s+/g, " ");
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

// Sentence Case para biografías y comentarios (no fuerza mayúscula en cada palabra)
export const capitalizeSentence = (value?: string | null): string => {
    if (!value) return "";
    const cleaned = value.trim();
    if (!cleaned) return "";
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};