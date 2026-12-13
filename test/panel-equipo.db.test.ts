import { beforeAll, describe, expect, it } from "vitest";

// Las consultas del tablero del equipo contra un Postgres REAL: toques por día y por cliente de la cartera y los
// totales del club. Solo agregados. Se activa con TEST_DATABASE_URL (una base de prueba con db/schema.sql y las
// migraciones; nunca la de producción).

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Tablero del equipo contra base real", () => {
  let V: typeof import("@/lib/db/panel-equipo");
  const hoy = new Date().toISOString().slice(0, 10);
  const hace30 = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    V = await import("@/lib/db/panel-equipo");
  });

  it("los toques por día vienen ordenados, sin fechas repetidas y con enteros", async () => {
    const filas = await V.getTapsPorDiaPortfolio(hace30, hoy);
    const fechas = filas.map((f) => f.fecha);
    expect(fechas).toEqual([...fechas].sort());
    expect(new Set(fechas).size).toBe(fechas.length);
    for (const f of filas) {
      expect(f.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isInteger(f.nfc) && Number.isInteger(f.qr)).toBe(true);
      expect(f.nfc + f.qr).toBeGreaterThan(0);
    }
  });

  it("el ranking de clientes respeta el límite y va de mayor a menor", async () => {
    const filas = await V.getTapsPorClientePortfolio(hace30, hoy, 3);
    expect(filas.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < filas.length; i++) expect(filas[i - 1].taps).toBeGreaterThanOrEqual(filas[i].taps);
  });

  it("el club devuelve solo conteos (o null si las tablas no están)", async () => {
    const club = await V.getClubPortfolio(hace30, hoy);
    if (club === null) return;
    expect(Object.keys(club).sort()).toEqual(["locales", "premiosEntregados", "socios", "sociosNuevos", "sellos"].sort());
    for (const v of Object.values(club)) expect(Number.isInteger(v) && v >= 0).toBe(true);
    expect(club.sociosNuevos).toBeLessThanOrEqual(club.socios);
  });
});
