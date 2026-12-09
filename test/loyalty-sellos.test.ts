import { describe, it, expect } from "vitest";
import { COLOR_MARCA_DEFAULT, COLOR_PREMIO_LISTO, calcularSellos, colorDeTarjeta, colorMarcaValido, colorSobre, iconoSelloValido, normalizarIconoSello, trazoDeIcono, ICONOS_SELLO } from "@/lib/loyalty-sellos";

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

describe("colorDeTarjeta: la tarjeta se pone verde al ganar", () => {
  it("sin premio listo conserva el color del local", () => {
    expect(colorDeTarjeta("#0f766e", false)).toBe("#0f766e");
    expect(colorDeTarjeta("#F3D9C4", false)).toBe("#f3d9c4");
  });

  it("con el premio listo es siempre el mismo verde, sea cual sea el color del local", () => {
    for (const marca of ["#0f766e", "#10131a", "#f3d9c4", "#ffffff", "#c8d9ee", "#b91c1c", "no es un color", null, undefined]) {
      expect(colorDeTarjeta(marca, true)).toBe(COLOR_PREMIO_LISTO);
    }
  });

  it("un color inválido (sin premio listo) cae al color por defecto, no a algo roto", () => {
    expect(colorDeTarjeta('"><script>', false)).toBe(COLOR_MARCA_DEFAULT);
    expect(colorDeTarjeta(undefined, false)).toBe(COLOR_MARCA_DEFAULT);
  });

  it("el verde es un color válido, se lee con letra blanca y su contraste cumple AA (5:1)", () => {
    expect(colorMarcaValido(COLOR_PREMIO_LISTO)).toBe(COLOR_PREMIO_LISTO);
    expect(colorSobre(COLOR_PREMIO_LISTO)).toBe("#ffffff");
    const canal = (i: number) => {
      const c = parseInt(COLOR_PREMIO_LISTO.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luz = 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
    expect(1.05 / (luz + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  it("se dispara justo cuando la tarjeta se completa y se apaga al gastar el premio", () => {
    const e = (saldo: number) => calcularSellos({ saldo, puntosPorVisita: 1, costoMasBarato: 8 });
    expect(colorDeTarjeta("#0f766e", e(7).completa)).toBe("#0f766e");
    expect(colorDeTarjeta("#0f766e", e(8).completa)).toBe(COLOR_PREMIO_LISTO);
    expect(colorDeTarjeta("#0f766e", e(12).completa)).toBe(COLOR_PREMIO_LISTO); // le sobra: puede cobrar y queda en verde
    expect(colorDeTarjeta("#0f766e", e(12 - 8).completa)).toBe("#0f766e"); // después de cobrar vuelve a su color
  });

  it("también en tarjetas por puntos (premio caro, sin casilleros)", () => {
    const e = (saldo: number) => calcularSellos({ saldo, puntosPorVisita: 1, costoMasBarato: 500 });
    expect(colorDeTarjeta("#0f766e", e(499).completa)).toBe("#0f766e");
    expect(colorDeTarjeta("#0f766e", e(500).completa)).toBe(COLOR_PREMIO_LISTO);
  });

  it("sin ningún premio cargado nunca se pone verde", () => {
    expect(colorDeTarjeta("#0f766e", calcularSellos({ saldo: 999, puntosPorVisita: 1, costoMasBarato: null }).completa)).toBe("#0f766e");
  });
});

