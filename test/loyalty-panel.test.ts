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

import { sellosBienvenidaValida, sellosMetaValida, tipoImagenReal } from "@/lib/loyalty-panel";

describe("constructor de tarjeta", () => {
  it("la meta de sellos va de 2 a 12", () => {
    expect(sellosMetaValida("8")).toBe(8);
    for (const x of ["1", "13", "0", "-3", "2.5", "x", ""]) expect(sellosMetaValida(x)).toBeNull();
  });
  it("los sellos de bienvenida nunca completan la tarjeta", () => {
    expect(sellosBienvenidaValida("0", 8)).toBe(0);
    expect(sellosBienvenidaValida("7", 8)).toBe(7);
    expect(sellosBienvenidaValida("8", 8)).toBeNull();
    expect(sellosBienvenidaValida("-1", 8)).toBeNull();
  });
  it("el logo se reconoce por sus bytes, no por lo que diga el navegador", () => {
    expect(tipoImagenReal(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(tipoImagenReal(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(tipoImagenReal(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    // un HTML o un SVG disfrazado de PNG no pasa
    expect(tipoImagenReal(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(tipoImagenReal(new TextEncoder().encode("<html>"))).toBeNull();
    expect(tipoImagenReal(new Uint8Array())).toBeNull();
  });
});
