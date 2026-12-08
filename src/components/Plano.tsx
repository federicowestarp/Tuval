import type { Ubicacion } from "@/lib/plano";

/**
 * Plano de la tienda visto desde arriba, generado de las ubicaciones capturadas.
 * Cada pasillo es una fila de anaqueles; la entrada queda abajo y el pasillo 1 es el más cercano.
 * Con `resaltar`: el anaquel en azul Tuval, el camino desde la entrada y los niveles del anaquel (1 = abajo).
 * Colores de marca: piedra de fondo, anaqueles blancos con borde, azul para lo buscado y el punto cian.
 */
const ANCHO = 56, ALTO = 36, SEP = 6, CALLE = 30, LATERAL = 40, MARGEN = 12, ENTRADA = 34;

export function Plano({ ubicaciones, resaltar, compacto = false }: { ubicaciones: Ubicacion[]; resaltar?: Ubicacion | null; compacto?: boolean }) {
  if (ubicaciones.length === 0) return <p className="rounded-[20px] bg-niebla p-4 text-[14px] text-secundario">Todavía no hay ubicaciones capturadas para dibujar el plano.</p>;

  const clave = (x: string | null) => x ?? "—";
  const pasillos = [...new Set(ubicaciones.map((u) => clave(u.pasillo)))];
  const filas = pasillos.map((p) => ({
    pasillo: p,
    anaqueles: [...new Set(ubicaciones.filter((u) => clave(u.pasillo) === p).map((u) => clave(u.anaquel)))],
  }));
  const maxAnaq = Math.max(...filas.map((f) => f.anaqueles.length));
  const w = MARGEN * 2 + LATERAL + maxAnaq * ANCHO + (maxAnaq - 1) * SEP;
  const h = MARGEN + filas.length * (ALTO + CALLE) + ENTRADA - 6;
  // Pasillo 1 abajo, junto a la entrada; cada fila de anaqueles da a la calle que tiene abajo.
  const yFila = (i: number) => MARGEN + (filas.length - 1 - i) * (ALTO + CALLE);
  const xAnaq = (j: number) => MARGEN + LATERAL + j * (ANCHO + SEP);

  const fi = resaltar ? filas.findIndex((f) => f.pasillo === clave(resaltar.pasillo)) : -1;
  const aj = fi >= 0 ? filas[fi].anaqueles.indexOf(clave(resaltar!.anaquel)) : -1;
  const hay = fi >= 0 && aj >= 0;
  const niveles = hay ? ubicaciones.filter((u) => clave(u.pasillo) === filas[fi].pasillo && clave(u.anaquel) === filas[fi].anaqueles[aj]) : [];

  // Camino: de la entrada sube por el pasillo lateral y entra por la calle frente al anaquel.
  const xEntrada = MARGEN + LATERAL / 2;
  const yCalle = hay ? yFila(fi) + ALTO + CALLE / 2 : 0;
  const xDestino = hay ? xAnaq(aj) + ANCHO / 2 : 0;
  const camino = hay ? `M${xEntrada} ${h - 6} V${yCalle} H${xDestino}` : "";

  return (
    <div className={`rounded-[20px] bg-piedra ${compacto ? "p-2" : "p-3"}`}>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${w} ${h}`} className="mx-auto block h-auto w-full" style={{ minWidth: Math.min(w, 280), maxWidth: compacto ? 420 : 560 }}
          role="img" aria-label={hay ? `Plano: pasillo ${filas[fi].pasillo}, anaquel ${filas[fi].anaqueles[aj]}` : "Plano de la tienda"}>
          {filas.map((f, i) => (
            <g key={f.pasillo}>
              <text x={MARGEN + LATERAL - 8} y={yFila(i) + ALTO / 2 + 4} textAnchor="end" fontSize="11" fontWeight="600"
                fill={i === fi ? "var(--azul-tuval)" : "var(--secundario)"}>P{f.pasillo}</text>
              {f.anaqueles.map((a, j) => {
                const aqui = i === fi && j === aj;
                return (
                  <g key={a}>
                    <rect x={xAnaq(j)} y={yFila(i)} width={ANCHO} height={ALTO} rx="8"
                      fill={aqui ? "var(--azul-tuval)" : "#fff"} stroke={aqui ? "var(--azul-tuval)" : "var(--linea)"} strokeWidth="1.5" />
                    <text x={xAnaq(j) + ANCHO / 2} y={yFila(i) + ALTO / 2 + 4} textAnchor="middle" fontSize="12" fontWeight="600"
                      fill={aqui ? "#fff" : "var(--tinta)"}>{a}</text>
                  </g>
                );
              })}
            </g>
          ))}
          {/* Entrada y caja */}
          <line x1={MARGEN} x2={w - MARGEN} y1={h - 18} y2={h - 18} stroke="var(--linea)" strokeWidth="1.5" strokeDasharray="4 4" />
          <text x={w - MARGEN} y={h - 4} textAnchor="end" fontSize="10" fill="var(--secundario)">Entrada · Caja</text>
          {hay && (
            <>
              <path d={camino} fill="none" stroke="var(--azul-tuval)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 6" />
              <circle cx={xEntrada} cy={h - 6} r="5" fill="var(--azul-tuval)" />
              <circle cx={xDestino} cy={yCalle} r="5.5" fill="var(--cian-flujo)" stroke="#fff" strokeWidth="2" />
            </>
          )}
        </svg>
      </div>
      {hay && (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl bg-white p-3">
          <div className="min-w-0 text-[14px]">
            <p className="font-semibold">Pasillo {filas[fi].pasillo} · Anaquel {filas[fi].anaqueles[aj]}</p>
            {niveles.length > 1 && resaltar?.nivel && <p className="text-secundario">Nivel {resaltar.nivel} de {niveles.length}, contando desde abajo</p>}
            {!compacto && <p className="mt-0.5 text-[13px] text-secundario">Sigue la línea desde la entrada.</p>}
          </div>
          {niveles.length > 1 && (
            // Vista de frente del anaquel: el nivel buscado en azul.
            <div className="flex w-12 shrink-0 flex-col-reverse gap-1 rounded-lg border border-linea p-1" aria-hidden>
              {niveles.map((n) => <span key={n.id} className={`block h-2.5 rounded-sm ${n.id === resaltar!.id ? "bg-azul" : "bg-niebla"}`} />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
