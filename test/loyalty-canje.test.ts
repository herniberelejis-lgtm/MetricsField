import { describe, expect, it } from "vitest";
import { HORAS_CUENTA_NUEVA, evaluarCanje, haceCuanto, type ResumenCanjesSocio } from "@/lib/loyalty-canje";
import { MAX_CANJES_LOCAL_DIA, MAX_CANJES_SOCIO_DIA, verificarTopesCanje } from "@/lib/loyalty-caja";

const AHORA = Date.parse("2026-12-09T15:00:00Z");
const hace = (horas: number) => new Date(AHORA - horas * 3_600_000).toISOString();
const base = (r: Partial<ResumenCanjesSocio> = {}): ResumenCanjesSocio => ({ total: 0, hoy: 0, ultimoEn: null, ultimoPremio: null, socioDesde: hace(24 * 40), ...r });

describe("haceCuanto", () => {
  it("dice horas y días sin fechas largas", () => {
    expect(haceCuanto(hace(0.2), AHORA)).toBe("hace menos de una hora");
    expect(haceCuanto(hace(1), AHORA)).toBe("hace 1 hora");
    expect(haceCuanto(hace(5), AHORA)).toBe("hace 5 horas");
    expect(haceCuanto(hace(24), AHORA)).toBe("hace 1 día");
    expect(haceCuanto(hace(24 * 9), AHORA)).toBe("hace 9 días");
  });
  it("no rompe con una fecha rara", () => {
    expect(haceCuanto("no es una fecha", AHORA)).toBe("hace un tiempo");
  });
});

describe("evaluarCanje: lo que ve el cajero antes de entregar", () => {
  it("el primer premio de un socio se avisa y no pide nada extra", () => {
    const e = evaluarCanje(base(), AHORA);
    expect(e.avisos).toEqual([{ nivel: "info", texto: "Es el primer premio de este socio." }]);
    expect(e.pideConfirmacionExtra).toBe(false);
  });

  it("si ya canjeó otros, dice cuántos, cuál fue el último y cuándo", () => {
    const e = evaluarCanje(base({ total: 3, ultimoEn: hace(24 * 10), ultimoPremio: "Café gratis" }), AHORA);
    expect(e.avisos[0].texto).toBe("Ya canjeó 3 premios. El último fue hace 10 días (Café gratis).");
    expect(e.pideConfirmacionExtra).toBe(false);
    expect(evaluarCanje(base({ total: 1, ultimoEn: hace(24 * 10), ultimoPremio: null }), AHORA).avisos[0].texto).toBe("Ya canjeó 1 premio. El último fue hace 10 días.");
  });

  it("otro premio el mismo día pide confirmación extra", () => {
    const e = evaluarCanje(base({ total: 2, hoy: 1, ultimoEn: hace(2), ultimoPremio: "Café gratis" }), AHORA);
    expect(e.avisos.some((a) => a.nivel === "atencion" && /hoy/.test(a.texto))).toBe(true);
    expect(e.pideConfirmacionExtra).toBe(true);
  });

  it("un premio de ayer a la noche también llama la atención (menos de un día)", () => {
    const e = evaluarCanje(base({ total: 1, hoy: 0, ultimoEn: hace(20), ultimoPremio: "Café gratis" }), AHORA);
    expect(e.avisos.some((a) => a.nivel === "atencion" && /hace 20 horas/.test(a.texto))).toBe(true);
    expect(e.pideConfirmacionExtra).toBe(true);
  });

  it("una cuenta recién creada que ya cobra un premio es la señal clásica de una cuenta armada: se avisa", () => {
    const e = evaluarCanje(base({ socioDesde: hace(3) }), AHORA);
    expect(e.avisos.some((a) => a.nivel === "atencion" && /Cuenta nueva/.test(a.texto))).toBe(true);
    expect(e.pideConfirmacionExtra).toBe(true);
    // pasado el umbral ya no
    const vieja = evaluarCanje(base({ socioDesde: hace(HORAS_CUENTA_NUEVA + 1) }), AHORA);
    expect(vieja.pideConfirmacionExtra).toBe(false);
  });

  it("no inventa avisos con datos raros", () => {
    const e = evaluarCanje(base({ socioDesde: "x", total: 1, ultimoEn: "y" }), AHORA);
    expect(e.pideConfirmacionExtra).toBe(false);
  });
});

describe("topes de premios por día", () => {
  it("corta el premio que se pasa del tope del socio", () => {
    expect(verificarTopesCanje({ canjesSocioHoy: MAX_CANJES_SOCIO_DIA - 1, canjesLocalHoy: 0 }).ok).toBe(true);
    const r = verificarTopesCanje({ canjesSocioHoy: MAX_CANJES_SOCIO_DIA, canjesLocalHoy: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/máximo por día/);
  });
  it("corta el premio que se pasa del tope del local", () => {
    expect(verificarTopesCanje({ canjesSocioHoy: 0, canjesLocalHoy: MAX_CANJES_LOCAL_DIA - 1 }).ok).toBe(true);
    expect(verificarTopesCanje({ canjesSocioHoy: 0, canjesLocalHoy: MAX_CANJES_LOCAL_DIA }).ok).toBe(false);
  });
});
