import { describe, it, expect } from "vitest";
import { calcularSellos, colorMarcaValido, colorSobre, iconoSelloValido, normalizarIconoSello, trazoDeIcono, ICONOS_SELLO } from "@/lib/loyalty-sellos";

describe("calcularSellos", () => {
  it("8 visitas = beneficio de 8 puntos: 3 puntos son 3 sellos de 8", () => {
    expect(calcularSellos({ saldo: 3, puntosPorVisita: 1, costoMasBarato: 8 })).toMatchObject({ modo: "sellos", meta: 8, conseguidos: 3, faltan: 5, completa: false });
  });
  it("con 10 puntos por visita y premio de 80, la meta sigue siendo 8 visitas", () => {
    expect(calcularSellos({ saldo: 30, puntosPorVisita: 10, costoMasBarato: 80 })).toMatchObject({ meta: 8, conseguidos: 3 });
  });
  it("no pasa de la meta y marca completa cuando alcanza para canjear", () => {
    const e = calcularSellos({ saldo: 25, puntosPorVisita: 1, costoMasBarato: 8 });
    expect(e.conseguidos).toBe(8);
    expect(e.completa).toBe(true);
  });
  it("sin beneficios cargados, o sin puntos por visita, muestra puntos", () => {
    expect(calcularSellos({ saldo: 5, puntosPorVisita: 1, costoMasBarato: null }).modo).toBe("puntos");
    expect(calcularSellos({ saldo: 5, puntosPorVisita: 0, costoMasBarato: 8 }).modo).toBe("puntos");
  });
  it("si la meta no entra en casilleros (más de 12 visitas), muestra puntos", () => {
    expect(calcularSellos({ saldo: 5, puntosPorVisita: 1, costoMasBarato: 50 }).modo).toBe("puntos");
  });
  it("un saldo negativo no rompe nada", () => {
    expect(calcularSellos({ saldo: -4, puntosPorVisita: 1, costoMasBarato: 8 }).conseguidos).toBe(0);
  });
});

describe("validadores de personalización", () => {
  it("el color solo acepta #rrggbb", () => {
    expect(colorMarcaValido("#A1b2C3")).toBe("#a1b2c3");
    for (const x of ["red", "#fff", "#12345g", "javascript:1", "#123456;x", "", null, 5]) expect(colorMarcaValido(x)).toBeNull();
  });
  it("el ícono solo sale de la lista cerrada", () => {
    expect(iconoSelloValido("taza")).toBe(true);
    for (const x of ["<script>", "☕", "taza ", "", "x", null]) expect(iconoSelloValido(x)).toBe(false);
  });
  it("los emojis guardados antes se siguen entendiendo, y lo raro no", () => {
    expect(normalizarIconoSello("☕")).toBe("taza");
    expect(normalizarIconoSello("⭐")).toBe("estrella");
    expect(normalizarIconoSello("corazon")).toBe("corazon");
    for (const x of ["<svg onload=1>", "", "ZZ", null, 4]) expect(normalizarIconoSello(x)).toBeNull();
  });
  it("cada ícono tiene un dibujo y uno desconocido cae al de siempre", () => {
    for (const i of ICONOS_SELLO) expect(trazoDeIcono(i.id).length).toBeGreaterThan(5);
    expect(trazoDeIcono("nada")).toBe(ICONOS_SELLO[0].trazo);
  });
  it("texto blanco sobre fondos oscuros y oscuro sobre claros", () => {
    expect(colorSobre("#10131a")).toBe("#ffffff");
    expect(colorSobre("#fde68a")).toBe("#111827");
    expect(colorSobre("#ffffff")).toBe("#111827");
  });
});
