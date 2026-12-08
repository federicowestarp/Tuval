import { detalleLugar, motivoFalla, sugerirDirecciones, tramosConTrafico } from "@/lib/google-maps";

/**
 * Autocompletar direcciones (Google Places) sin exponer la clave del servidor.
 * GET ?q=texto&s=sesion → sugerencias · GET ?id=lugar&s=sesion → punto exacto y partes de la dirección.
 * Tope por visitante para que nadie gaste la cuota de Tuval desde fuera.
 */
const TOPE_POR_HORA = 120;
const usos = new Map<string, { n: number; desde: number }>();

function permitido(req: Request): boolean {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const ahora = Date.now();
  const u = usos.get(ip);
  if (!u || ahora - u.desde > 3600_000) { usos.set(ip, { n: 1, desde: ahora }); return true; }
  u.n++;
  if (usos.size > 5000) usos.clear();
  return u.n <= TOPE_POR_HORA;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const sesion = (url.searchParams.get("s") ?? "").slice(0, 64);
  const sinCache = { headers: { "Cache-Control": "no-store" } };
  if (!/^[A-Za-z0-9-]{8,64}$/.test(sesion)) return Response.json({ error: "sesion" }, { status: 400, ...sinCache });
  if (!permitido(req)) return Response.json({ sugerencias: [] }, { status: 429, ...sinCache });
  // Diagnóstico temporal: ¿la misma clave sí funciona con rutas? (dos puntos fijos en Puebla, sin datos de nadie)
  if (url.searchParams.get("prueba") === "rutas") {
    const t = await tramosConTrafico([{ lat: 19.0433, lng: -98.1981 }, { lat: 19.0622, lng: -98.2232 }], new Date());
    return Response.json({ rutas: t ? "ok" : motivoFalla() }, sinCache);
  }
  const id = url.searchParams.get("id");
  if (id) return Response.json({ lugar: await detalleLugar(id, sesion) }, sinCache);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 4) return Response.json({ sugerencias: [] }, sinCache);
  const sugerencias = await sugerirDirecciones(q, sesion);
  return Response.json({ sugerencias: sugerencias ?? [], disponible: sugerencias !== null, ...(sugerencias === null ? { motivo: motivoFalla() } : {}) }, sinCache);
}
