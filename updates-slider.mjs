import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_FILE = path.join(process.cwd(), 'updates-slides.json');
const SEASON_FILE = path.join(process.cwd(), 'updates-season.json');
const VALID_SEASONS = ['auto', 'invierno', 'primavera', 'verano', 'otono'];
function loadSeason() {
  if (!fs.existsSync(SEASON_FILE)) return "auto";
  try {
    const d = JSON.parse(fs.readFileSync(SEASON_FILE, "utf8"));
    return VALID_SEASONS.includes(d.season) ? d.season : "auto";
  } catch {
    return "auto";
  }
}
function saveSeason(season) {
  fs.writeFileSync(SEASON_FILE, JSON.stringify({ season, updatedAt: new Date().toISOString() }, null, 2), "utf8");
}
const MAX_BODY_BYTES = 4 * 1024 * 1024;

function loadSlides() {
  if (!fs.existsSync(DATA_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSlides(slides) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(slides, null, 2), 'utf8');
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
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > MAX_BODY_BYTES) {
        reject(new Error('La imagen supera el limite permitido (4 MB)'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON invalido'));
      }
    });
    req.on('error', reject);
  });
}

export function createUpdatesSliderHandler({ onEvent = () => {} } = {}) {
  return async function handleUpdatesSlider(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    const p = url.pathname;
    if (!p.startsWith('/api/updates/')) return false;

    try {
      if (req.method === 'GET' && p === '/api/updates/slides') {
        sendJson(res, 200, { ok: true, slides: loadSlides(), season: loadSeason() });
        return true;
      }

      if (req.method === 'POST' && p === '/api/updates/season') {
        const body = await readJson(req);
        const season = String(body.season || 'auto').trim().toLowerCase();
        if (!VALID_SEASONS.includes(season)) {
          sendJson(res, 400, { ok: false, error: 'Estacion invalida' });
          return true;
        }
        saveSeason(season);
        onEvent('updates:season-changed', { season });
        sendJson(res, 200, { ok: true, season });
        return true;
      }

      if (req.method === 'POST' && p === '/api/updates/slides') {
        const body = await readJson(req);
        const image = String(body.image || '').trim();
        if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(image) && !/^(\/|https?:\/\/)/i.test(image)) {
          sendJson(res, 400, { ok: false, error: 'Sube una imagen valida (PNG, JPG o WebP)' });
          return true;
        }
        const slide = {
          id: 'SLD-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
          title: String(body.title || '').trim().slice(0, 80),
          subtitle: String(body.subtitle || '').trim().slice(0, 140),
          image,
          createdAt: new Date().toISOString(),
        };
        const slides = loadSlides();
        slides.unshift(slide);
        saveSlides(slides.slice(0, 12));
        onEvent('updates:slides-changed', { count: slides.length });
        sendJson(res, 201, { ok: true, slide, slides: slides.slice(0, 12) });
        return true;
      }

      const delMatch = p.match(/^\/api\/updates\/slides\/([A-Za-z0-9_-]+)$/);
      if (req.method === 'DELETE' && delMatch) {
        const next = loadSlides().filter((s) => s.id !== delMatch[1]);
        saveSlides(next);
        onEvent('updates:slides-changed', { count: next.length });
        sendJson(res, 200, { ok: true, slides: next });
        return true;
      }

      sendJson(res, 404, { ok: false, error: 'Ruta de novedades no encontrada' });
      return true;
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Error al procesar slide' });
      return true;
    }
  };
}
