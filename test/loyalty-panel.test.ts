import { describe, it, expect } from "vitest";
import { costoBeneficioValido, nombreBeneficioValido, nonceValido, puntosManualValido, MAX_PUNTOS_MANUAL } from "@/lib/loyalty-panel";

// Lo que el dueño carga desde el portal mueve valor del comercio y la
// credencial es el código del portal: los topes son la última defensa si ese
// código se filtra.

describe("puntosManualValido", () => {
  it("acepta enteros de 1 al tope", () => {
    expect(puntosManualValido("1")).toBe(1);
    expect(puntosManualValido(String(MAX_PUNTOS_MANUAL))).toBe(MAX_PUNTOS_MANUAL);
  });
  it("rechaza cero, negativos, decimales, textos y pasarse del tope", () => {
    for (const x of ["0", "-5", "2.5", "1e3", "abc", "", " ", String(MAX_PUNTOS_MANUAL + 1), "99999999", null, undefined, NaN, Infinity]) {
      expect(puntosManualValido(x)).toBeNull();
    }
  });
});

describe("costoBeneficioValido / nombreBeneficioValido", () => {
  it("costo entero de 1 a 100.000", () => {
    expect(costoBeneficioValido("8")).toBe(8);
    for (const x of ["0", "100001", "-1", "3.5", "x"]) expect(costoBeneficioValido(x)).toBeNull();
  });
  it("nombre de 2 a 80 caracteres, con espacios normalizados", () => {
    expect(nombreBeneficioValido("  Café   gratis ")).toBe("Café gratis");
    for (const x of ["", " ", "a", "x".repeat(81), null, 5]) expect(nombreBeneficioValido(x)).toBeNull();
  });
});

describe("nonceValido", () => {
  it("acepta un uuid y rechaza lo raro (va dentro de una clave única)", () => {
    expect(nonceValido(crypto.randomUUID())).not.toBeNull();
    for (const x of ["", "corto", "a b c d e f g h", "x'; DROP TABLE", "x".repeat(65), null]) expect(nonceValido(x)).toBeNull();
  });
});
