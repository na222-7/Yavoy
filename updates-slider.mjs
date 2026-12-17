import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_FILE = path.join(process.cwd(), 'updates-slides.json');
const SEASON_FILE = path.join(process.cwd(), 'updates-season.json');
const VALID_SEASONS = ['auto', 'invierno', 'primavera', 'verano', 'otono'];
const MAX_BODY_BYTES = 4 * 1024 * 1024;

function loadSlides() {
  if (!fs.existsSync(DATA_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

function saveSlides(slides) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(slides, null, 2), 'utf8');
}

function loadSeason() {
  if (!fs.existsSync(SEASON_FILE)) return 'auto';
  try {
    const d = JSON.parse(fs.readFileSync(SEASON_FILE, 'utf8'));
    return VALID_SEASONS.includes(d.season) ? d.season : 'auto';
  } catch { return 'auto'; }
}

function saveSeason(season) {
  fs.writeFileSync(SEASON_FILE, JSON.stringify({ season, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
  });
  res.end(body);
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > MAX_BODY_BYTES) reject(new Error('La imagen supera 4 MB'));
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON invalido')); }
    });
    req.on('error', reject);
  });
}

export function createUpdatesSliderHandler({ onEvent = () => {} } = {}) {
  return async function handleUpdatesSlider(req, res) {
    const p = new URL(req.url || '/', 'http://localhost').pathname;
    if (!p.startsWith('/api/updates/')) return false;
    try {
      if (req.method === 'GET' && p === '/api/updates/slides') {
        sendJson(res, 200, { ok: true, slides: loadSlides(), season: loadSeason() });
        return true;
      }
      if (req.method === 'POST' && p === '/api/updates/season') {
        const body = await readJson(req);
        const season = String(body.season || 'auto').trim().toLowerCase();
        if (!VALID_SEASONS.includes(season)) { sendJson(res, 400, { ok: false, error: 'Estacion invalida' }); return true; }
        saveSeason(season);
        onEvent('updates:season-changed', { season });
        sendJson(res, 200, { ok: true, season });
        return true;
      }
      if (req.method === 'POST' && p === '/api/updates/slides') {
        const body = await readJson(req);
        const image = String(body.image || '').trim();
        if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(image) && !/^(\/|https?:\/\/)/i.test(image)) {
          sendJson(res, 400, { ok: false, error: 'Imagen invalida' });
          return true;
        }
        const slide = { id: 'SLD-' + crypto.randomBytes(4).toString('hex').toUpperCase(), title: String(body.title || '').trim().slice(0, 80), subtitle: String(body.subtitle || '').trim().slice(0, 140), image, createdAt: new Date().toISOString() };
        const slides = [slide, ...loadSlides()].slice(0, 12);
        saveSlides(slides);
        sendJson(res, 201, { ok: true, slide, slides });
        return true;
      }
      const del = p.match(/^\/api\/updates\/slides\/([A-Za-z0-9_-]+)$/);
      if (req.method === 'DELETE' && del) {
        const slides = loadSlides().filter((s) => s.id !== del[1]);
        saveSlides(slides);
        sendJson(res, 200, { ok: true, slides });
        return true;
      }
      sendJson(res, 404, { ok: false, error: 'Ruta no encontrada' });
      return true;
    } catch (err) { sendJson(res, 400, { ok: false, error: err.message }); return true; }
  };
}
