// Datos mínimos que necesita cualquier correo que dispare el sistema
interface EmailPayload {
    to: string;
    subject: string;
    text: string;
    html?: string;
}

const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
const DEMO_EMAIL_DOMAIN = "@demo.edessio.com";

// Separa "Edessio <correo@dominio.com>" en { name, email } para la API de Brevo
const parseSender = (rawFrom: string): { name: string; email: string } => {
    const trimmed = rawFrom.trim();
    const match = trimmed.match(/^(.+?)\s*<([^>]+)>$/);
    if (match) {
        return {
            name: match[1].trim().replace(/^["']|["']$/g, ""),
            email: match[2].trim()
        };
    }
    return { name: "Edessio", email: trimmed };
};

// Función única y reutilizable para enviar mails.
// Los controladores solo llaman a sendEmail(...) y no necesitan saber si sale por consola o por API real.
export const sendEmail = async ({ to, subject, text, html }: EmailPayload): Promise<void> => {
    // 1. Leemos el modo configurado en .env (si no existe, por defecto simula en consola)
    const mode = process.env.EMAIL_MODE || "console";
    const cleanTo = String(to || "").trim().toLowerCase();

    // Si el destinatario no tiene email cargado o tiene formato inválido, lo avisamos en logs y salimos
    if (!cleanTo) return;
    if (!EMAIL_REGEX.test(cleanTo)) {
        console.warn(`[EMAIL OMITIDO]: Dirección inválida en "to" ("${cleanTo}") — Asunto: "${subject}"`);
        return;
    }

    const isDemoAddress = cleanTo.endsWith(DEMO_EMAIL_DOMAIN);
    const htmlBody =
        html ||
        `<p style="font-family:sans-serif;line-height:1.5">${text.replace(/\n/g, "<br/>")}</p>`;

    // 2. MODO REAL - BREVO (API HTTPS v3):
    // Evita enviar correos reales a cuentas demo para no generar rebotes ni gastar cuota diaria
    if (mode === "brevo" && process.env.BREVO_API_KEY && !isDemoAddress) {
        const rawFrom = (process.env.EMAIL_FROM || "").trim();
        if (!rawFrom) {
            console.error("[EMAIL ERROR - Brevo]: Falta configurar EMAIL_FROM con tu remitente verificado.");
            return;
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);

        try {
            const fetchFn = (globalThis as any).fetch;
            if (typeof fetchFn === "function") {
                const sender = parseSender(rawFrom);
                const response = await fetchFn("https://api.brevo.com/v3/smtp/email", {
                    method: "POST",
                    headers: {
                        accept: "application/json",
                        "content-type": "application/json",
                        "api-key": process.env.BREVO_API_KEY
                    },
                    body: JSON.stringify({
                        sender,
                        to: [{ email: cleanTo }],
                        subject,
                        textContent: text,
                        htmlContent: htmlBody
                    }),
                    signal: controller.signal
                });

                // Si Brevo devuelve error, registramos destinatario, asunto y detalle sin tirar error 500
                if (!response.ok) {
                    const errBody = await response.text();
                    console.error(
                        `[EMAIL ERROR - Brevo] Para: "${cleanTo}" | Asunto: "${subject}" | Detalle:`,
                        errBody
                    );
                }
                return;
            }
        } catch (error: any) {
            if (error?.name === "AbortError") {
                console.error(
                    `[EMAIL ERROR - Brevo Timeout] Para: "${cleanTo}" | La API tardó más de 8s en responder.`
                );
            } else {
                console.error(`[EMAIL ERROR - Brevo Red] Para: "${cleanTo}":`, error);
            }
            return;
        } finally {
            clearTimeout(timeout);
        }
    }

    // 3. MODO REAL - RESEND (API HTTPS):
    if (mode === "resend" && process.env.RESEND_API_KEY && !isDemoAddress) {
        try {
            const fetchFn = (globalThis as any).fetch;
            if (typeof fetchFn === "function") {
                const response = await fetchFn("https://api.resend.com/emails", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${process.env.RESEND_API_KEY}`
                    },
                    body: JSON.stringify({
                        from: process.env.EMAIL_FROM || "Edessio <onboarding@resend.dev>",
                        to: [cleanTo],
                        subject,
                        text,
                        html: htmlBody
                    })
                });

                if (!response.ok) {
                    const errBody = await response.text();
                    console.error(
                        `[EMAIL ERROR - Resend] Para: "${cleanTo}" | Asunto: "${subject}" | Detalle:`,
                        errBody
                    );
                }
                return;
            }
        } catch (error) {
            console.error(`[EMAIL ERROR - Red] Para: "${cleanTo}":`, error);
            return;
        }
    }

    // 4. MODO SIMULACIÓN (console) o cuenta @demo.edessio.com:
    console.log("────────────────────────────────────────────────────────");
    console.log(`[EMAIL SIMULADO${isDemoAddress ? " - DEMO" : ""}] Para: ${cleanTo}`);
    console.log(`[ASUNTO]: ${subject}`);
    console.log(`[CUERPO]:\n${text}`);
    console.log("────────────────────────────────────────────────────────");
};