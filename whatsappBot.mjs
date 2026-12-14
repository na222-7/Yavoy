import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import pino from 'pino';

const TIENDAS = {
  '3001112233@s.whatsapp.net': { id: 'T1', nombre: 'Burger Express', zonaBase: 'Centro' },
  '3004445566@s.whatsapp.net': { id: 'T2', nombre: 'Pizzería Napoli', zonaBase: 'Pinares' }
};

const DOMICILIARIOS = [
  { nombre: 'Andrés R.', jid: '3007778899@s.whatsapp.net', libre: true },
  { nombre: 'Mateo G.', jid: '3009990011@s.whatsapp.net', libre: true }
];

export const pedidosActivos = new Map();

let sock = null;
let estadoConexion = { conectado: false, ultimoQr: null };

function normalizarJid(telefono) {
  const limpio = String(telefono || '').replace(/\D/g, '');
  if (!limpio) return null;
  const conPais = limpio.startsWith('57') ? limpio : `57${limpio}`;
  return `${conPais}@s.whatsapp.net`;
}

function detectarTienda(remitenteJid, texto) {
  if (TIENDAS[remitenteJid]) return TIENDAS[remitenteJid];
  const matchCodigo = texto.match(/tienda\s*:\s*([^\n\r]+)/i);
  if (matchCodigo) {
    const nombre = matchCodigo[1].trim();
    const encontrada = Object.values(TIENDAS).find(
      t => t.nombre.toLowerCase() === nombre.toLowerCase()
    );
    return encontrada || { id: 'CUSTOM', nombre, zonaBase: 'Local' };
  }
  return { id: 'GENERAL', nombre: 'Tienda Aliada ¡Ya voy!', zonaBase: 'Local' };
}

function extraerCampo(texto, etiqueta) {
  const regex = new RegExp(`${etiqueta}\\s*:\\s*([^\\n\\r]+)`, 'i');
  const m = texto.match(regex);
  return m ? m[1].trim() : '';
}

export async function enviarWhatsApp(jidOrTelefono, mensaje) {
  if (!sock || !estadoConexion.conectado) {
    throw new Error('El bot de WhatsApp aún no está conectado.');
  }
  const jid = jidOrTelefono.includes('@') ? jidOrTelefono : normalizarJid(jidOrTelefono);
  if (!jid) throw new Error('Destino de WhatsApp inválido.');
  await sock.sendMessage(jid, { text: mensaje });
}

export async function notificarPedido({
  id,
  tienda,
  barrio,
  tarifa,
  codigo,
  clienteTel,
  domiciliarioTel,
  domiciliarioNombre
}) {
  const resultados = [];

  if (clienteTel) {
    const msgCliente =
      `🍔 *¡Ya voy!* — Pedido *#${id}*\n` +
      `🏪 Tienda: *${tienda}*\n` +
      `📍 Destino: *Barrio ${barrio}*\n` +
      `🔐 Código de entrega: *${codigo || '---'}*\n` +
      (domiciliarioNombre ? `🛵 Domiciliario: *${domiciliarioNombre}*\n` : '') +
      `💵 Tarifa envío: *$${Number(tarifa || 0).toLocaleString('es-CO')} COP*`;
    await enviarWhatsApp(clienteTel, msgCliente);
    resultados.push('cliente');
  }

  if (domiciliarioTel) {
    const msgDomi =
      `🛵 *Nueva misión ¡Ya voy!* — Pedido *#${id}*\n` +
      `🏪 Recoger en: *${tienda}*\n` +
      `📍 Entregar en: *Barrio ${barrio}*\n` +
      `🔐 Código verificación: *${codigo || '---'}*\n` +
      `💵 Domicilio: *$${Number(tarifa || 0).toLocaleString('es-CO')} COP*`;
    await enviarWhatsApp(domiciliarioTel, msgDomi);
    resultados.push('domiciliario');
  }

  return resultados;
}

export async function iniciarWhatsAppBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_yavoy_wa');
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      estadoConexion.conectado = false;
      estadoConexion.ultimoQr = qr;
      console.log('\n📱 Escanea este QR en WhatsApp (Dispositivos vinculados):\n');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      estadoConexion.conectado = true;
      estadoConexion.ultimoQr = null;
      console.log('✅ Bot de WhatsApp ¡Ya voy! conectado por QR.');
    }

    if (connection === 'close') {
      estadoConexion.conectado = false;
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const reconectar = statusCode !== DisconnectReason.loggedOut;
      console.log('⚠️ Conexión WhatsApp cerrada. Reconectar:', reconectar);
      if (reconectar) {
        setTimeout(() => iniciarWhatsAppBot(), 3000);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    const msg = messages[0];
    if (!msg?.message || msg.key.fromMe) return;

    const remitente = msg.key.remoteJid;
    const texto = (
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      ''
    ).trim();

    if (!texto) return;

    const tiendaInfo = detectarTienda(remitente, texto);

    if (/^pedido\b/i.test(texto)) {
      const id = String(Math.floor(4030 + Math.random() * 500));
      const barrio = extraerCampo(texto, 'Barrio') || tiendaInfo.zonaBase;
      const clienteTel = extraerCampo(texto, 'Cliente');
      const tarifa = Number(extraerCampo(texto, 'Tarifa').replace(/\D/g, '')) || 4500;
      const codigo = String(Math.floor(100 + Math.random() * 899));
      const domiLibre = DOMICILIARIOS.find(d => d.libre) || DOMICILIARIOS[0];

      const pedido = {
        id,
        tienda: tiendaInfo.nombre,
        tiendaId: tiendaInfo.id,
        barrio,
        tarifa,
        codigo,
        clienteTel,
        repartidor: domiLibre ? domiLibre.nombre : null,
        estado: 'pending',
        creadoEn: new Date().toISOString()
      };

      pedidosActivos.set(id, pedido);

      await sock.sendMessage(remitente, {
        text:
          `✅ Pedido *#${id}* registrado desde *${pedido.tienda}* hacia *Barrio ${pedido.barrio}*.\n` +
          `🔐 Código: *${pedido.codigo}* | 💵 *$${pedido.tarifa.toLocaleString('es-CO')} COP*`
      });

      if (clienteTel || domiLibre?.jid) {
        await notificarPedido({
          id: pedido.id,
          tienda: pedido.tienda,
          barrio: pedido.barrio,
          tarifa: pedido.tarifa,
          codigo: pedido.codigo,
          clienteTel,
          domiciliarioTel: domiLibre?.jid,
          domiciliarioNombre: domiLibre?.nombre
        });
      }
      return;
    }

    const matchEstado = texto.match(/^estado\s+(\w+)\s+(pending|pickup|route|done)$/i);
    if (matchEstado) {
      const [, id, nuevoEstado] = matchEstado;
      const pedido = pedidosActivos.get(id);
      if (!pedido) {
        await sock.sendMessage(remitente, { text: `⚠️ No encontré el pedido *#${id}*.` });
        return;
      }
      pedido.estado = nuevoEstado.toLowerCase();
      await sock.sendMessage(remitente, {
        text: `🔄 Pedido *#${id}* (*${pedido.tienda}*) actualizado a *${pedido.estado}*.`
      });
      if (pedido.clienteTel) {
        await enviarWhatsApp(
          pedido.clienteTel,
          `🛵 *¡Ya voy!* — Tu pedido *#${id}* de *${pedido.tienda}* ahora está en estado: *${pedido.estado}*.`
        );
      }
    }
  });
}

export function getEstadoWhatsApp() {
  return estadoConexion;
}