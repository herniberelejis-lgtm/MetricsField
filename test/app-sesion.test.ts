import { describe, it, expect, vi, afterEach } from "vitest";
import { codigoDesdeEntrada, crearTokenApp, leerTokenApp, SESION_APP_MAX_MS } from "@/lib/app-sesion";
import { crearCookieSesionGoogle } from "@/lib/sesion";

// Este token ES la sesión de la app móvil: si una de estas pruebas se pone
// en rojo, cualquiera puede leer los datos de un comercio o cambiar a dónde
// mandan sus carteles desde fuera de la app.

afterEach(() => vi.useRealTimers());

const CLAVE = "clave-de-prueba";

describe("token de sesión de la app", () => {
  it("lee el token que ella misma emitió", () => {
    const token = crearTokenApp({ cuentaId: "c1", email: "duenio@example.com" }, CLAVE);
    expect(leerTokenApp(token, CLAVE)).toMatchObject({ cuentaId: "c1", email: "duenio@example.com" });
  });

  it("acepta una sesión sin mail (entró solo con el código)", () => {
    expect(leerTokenApp(crearTokenApp({ cuentaId: "c1", email: null }, CLAVE), CLAVE)?.email).toBeNull();
  });

  it("rechaza un token firmado con otra clave", () => {
    expect(leerTokenApp(crearTokenApp({ cuentaId: "c1", email: null }, "otra"), CLAVE)).toBeNull();
  });

  it("rechaza un payload cambiado con la firma original", () => {
    const [, firma] = crearTokenApp({ cuentaId: "c1", email: null }, CLAVE).split(".");
    const payload = Buffer.from(JSON.stringify({ aud: "app", c: "c2", e: null, exp: Date.now() + 1000 })).toString("base64url");
    expect(leerTokenApp(`${payload}.${firma}`, CLAVE)).toBeNull();
  });

  it("rechaza un token vencido", () => {
    vi.useFakeTimers();
    const token = crearTokenApp({ cuentaId: "c1", email: null }, CLAVE);
    vi.advanceTimersByTime(SESION_APP_MAX_MS + 1000);
    expect(leerTokenApp(token, CLAVE)).toBeNull();
  });

  it("no acepta nada si falta la clave", () => {
    expect(() => crearTokenApp({ cuentaId: "c1", email: null }, "")).toThrow();
    expect(leerTokenApp("x.y", "")).toBeNull();
  });

  it("rechaza basura", () => {
    for (const t of ["", "a", "a.b.c", ".", "a.", ".b", "x".repeat(3000)]) expect(leerTokenApp(t, CLAVE)).toBeNull();
  });

  it("una cookie del panel o del portal no sirve como token de la app, aunque use la misma clave", async () => {
    for (const aud of ["admin", "portal"] as const) {
      const cookie = await crearCookieSesionGoogle("a@example.com", "A", CLAVE, aud);
      expect(leerTokenApp(cookie, CLAVE)).toBeNull();
    }
  });
});

describe("código de acceso pegado por el dueño", () => {
  it("lo saca del link entero del portal", () => {
    expect(codigoDesdeEntrada(" https://app.metricsfield.com/portal/a1b2c3d4e5f60718?rango=30 ")).toBe("a1b2c3d4e5f60718");
  });
  it("acepta el código suelto", () => {
    expect(codigoDesdeEntrada("a1b2c3d4e5f60718")).toBe("a1b2c3d4e5f60718");
  });
  it("devuelve vacío ante cualquier otra cosa", () => {
    for (const e of ["", "abc", "https://otro.com/x", "a b c d e f", "'; DROP TABLE --"]) expect(codigoDesdeEntrada(e)).toBe("");
  });
});
