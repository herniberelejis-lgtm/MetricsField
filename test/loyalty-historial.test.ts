import { describe, expect, it } from "vitest";
import { cantidadDelMovimiento, describirMovimiento, tipoDeMovimiento, type MovimientoCrudo } from "@/lib/loyalty-historial";

const fila = (r: Partial<MovimientoCrudo>): MovimientoCrudo => ({
  id: 1,
  motivo: "compra",
  delta: 10,
  idemClave: "compra:m:x",
  creadoEn: "2026-12-09T15:00:00Z",
  actor: "",
  misionTipo: null,
  misionUrl: null,
  premio: null,
  ...r,
});
const op = { puntosPorVisita: 10, enSellos: true };

describe("cantidadDelMovimiento", () => {
  it("en sellos cuando son sellos enteros, con signo", () => {
    expect(cantidadDelMovimiento(20, 10, true)).toBe("+2 sellos");
    expect(cantidadDelMovimiento(10, 10, true)).toBe("+1 sello");
    expect(cantidadDelMovimiento(-80, 10, true)).toBe("−8 sellos");
  });
  it("en puntos si la tarjeta es por puntos o no da justo", () => {
    expect(cantidadDelMovimiento(20, 10, false)).toBe("+20 puntos");
    expect(cantidadDelMovimiento(15, 10, true)).toBe("+15 puntos");
    expect(cantidadDelMovimiento(1, 1, false)).toBe("+1 punto");
  });
  it("no se rompe con un valor por visita raro", () => {
    expect(cantidadDelMovimiento(5, 0, true)).toBe("+5 sellos");
  });
});

describe("describirMovimiento: a qué se debe cada sello", () => {
  it("una compra", () => {
    const v = describirMovimiento(fila({ motivo: "compra", delta: 20, actor: "caja@local.com" }), op);
    expect(v).toMatchObject({ tipo: "compra", titulo: "Compra en el local", cantidad: "+2 sellos", suma: true, actor: "caja@local.com" });
  });
  it("una misión dice cuál", () => {
    expect(describirMovimiento(fila({ motivo: "mision", misionTipo: "seguir_redes", misionUrl: "https://www.instagram.com/lagranferia" }), op).titulo).toBe("Misión: Seguir en Instagram");
    expect(describirMovimiento(fila({ motivo: "mision", misionTipo: "resena_google" }), op).titulo).toBe("Misión: Opinar en Google");
    expect(describirMovimiento(fila({ motivo: "mision" }), op).titulo).toBe("Misión cumplida");
  });
  it("un referido", () => {
    expect(describirMovimiento(fila({ motivo: "referido" }), op)).toMatchObject({ tipo: "referido", titulo: "Invitaste a un amigo" });
  });
  it("un premio dice cuál y resta", () => {
    const v = describirMovimiento(fila({ motivo: "canje", delta: -80, premio: "50% OFF EN TU COMPRA" }), op);
    expect(v).toMatchObject({ tipo: "canje", titulo: "Premio entregado: 50% OFF EN TU COMPRA", cantidad: "−8 sellos", suma: false });
    expect(describirMovimiento(fila({ motivo: "canje", delta: -80 }), op).titulo).toBe("Premio entregado");
  });
  it("una operación deshecha se distingue de un ajuste cualquiera", () => {
    expect(tipoDeMovimiento({ motivo: "ajuste_manual", idemClave: "deshacer:12" })).toBe("deshecho");
    expect(tipoDeMovimiento({ motivo: "ajuste_manual", idemClave: "ajuste:xyz" })).toBe("ajuste");
    expect(describirMovimiento(fila({ motivo: "ajuste_manual", idemClave: "deshacer:12", delta: -10 }), op)).toMatchObject({ titulo: "Operación corregida", cantidad: "−1 sello" });
  });
  it("bienvenida y visita", () => {
    expect(describirMovimiento(fila({ motivo: "bienvenida" }), op).titulo).toBe("Bienvenida al club");
    expect(describirMovimiento(fila({ motivo: "visita" }), op).titulo).toBe("Visita");
  });
  it("un motivo desconocido no rompe: se muestra como ajuste", () => {
    expect(describirMovimiento(fila({ motivo: "algo_nuevo" }), op).titulo).toBe("Ajuste del local");
  });
  it("el cliente no ve quién lo cargó si no se lo piden (actor vacío)", () => {
    expect(describirMovimiento(fila({ actor: "" }), op).actor).toBe("");
  });
});

describe("premio deshecho", () => {
  const mov = { id: 9, motivo: "ajuste_manual", delta: 8, idemClave: "deshacer-premio:qr-abc123", creadoEn: "2026-12-09T12:00:00Z", actor: "", misionTipo: null, misionUrl: null, premio: null } as MovimientoCrudo;
  it("se distingue de una compra deshecha y de un ajuste cualquiera", () => {
    expect(tipoDeMovimiento(mov)).toBe("premio_deshecho");
    expect(tipoDeMovimiento({ ...mov, idemClave: "deshacer:44" })).toBe("deshecho");
    expect(tipoDeMovimiento({ ...mov, idemClave: "ajuste:otro" })).toBe("ajuste");
  });
  it("el cliente lo lee como una devolución de sellos, no como un ajuste misterioso", () => {
    const v = describirMovimiento(mov, { puntosPorVisita: 1, enSellos: true });
    expect(v.titulo).toBe("Premio corregido");
    expect(v.detalle).toMatch(/devolvió los sellos/);
    expect(v.cantidad).toBe("+8 sellos");
    expect(v.suma).toBe(true);
  });
});
