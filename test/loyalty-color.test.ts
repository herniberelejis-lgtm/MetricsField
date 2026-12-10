import { describe, expect, it } from "vitest";
import { PRESETS_COLOR, contraste, paletaTarjeta } from "@/lib/loyalty-color";
import { COLOR_MARCA_DEFAULT, COLOR_PREMIO_LISTO, colorMarcaValido } from "@/lib/loyalty-sellos";

// La paleta de la tarjeta sale del color que eligió el local. Lo que importa: que sea legible con cualquier
// color (un local puede elegir el que quiera) y que no se rompa con valores raros.

const hex = (v: string) => /^#[0-9a-f]{6}$/.test(v);

describe("paletaTarjeta", () => {
  it("con cualquier color de la grilla, el texto y los sellos se leen (4,5:1) y el borde se ve (3:1)", () => {
    const pasos = [0, 51, 102, 153, 204, 255];
    for (const r of pasos) for (const g of pasos) for (const b of pasos) {
      const fondo = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      const p = paletaTarjeta(fondo);
      expect([p.fondo, p.tinta, p.suave, p.hueco, p.borde].every(hex), fondo).toBe(true);
      expect(contraste(p.tinta, p.fondo), `tinta sobre ${fondo}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.suave, p.fondo), `suave sobre ${fondo}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.borde, p.fondo), `borde sobre ${fondo}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("los colores que se ofrecen de entrada y el verde de premio listo cumplen el contraste con holgura (7:1 de tinta)", () => {
    for (const c of PRESETS_COLOR) {
      expect(colorMarcaValido(c.hex), c.id).toBe(c.hex);
      expect(contraste(paletaTarjeta(c.hex).tinta, c.hex), c.id).toBeGreaterThanOrEqual(7);
    }
    expect(contraste(paletaTarjeta(COLOR_PREMIO_LISTO).tinta, COLOR_PREMIO_LISTO)).toBeGreaterThanOrEqual(4.5);
  });

  it("fondo claro lleva tinta oscura y fondo oscuro, tinta clara; las dos del mismo tono, no blanco ni negro puros", () => {
    const claro = paletaTarjeta("#f1e7d3");
    expect(claro.modo).toBe("claro");
    expect(claro.tinta).not.toBe("#000000");
    expect(contraste(claro.tinta, "#ffffff")).toBeGreaterThan(contraste(claro.tinta, "#000000"));
    const oscuro = paletaTarjeta("#1f4e80");
    expect(oscuro.modo).toBe("oscuro");
    expect(oscuro.tinta).not.toBe("#ffffff");
  });

  it("el texto secundario toma el tono del fondo: no es un gris neutro", () => {
    const p = paletaTarjeta("#d3e5f6"); // celeste
    const [r, , b] = [1, 3, 5].map((i) => parseInt(p.suave.slice(i, i + 2), 16));
    expect(b).toBeGreaterThan(r); // sigue siendo azulado
  });

  it("un color inválido cae al de la marca y no entra texto libre", () => {
    expect(paletaTarjeta('"><script>').fondo).toBe(COLOR_MARCA_DEFAULT);
    expect(paletaTarjeta(undefined).fondo).toBe(COLOR_MARCA_DEFAULT);
    expect(JSON.stringify(paletaTarjeta("zzz"))).not.toContain("script");
  });

  it("el hueco está entre el fondo y la tinta, más cerca del fondo", () => {
    const p = paletaTarjeta("#f7d8c3");
    expect(contraste(p.hueco, p.fondo)).toBeLessThan(contraste(p.tinta, p.fondo));
    expect(contraste(p.hueco, p.fondo)).toBeLessThan(1.5);
  });
});
