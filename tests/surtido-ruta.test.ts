import { test } from "node:test";
import assert from "node:assert/strict";
import { clasificarRotacion, ordenarParadas, partidaResuelta, pesoEfectivo, secuenciaEnS, sugerenciasReacomodo, type UbicacionRuta } from "../src/lib/surtido-ruta.ts";

const u = (id: string, zona: UbicacionRuta["zona"], secuencia: number | null, pasillo = "1", anaquel = "A", nivel = "1"): UbicacionRuta =>
  ({ id, codigo: `P${pasillo}-${anaquel}-${nivel}`, pasillo, anaquel, nivel, zona, secuencia });

test("orden: autoservicio → bodega (pesado, luego normal, por secuencia) → tubo → sin ubicación", () => {
  const paradas = [
    { n: "sin lugar", ubicacion: null, peso: "normal" as const },
    { n: "tubo en andén", ubicacion: u("t", "anden_tubo", 50), peso: "tubo" as const },
    { n: "normal 3", ubicacion: u("n3", "bodega", 3), peso: "normal" as const },
    { n: "pesado 9", ubicacion: u("p9", "bodega", 9), peso: "pesado" as const },
    { n: "teflón", ubicacion: u("a", "autoservicio", 1), peso: "normal" as const },
    { n: "normal 1", ubicacion: u("n1", "bodega", 1), peso: "normal" as const },
  ];
  assert.deepEqual(ordenarParadas(paradas).map((x) => x.n), ["teflón", "pesado 9", "normal 1", "normal 3", "tubo en andén", "sin lugar"]);
});

test("el tubo va al final aunque esté capturado en bodega", () => {
  const r = ordenarParadas([
    { n: "tubo", ubicacion: u("t", "bodega", 1), peso: "tubo" as const },
    { n: "codo", ubicacion: u("c", "bodega", 20), peso: "normal" as const },
  ]);
  assert.deepEqual(r.map((x) => x.n), ["codo", "tubo"]);
});

test("peso efectivo: lo capturado manda; si no, tramo o tubería = tubo", () => {
  assert.equal(pesoEfectivo("pesado", "tramo", "tuberia"), "pesado");
  assert.equal(pesoEfectivo(null, "tramo", "conexiones"), "tubo");
  assert.equal(pesoEfectivo(null, "pieza", "tuberia"), "tubo");
  assert.equal(pesoEfectivo(null, "pieza", "valvulas"), "normal");
});

test("secuencia en S: pasillo 1 de ida, pasillo 2 de regreso; niveles juntos", () => {
  const ubs = [
    u("1A1", "bodega", null, "1", "A", "1"), u("1A2", "bodega", null, "1", "A", "2"), u("1B1", "bodega", null, "1", "B", "1"),
    u("2A1", "bodega", null, "2", "A", "1"), u("2B1", "bodega", null, "2", "B", "1"),
    u("AUTO", "autoservicio", null, "0", "A", "1"), u("TUBO", "anden_tubo", null, "9", "A", "1"),
  ];
  const s = secuenciaEnS(ubs);
  const orden = [...s.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
  assert.deepEqual(orden, ["AUTO", "1A1", "1A2", "1B1", "2B1", "2A1", "TUBO"]);
});

test("secuencia en S ignora ubicaciones inactivas", () => {
  const s = secuenciaEnS([{ ...u("x", "bodega", null), activo: false }, u("y", "bodega", null, "1", "B")]);
  assert.equal(s.has("x"), false);
  assert.equal(s.get("y"), 1);
});

test("rotación A/B/C por Pareto de salidas; sin ventas = C", () => {
  const r = clasificarRotacion([{ producto: "a", veces: 70 }, { producto: "b", veces: 20 }, { producto: "c", veces: 7 }, { producto: "d", veces: 3 }], ["a", "b", "c", "d", "e"]);
  assert.deepEqual(["a", "b", "c", "d", "e"].map((p) => r.get(p)), ["A", "A", "B", "C", "C"]);
});

test("reacomodo: A lejos con C cerca; pesado fuera del nivel 1", () => {
  const p = (producto: string, rotacion: "A" | "B" | "C", secuencia: number, peso: "pesado" | "normal" = "normal", nivel = "1") =>
    ({ producto, nombre: producto, rotacion, peso, ubicacion: u(producto, "bodega", secuencia, "1", "A", nivel) });
  const r = sugerenciasReacomodo([p("A-lejos", "A", 40), p("A-cerca", "A", 2), p("C-cerca", "C", 1), p("C-lejos", "C", 50), p("bomba", "B", 5, "pesado", "3")]);
  assert.deepEqual(r.cambios.map((x) => [x.a.producto, x.c.producto]), [["A-lejos", "C-cerca"]]);
  assert.deepEqual(r.pesadosArriba.map((x) => x.producto), ["bomba"]);
});

test("partida resuelta con faltante", () => {
  assert.equal(partidaResuelta({ cantidad: 10, surtida: 7, faltante: 3 }), true);
  assert.equal(partidaResuelta({ cantidad: 10, surtida: 7, faltante: 0 }), false);
});
