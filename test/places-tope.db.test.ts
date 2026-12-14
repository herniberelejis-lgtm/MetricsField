import { beforeAll, describe, expect, it } from "vitest";

// El contador de consultas a Places contra un Postgres REAL: cuenta de a una, corta en el tope del día y en el del
// mes, y no pasa de largo aunque lleguen varias a la vez. Se activa con TEST_DATABASE_URL (base de prueba con
// db/schema.sql; nunca la de producción).

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Tope de Places contra base real", () => {
  let T: typeof import("@/lib/places-tope");
  let sql: typeof import("@/lib/sql").sql;
  // Una fecha lejana para no pisar el contador real de la base de prueba.
  const fecha = new Date("2031-03-09T12:00:00Z");

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    T = await import("@/lib/places-tope");
    sql = (await import("@/lib/sql")).sql;
    const c = T.clavesContador(fecha);
    await sql`DELETE FROM ajustes WHERE clave IN (${c.dia}, ${c.mes})`;
  });

  it("deja pasar hasta el tope del día y corta la siguiente", async () => {
    process.env.PLACES_TOPE_DIARIO = "3";
    process.env.PLACES_TOPE_MENSUAL = "100";
    const r = [];
    for (let i = 0; i < 5; i++) r.push(await T.reservarConsultaPlaces(fecha));
    expect(r).toEqual([true, true, true, false, false]);
  });

  it("varias a la vez no pasan del tope", async () => {
    const c = T.clavesContador(new Date("2031-04-10T12:00:00Z"));
    await sql`DELETE FROM ajustes WHERE clave IN (${c.dia}, ${c.mes})`;
    process.env.PLACES_TOPE_DIARIO = "4";
    process.env.PLACES_TOPE_MENSUAL = "100";
    const r = await Promise.all(Array.from({ length: 12 }, () => T.reservarConsultaPlaces(new Date("2031-04-10T12:00:00Z"))));
    expect(r.filter(Boolean).length).toBe(4);
  });

  it("corta por el tope del mes aunque el del día alcance", async () => {
    const c = T.clavesContador(new Date("2031-05-11T12:00:00Z"));
    await sql`DELETE FROM ajustes WHERE clave IN (${c.dia}, ${c.mes})`;
    process.env.PLACES_TOPE_DIARIO = "50";
    process.env.PLACES_TOPE_MENSUAL = "2";
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await T.reservarConsultaPlaces(new Date("2031-05-11T12:00:00Z")));
    expect(r).toEqual([true, true, false, false]);
  });

  it("con el tope en 0 no consulta nunca", async () => {
    const c = T.clavesContador(new Date("2031-06-12T12:00:00Z"));
    await sql`DELETE FROM ajustes WHERE clave IN (${c.dia}, ${c.mes})`;
    process.env.PLACES_TOPE_DIARIO = "0";
    expect(await T.reservarConsultaPlaces(new Date("2031-06-12T12:00:00Z"))).toBe(false);
  });
});
