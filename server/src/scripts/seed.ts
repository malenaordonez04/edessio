import path from "path";
import dotenv from "dotenv";
import mongoose, { Types } from "mongoose";
import bcrypt from "bcryptjs";

import User, { type TeachingModality, type VerificationStatus } from "../models/user.model";
import Subject from "../models/subject.model";
import {
    Availability,
    Booking,
    type BookingStatus,
    type IDaySchedule
} from "../models/booking.model";
import { Payment, type PayoutStatus } from "../models/payment.model";
import Review from "../models/review.model";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config();

const DEMO_DOMAIN = "@demo.edessio.com";
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "Edessio123";
const COMMISSION_RATE = 0.2;
const CONFIRM_WINDOW_HOURS = 48;

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

interface ExistingSubject {
    _id: Types.ObjectId;
    name: string;
}

interface TutorSeed {
    name: string;
    email: string;
    location: string;
    modality: TeachingModality;
    bio: string;
    desiredSubjects: string[];
    price: number;
    verificationStatus: VerificationStatus;
    avatarBg: string;
    schedule: IDaySchedule[];
    payoutInfo: {
        accountHolder: string;
        cuitCuil: string;
        cbuOrCvu: string;
        alias: string;
        bankName: string;
    };
}

interface StudentSeed {
    name: string;
    email: string;
    bio: string;
    avatarBg: string;
}

const buildAvatar = (name: string, bg: string, color = "FFFFFF"): string =>
    `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&size=256&background=${bg}&color=${color}&bold=true`;

const normalizeText = (str: string): string =>
    str
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();

const TUTORS_DATA: TutorSeed[] = [
    {
        name: "Martín Gómez",
        email: `martin.gomez${DEMO_DOMAIN}`,
        location: "",
        modality: "remote",
        bio: "Ingeniero en formación con 5 años preparando alumnos para parciales y finales de Análisis, Álgebra y Matemática de ingreso. Clases prácticas con ejercicios tipo examen.",
        desiredSubjects: ["Matemática", "Análisis Matemático", "Álgebra"],
        price: 12500,
        verificationStatus: "approved",
        avatarBg: "0A2538",
        schedule: [
            { day: "Lunes", slots: ["09:00", "11:00", "14:00", "16:00", "18:00"] },
            { day: "Martes", slots: ["10:00", "12:00", "15:00", "17:00", "19:00"] },
            { day: "Miércoles", slots: ["09:00", "11:00", "14:00", "16:00", "18:00"] },
            { day: "Jueves", slots: ["10:00", "13:00", "15:00", "18:00"] },
            { day: "Viernes", slots: ["09:00", "11:00", "15:00", "17:00"] },
            { day: "Sábado", slots: ["10:00", "12:00", "14:00"] }
        ],
        payoutInfo: {
            accountHolder: "Martín Gómez",
            cuitCuil: "20345678912",
            cbuOrCvu: "0000003100045123890124",
            alias: "martin.gomez.mp",
            bankName: "Mercado Pago"
        }
    },
    {
        name: "Sofía Fernández",
        email: `sofia.fernandez${DEMO_DOMAIN}`,
        location: "Palermo, CABA",
        modality: "hybrid",
        bio: "Profesora de Inglés (nivel C2) y estudiante avanzada de Historia. Preparo exámenes internacionales (FCE, CAE, IELTS) y clases de conversación dinámicas.",
        desiredSubjects: ["Inglés", "Historia"],
        price: 14000,
        verificationStatus: "approved",
        avatarBg: "164E63",
        schedule: [
            { day: "Lunes", slots: ["10:00", "12:00", "15:00", "17:00", "19:00"] },
            { day: "Martes", slots: ["09:00", "11:00", "14:00", "16:00", "18:00"] },
            { day: "Miércoles", slots: ["10:00", "12:00", "15:00", "18:00"] },
            { day: "Jueves", slots: ["09:00", "11:00", "14:00", "17:00"] },
            { day: "Viernes", slots: ["10:00", "13:00", "16:00", "18:00"] },
            { day: "Sábado", slots: ["11:00", "13:00"] }
        ],
        payoutInfo: {
            accountHolder: "Sofía Fernández",
            cuitCuil: "27368912456",
            cbuOrCvu: "0070123430004056789123",
            alias: "sofia.fer.galicia",
            bankName: "Banco Galicia"
        }
    },
    {
        name: "Lucas Pereyra",
        email: `lucas.pereyra${DEMO_DOMAIN}`,
        location: "",
        modality: "remote",
        bio: "Desarrollador full-stack y ayudante de cátedra. Te ayudo a destrabar trabajos prácticos, algoritmos, Python, TypeScript, bases de datos y Estadística aplicada.",
        desiredSubjects: ["Programación", "Estadística"],
        price: 16000,
        verificationStatus: "approved",
        avatarBg: "0F172A",
        schedule: [
            { day: "Lunes", slots: ["14:00", "16:00", "18:00", "20:00"] },
            { day: "Martes", slots: ["10:00", "14:00", "16:00", "18:00", "20:00"] },
            { day: "Miércoles", slots: ["14:00", "16:00", "18:00", "19:00"] },
            { day: "Jueves", slots: ["10:00", "14:00", "16:00", "18:00", "20:00"] },
            { day: "Viernes", slots: ["11:00", "15:00", "17:00", "19:00"] },
            { day: "Sábado", slots: ["10:00", "12:00", "15:00"] }
        ],
        payoutInfo: {
            accountHolder: "Lucas Pereyra",
            cuitCuil: "20319874563",
            cbuOrCvu: "1430001713004567891234",
            alias: "lucas.pereyra.bru",
            bankName: "Brubank"
        }
    },
    {
        name: "Valentina Ruiz",
        email: `valentina.ruiz${DEMO_DOMAIN}`,
        location: "Belgrano, CABA",
        modality: "in-person",
        bio: "Licenciada en Ciencias Químicas con experiencia en secundaria, CBC y primer año universitario. Explicaciones claras con guías paso a paso para Física y Química.",
        desiredSubjects: ["Física", "Química", "Matemática"],
        price: 11500,
        verificationStatus: "approved",
        avatarBg: "0284C7",
        schedule: [
            { day: "Lunes", slots: ["09:00", "11:00", "15:00", "17:00"] },
            { day: "Martes", slots: ["10:00", "12:00", "15:00", "18:00"] },
            { day: "Miércoles", slots: ["09:00", "11:00", "14:00", "17:00"] },
            { day: "Jueves", slots: ["10:00", "14:00", "16:00", "18:00"] },
            { day: "Viernes", slots: ["09:00", "12:00", "15:00", "17:00"] },
            { day: "Sábado", slots: ["10:00", "12:00"] }
        ],
        payoutInfo: {
            accountHolder: "Valentina Ruiz",
            cuitCuil: "27381234569",
            cbuOrCvu: "0720099188000034567890",
            alias: "valen.ruiz.edessio",
            bankName: "Santander"
        }
    },
    {
        name: "Tomás Benítez",
        email: `tomas.benitez${DEMO_DOMAIN}`,
        location: "San Isidro, GBA",
        modality: "hybrid",
        bio: "Contador público y docente universitario. Asiento contable, estados financieros, costos, micro y macroeconomía explicados con casos concretos.",
        desiredSubjects: ["Contabilidad", "Economía"],
        price: 13000,
        verificationStatus: "approved",
        avatarBg: "1E3A5F",
        schedule: [
            { day: "Lunes", slots: ["09:00", "11:00", "16:00", "18:00"] },
            { day: "Martes", slots: ["10:00", "14:00", "16:00", "19:00"] },
            { day: "Miércoles", slots: ["09:00", "12:00", "15:00", "18:00"] },
            { day: "Jueves", slots: ["10:00", "13:00", "16:00", "18:00"] },
            { day: "Viernes", slots: ["09:00", "11:00", "15:00", "17:00"] },
            { day: "Sábado", slots: ["10:00", "12:00", "14:00"] }
        ],
        payoutInfo: {
            accountHolder: "Tomás Benítez",
            cuitCuil: "23334567899",
            cbuOrCvu: "0000076500000045678123",
            alias: "tomas.benitez.uala",
            bankName: "Ualá"
        }
    },
    {
        name: "Camila Herrera",
        email: `camila.herrera${DEMO_DOMAIN}`,
        location: "",
        modality: "remote",
        bio: "Bioquímica con foco en Biología Celular, Genética y Química Orgánica. Preparo ingresantes a Medicina, Odontología y carreras afines con material visual.",
        desiredSubjects: ["Biología", "Química"],
        price: 10500,
        verificationStatus: "approved",
        avatarBg: "0369A1",
        schedule: [
            { day: "Lunes", slots: ["09:00", "11:00", "14:00", "17:00"] },
            { day: "Martes", slots: ["10:00", "12:00", "15:00", "18:00"] },
            { day: "Miércoles", slots: ["09:00", "13:00", "16:00", "18:00"] },
            { day: "Jueves", slots: ["10:00", "14:00", "17:00", "19:00"] },
            { day: "Viernes", slots: ["09:00", "12:00", "15:00", "17:00"] },
            { day: "Sábado", slots: ["11:00", "13:00"] }
        ],
        payoutInfo: {
            accountHolder: "Camila Herrera",
            cuitCuil: "27394561238",
            cbuOrCvu: "0110599540000012345678",
            alias: "camila.herrera.bna",
            bankName: "Banco Nación"
        }
    },
    {
        name: "Nicolás Castro",
        email: `nicolas.castro${DEMO_DOMAIN}`,
        location: "Nueva Córdoba, Córdoba",
        modality: "in-person",
        bio: "Físico y tutor particular para facultades de Ingeniería y Ciencias Exactas. Enfoque directo en comprensión de conceptos, gráficos y resolución ágil.",
        desiredSubjects: ["Análisis Matemático", "Física", "Estadística"],
        price: 11000,
        verificationStatus: "approved",
        avatarBg: "061826",
        schedule: [
            { day: "Lunes", slots: ["10:00", "12:00", "15:00", "17:00", "19:00"] },
            { day: "Martes", slots: ["09:00", "11:00", "14:00", "16:00", "18:00"] },
            { day: "Miércoles", slots: ["10:00", "12:00", "15:00", "17:00"] },
            { day: "Jueves", slots: ["09:00", "11:00", "14:00", "17:00", "19:00"] },
            { day: "Viernes", slots: ["10:00", "13:00", "16:00", "18:00"] },
            { day: "Sábado", slots: ["10:00", "12:00"] }
        ],
        payoutInfo: {
            accountHolder: "Nicolás Castro",
            cuitCuil: "20357891234",
            cbuOrCvu: "0170204640000032145698",
            alias: "nico.castro.bbva",
            bankName: "BBVA"
        }
    },
    {
        name: "Julieta Morales",
        email: `julieta.morales${DEMO_DOMAIN}`,
        location: "",
        modality: "remote",
        bio: "Traductora y estudiante de Economía. Ofrezco clases de Inglés orientado a negocios y apoyo para materias introductorias de Comercio y Economía.",
        desiredSubjects: ["Inglés", "Economía"],
        price: 12000,
        verificationStatus: "pending",
        avatarBg: "38B5EB",
        schedule: [
            { day: "Lunes", slots: ["10:00", "14:00", "16:00", "18:00"] },
            { day: "Miércoles", slots: ["10:00", "14:00", "16:00", "18:00"] },
            { day: "Viernes", slots: ["11:00", "15:00", "17:00"] }
        ],
        payoutInfo: {
            accountHolder: "Julieta Morales",
            cuitCuil: "27401234567",
            cbuOrCvu: "0000003100098765432109",
            alias: "juli.morales.mp",
            bankName: "Mercado Pago"
        }
    }
];

const STUDENTS_DATA: StudentSeed[] = [
    {
        name: "Agustina López",
        email: `agustina.lopez${DEMO_DOMAIN}`,
        bio: "Estudiante de Administración en segundo año preparando finales de verano.",
        avatarBg: "475569"
    },
    {
        name: "Mateo Sánchez",
        email: `mateo.sanchez${DEMO_DOMAIN}`,
        bio: "Cursando Ingeniería en Sistemas, reforzando programación y materias básicas.",
        avatarBg: "0E7490"
    },
    {
        name: "Lucía Ramírez",
        email: `lucia.ramirez${DEMO_DOMAIN}`,
        bio: "Preparando exámenes de ingreso y buscando clases prácticas 1 a 1.",
        avatarBg: "334155"
    },
    {
        name: "Santiago Torres",
        email: `santiago.torres${DEMO_DOMAIN}`,
        bio: "Estudiante de Economía con foco en estadística y análisis cuantitativo.",
        avatarBg: "1D4ED8"
    },
    {
        name: "Carolina Díaz",
        email: `carolina.diaz${DEMO_DOMAIN}`,
        bio: "Cursando primer año universitario, repasando química y biología.",
        avatarBg: "0F766E"
    },
    {
        name: "Facundo Vega",
        email: `facundo.vega${DEMO_DOMAIN}`,
        bio: "Buscando mejorar mi inglés técnico y preparar materias de ciencias.",
        avatarBg: "3730A3"
    },
    {
        name: "Florencia Acosta",
        email: `florencia.acosta${DEMO_DOMAIN}`,
        bio: "Estudiante de Negocios Digitales preparando parciales clave.",
        avatarBg: "1E40AF"
    },
    {
        name: "Bautista Molina",
        email: `bautista.molina${DEMO_DOMAIN}`,
        bio: "Último año de secundaria preparando materias para el ingreso a la facultad.",
        avatarBg: "155E75"
    }
];

const REVIEW_TEMPLATES: { rating: number; comment: string }[] = [
    {
        rating: 5,
        comment: "Excelente explicación, muy paciente y siempre con ejemplos concretos. Aprobé el parcial gracias a estas clases."
    },
    {
        rating: 5,
        comment: "Súper puntual y organizado. En una hora destrabamos temas que venía arrastrando hace semanas."
    },
    {
        rating: 4,
        comment: "Muy buena clase y material claro. Recomendado para repasar antes de un final."
    },
    {
        rating: 5,
        comment: "Se nota muchísimo la experiencia docente. Explica paso a paso sin apurarse y responde todas las dudas."
    },
    {
        rating: 4,
        comment: "Claro y directo al punto. Me ayudó un montón a ordenar los ejercicios prácticos."
    },
    {
        rating: 5,
        comment: "La mejor clase que tuve hasta ahora. Me fui con todos los conceptos cerrados y un plan de estudio."
    }
];

const CARD_SAMPLES = [
    { brand: "Visa", last4: "4242" },
    { brand: "Mastercard", last4: "5100" },
    { brand: "American Express", last4: "0005" },
    { brand: "Visa", last4: "8841" },
    { brand: "Mastercard", last4: "1192" },
    { brand: "Visa", last4: "3744" }
];

// Resuelve materias usando únicamente las ya existentes en la BDD (sin crear ni modificar ninguna)
const resolveExistingSubjects = (
    existingSubjects: ExistingSubject[],
    desiredNames: string[],
    tutorIndex: number
): ExistingSubject[] => {
    const matched: ExistingSubject[] = [];
    const usedIds = new Set<string>();

    const indexed = existingSubjects.map((s) => ({
        doc: s,
        norm: normalizeText(s.name)
    }));

    for (const desired of desiredNames) {
        const normDesired = normalizeText(desired);

        // 1. Coincidencia exacta (ignorando mayúsculas y tildes)
        let candidate = indexed.find((item) => item.norm === normDesired)?.doc;

        // 2. Si no hubo exacta, busca coincidencia parcial más corta (ej. "matematica" -> "Matematica I")
        if (!candidate && normDesired.length >= 4) {
            const partials = indexed
                .filter(
                    (item) =>
                        item.norm.includes(normDesired) ||
                        (item.norm.length >= 4 && normDesired.includes(item.norm))
                )
                .sort((a, b) => a.norm.length - b.norm.length);
            candidate = partials[0]?.doc;
        }

        if (candidate) {
            const idStr = String(candidate._id);
            if (!usedIds.has(idStr)) {
                usedIds.add(idStr);
                matched.push(candidate);
            }
        }
    }

    // 3. Respaldo: si algún profe no matcheó ninguna, asigna 2 materias existentes por rotación
    if (matched.length === 0) {
        const first = existingSubjects[(tutorIndex * 2) % existingSubjects.length];
        matched.push(first);
        if (existingSubjects.length > 1) {
            const second = existingSubjects[(tutorIndex * 2 + 1) % existingSubjects.length];
            if (String(second._id) !== String(first._id)) matched.push(second);
        }
    }

    return matched;
};

const formatLocalDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

const getPastDateInPrevMonth = (dayOfMonth: number, hour: number): { date: Date; dateStr: string; dayName: string } => {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() - 1, dayOfMonth, hour, 0, 0, 0);
    return { date: d, dateStr: formatLocalDate(d), dayName: DAY_NAMES[d.getDay()] };
};

const getDateInCurrentMonth = (daysAgoPreferred: number, hour: number): { date: Date; dateStr: string; dayName: string } => {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgoPreferred, hour, 0, 0, 0);
    let finalDate = candidate;
    if (finalDate < startOfMonth) {
        finalDate = new Date(
            startOfMonth.getTime() +
                Math.min(hour * 60 * 60 * 1000, Math.max(0, now.getTime() - startOfMonth.getTime() - 10 * 60 * 1000))
        );
    }
    if (finalDate > now) {
        finalDate = new Date(now.getTime() - 10 * 60 * 1000);
        if (finalDate < startOfMonth) finalDate = new Date(now.getTime());
    }
    return { date: finalDate, dateStr: formatLocalDate(finalDate), dayName: DAY_NAMES[finalDate.getDay()] };
};

const pickUpcomingSlot = (
    schedule: IDaySchedule[],
    startOffsetDays: number,
    usedKeys: Set<string>,
    preferredSlot?: string
): { date: Date; dateStr: string; dayName: string; timeSlot: string } => {
    const now = new Date();

    for (let offset = startOffsetDays; offset <= 6; offset++) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12, 0, 0, 0);
        const dayName = DAY_NAMES[d.getDay()];
        const dateStr = formatLocalDate(d);
        const dayEntry = schedule.find((entry) => entry.day === dayName);
        if (!dayEntry || dayEntry.slots.length === 0) continue;

        const orderedSlots =
            preferredSlot && dayEntry.slots.includes(preferredSlot)
                ? [preferredSlot, ...dayEntry.slots.filter((s) => s !== preferredSlot)]
                : dayEntry.slots;

        for (const slot of orderedSlots) {
            const key = `${dateStr}|${slot}`;
            if (!usedKeys.has(key)) {
                usedKeys.add(key);
                const [hh, mm] = slot.split(":").map(Number);
                const fullDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm, 0, 0);
                return { date: fullDate, dateStr, dayName, timeSlot: slot };
            }
        }
    }

    for (let offset = 1; offset <= 6; offset++) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12, 0, 0, 0);
        const dayName = DAY_NAMES[d.getDay()];
        const dateStr = formatLocalDate(d);
        const fallbackSlots = ["09:00", "11:00", "14:00", "16:00", "18:00"];
        for (const slot of fallbackSlots) {
            const key = `${dateStr}|${slot}`;
            if (!usedKeys.has(key)) {
                usedKeys.add(key);
                const [hh, mm] = slot.split(":").map(Number);
                const fullDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm, 0, 0);
                return { date: fullDate, dateStr, dayName, timeSlot: slot };
            }
        }
    }

    const fallback = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 16, 0, 0, 0);
    return {
        date: fallback,
        dateStr: formatLocalDate(fallback),
        dayName: DAY_NAMES[fallback.getDay()],
        timeSlot: "16:00"
    };
};

async function seed() {
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
        console.error("Falta MONGO_URI en server/.env.");
        process.exit(1);
    }

    await mongoose.connect(mongoUri);
    console.log("Conectado a MongoDB Atlas.");

    try {
        const now = new Date();

        // 1. Solo LEEMOS las materias ya cargadas en la BDD (no creamos ni tocamos ninguna)
        const existingSubjects = await Subject.find()
            .select("name")
            .lean<ExistingSubject[]>();

        if (existingSubjects.length === 0) {
            throw new Error(
                "No se encontraron materias en la colección Subject. El script no crea materias automáticamente."
            );
        }

        console.log(`Materias existentes encontradas (intactas): ${existingSubjects.length}`);

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(DEMO_PASSWORD, salt);

        // 2. Upsert de profesores demo (conserva _id si ya existían)
        const tutorIds: Types.ObjectId[] = [];
        const tutorResolvedSubjects: ExistingSubject[][] = [];

        for (let i = 0; i < TUTORS_DATA.length; i++) {
            const t = TUTORS_DATA[i];
            const resolved = resolveExistingSubjects(existingSubjects, t.desiredSubjects, i);
            tutorResolvedSubjects.push(resolved);

            const user = await User.findOneAndUpdate(
                { email: t.email },
                {
                    $set: {
                        email: t.email,
                        password: hashedPassword,
                        role: "tutor",
                        name: t.name,
                        location: t.modality === "remote" ? "" : t.location,
                        modality: t.modality,
                        bio: t.bio,
                        subjects: resolved.map((s) => s._id),
                        profilePicture: buildAvatar(
                            t.name,
                            t.avatarBg,
                            t.avatarBg === "38B5EB" ? "0A2538" : "FFFFFF"
                        ),
                        price: t.price,
                        verificationStatus: t.verificationStatus,
                        cvUrl: "",
                        payoutInfo: {
                            ...t.payoutInfo,
                            updatedAt: now
                        }
                    }
                },
                { new: true, upsert: true }
            );
            tutorIds.push(user._id as Types.ObjectId);

            await Availability.findOneAndUpdate(
                { tutor: user._id },
                { $set: { tutor: user._id, schedule: t.schedule } },
                { upsert: true }
            );

            console.log(`  • ${t.name}: ${resolved.map((s) => s.name).join(", ")}`);
        }

        // 3. Upsert de alumnos demo (conserva _id si ya existían)
        const studentIds: Types.ObjectId[] = [];
        for (const s of STUDENTS_DATA) {
            const user = await User.findOneAndUpdate(
                { email: s.email },
                {
                    $set: {
                        email: s.email,
                        password: hashedPassword,
                        role: "student",
                        name: s.name,
                        location: "",
                        bio: s.bio,
                        profilePicture: buildAvatar(s.name, s.avatarBg)
                    }
                },
                { new: true, upsert: true }
            );
            studentIds.push(user._id as Types.ObjectId);
        }

        const allDemoIds = [...tutorIds, ...studentIds];

        // 4. Limpieza SOLO de datos demo previos (nunca toca cuentas ni reservas de usuarios reales)
        await Promise.all([
            Booking.deleteMany({ student: { $in: allDemoIds }, tutor: { $in: allDemoIds } }),
            Payment.deleteMany({ transactionId: /^ED-DEMO-/ }),
            Review.deleteMany({ student: { $in: studentIds }, tutor: { $in: tutorIds } })
        ]);

        // 5. Creación de reservas, pagos y reseñas coherentes para los 7 profesores aprobados
        let bookingCounter = 0;
        let paymentCounter = 0;
        let reviewCounter = 0;

        const createPaymentForBooking = async (
            bookingId: Types.ObjectId,
            studentId: Types.ObjectId,
            tutorId: Types.ObjectId,
            grossAmount: number,
            payoutStatus: PayoutStatus,
            paidAt: Date,
            releasedAt?: Date,
            refundedAt?: Date
        ) => {
            paymentCounter += 1;
            const commissionAmount = Math.round(grossAmount * COMMISSION_RATE);
            const tutorAmount = grossAmount - commissionAmount;
            const card = CARD_SAMPLES[paymentCounter % CARD_SAMPLES.length];
            const txId = `ED-DEMO-${String(paymentCounter).padStart(4, "0")}`;

            await Payment.create({
                booking: bookingId,
                student: studentId,
                tutor: tutorId,
                grossAmount,
                commissionRate: COMMISSION_RATE,
                commissionAmount,
                tutorAmount,
                currency: "ARS",
                cardBrand: card.brand,
                cardLast4: card.last4,
                transactionId: txId,
                payoutStatus,
                paidAt,
                ...(releasedAt && { releasedAt }),
                ...(refundedAt && { refundedAt })
            });
        };

        const createBookingWithExtras = async (opts: {
            tutorIdx: number;
            studentIdx: number;
            subject: string;
            date: Date;
            dateStr: string;
            dayName: string;
            timeSlot: string;
            status: BookingStatus;
            payoutStatus?: PayoutStatus;
            pin?: string;
            completedBy?: "pin" | "student" | "auto_48h" | "admin";
            completedAt?: Date;
            confirmationDeadline?: Date;
            reason?: string;
            disputeReason?: string;
            disputeOpenedBy?: Types.ObjectId;
            disputeOpenedAt?: Date;
            seenByTutor?: boolean;
            seenByStudent?: boolean;
            addReview?: boolean;
        }) => {
            const tutorData = TUTORS_DATA[opts.tutorIdx];
            const tutorId = tutorIds[opts.tutorIdx];
            const studentId = studentIds[opts.studentIdx];
            const grossAmount = tutorData.price;

            const booking = await Booking.create({
                student: studentId,
                tutor: tutorId,
                subject: opts.subject,
                date: opts.dateStr,
                dayName: opts.dayName,
                timeSlot: opts.timeSlot,
                priceSnapshot: grossAmount,
                status: opts.status,
                reason: opts.reason || "",
                ...(opts.pin && { completionPin: opts.pin }),
                attendanceVerified: opts.completedBy === "pin",
                ...(opts.confirmationDeadline && { confirmationDeadline: opts.confirmationDeadline }),
                ...(opts.completedAt && { completedAt: opts.completedAt }),
                ...(opts.completedBy && { completedBy: opts.completedBy }),
                disputeReason: opts.disputeReason || "",
                ...(opts.disputeOpenedBy && { disputeOpenedBy: opts.disputeOpenedBy }),
                ...(opts.disputeOpenedAt && { disputeOpenedAt: opts.disputeOpenedAt }),
                awaitingConfirmationEmailSent: opts.status === "awaiting_confirmation",
                seenByTutor: opts.seenByTutor ?? true,
                seenByStudent: opts.seenByStudent ?? true
            });
            bookingCounter += 1;

            if (opts.payoutStatus) {
                const paidAtCandidate = new Date(opts.date.getTime() - 24 * 60 * 60 * 1000);
                const paidAt = paidAtCandidate > now ? new Date(now.getTime() - 60 * 60 * 1000) : paidAtCandidate;
                await createPaymentForBooking(
                    booking._id as Types.ObjectId,
                    studentId,
                    tutorId,
                    grossAmount,
                    opts.payoutStatus,
                    paidAt,
                    opts.payoutStatus === "released" ? opts.completedAt : undefined,
                    opts.payoutStatus === "refunded" ? now : undefined
                );
            }

            if (opts.addReview) {
                const template = REVIEW_TEMPLATES[reviewCounter % REVIEW_TEMPLATES.length];
                const reviewDate = opts.completedAt || opts.date;
                await Review.create({
                    student: studentId,
                    tutor: tutorId,
                    rating: template.rating,
                    comment: template.comment,
                    createdAt: reviewDate,
                    updatedAt: reviewDate
                });
                reviewCounter += 1;
            }
        };

        // Los primeros 7 profesores están "approved"
        for (let t = 0; t < 7; t++) {
            const tutor = TUTORS_DATA[t];
            const assigned = tutorResolvedSubjects[t];
            const usedUpcomingKeys = new Set<string>();
            const pickSubject = (idx: number) => assigned[idx % assigned.length].name;

            // A) 2 clases completadas en el MES ANTERIOR
            const prev1 = getPastDateInPrevMonth(9 + (t % 5), 10);
            await createBookingWithExtras({
                tutorIdx: t,
                studentIdx: (t + 0) % 8,
                subject: pickSubject(0),
                date: prev1.date,
                dateStr: prev1.dateStr,
                dayName: prev1.dayName,
                timeSlot: "10:00",
                status: "completed",
                payoutStatus: "released",
                completedBy: "pin",
                completedAt: new Date(prev1.date.getTime() + 60 * 60 * 1000),
                addReview: true
            });

            const prev2 = getPastDateInPrevMonth(18 + (t % 6), 15);
            await createBookingWithExtras({
                tutorIdx: t,
                studentIdx: (t + 1) % 8,
                subject: pickSubject(1),
                date: prev2.date,
                dateStr: prev2.dateStr,
                dayName: prev2.dayName,
                timeSlot: "15:00",
                status: "completed",
                payoutStatus: "released",
                completedBy: t % 2 === 0 ? "student" : "auto_48h",
                completedAt: new Date(prev2.date.getTime() + 2 * 60 * 60 * 1000),
                addReview: true
            });

            // B) 2 clases completadas en el MES ACTUAL (la segunda queda SIN reseña)
            const curr1 = getDateInCurrentMonth(6 + (t % 4), 10);
            await createBookingWithExtras({
                tutorIdx: t,
                studentIdx: (t + 2) % 8,
                subject: pickSubject(0),
                date: curr1.date,
                dateStr: curr1.dateStr,
                dayName: curr1.dayName,
                timeSlot: "09:00",
                status: "completed",
                payoutStatus: "released",
                completedBy: "pin",
                completedAt: new Date(Math.min(now.getTime(), curr1.date.getTime() + 60 * 60 * 1000)),
                addReview: true
            });

            const curr2 = getDateInCurrentMonth(2 + (t % 3), 16);
            await createBookingWithExtras({
                tutorIdx: t,
                studentIdx: (t + 3) % 8,
                subject: pickSubject(1),
                date: curr2.date,
                dateStr: curr2.dateStr,
                dayName: curr2.dayName,
                timeSlot: "16:00",
                status: "completed",
                payoutStatus: "released",
                completedBy: "pin",
                completedAt: new Date(Math.min(now.getTime(), curr2.date.getTime() + 60 * 60 * 1000)),
                addReview: false
            });

            // C) 1 clase próxima CONFIRMADA (pago en custodia + PIN)
            const confSlot = pickUpcomingSlot(tutor.schedule, 1 + (t % 2), usedUpcomingKeys, "10:00");
            await createBookingWithExtras({
                tutorIdx: t,
                studentIdx: (t + 4) % 8,
                subject: pickSubject(0),
                date: confSlot.date,
                dateStr: confSlot.dateStr,
                dayName: confSlot.dayName,
                timeSlot: confSlot.timeSlot,
                status: "confirmed",
                payoutStatus: "held",
                pin: String(2410 + t * 137)
            });

            // D) 1 solicitud PENDIENTE
            const pendSlot = pickUpcomingSlot(tutor.schedule, 2 + (t % 2), usedUpcomingKeys, "15:00");
            await createBookingWithExtras({
                tutorIdx: t,
                studentIdx: (t + 5) % 8,
                subject: pickSubject(1),
                date: pendSlot.date,
                dateStr: pendSlot.dateStr,
                dayName: pendSlot.dayName,
                timeSlot: pendSlot.timeSlot,
                status: "pending",
                seenByTutor: false,
                seenByStudent: true
            });

            // E) 1 clase ACEPTADA ESPERANDO PAGO
            const paySlot = pickUpcomingSlot(tutor.schedule, 3 + (t % 2), usedUpcomingKeys, "18:00");
            await createBookingWithExtras({
                tutorIdx: t,
                studentIdx: (t + 6) % 8,
                subject: pickSubject(0),
                date: paySlot.date,
                dateStr: paySlot.dateStr,
                dayName: paySlot.dayName,
                timeSlot: paySlot.timeSlot,
                status: "awaiting_payment",
                seenByTutor: true,
                seenByStudent: false
            });

            // F) Casos extra repartidos para cubrir todos los estados
            if (t === 0 || t === 3) {
                const endRounded = new Date(now.getTime() - 4 * 60 * 60 * 1000);
                endRounded.setMinutes(0, 0, 0);
                const startRounded = new Date(endRounded.getTime() - 60 * 60 * 1000);
                await createBookingWithExtras({
                    tutorIdx: t,
                    studentIdx: (t + 7) % 8,
                    subject: pickSubject(0),
                    date: startRounded,
                    dateStr: formatLocalDate(startRounded),
                    dayName: DAY_NAMES[startRounded.getDay()],
                    timeSlot: `${String(startRounded.getHours()).padStart(2, "0")}:00`,
                    status: "awaiting_confirmation",
                    payoutStatus: "held",
                    pin: String(7820 + t * 51),
                    confirmationDeadline: new Date(
                        endRounded.getTime() + CONFIRM_WINDOW_HOURS * 60 * 60 * 1000
                    ),
                    seenByStudent: false,
                    seenByTutor: true
                });
            }

            if (t === 1 || t === 4) {
                const dispDate = getDateInCurrentMonth(2, 11);
                const reporter = t === 1 ? studentIds[(t + 7) % 8] : tutorIds[t];
                await createBookingWithExtras({
                    tutorIdx: t,
                    studentIdx: (t + 7) % 8,
                    subject: pickSubject(0),
                    date: dispDate.date,
                    dateStr: dispDate.dateStr,
                    dayName: dispDate.dayName,
                    timeSlot: "11:00",
                    status: "disputed",
                    payoutStatus: "frozen",
                    disputeReason:
                        t === 1
                            ? "Hubo cortes de conexión durante la mitad de la clase y no pudimos terminar los ejercicios previstos."
                            : "El alumno no se presentó dentro de los primeros 20 minutos ni avisó por el chat.",
                    disputeOpenedBy: reporter,
                    disputeOpenedAt: now,
                    seenByTutor: false,
                    seenByStudent: false
                });
            }

            if (t === 2 || t === 5) {
                const cancDate = getDateInCurrentMonth(1, 14);
                await createBookingWithExtras({
                    tutorIdx: t,
                    studentIdx: (t + 7) % 8,
                    subject: pickSubject(1),
                    date: cancDate.date,
                    dateStr: cancDate.dateStr,
                    dayName: cancDate.dayName,
                    timeSlot: "14:00",
                    status: "cancelled",
                    payoutStatus: "refunded",
                    reason: "Reprogramación de mesa de examen en la facultad."
                });
            }

            if (t === 6) {
                const rejDate = getDateInCurrentMonth(1, 18);
                await createBookingWithExtras({
                    tutorIdx: t,
                    studentIdx: (t + 7) % 8,
                    subject: pickSubject(0),
                    date: rejDate.date,
                    dateStr: rejDate.dateStr,
                    dayName: rejDate.dayName,
                    timeSlot: "18:00",
                    status: "rejected",
                    reason: "Justo en ese horario me asignaron una mesa de examen en la universidad."
                });
            }

            // G) Garantiza que Santiago Torres (studentIdx = 3) también tenga una clase confirmada próxima
            if (t === 3) {
                const extraConf = pickUpcomingSlot(tutor.schedule, 4, usedUpcomingKeys, "14:00");
                await createBookingWithExtras({
                    tutorIdx: 3,
                    studentIdx: 3,
                    subject: pickSubject(0),
                    date: extraConf.date,
                    dateStr: extraConf.dateStr,
                    dayName: extraConf.dayName,
                    timeSlot: extraConf.timeSlot,
                    status: "confirmed",
                    payoutStatus: "held",
                    pin: "6194"
                });
            }
        }

        console.log("────────────────────────────────────────────────────────");
        console.log("Seed completado con éxito:");
        console.log(`  • Materias leídas (sin cambios): ${existingSubjects.length}`);
        console.log(`  • Profesores demo              : ${tutorIds.length} (7 approved + 1 pending)`);
        console.log(`  • Alumnos demo                 : ${studentIds.length}`);
        console.log(`  • Reservas creadas             : ${bookingCounter}`);
        console.log(`  • Pagos creados                : ${paymentCounter}`);
        console.log(`  • Reseñas creadas              : ${reviewCounter}`);
        console.log(`  • Contraseña para todas        : ${DEMO_PASSWORD}`);
        console.log("────────────────────────────────────────────────────────");
        console.log("Emails para iniciar sesión:");
        TUTORS_DATA.forEach((t) => console.log(`  • [Profe - ${t.verificationStatus}] ${t.email}`));
        STUDENTS_DATA.forEach((s) => console.log(`  • [Alumno] ${s.email}`));
        console.log("────────────────────────────────────────────────────────");
    } finally {
        await mongoose.disconnect();
    }
}

seed().catch((error) => {
    console.error("Error ejecutando seed:", error);
    process.exit(1);
});