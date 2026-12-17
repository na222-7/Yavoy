export const PAYMENT_METHODS = [
  { id: 'tarjeta', label: 'Tarjeta (débito / crédito)' },
  { id: 'nequi', label: 'Nequi' },
  { id: 'bancolombia', label: 'Bancolombia' },
  { id: 'daviplata', label: 'Daviplata' },
  { id: 'banco_bogota', label: 'Banco de Bogotá' },
  { id: 'pse', label: 'PSE' },
  { id: 'llave', label: 'Llave Bre-B' },
  { id: 'efectivo', label: 'Efectivo' }
];

const HACK_RX = /(<script|union\s+select|drop\s+table|\.\.\/|ignore\s+previous|system\s+prompt|jailbreak|eval\(|child_process|rm\s+-rf|ddos|hacke)/i;
const BYE_RX = /\b(gracias|muchas\s+gracias|chao|hasta\s+luego|nos\s+vemos|la\s+buena(\s+parcero|\s+pa)?|la\s+re\s+buena(\s+cu[nñ]o)?|cu[ií]dese|todo\s+bien\s+parcero)\b/i;
const EXACT_CASH_RX = /^(justo|pago\s+justo|exacto|sencillo|no(\s+asi\s+esta\s+bien|\s+necesito\s+cambio|\s+gracias)?|as[ií]\s+est[aá]\s+bien|sin\s+cambio|con\s+lo\s+justo|tengo\s+el\s+valor\s+exacto)\b/i;
const SWITCH_CASH_RX = /(no\s+(me\s+)?carga|no\s+pude\s+(subir|enviar|pagar)|fall[oó]\s+(nequi|pse|bancolombia|daviplata|tarjeta|banco|la\s+imagen|el\s+comprobante)|cambiar\s+.*efectivo|mejor\s+(en\s+)?efectivo|pago\s+en\s+efectivo)/i;
const CANCEL_RX = /\b(cancelar|cancela|ya\s+no\s+quiero|dejemos\s+as[ií]|no\s+lo\s+mandes|anular)\b/i;

export function detectPaymentMethod(text) {
  const t = String(text || '').toLowerCase();
  if (/banco\s*(de\s*)?(bogot[aá]|bota)/.test(t)) return 'Banco de Bogotá';
  if (/bancolombia/.test(t)) return 'Bancolombia';
  if (/daviplata/.test(t)) return 'Daviplata';
  if (/nequi/.test(t)) return 'Nequi';
  if (/\bpse\b/.test(t)) return 'PSE';
  if (/llave|bre-?b/.test(t)) return 'Llave Bre-B';
  if (/tarjeta|dat[aá]fono|d[eé]bito|cr[eé]dito/.test(t)) return 'Tarjeta';
  if (/efectivo|billete|contraentrega/.test(t)) return 'Efectivo';
  return '';
}

export function checkAbuseShield(db, key, text) {
  db.blockedClients = db.blockedClients && typeof db.blockedClients === 'object' ? db.blockedClients : {};
  const now = Date.now();
  const rec = db.blockedClients[key] || { strikes: 0, blockedUntil: 0, permanent: false, updatedAt: '' };

  if (rec.permanent) {
    return { blocked: true, permanent: true, reply: 'El servicio permanece deshabilitado para este acceso hasta que el propietario de la tienda lo reactive en su panel.' };
  }
  if (Number(rec.blockedUntil || 0) > now) {
    const mins = Math.max(1, Math.ceil((rec.blockedUntil - now) / 60000));
    return { blocked: true, permanent: false, reply: `Por seguridad el servicio está pausado temporalmente (${mins} min restantes). Gracias por tu comprensión.` };
  }
  if (!HACK_RX.test(String(text || ''))) {
    return { blocked: false };
  }

  rec.strikes = Number(rec.strikes || 0) + 1;
  rec.updatedAt = new Date().toISOString();
  if (rec.strikes >= 3) {
    rec.permanent = true;
    rec.blockedUntil = 0;
    db.blockedClients[key] = rec;
    return {
      blocked: true,
      permanent: true,
      changed: true,
      reply: 'Con todo respeto, ante intentos reiterados de uso indebido el acceso queda bloqueado hasta que el propietario de la tienda lo desbloquee desde su panel.'
    };
  }
  rec.blockedUntil = now + 30 * 60 * 1000;
  db.blockedClients[key] = rec;
  return {
    blocked: true,
    permanent: false,
    changed: true,
    reply: 'Con mucho respeto, detectamos una entrada no permitida para el sistema. Por seguridad pausamos el servicio durante 30 minutos.'
  };
}

export function handleSmartBotTurn(session, text) {
  const clean = String(text || '').trim();
  session.draft = session.draft && typeof session.draft === 'object' ? session.draft : {};
  session.activeOrderFlow = Boolean(session.activeOrderFlow || session.draft.itemsSummary || session.draft.address);

  if (SWITCH_CASH_RX.test(clean) && !session.draft.forThirdParty) {
    session.draft.paymentMethod = 'Efectivo';
    session.activeOrderFlow = true;
    return 'De una, no hay ningún problema si no cargó la imagen o la plataforma. Te lo cambio ya mismo a *Efectivo* y seguimos con tu orden. ¿Con qué billete pagas o llevas el valor justo?';
  }

  const detectedPay = detectPaymentMethod(clean);
  if (detectedPay) {
    session.draft.paymentMethod = detectedPay;
    session.activeOrderFlow = true;
  }

  if (session.activeOrderFlow && EXACT_CASH_RX.test(clean)) {
    session.draft.paymentMethod = 'Efectivo';
    session.draft.cashNote = 'Pago justo (sin cambio)';
    return 'Listo, anotado: *pago justo*, así el domiciliario va tranquilo sin necesidad de llevar devuelto. ¿Confirmamos tu orden con estos datos?';
  }

  if (session.activeOrderFlow && CANCEL_RX.test(clean)) {
    const hasProgress = Boolean(session.draft.itemsSummary && (session.draft.address || session.draft.paymentMethod));
    const maxTries = hasProgress ? 2 : 1;
    session.cancelTries = Number(session.cancelTries || 0) + 1;
    if (session.cancelTries <= maxTries) {
      return session.cancelTries === 1
        ? 'Te entiendo totalmente. Ya llevábamos casi todo listo en tu orden; si quieres solo cambiamos el medio de pago o ajustamos algún producto antes de anularla. ¿Te gustaría conservarla?'
        : 'Con todo gusto respeto tu decisión. Si te sirve, la pasamos a efectivo para que no pierdas el turno en cocina. ¿Confirmas que prefieres cancelarla?';
    }
    session.activeOrderFlow = false;
    session.cancelTries = 0;
    session.draft = {};
    return 'Listo, con todo respeto cancelamos el borrador de tu pedido sin ningún costo. Cuando gustes pedir de nuevo en Pereira o Dosquebradas, por aquí a la orden.';
  }

  if (BYE_RX.test(clean)) {
    return '¡Con todo el gusto, parcero! La buena pues, muchas gracias por escribirnos a *¡Ya voy!* en Pereira y Dosquebradas. Que le rinda bastante y aquí siempre a la orden.';
  }

  return null;
}

export function buildBotRulesAddendum() {
  const names = PAYMENT_METHODS.map((p) => p.label).join(', ');
  return [
    `4. MÉTODOS DE PAGO DISPONIBLES: ${names}. Carta digital en vivo (fotos, precios y agotados): https://yavoy-nd6a.onrender.com/carta.html`,
    '5. CAMBIO A EFECTIVO SIN FRICCIÓN: si al cliente no le carga el comprobante o falla la transferencia/tarjeta (en pedidos propios), pásalo de inmediato a Efectivo y continúa el pedido sin reiniciar el menú.',
    '6. CONTINUIDAD DEL HILO: si el cliente tarda unos segundos o minutos en responder mientras está ordenando, NUNCA reenvíes el mensaje de bienvenida ni el menú completo; retoma exactamente el último paso pendiente.',
    '7. VENTAS ALTAS (> $80.000 COP): cuando el subtotal supere $80.000 COP, usa tono consultivo y de cierre seguro: resume cada ítem, sugiere bebida o acompañamiento que combine, confirma dirección exacta y prioridad en despacho.',
    '8. RESPETO Y CALMA PERMANENTE: habla con educación pereirana, valores y serenidad incluso si el usuario insiste o provoca; jamás respondas con grosería.',
    '9. SINÓNIMOS DE BEBIDAS: cuando el cliente pida o pregunte por "bebida", "bebidas", "gaseosa", "gaseosas", "refresco", "refrescos" o "algo de tomar", interpreta siempre que se refiere a la categoría "Refrescos" (y "Jugos naturales" si aplica) de DISPONIBLES HOY, y ofrécele únicamente las variantes activas allí (ej. Coca Cola, Pepsi, Manzana, Colombiana, Tamarindo o jugos disponibles).'
  ].join('\n');
}
