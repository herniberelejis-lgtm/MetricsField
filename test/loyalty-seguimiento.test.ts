import { describe, it, expect } from "vitest";
import { anchos, clasificarSocios, cubosFrecuencia, haceCuanto, porcentaje, type SocioSeguimiento } from "@/lib/loyalty-seguimiento";

const AHORA = Date.parse("2026-12-09T12:00:00Z");
const hace = (d: number) => new Date(AHORA - d * 86_400_000).toISOString();

const socio = (o: Partial<SocioSeguimiento> & { membresiaId: string }): SocioSeguimiento => ({
  nombre: o.membresiaId,
  telefono: "3515551234",
  alta: hace(100),
  saldo: 0,
  visitas: 0,
  ultimaVisita: null,
  aceptaPromos: true,
  ...o,
});
const ids = (s: ReturnType<typeof clasificarSocios>, id: string) => s.find((x) => x.id === id)!.socios.map((x) => x.membresiaId);

describe("clasificarSocios", () => {
  const base = { meta: 8, puntosPorVisita: 1, ahora: AHORA };

  it("cerca del premio: faltan 1 o 2 sellos, y no los que ya lo tienen ni los lejanos", () => {
    const seg = clasificarSocios(
      [socio({ membresiaId: "a", saldo: 7 }), socio({ membresiaId: "b", saldo: 6 }), socio({ membresiaId: "c", saldo: 5 }), socio({ membresiaId: "d", saldo: 8 }), socio({ membresiaId: "e", saldo: 20 })],
      base,
    );
    expect(ids(seg, "cerca")).toEqual(["a", "b"]); // el que más cerca está, primero
  });

  it("sin premio cargado (meta 0) no hay 'cerca del premio'", () => {
    const seg = clasificarSocios([socio({ membresiaId: "a", saldo: 7 })], { ...base, meta: 0 });
    expect(ids(seg, "cerca")).toEqual([]);
  });

  it("en riesgo: venía (2+ visitas) y pasaron más de 30 días; el que visitó una sola vez no", () => {
    const seg = clasificarSocios(
      [
        socio({ membresiaId: "viejo", visitas: 5, ultimaVisita: hace(60) }),
        socio({ membresiaId: "mediano", visitas: 3, ultimaVisita: hace(31) }),
        socio({ membresiaId: "reciente", visitas: 4, ultimaVisita: hace(10) }),
        socio({ membresiaId: "una", visitas: 1, ultimaVisita: hace(90) }),
        socio({ membresiaId: "nunca", visitas: 0, ultimaVisita: null }),
      ],
      base,
    );
    expect(ids(seg, "riesgo")).toEqual(["viejo", "mediano"]); // el que hace más que no viene, primero
  });

  it("nuevos: se sumaron hace menos de 7 días", () => {
    const seg = clasificarSocios([socio({ membresiaId: "n1", alta: hace(2) }), socio({ membresiaId: "n2", alta: hace(6) }), socio({ membresiaId: "v", alta: hace(7) })], base);
    expect(ids(seg, "nuevos")).toEqual(["n1", "n2"]);
  });

  it("mejores clientes: 8 o más visitas, de más a menos", () => {
    const seg = clasificarSocios([socio({ membresiaId: "a", visitas: 8 }), socio({ membresiaId: "b", visitas: 15 }), socio({ membresiaId: "c", visitas: 7 })], base);
    expect(ids(seg, "mejores")).toEqual(["b", "a"]);
  });

  it("un socio puede estar en dos segmentos y conserva si acepta promociones", () => {
    const seg = clasificarSocios([socio({ membresiaId: "x", visitas: 9, saldo: 7, ultimaVisita: hace(40), aceptaPromos: false })], base);
    expect(ids(seg, "mejores")).toEqual(["x"]);
    expect(ids(seg, "riesgo")).toEqual(["x"]);
    expect(seg.find((s) => s.id === "riesgo")!.socios[0].aceptaPromos).toBe(false);
  });

  it("con 10 puntos por visita los sellos se cuentan por visita", () => {
    const seg = clasificarSocios([socio({ membresiaId: "a", saldo: 70 })], { meta: 8, puntosPorVisita: 10, ahora: AHORA });
    expect(seg.find((s) => s.id === "cerca")!.socios[0]).toMatchObject({ sellos: 7, faltan: 1 });
  });
});

describe("frecuencia y formato", () => {
  it("agrupa por cantidad de visitas y deja afuera a quien solo se registró", () => {
    const c = cubosFrecuencia([0, 0, 1, 1, 1, 2, 3, 4, 7, 8, 30]);
    expect(c.map((x) => x.socios)).toEqual([3, 2, 2, 2]);
  });
  it("anchos de barra respecto del mayor; todo en cero no inventa barras", () => {
    expect(anchos([61, 74, 52, 27])).toEqual([82, 100, 70, 36]);
    expect(anchos([0, 0])).toEqual([0, 0]);
  });
  it("porcentaje: guion si no hay base, nunca una división por cero", () => {
    expect(porcentaje(124, 214)).toBe("58 %");
    expect(porcentaje(5, 0)).toBe("—");
  });
  it("hace cuánto, en palabras", () => {
    expect(haceCuanto(0)).toBe("hoy");
    expect(haceCuanto(1)).toBe("ayer");
    expect(haceCuanto(41)).toBe("hace 41 días");
    expect(haceCuanto(null)).toBe("nunca");
  });
});
