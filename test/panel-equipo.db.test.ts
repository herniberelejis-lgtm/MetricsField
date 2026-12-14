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

  it("la serie del club trae fechas ordenadas, sin repetir y con enteros no negativos", async () => {
    const serie = await V.getClubSeriePortfolio(hace30, hoy);
    if (serie === null) return;
    const fechas = serie.map((f) => f.fecha);
    expect(fechas).toEqual([...fechas].sort());
    expect(new Set(fechas).size).toBe(fechas.length);
    for (const f of serie) {
      expect(f.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const n of [f.sellos, f.socios, f.premios]) expect(Number.isInteger(n) && n >= 0).toBe(true);
    }
  });

  it("los totales de la serie del club coinciden con los del resumen", async () => {
    const serie = await V.getClubSeriePortfolio(hace30, hoy);
    const club = await V.getClubPortfolio(hace30, hoy);
    if (serie === null || club === null) return;
    expect(serie.reduce((a, f) => a + f.sellos, 0)).toBe(club.sellos);
    expect(serie.reduce((a, f) => a + f.socios, 0)).toBe(club.sociosNuevos);
    expect(serie.reduce((a, f) => a + f.premios, 0)).toBe(club.premiosEntregados);
  });

  it("el ranking de clientes con club respeta el límite, va de mayor a menor y solo trae conteos", async () => {
    const filas = await V.getClubPorClientePortfolio(hace30, hoy, 3);
    expect(filas.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < filas.length; i++) expect(filas[i - 1].visitas).toBeGreaterThanOrEqual(filas[i].visitas);
    for (const f of filas) {
      expect(Object.keys(f).sort()).toEqual(["comercioId", "nombre", "premios", "socios", "visitas"]);
      expect(f.socios).toBeGreaterThan(0);
    }
  });
});

// El Inicio del portal: las series diarias del club son del club de la cuenta, aunque se mire un local.
describe.skipIf(!URL)("Serie diaria del Inicio contra base real", () => {
  it("trae 30 días en cada serie, con premios, y el club se lee del club y no del local", async () => {
    process.env.DATABASE_URL = URL;
    const { getSerieDiaria } = await import("@/lib/db/serie");
    const { sql } = await import("@/lib/sql");
    const filas = await sql`SELECT id FROM comercios WHERE comercio_padre_id IS NULL AND estado = 'activo' ORDER BY id LIMIT 1`;
    if (filas.length === 0) return;
    const club = filas[0].id as string;
    const propia = await getSerieDiaria(club, 30);
    for (const k of ["dias", "sellos", "socios", "premios", "paginas", "toques"] as const) expect(propia[k].length).toBe(30);
    // Pedida "desde un local" que no es el club, con el club como segundo id: mismas visitas, socios y premios.
    const desdeOtro = await getSerieDiaria("zz-local-que-no-existe", 30, club);
    expect(desdeOtro.sellos).toEqual(propia.sellos);
    expect(desdeOtro.socios).toEqual(propia.socios);
    expect(desdeOtro.premios).toEqual(propia.premios);
    expect(desdeOtro.toques.every((n) => n === 0)).toBe(true); // los toques son del local pedido
  });
});
