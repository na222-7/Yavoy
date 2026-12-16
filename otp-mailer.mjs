import fs from 'node:fs';
import path from 'node:path';

const OTP_FILE = path.join(process.cwd(), '.email-otps.json');
const OTP_TTL_MS = 15 * 60 * 1000;

function readStore() {
  try {
    if (!fs.existsSync(OTP_FILE)) return {};
    return JSON.parse(fs.readFileSync(OTP_FILE, 'utf8')) || {};
  } catch (_) {
    return {};
  }
}

function writeStore(obj) {
  try {
    fs.writeFileSync(OTP_FILE, JSON.stringify(obj), 'utf8');
  } catch (_) {}
}

export function issueEmailOtp(email, purpose = 'register') {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const store = readStore();
  store[cleanEmail] = { code, purpose, expiresAt: Date.now() + OTP_TTL_MS };
  writeStore(store);
  return code;
}

export function verifyEmailOtp(email, code) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanCode = String(code || '').replace(/\D/g, '').trim();
  if (!cleanEmail || cleanCode.length !== 6) return false;
  const store = readStore();
  const entry = store[cleanEmail];
  if (!entry) return false;
  if (Date.now() > Number(entry.expiresAt || 0)) {
    delete store[cleanEmail];
    writeStore(store);
    return false;
  }
  return String(entry.code) === cleanCode;
}
export async function sendLegalOtpEmail({ to, code, purpose = 'register' }) {
  const apiKey = process.env.RESEND_API_KEY || '';
  const from = process.env.MAIL_FROM || '¡Ya voy! <onboarding@resend.dev>';
  const baseUrl = (process.env.PUBLIC_BASE_URL || 'https://onrender.com').replace(/\/$/, '');
  const operator = process.env.YAVOY_OPERATOR_NAME || '¡Ya voy!';
  const nit = process.env.YAVOY_NIT || '000000000-0';
  const city = process.env.YAVOY_CITY || 'Dosquebradas - Pereira';

  const brevoKey = String(process.env.BREVO_API_KEY || '').trim().replace(/^['"]|['"]$/g, '');
  const brevoSender = String(process.env.BREVO_SENDER_EMAIL || '').trim().replace(/^['"]|['"]$/g, '');

  if (!brevoKey && !apiKey) {
    return { sent: false, error: 'Falta configurar BREVO_API_KEY o RESEND_API_KEY en Render > Environment.' };
  }

  const subject = purpose === 'recover'
    ? 'Código de recuperación — ¡Ya voy!'
    : 'Código de confirmación de cuenta — ¡Ya voy!';

  const html = `
  <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:540px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#0f172a;">
    <div style="background:#0f172a;padding:18px 22px;border-bottom:4px solid #00A859;">
      <h2 style="margin:0;color:#ffffff;font-size:18px;">¡Ya voy! — Soluciones Logísticas y Domicilios</h2>
      <p style="margin:4px 0 0;color:#cbd5e1;font-size:12px;">${city}</p>
    </div>
    <div style="padding:22px;">
      <p style="margin:0 0 12px;font-size:14px;">
        Usa este código de 6 dígitos para confirmar tu correo electrónico en <strong>¡Ya voy!</strong>. Vence en <strong>10 minutos</strong>:
      </p>
      <div style="margin:14px 0;padding:14px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;text-align:center;font-size:28px;font-weight:800;letter-spacing:6px;color:#166534;">
        ${code}
      </div>
      <p style="margin:12px 0 0;font-size:12.5px;color:#475569;">
        Si no solicitaste este código, ignora este mensaje; tu cuenta no se activará sin tu confirmación.
      </p>
    </div>
    <div style="background:#f8fafc;padding:14px 22px;border-top:1px solid #e2e8f0;font-size:11px;color:#475569;line-height:1.45;">
      <strong>Aviso legal y protección de datos (Ley 1581 de 2012 y Decreto 1377 de 2013):</strong><br>
      Operado por: ${operator} · NIT: ${nit} · ${city}. Tus datos (nombre, correo, teléfono y dirección) se usan únicamente para gestionar tu cuenta, validar entregas y prestar soporte de pedidos. Puedes consultar nuestros
      <a href="${baseUrl}/terminos.html" style="color:#059669;">Términos y Condiciones</a> y la
      <a href="${baseUrl}/privacidad.html" style="color:#059669;">Política de Privacidad</a>.
    </div>
  </div>`;

  if (brevoKey && brevoSender) {
    const brevoUrl = 'https://' + 'api.' + 'brevo.com' + '/v3/smtp/email';
    const bRes = await fetch(brevoUrl, {
      method: 'POST',
      headers: {
        'api-key': brevoKey,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        sender: { name: '¡Ya voy!', email: brevoSender },
        to: [{ email: to }],
        subject,
        htmlContent: html
      })
    });
    const bData = await bRes.json().catch(() => ({}));
    if (!bRes.ok || !bData.messageId) {
      return { sent: false, error: 'Brevo: ' + (bData.message || bData.code || 'No se pudo enviar el correo.') };
    }
    return { sent: true, id: bData.messageId };
  }

  const resendUrl = 'https://' + 'api.' + 'resend.com' + '/emails';
  const res = await fetch(resendUrl, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ from, to: [to], subject, html })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    return { sent: false, error: data.message || 'No se pudo enviar el correo.' };
  }
  return { sent: true, id: data.id };
}
