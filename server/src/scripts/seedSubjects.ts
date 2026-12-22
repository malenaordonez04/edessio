import dotenv from "dotenv";
import mongoose from "mongoose";
import Subject from "../models/subject.model";

dotenv.config();

// Catálogo curado de 68 materias organizadas por área
const SEED_SUBJECTS: string[] = [
    // Ciencias exactas y naturales
    "Matemática",
    "Álgebra",
    "Análisis Matemático",
    "Cálculo",
    "Geometría",
    "Probabilidad y Estadística",
    "Física",
    "Química",
    "Química Orgánica",
    "Bioquímica",
    "Biología",
    "Astronomía",

    // Tecnología e informática
    "Programación",
    "Python",
    "JavaScript",
    "TypeScript",
    "React",
    "Desarrollo Web",
    "Java",
    "C++",
    "SQL y Bases de Datos",
    "Ciencia de Datos",
    "Excel",
    "Informática",
    "Robótica",

    // Idiomas
    "Inglés",
    "Portugués",
    "Francés",
    "Italiano",
    "Alemán",
    "Español para extranjeros",
    "Chino Mandarín",
    "Japonés",
    "Latín",

    // Lengua, humanidades y ciencias sociales
    "Lengua",
    "Literatura",
    "Redacción Académica",
    "Historia",
    "Geografía",
    "Filosofía",
    "Psicología",
    "Sociología",
    "Ciencia Política",
    "Derecho",
    "Educación Cívica",
    "Comunicación Social",

    // Economía, negocios y contabilidad
    "Economía",
    "Microeconomía",
    "Macroeconomía",
    "Contabilidad",
    "Finanzas",
    "Administración de Empresas",
    "Marketing",

    // Arte, diseño y música
    "Dibujo y Pintura",
    "Diseño Gráfico",
    "Arquitectura",
    "Fotografía",
    "Música",
    "Teoría Musical",
    "Guitarra",
    "Piano",
    "Canto",

    // Salud, ingreso y apoyo general
    "Anatomía",
    "Fisiología",
    "Nutrición",
    "Apoyo Escolar",
    "Técnicas de Estudio",
    "CBC / Ingreso Universitario"
];

// Normaliza tildes, espacios y mayúsculas para no duplicar materias que ya existan
const normalizeSubjectKey = (text: string): string =>
    text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .toLowerCase()
        .trim();

const runSeed = async () => {
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
        throw new Error(
            "Falta definir MONGO_URI (o MONGODB_URI) en server/.env antes de correr el seed."
        );
    }

    await mongoose.connect(mongoUri);
    console.log("Conectado a MongoDB. Revisando materias existentes...");

    const existing = await Subject.find().select("name").lean();
    const existingKeys = new Set(
        (existing as any[]).map((s) => normalizeSubjectKey(String(s.name || "")))
    );

    const toInsert: { name: string }[] = [];
    const queuedKeys = new Set<string>();

    for (const rawName of SEED_SUBJECTS) {
        const cleanName = rawName.replace(/\s+/g, " ").trim();
        const key = normalizeSubjectKey(cleanName);
        if (!cleanName || existingKeys.has(key) || queuedKeys.has(key)) {
            continue;
        }
        queuedKeys.add(key);
        toInsert.push({ name: cleanName });
    }

    if (toInsert.length > 0) {
        await Subject.insertMany(toInsert);
        console.log(`Seed completado: ${toInsert.length} materias nuevas insertadas.`);
    } else {
        console.log("No hubo materias nuevas para agregar (ya estaban todas cargadas).");
    }

    const skipped = SEED_SUBJECTS.length - toInsert.length;
    console.log(`Omitidas por ya existir: ${skipped}`);
};

runSeed()
    .catch((error) => {
        console.error("Error ejecutando seed de materias:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await mongoose.disconnect();
    });