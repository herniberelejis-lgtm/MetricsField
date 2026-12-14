import { beforeAll, describe, expect, it } from "vitest";

// Los topes de consultas a Places API: valores por defecto, variables de entorno y las claves del contador.
// Puro: no toca la base (la parte con base real está en places-tope.db.test.ts).

describe("Topes de consultas a Places", () => {
  let T: typeof import("@/lib/places-tope");

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgres://u:p@localhost:5432/x";
    T = await import("@/lib/places-tope");
  });

  it("por defecto: 40 por día y 900 por mes (debajo de la cuota gratis de 1.000)", () => {
    expect(T.topesPlaces({})).toEqual({ dia: 40, mes: 900 });
  });

  it("se ajustan con variables de entorno y 0 apaga las consultas", () => {
    expect(T.topesPlaces({ PLACES_TOPE_DIARIO: "10", PLACES_TOPE_MENSUAL: "250" })).toEqual({ dia: 10, mes: 250 });
    expect(T.topesPlaces({ PLACES_TOPE_DIARIO: "0", PLACES_TOPE_MENSUAL: "0" })).toEqual({ dia: 0, mes: 0 });
  });

  it("un valor inválido vuelve al tope por defecto (nunca a 'sin tope')", () => {
    for (const malo of ["abc", "-5", "1.5", "  ", "Infinity", "1e9x"]) {
      expect(T.topesPlaces({ PLACES_TOPE_DIARIO: malo, PLACES_TOPE_MENSUAL: malo })).toEqual({ dia: 40, mes: 900 });
    }
  });

  it("las claves del contador salen de la fecha en UTC", () => {
    expect(T.clavesContador(new Date("2026-12-14T23:59:59Z"))).toEqual({
      dia: "places_enterprise_dia:2026-12-14",
      mes: "places_enterprise_mes:2026-12",
    });
  });
});
