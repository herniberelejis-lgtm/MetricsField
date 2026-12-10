import { describe, it, expect } from "vitest";
import {
  MAX_MISIONES_LOCAL_DIA,
  MAX_MISIONES_SOCIO_DIA,
  MAX_SELLOS_LOCAL_DIA,
  MAX_SELLOS_SOCIO_DIA,
  actorDeOperacion,
  enmascararTelefono,
  normalizarConsulta,
  operacionValida,
  puedeDeshacer,
  puedeDeshacerPremio,
  sellosOperacionValidos,
  verificarTopes,
  verificarTopesMision,
} from "@/lib/loyalty-caja";

// La Caja es lo que más se puede abusar: con estos topes un acceso filtrado o un
// cajero deshonesto tiene un daño máximo chico y conocido. Si un test de acá se
// pone rojo, el cambio está mal, no el test.

describe("sellos por operación", () => {
  it("de 1 a 2, enteros", () => {
    for (const ok of [1, 2, "2"]) expect(sellosOperacionValidos(ok)).not.toBeNull();
  });
  it("rechaza 0, 4, 500, negativos, decimales y cualquier cosa rara (el hueco de los 500 puntos)", () => {
    for (const x of [0, 3, 4, 500, -1, 1.5, "1e2", "abc", "", null, undefined, NaN, Infinity, {}, [], "2; DROP TABLE"]) {
      expect(sellosOperacionValidos(x)).toBeNull();
    }
  });
});

describe("topes diarios", () => {
  it("permite hasta el máximo por socio y corta el siguiente", () => {
    expect(verificarTopes({ sellos: 1, sellosSocioHoy: MAX_SELLOS_SOCIO_DIA - 1, sellosLocalHoy: 0 }).ok).toBe(true);
    const r = verificarTopes({ sellos: 1, sellosSocioHoy: MAX_SELLOS_SOCIO_DIA, sellosLocalHoy: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/máximo por día/);
  });
  it("si se pasa por poco, dice cuántos quedan", () => {
    const r = verificarTopes({ sellos: 2, sellosSocioHoy: MAX_SELLOS_SOCIO_DIA - 1, sellosLocalHoy: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/1 sello más/);
  });
  it("tope del local por día", () => {
    expect(verificarTopes({ sellos: 1, sellosSocioHoy: 0, sellosLocalHoy: MAX_SELLOS_LOCAL_DIA - 1 }).ok).toBe(true);
    expect(verificarTopes({ sellos: 1, sellosSocioHoy: 0, sellosLocalHoy: MAX_SELLOS_LOCAL_DIA }).ok).toBe(false);
  });
});

describe("buscador", () => {
  it("por nombre, con 3 o más letras; por celular, con 4 o más dígitos", () => {
    expect(normalizarConsulta("Hernán")).toEqual({ tipo: "nombre", valor: "Hernán" });
    expect(normalizarConsulta("  351 550-5592 ")).toEqual({ tipo: "telefono", valor: "3515505592" });
    expect(normalizarConsulta("5592")).toEqual({ tipo: "telefono", valor: "5592" });
  });
  it("no deja recorrer la lista con búsquedas cortas ni con comodines", () => {
    for (const x of ["", "a", "ab", "%", "%%%", "_", "___", "12", "123", "  ", null, undefined, 5, {}]) expect(normalizarConsulta(x)).toBeNull();
  });
  it("escapa los comodines de LIKE y descarta caracteres de control", () => {
    expect(normalizarConsulta("Ana%")).toEqual({ tipo: "nombre", valor: "Ana\\%" });
    expect(normalizarConsulta("Ana_Lu\\")).toEqual({ tipo: "nombre", valor: "Ana\\_Lu\\\\" });
    expect(normalizarConsulta("Ana\u0000\u0007Lopez")).toEqual({ tipo: "nombre", valor: "Ana Lopez" });
  });
  it("acota el largo", () => {
    const r = normalizarConsulta("a".repeat(500));
    expect(r && r.valor.length).toBeLessThanOrEqual(40);
  });
  it("un intento de inyección es solo texto: queda como nombre y se pasa como parámetro", () => {
    const r = normalizarConsulta("x'; DROP TABLE membresias;--");
    expect(r?.tipo).toBe("nombre");
  });
});

describe("datos personales", () => {
  it("el celular sale enmascarado: solo los últimos 4 dígitos", () => {
    expect(enmascararTelefono("3515505592")).toBe("··· 5592");
    expect(enmascararTelefono("+54 9 351 550 5592")).toBe("··· 5592");
    expect(enmascararTelefono("12")).toBe("···");
    expect(enmascararTelefono(undefined as unknown as string)).toBe("···");
  });
});

describe("identificador de operación y actor", () => {
  it("el identificador va dentro de una clave única: solo letras, números y guion", () => {
    expect(operacionValida(crypto.randomUUID())).not.toBeNull();
    for (const x of ["", "corto", "con espacio aca", "x'; --", "x".repeat(65), null, 7]) expect(operacionValida(x)).toBeNull();
  });
  it("el actor es el mail si es válido; si no, el código del portal (nunca texto libre)", () => {
    expect(actorDeOperacion("Cajero@Local.com")).toBe("cajero@local.com");
    for (const x of [null, undefined, "", "no-es-mail", "a b@c.com", "<script>@x.com "]) expect(actorDeOperacion(x)).toBe("código del portal");
  });
});

describe("deshacer", () => {
  const AHORA = Date.parse("2026-12-09T15:00:00Z");
  const INICIO = Date.parse("2026-12-09T03:00:00Z");
  const base = { id: 1, motivo: "compra", delta: 1, creadoEn: "2026-12-09T12:00:00Z", deshecho: false };
  it("se puede deshacer una compra de hoy", () => expect(puedeDeshacer(base, AHORA, INICIO)).toBe(true));
  it("no una de ayer, ni una ya deshecha, ni un canje, ni un ajuste, ni un movimiento negativo", () => {
    expect(puedeDeshacer({ ...base, creadoEn: "2026-12-08T12:00:00Z" }, AHORA, INICIO)).toBe(false);
    expect(puedeDeshacer({ ...base, deshecho: true }, AHORA, INICIO)).toBe(false);
    expect(puedeDeshacer({ ...base, motivo: "canje", delta: -8 }, AHORA, INICIO)).toBe(false);
    expect(puedeDeshacer({ ...base, motivo: "ajuste_manual" }, AHORA, INICIO)).toBe(false);
    expect(puedeDeshacer({ ...base, delta: -1 }, AHORA, INICIO)).toBe(false);
    expect(puedeDeshacer({ ...base, creadoEn: "no es una fecha" }, AHORA, INICIO)).toBe(false);
  });
  it("tampoco uno del futuro", () => {
    expect(puedeDeshacer({ ...base, creadoEn: "2026-12-10T12:00:00Z" }, AHORA, INICIO)).toBe(false);
  });
});

describe("tope de misiones confirmadas por la Caja", () => {
  it("deja confirmar hasta el máximo por socio por día, y no una más", () => {
    expect(MAX_MISIONES_SOCIO_DIA).toBe(2);
    for (let hoy = 0; hoy < MAX_MISIONES_SOCIO_DIA; hoy++) expect(verificarTopesMision({ misionesSocioHoy: hoy, misionesLocalHoy: 0 }).ok).toBe(true);
    const r = verificarTopesMision({ misionesSocioHoy: MAX_MISIONES_SOCIO_DIA, misionesLocalHoy: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/2 misiones confirmadas hoy/);
  });
  it("también corta cuando el local llega a su tope diario", () => {
    expect(verificarTopesMision({ misionesSocioHoy: 0, misionesLocalHoy: MAX_MISIONES_LOCAL_DIA - 1 }).ok).toBe(true);
    expect(verificarTopesMision({ misionesSocioHoy: 0, misionesLocalHoy: MAX_MISIONES_LOCAL_DIA }).ok).toBe(false);
  });
  it("es un tope aparte del de las compras: tener los sellos por compra al máximo no lo toca", () => {
    expect(MAX_SELLOS_SOCIO_DIA).not.toBe(MAX_MISIONES_SOCIO_DIA);
    expect(verificarTopesMision({ misionesSocioHoy: 0, misionesLocalHoy: 0 }).ok).toBe(true);
  });
});

describe("deshacer un premio entregado", () => {
  const AHORA = Date.parse("2026-12-09T15:00:00Z");
  const INICIO = Date.parse("2026-12-09T03:00:00Z");
  const base = { entregadoEn: "2026-12-09T12:00:00Z", deshecho: false, esDuena: true, ahora: AHORA, inicioDelDia: INICIO };
  it("la dueña puede deshacer un premio de hoy", () => expect(puedeDeshacerPremio(base)).toBe(true));
  it("un empleado no: un premio mueve valor del local", () => expect(puedeDeshacerPremio({ ...base, esDuena: false })).toBe(false));
  it("no uno de ayer, ni uno ya deshecho, ni uno del futuro, ni con una fecha inválida", () => {
    expect(puedeDeshacerPremio({ ...base, entregadoEn: "2026-12-08T12:00:00Z" })).toBe(false);
    expect(puedeDeshacerPremio({ ...base, deshecho: true })).toBe(false);
    expect(puedeDeshacerPremio({ ...base, entregadoEn: "2026-12-10T12:00:00Z" })).toBe(false);
    expect(puedeDeshacerPremio({ ...base, entregadoEn: "no es una fecha" })).toBe(false);
  });
});
