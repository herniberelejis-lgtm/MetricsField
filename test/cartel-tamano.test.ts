import { describe, it, expect } from "vitest";
import { escalaCartel, medidaCm, tamanoPedido, textoTamano } from "@/lib/cartel-tamano";

describe("tamaño del cartel para imprimir", () => {
  it("acepta centímetros con coma o punto y fuera de rango no", () => {
    expect(medidaCm("14,8")).toBe(14.8);
    expect(medidaCm("21")).toBe(21);
    for (const malo of ["", "abc", "6.9", "121", "-5", null]) expect(medidaCm(malo)).toBeNull();
  });

  it("sin medidas válidas queda en A4", () => {
    expect(tamanoPedido(undefined, undefined)).toEqual({ ancho: 21, alto: 29.7 });
    expect(tamanoPedido("10", "basura")).toEqual({ ancho: 21, alto: 29.7 });
    expect(tamanoPedido("10,5", "14,8")).toEqual({ ancho: 10.5, alto: 14.8 });
  });

  it("escala para que entre entero: A4 es 1, A6 la mitad, apaisado usa el diseño horizontal", () => {
    expect(escalaCartel({ ancho: 21, alto: 29.7 })).toEqual({ escala: 1, apaisado: false });
    expect(escalaCartel({ ancho: 10.5, alto: 14.85 }).escala).toBeCloseTo(0.5, 5);
    expect(escalaCartel({ ancho: 29.7, alto: 21 })).toEqual({ escala: 1, apaisado: true });
    // Un cuadrado se limita por el alto del diseño vertical, para no cortarse.
    expect(escalaCartel({ ancho: 10, alto: 10 }).escala).toBeCloseTo(10 / 29.7, 5);
  });

  it("muestra la medida con coma", () => {
    expect(textoTamano({ ancho: 14.8, alto: 21 })).toBe("14,8 × 21 cm");
  });
});
