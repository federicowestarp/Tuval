import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

/**
 * Lee la foto (o PDF) de la factura impresa que el proveedor le da al chofer y la devuelve con la misma forma que
 * `leerCfdi`, para que la concilie el mismo `conciliarFactura`. La IA además liga cada renglón con la partida de la
 * orden de compra que le corresponde (`productoId`), porque en papel la descripción del proveedor rara vez coincide
 * con el nombre de nuestro catálogo. Sin ANTHROPIC_API_KEY devuelve null y la factura queda para revisión manual.
 */
const Renglon = z.object({
  codigo: z.string().nullable().describe("Código o clave del producto que imprime el proveedor; null si no hay"),
  descripcion: z.string().describe("Descripción tal como viene impresa"),
  cantidad: z.number().describe("Cantidad facturada"),
  valorUnitario: z.number().describe("Precio unitario antes de IVA"),
  importe: z.number().describe("Importe del renglón antes de IVA"),
  productoId: z.string().nullable().describe("id de la partida de la orden de compra que es el mismo producto; null si ninguna lo es o no estás seguro"),
});
const Salida = z.object({
  esFactura: z.boolean().describe("false si la imagen no es una factura o no se puede leer"),
  problema: z.string().nullable().describe("Si no se pudo leer bien: qué falta (borrosa, cortada, sin renglones). null si se leyó completa"),
  folio: z.string().nullable().describe("Serie y folio de la factura, p. ej. A-12345"),
  subtotal: z.number(),
  total: z.number().describe("Total con IVA"),
  conceptos: z.array(Renglon),
});
export type FacturaLeida = { folio: string | null; subtotal: number; total: number; conceptos: (z.infer<typeof Renglon>)[] };
export type PartidaOc = { productoId: string; producto: string; codigo: string | null; cantidad: number };

const SISTEMA = `Lees facturas impresas de proveedores de tubería, conexiones, válvulas, bombas, equipo de alberca y material eléctrico en México.
Te llega la foto o el PDF de una factura y la lista de partidas de nuestra orden de compra a ese proveedor.
Reglas:
- Copia cada renglón de la factura tal cual: cantidad, descripción, código si lo hay, precio unitario e importe antes de IVA. No redondees ni corrijas.
- No inventes renglones ni números. Si un dato no se lee, ponlo en "problema" en vez de adivinarlo.
- Para cada renglón, si es el mismo producto que una partida de la orden (misma medida, material y tipo), pon su id en productoId. Si dudas, null.
- Si la imagen no es una factura o está ilegible, esFactura=false y explica en "problema".`;

let cliente: Anthropic | null = null;

export async function leerFacturaFoto(datos: Buffer, mime: string, partidas: PartidaOc[]): Promise<{ factura: FacturaLeida | null; problema: string | null } | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const archivo: Anthropic.Beta.BetaContentBlockParam = mime === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: datos.toString("base64") } }
    : { type: "image", source: { type: "base64", media_type: mime as "image/jpeg" | "image/png" | "image/webp", data: datos.toString("base64") } };
  const orden = partidas.map((p) => `- id ${p.productoId}: ${p.cantidad} × ${p.producto}${p.codigo ? ` (código proveedor ${p.codigo})` : ""}`).join("\n");
  try {
    cliente ??= new Anthropic();
    // Si el modelo declina por política, el servidor reintenta solo con el modelo de respaldo (fallbacks "default").
    const r = await cliente.beta.messages.parse({
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "medium", format: zodOutputFormat(Salida) },
      system: [{ type: "text", text: SISTEMA, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: [archivo, { type: "text", text: `Partidas de nuestra orden de compra:\n${orden || "(sin partidas)"}` }] }],
    });
    const s = r.parsed_output;
    if (r.stop_reason === "refusal" || !s) return { factura: null, problema: "No se pudo leer la factura." };
    if (!s.esFactura || s.conceptos.length === 0) return { factura: null, problema: s.problema ?? "No se ve una factura en la foto." };
    const ids = new Set(partidas.map((p) => p.productoId));
    const conceptos = s.conceptos.map((c) => ({ ...c, productoId: c.productoId && ids.has(c.productoId) ? c.productoId : null }));
    return { factura: { folio: s.folio, subtotal: s.subtotal, total: s.total, conceptos }, problema: s.problema };
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.error(`Claude ${e.status}: ${e.message}`);
    else console.error(e);
    return { factura: null, problema: "No se pudo leer la factura en este momento." };
  }
}
