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
