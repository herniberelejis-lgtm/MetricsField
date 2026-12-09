import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  LARGO_MINIMO_TOKEN_APPLE,
  dispositivoValido,
  leerAutorizacionApple,
  marcaDesde,
  pushTokenValido,
  serialValido,
  tokenPaseApple,
  tokenPaseAppleValido,
  urlServicioApple,
} from "@/lib/wallet/apple-servicio";

// El servicio web de Apple no tiene sesión de MetricsField: el único
// comprobante es el token que viaja dentro del pase. Si este módulo se rompe,
// alguien puede anotar su celular en la tarjeta de otro o pedir pases ajenos.

const SERIAL = "5a412d40-d5ef-49df-b0d2-b961e95dc8cf";
const OTRO = "8c9e6679-7425-40de-944b-e07fc1f90ae7";
const claveAntes = process.env.LOYALTY_PII_KEY;
const nodeEnvAntes = process.env.NODE_ENV;

beforeEach(() => {
  process.env.LOYALTY_PII_KEY = "clave-de-prueba-para-el-token-del-pase";
});
afterEach(() => {
  if (claveAntes === undefined) delete process.env.LOYALTY_PII_KEY;
  else process.env.LOYALTY_PII_KEY = claveAntes;
  (process.env as Record<string, string | undefined>).NODE_ENV = nodeEnvAntes;
});

describe("token del pase", () => {
  it("es estable, cumple el largo mínimo de Apple y valida contra su propio serial", () => {
    const t = tokenPaseApple(SERIAL);
    expect(t).toBe(tokenPaseApple(SERIAL));
    expect(t.length).toBeGreaterThanOrEqual(LARGO_MINIMO_TOKEN_APPLE);
    expect(tokenPaseAppleValido(SERIAL, t)).toBe(true);
  });

  it("el token de un pase no sirve para otro", () => {
    expect(tokenPaseAppleValido(OTRO, tokenPaseApple(SERIAL))).toBe(false);
  });

  it("rechaza tokens vacíos, truncados, alterados o de otro largo", () => {
    const t = tokenPaseApple(SERIAL);
    expect(tokenPaseAppleValido(SERIAL, "")).toBe(false);
    expect(tokenPaseAppleValido(SERIAL, null)).toBe(false);
    expect(tokenPaseAppleValido(SERIAL, undefined)).toBe(false);
    expect(tokenPaseAppleValido(SERIAL, t.slice(0, -1))).toBe(false);
    expect(tokenPaseAppleValido(SERIAL, t + "x")).toBe(false);
    expect(tokenPaseAppleValido(SERIAL, (t[0] === "A" ? "B" : "A") + t.slice(1))).toBe(false);
  });

  it("cambia si cambia la clave: un token viejo no sobrevive a una rotación", () => {
    const t = tokenPaseApple(SERIAL);
    process.env.LOYALTY_PII_KEY = "otra-clave-distinta-de-la-anterior";
    expect(tokenPaseAppleValido(SERIAL, t)).toBe(false);
  });

  it("no valida un serial con formato raro aunque el token coincida", () => {
    expect(tokenPaseAppleValido("../../etc", tokenPaseApple("../../etc"))).toBe(false);
  });

  it("en producción sin clave no firma ni valida (falla cerrado)", () => {
    delete process.env.LOYALTY_PII_KEY;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    expect(() => tokenPaseApple(SERIAL)).toThrow(/LOYALTY_PII_KEY/);
    expect(tokenPaseAppleValido(SERIAL, "cualquier-cosa-de-largo-suficiente")).toBe(false);
  });
});

describe("encabezado Authorization", () => {
  it("lee ApplePass <token>", () => {
    expect(leerAutorizacionApple("ApplePass abcdefghijklmnop1234")).toBe("abcdefghijklmnop1234");
    expect(leerAutorizacionApple("  ApplePass   abcdefghijklmnop1234 ")).toBe("abcdefghijklmnop1234");
  });
  it("rechaza otros esquemas, tokens cortos o con espacios", () => {
    expect(leerAutorizacionApple("Bearer abcdefghijklmnop1234")).toBeNull();
    expect(leerAutorizacionApple("ApplePass corto")).toBeNull();
    expect(leerAutorizacionApple("ApplePass abcdefghijklmnop 1234")).toBeNull();
    expect(leerAutorizacionApple("")).toBeNull();
    expect(leerAutorizacionApple(null)).toBeNull();
  });
});

describe("validación de lo que manda el celular", () => {
  it("serial: solo letras, números y guiones", () => {
    expect(serialValido(SERIAL)).toBe(true);
    for (const malo of ["", "corto", "a/b/c/d/e/f/g/h", "x'; DROP TABLE membresias;--", "a".repeat(65), 12345678, null]) {
      expect(serialValido(malo)).toBe(false);
    }
  });
  it("dispositivo: identificador razonable", () => {
    expect(dispositivoValido("ab12cd34ef56ab12cd34ef56ab12cd34")).toBe(true);
    for (const malo of ["", "corto", "con espacio en medio", "a".repeat(201), "ab/cd/ef/gh/ij", undefined]) {
      expect(dispositivoValido(malo)).toBe(false);
    }
  });
  it("push token: hexadecimal", () => {
    expect(pushTokenValido("a".repeat(64))).toBe(true);
    for (const malo of ["", "zz".repeat(32), "a".repeat(10), "a".repeat(201), 123, null]) {
      expect(pushTokenValido(malo)).toBe(false);
    }
  });
  it("marca passesUpdatedSince: solo milisegundos como número", () => {
    expect(marcaDesde("1730000000000")).toBe(1730000000000);
    expect(marcaDesde("0")).toBe(0);
    for (const malo of [null, undefined, "", "-1", "1e9", "abc", "1.5", "1".repeat(16), "1 OR 1=1"]) {
      expect(marcaDesde(malo as string | null | undefined)).toBeNull();
    }
  });
});

describe("URL del servicio", () => {
  it("solo https, y sin arrastrar rutas ni parámetros", () => {
    expect(urlServicioApple("https://app.metricsfield.com")).toBe("https://app.metricsfield.com/api/apple");
    expect(urlServicioApple("https://app.metricsfield.com/otra/ruta?x=1")).toBe("https://app.metricsfield.com/api/apple");
  });
  it("sin servicio en http o si el origen no es una URL", () => {
    expect(urlServicioApple("http://localhost:3000")).toBeNull();
    expect(urlServicioApple("no es una url")).toBeNull();
    expect(urlServicioApple("")).toBeNull();
  });
});
