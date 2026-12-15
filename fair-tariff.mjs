const FALLBACK_COORDS = { lat: 4.8365, lng: -75.6725 };
const ZONE_COORDS = {
  dosquebradas: { lat: 4.8365, lng: -75.6725 },
  "santa monica": { lat: 4.8342, lng: -75.6768 },
  "la pradera": { lat: 4.8315, lng: -75.6789 },
  valher: { lat: 4.8410, lng: -75.6680 },
  campestre: { lat: 4.8260, lng: -75.6815 },
  frailes: { lat: 4.8290, lng: -75.6590 },
  centro: { lat: 4.8133, lng: -75.6946 },
  alamos: { lat: 4.8030, lng: -75.6870 },
  pinares: { lat: 4.8085, lng: -75.6855 },
  "30 de agosto": { lat: 4.8065, lng: -75.7105 },
  cuba: { lat: 4.8050, lng: -75.7350 },
  galicia: { lat: 4.8020, lng: -75.7720 },
  cerritos: { lat: 4.8150, lng: -75.8150 },
  "la florida": { lat: 4.7650, lng: -75.6080 },
  "santa rosa": { lat: 4.8680, lng: -75.6210 },
  "la virginia": { lat: 4.8990, lng: -75.8820 }
};

const weatherCache = new Map();
const CACHE_MS = 5 * 60 * 1000;

export function getBogotaNow() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Bogota",
    hour12: false,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return {
    hour: Number(map.hour || 0) % 24,
    minute: Number(map.minute || 0),
    isSunday: map.weekday === "Sun",
    label: `${String(Number(map.hour || 0) % 24).padStart(2, "0")}:${map.minute || "00"}`
  };
}

export function resolveCoords(text, lat, lng) {
  if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
    return { lat: Number(lat), lng: Number(lng) };
  }
  const low = String(text || "").toLowerCase();
  for (const [k, v] of Object.entries(ZONE_COORDS)) {
    if (low.includes(k)) return v;
  }
  return FALLBACK_COORDS;
}

export function haversineRoadKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  const straight = 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  return Math.max(1.0, Number((straight * 1.25).toFixed(1)));
}

function classifyRain(mm, code) {
  const rainMm = Number(mm || 0);
  const wmo = Number(code || 0);
  if (rainMm > 2.5 || wmo >= 95 || [65, 82].includes(wmo)) {
    return { fee: 2500, level: "aguacero", mm: rainMm, code: wmo };
  }
  if (rainMm >= 0.5 || [53, 55, 61, 63, 80, 81].includes(wmo)) {
    return { fee: 1500, level: "lluvia", mm: rainMm, code: wmo };
  }
  return { fee: 0, level: "seco", mm: rainMm, code: wmo };
}

export async function getWeatherAt(lat, lng) {
  const key = `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;
  const cached = weatherCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.data;
  try {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + Number(lat).toFixed(4) + '&longitude=' + Number(lng).toFixed(4) + '&current=precipitation,rain,weather_code';
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) throw new Error("weather_http");
    const json = await res.json();
    const cur = json.current || {};
    const mm = Math.max(Number(cur.precipitation || 0), Number(cur.rain || 0));
    const data = classifyRain(mm, cur.weather_code);
    weatherCache.set(key, { at: Date.now(), data });
    return data;
  } catch {
    return { fee: 0, level: "sin_datos", mm: 0, code: 0 };
  }
}

export async function calculateFairDeliveryQuote({ store, neighborhood, destLat, destLng, distanceKm, tip = 0 }) {
  const origin = resolveCoords(store?.barrio || store?.name, store?.lat, store?.lng);
  const dest = resolveCoords(neighborhood, destLat, destLng);
  const dist = Number(distanceKm) > 0 ? Number(Number(distanceKm).toFixed(1)) : haversineRoadKm(origin, dest);
  const base = 6500;
  const kmCost = Math.max(0, Math.ceil(dist - 3)) * 1100;

  const now = getBogotaNow();
  const nightFee = now.hour >= 20 || now.hour < 6 || now.isSunday ? 2000 : 0;

  const [wOrigin, wDest] = await Promise.all([
    getWeatherAt(origin.lat, origin.lng),
    getWeatherAt(dest.lat, dest.lng)
  ]);

  const localRain = isLocalRainConfirmed(origin.lat, origin.lng) || isLocalRainConfirmed(dest.lat, dest.lng);
  const rainFee = Math.max(wOrigin.fee, wDest.fee, localRain ? 1500 : 0);
  let rainPoint = "ninguno";
  if (rainFee > 0) {
    if (wOrigin.fee === rainFee && wDest.fee === rainFee) rainPoint = "tienda y destino";
    else rainPoint = wDest.fee >= wOrigin.fee ? "destino" : "tienda";
  }

  const safeTip = Math.max(0, Number(tip || 0));
  const deliveryFee = base + kmCost + nightFee + rainFee;

  return {
    distanceKm: dist,
    base,
    kmCost,
    nightFee,
    rainFee,
    rainPoint,
    originWeather: wOrigin,
    destWeather: wDest,
    tip: safeTip,
    deliveryFee,
    bogotaTime: now.label
  };
}

export async function readjustActiveOrders(db, saveDb, notifyFn) {
  let changed = false;
  for (const shift of Object.values(db.shifts || {})) {
    const store = (db.stores && db.stores[shift.storeId]) || {};
    for (const d of shift.deliveries || []) {
      const st = String(d.dispatchStatus || "").toLowerCase();
      if (d.cancelled || st === "cancelled" || st === "entregado") continue;
      const q = await calculateFairDeliveryQuote({
        store,
        neighborhood: d.neighborhood,
        destLat: d.destLat,
        destLng: d.destLng,
        distanceKm: d.distanceKm,
        tip: d.tip || 0
      });
      const prevRain = Number(d.rainFee || 0);
      const prevNight = Number(d.nightFee || 0);
      const newRain = Math.max(prevRain, q.rainFee);
      const newNight = Math.max(prevNight, q.nightFee);
      if (newRain > prevRain || newNight > prevNight) {
        const diff = (newRain - prevRain) + (newNight - prevNight);
        d.rainFee = newRain;
        d.nightFee = newNight;
        d.rainPoint = newRain > prevRain ? q.rainPoint : (d.rainPoint || "ninguno");
        d.deliveryFee = Number(d.deliveryFee || 0) + diff;
        if (!Array.isArray(d.auditLog)) d.auditLog = [];
        const reason = `Reajuste automático (+$${diff.toLocaleString("es-CO")} COP · lluvia ${d.rainPoint} / horario ${q.bogotaTime})`;
        d.auditLog.push({ time: q.bogotaTime, role: "Sistema clima/horario", detail: reason });
        changed = true;
        if (typeof notifyFn === "function") await notifyFn(d, reason, q);
      }
    }
  }
  if (changed && typeof saveDb === "function") saveDb(db);
}




export function computePlatformFee(deliveryFee, feePerDelivery = 1000, enabled = true) {
  const gross = Math.max(0, Number(deliveryFee || 0));
  if (!enabled || gross <= 0) {
    return { grossFee: gross, platformFee: 0, platformPct: 0, courierNetFee: gross };
  }
  const platformFee = Math.min(gross, Math.max(0, Number(feePerDelivery || 0)));
  const platformPct = Number(((platformFee / gross) * 100).toFixed(2));
  return {
    grossFee: gross,
    platformFee,
    platformPct,
    courierNetFee: gross - platformFee
  };
}


const localRainReports = new Map();
const RAIN_REPORT_TTL_MS = 45 * 60 * 1000;

export function reportLocalRain({ courierId, lat, lng }) {
  const key = Number(lat).toFixed(2) + ',' + Number(lng).toFixed(2);
  const now = Date.now();
  const list = (localRainReports.get(key) || []).filter((r) => now - r.at < RAIN_REPORT_TTL_MS);
  const id = String(courierId || 'anon');
  const next = list.filter((r) => r.id !== id);
  next.push({ id, at: now });
  localRainReports.set(key, next);
  return { zone: key, confirmations: next.length, active: next.length >= 2 };
}

export function isLocalRainConfirmed(lat, lng) {
  const key = Number(lat).toFixed(2) + ',' + Number(lng).toFixed(2);
  const now = Date.now();
  const list = (localRainReports.get(key) || []).filter((r) => now - r.at < RAIN_REPORT_TTL_MS);
  localRainReports.set(key, list);
  return list.length >= 2;
}
