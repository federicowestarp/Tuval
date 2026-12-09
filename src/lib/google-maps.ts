import type { Punto } from "@/lib/planear-ruta";

/**
 * Google Maps desde el servidor (clave GOOGLE_MAPS_API_KEY, restringida a Routes, Geocoding y Places).
 * Todo es opcional: si no hay clave, se agota la cuota o Google no responde, se regresa null
 * y la app sigue con su cálculo propio. Nunca se llama al abrir una pantalla, solo al planear o al escribir una dirección.
 */
const CLAVE = process.env.GOOGLE_MAPS_API_KEY ?? "";
export const hayGoogle = () => CLAVE.length > 0;

/** Último motivo de falla (sin datos sensibles), para diagnosticar desde la app: sin clave, permiso, API sin activar… */
let ultimoMotivo = "";
export const motivoFalla = () => (CLAVE ? ultimoMotivo : "sin_clave");

async function pedir<T>(url: string, init: RequestInit & { campos?: string }, ms = 6000): Promise<T | null> {
  if (!CLAVE) return null;
  try {
    const r = await fetch(url, {
      ...init,
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": CLAVE, ...(init.campos ? { "X-Goog-FieldMask": init.campos } : {}), ...init.headers },
      signal: AbortSignal.timeout(ms),
      cache: "no-store",
    });
    if (!r.ok) {
      const cuerpo = await r.text();
      console.error("google-maps", url.split("?")[0], r.status, cuerpo.slice(0, 300));
      let razon = "";
      try { const j = JSON.parse(cuerpo); razon = [j.error?.status, j.error?.details?.find((d: { reason?: string }) => d.reason)?.reason, String(j.error?.message ?? "").replace(/AIza[\w-]+/g, "…").slice(0, 160)].filter(Boolean).join(":"); } catch { /* no JSON */ }
      ultimoMotivo = `http_${r.status}${razon ? `:${razon}` : ""}`;
      return null;
    }
    ultimoMotivo = "";
    return (await r.json()) as T;
  } catch (e) {
    console.error("google-maps", url.split("?")[0], (e as Error).message);
    ultimoMotivo = (e as Error).name === "TimeoutError" ? "tiempo_agotado" : "red";
    return null;
  }
}

const ll = (p: Punto) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
const segundos = (d?: string) => Number(String(d ?? "0s").replace("s", "")) || 0;

/**
 * Tiempo y distancia reales de manejo, tramo por tramo, en el orden dado (con tráfico a la hora de salida).
 * `puntos[0]` es el origen. Hasta 25 paradas intermedias (límite de Google). Devuelve un tramo por cada parada.
 */
export async function tramosConTrafico(puntos: Punto[], salida: Date): Promise<{ segundos: number; metros: number }[] | null> {
  if (puntos.length < 2 || puntos.length > 27) return null;
  // Google solo acepta hora de salida futura; si ya pasó, calcula con el tráfico de ahora.
  const futura = salida.getTime() > Date.now() + 60_000;
  const r = await pedir<{ routes?: { legs?: { duration?: string; distanceMeters?: number }[] }[] }>(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    {
      method: "POST",
      campos: "routes.legs.duration,routes.legs.distanceMeters",
      body: JSON.stringify({
        origin: ll(puntos[0]),
        destination: ll(puntos[puntos.length - 1]),
        intermediates: puntos.slice(1, -1).map(ll),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        ...(futura ? { departureTime: salida.toISOString() } : {}),
        languageCode: "es-MX",
        units: "METRIC",
      }),
    },
  );
  const legs = r?.routes?.[0]?.legs;
  if (!legs || legs.length !== puntos.length - 1) return null;
  return legs.map((l) => ({ segundos: segundos(l.duration), metros: l.distanceMeters ?? 0 }));
}

export type Sugerencia = { id: string; principal: string; secundario: string };

/** Sugerencias de dirección mientras el cliente escribe (México, con preferencia por Puebla). */
export async function sugerirDirecciones(texto: string, sesion: string): Promise<Sugerencia[] | null> {
  const r = await pedir<{ suggestions?: { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[] }>(
    "https://places.googleapis.com/v1/places:autocomplete",
    {
      method: "POST",
      body: JSON.stringify({
        input: texto,
        sessionToken: sesion,
        languageCode: "es-MX",
        regionCode: "MX",
        includedRegionCodes: ["mx"],
        locationBias: { circle: { center: { latitude: 19.0433, longitude: -98.1981 }, radius: 50000 } },
      }),
    },
    4000,
  );
  if (!r) return null;
  return (r.suggestions ?? []).flatMap((s) => {
    const p = s.placePrediction;
    if (!p) return [];
    return [{ id: p.placeId, principal: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "", secundario: p.structuredFormat?.secondaryText?.text ?? "" }];
  }).slice(0, 5);
}

export type Lugar = { direccion: string; lat: number; lng: number; estado: string | null; municipio: string | null; cp: string | null };

/** Punto exacto y partes de la dirección elegida (cierra la sesión de autocompletado). */
export async function detalleLugar(id: string, sesion: string): Promise<Lugar | null> {
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(id)) return null;
  const r = await pedir<{ formattedAddress?: string; location?: { latitude: number; longitude: number }; addressComponents?: { longText: string; types: string[] }[] }>(
    `https://places.googleapis.com/v1/places/${id}?languageCode=es-MX&regionCode=MX&sessionToken=${encodeURIComponent(sesion)}`,
    { method: "GET", campos: "formattedAddress,location,addressComponents" },
    4000,
  );
  if (!r?.location) return null;
  const parte = (t: string) => r.addressComponents?.find((c) => c.types.includes(t))?.longText ?? null;
  return {
    direccion: (r.formattedAddress ?? "").replace(/, (México|Mexico|Méx\.)$/, ""),
    lat: r.location.latitude,
    lng: r.location.longitude,
    estado: parte("administrative_area_level_1"),
    municipio: parte("locality") ?? parte("administrative_area_level_2"),
    cp: parte("postal_code"),
  };
}

/**
 * Busca un lugar por texto (nombre o dirección) y devuelve su punto. Para ubicar bodegas y sucursales.
 * Primero con autocompletado + detalle (mismo permiso que ya usan las direcciones de clientes);
 * si no encuentra, con Text Search.
 */
export async function buscarLugar(texto: string): Promise<{ lat: number; lng: number; direccion: string } | null> {
  const sesion = crypto.randomUUID();
  const sugerencias = await sugerirDirecciones(texto.slice(0, 200), sesion);
  if (sugerencias?.[0]) {
    const l = await detalleLugar(sugerencias[0].id, sesion);
    if (l) return { lat: l.lat, lng: l.lng, direccion: l.direccion };
  }
  return buscarLugarTexto(texto);
}

async function buscarLugarTexto(texto: string): Promise<{ lat: number; lng: number; direccion: string } | null> {
  const r = await pedir<{ places?: { location?: { latitude: number; longitude: number }; formattedAddress?: string }[] }>(
    "https://places.googleapis.com/v1/places:searchText",
    {
      method: "POST",
      campos: "places.location,places.formattedAddress",
      body: JSON.stringify({
        textQuery: texto.slice(0, 200),
        languageCode: "es-MX",
        regionCode: "MX",
        locationBias: { circle: { center: { latitude: 19.0433, longitude: -98.1981 }, radius: 50000 } },
      }),
    },
    5000,
  );
  const p = r?.places?.[0];
  return p?.location ? { lat: p.location.latitude, lng: p.location.longitude, direccion: p.formattedAddress ?? "" } : null;
}

/** Coordenadas escritas dentro de una liga de Google Maps (@lat,lng · !3dlat!4dlng · q=lat,lng · ll=lat,lng). */
function coordenadasEnLiga(u: string): { lat: number; lng: number } | null {
  const t = decodeURIComponent(u);
  // Google escribe a veces un "+" (espacio) antes de la longitud: /maps/search/19.07,+-98.23
  const m = t.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? t.match(/@(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/)
    ?? t.match(/\/maps\/(?:search|place|dir)\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/)
    ?? t.match(/[?&](?:q|ll|query|destination|center)=(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

/** Punto en el HTML de una página de Google Maps (centro del mapa en APP_INITIALIZATION_STATE o coordenadas sueltas). */
function coordenadasEnHtml(html: string): { lat: number; lng: number } | null {
  const ini = html.match(/APP_INITIALIZATION_STATE=\[\[\[(-?\d+(?:\.\d+)?),(-?\d+\.\d+),(-?\d+\.\d+)\]/);
  if (ini) return { lat: Number(ini[3]), lng: Number(ini[2]) };
  const meta = html.match(/<meta[^>]+content="[^"]*?(-?\d{1,2}\.\d{4,}),\s*(-?\d{1,3}\.\d{4,})/);
  if (meta) return { lat: Number(meta[1]), lng: Number(meta[2]) };
  return coordenadasEnLiga(html.match(/https:\/\/(?:www\.)?google\.[^"'\s]*\/maps[^"'\s]*/)?.[0] ?? "");
}

const NAVEGADOR = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

export type UbicacionLeida = { lat: number; lng: number; como: string } | { error: string };

/**
 * Ubicación a partir de lo que pegue la persona: "lat, lng", la liga larga o corta (maps.app.goo.gl) de Google Maps,
 * o el nombre/dirección del lugar. Las ligas cortas se siguen hasta la liga larga; si esa no trae coordenadas,
 * se buscan en la página o se busca el nombre del lugar en Google. Si falla, dice a dónde llevó la liga.
 */
export async function resolverUbicacion(entrada: string): Promise<UbicacionLeida> {
  const texto = entrada.trim();
  if (!texto) return { error: "vacío" };
  const directo = coordenadasEnLiga(texto) ?? (() => {
    const m = texto.match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
    return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
  })();
  if (directo) return { ...directo, como: "coordenadas" };

  const liga = texto.match(/https?:\/\/\S+/)?.[0];
  if (!liga) {
    const l = await buscarLugar(texto);
    return l ? { lat: l.lat, lng: l.lng, como: `búsqueda en Google: ${l.direccion}` } : { error: "Google no encontró ese lugar" };
  }
  let url = liga;
  let rastro = "";
  try {
    if (!/(^|\.)(goo\.gl|google\.[a-z.]+|g\.co)$/.test(new URL(url).hostname)) return { error: "no es una liga de Google Maps" };
    for (let i = 0; i < 8; i++) {
      const c = coordenadasEnLiga(url);
      if (c) return { ...c, como: "liga de Google Maps" };
      const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "User-Agent": NAVEGADOR, "Accept-Language": "es-MX,es;q=0.9" }, cache: "no-store" });
      const u = new URL(url);
      rastro = `${r.status} ${u.hostname}${u.pathname.slice(0, 60)}${u.search ? "?" + [...u.searchParams.keys()].slice(0, 6).join(",") : ""}`;
      const siguiente = r.headers.get("location");
      if (siguiente) { url = new URL(siguiente, url).toString(); continue; }
      // El punto del mapa viene casi al final de la página de Google Maps: se lee completa (hasta 4 MB).
      const html = r.ok ? (await r.text()).slice(0, 4_000_000) : "";
      const enHtml = coordenadasEnHtml(html);
      if (enHtml) return { ...enHtml, como: "liga de Google Maps" };
      // Redirección escrita en la página (meta refresh o JS).
      const salto = html.match(/http-equiv="refresh"[^>]*url=([^"'>]+)/i)?.[1] ?? html.match(/location\.(?:replace|href)\s*=?\s*\(?["']([^"']+maps[^"']*)["']/)?.[1];
      if (salto && i < 7) { url = new URL(salto.replace(/&amp;/g, "&"), url).toString(); continue; }
      break;
    }
  } catch (e) {
    rastro = `${rastro} · ${(e as Error).name}`;
  }
  // La liga larga suele traer el nombre del lugar: /maps/place/<nombre>/ o ?q=<nombre>.
  let d = url;
  try { d = decodeURIComponent(url); } catch { /* liga con % sueltos: se usa tal cual */ }
  const nombre = d.match(/\/place\/([^/@?]+)/)?.[1] ?? d.match(/[?&](?:q|query)=([^&]+)/)?.[1];
  if (nombre) {
    const limpio = nombre.replace(/\+/g, " ").trim();
    const l = await buscarLugar(limpio);
    if (l) return { lat: l.lat, lng: l.lng, como: `búsqueda en Google: ${l.direccion}` };
    return { error: `la liga llevó a ${rastro}; busqué «${limpio.slice(0, 80)}» en Google y no respondió${motivoFalla() ? ` (${motivoFalla()})` : " con resultados"}` };
  }
  return { error: `la liga llevó a ${rastro || "ningún lado"}` };
}
