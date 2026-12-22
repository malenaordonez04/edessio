// Datos mínimos que necesita cualquier correo que dispare el sistema
interface EmailPayload {
    to: string;
    subject: string;
    text: string;
    html?: string;
}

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

    // Si el destinatario no tiene email cargado, salimos sin hacer nada
    if (!to) return;

    const htmlBody =
        html ||
        `<p style="font-family:sans-serif;line-height:1.5">${text.replace(/\n/g, "<br/>")}</p>`;

    // 2. MODO REAL - BREVO (API HTTPS v3):
    // Permite verificar un correo personal como remitente sin necesidad de comprar dominio propio.
    if (mode === "brevo" && process.env.BREVO_API_KEY) {
        const rawFrom = (process.env.EMAIL_FROM || "").trim();
        if (!rawFrom) {
            console.error("[EMAIL ERROR - Brevo]: Falta configurar EMAIL_FROM con tu remitente verificado.");
            return;
        }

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
                        to: [{ email: to }],
                        subject,
                        textContent: text,
                        htmlContent: htmlBody
                    })
                });

                // Si Brevo devuelve error, lo registramos en consola pero NO tiramos error 500 al usuario
                if (!response.ok) {
                    const errBody = await response.text();
                    console.error("[EMAIL ERROR - Brevo]:", errBody);
                }
                return;
            }
        } catch (error) {
            // Si falla la red, logueamos el fallo y dejamos que la reserva siga su curso normalmente
            console.error("[EMAIL ERROR - Brevo Red]:", error);
            return;
        }
    }

    // 3. MODO REAL - RESEND (API HTTPS):
    // Usamos HTTPS en vez de SMTP tradicional porque los hostings gratuitos suelen bloquear puertos SMTP.
    if (mode === "resend" && process.env.RESEND_API_KEY) {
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
                        to: [to],
                        subject,
                        text,
                        html: htmlBody
                    })
                });

                if (!response.ok) {
                    const errBody = await response.text();
                    console.error("[EMAIL ERROR - Resend]:", errBody);
                }
                return;
            }
        } catch (error) {
            console.error("[EMAIL ERROR - Red]:", error);
            return;
        }
    }

    // 4. MODO SIMULACIÓN (console):
    // Imprime el correo en la terminal del servidor para poder probar y mostrarlo en vivo en la defensa
    console.log("────────────────────────────────────────────────────────");
    console.log(`[EMAIL SIMULADO] Para: ${to}`);
    console.log(`[ASUNTO]: ${subject}`);
    console.log(`[CUERPO]:\n${text}`);
    console.log("────────────────────────────────────────────────────────");
};