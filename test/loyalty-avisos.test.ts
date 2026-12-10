import { describe, expect, it } from "vitest";
import {
  DIAS_ENTRE_AVISOS_SOCIO,
  MAX_AVISOS_LOCAL_7D,
  MAX_AVISOS_SOCIO_30D,
  TEXTO_AVISO_MAX,
  armarAudiencia,
  enHorarioDeAvisos,
  horaEnCordoba,
  puedeEnviarAviso,
  segmentoAvisoValido,
  validarTextoAviso,
  venceElAviso,
  type HistorialAvisoSocio,
} from "@/lib/loyalty-avisos";
import { clasificarSocios, type SocioSeguimiento } from "@/lib/loyalty-seguimiento";

const DIA = 24 * 60 * 60 * 1000;
// 15:00 en Córdoba (UTC-3) de un día cualquiera: dentro del horario.
const MEDIODIA = Date.UTC(2026, 11, 10, 18, 0, 0);

describe("validarTextoAviso", () => {
  it("acepta un aviso corto y lo deja limpio", () => {
    const r = validarTextoAviso("  Hoy   2x1 en cafés\ncon leche. ¡Te esperamos!  ");
    expect(r).toEqual({ ok: true, texto: "Hoy 2x1 en cafés con leche. ¡Te esperamos!" });
  });

  it("rechaza lo muy corto, lo muy largo y lo que no es texto", () => {
    expect(validarTextoAviso("hola").ok).toBe(false);
    expect(validarTextoAviso("a".repeat(TEXTO_AVISO_MAX + 1)).ok).toBe(false);
    expect(validarTextoAviso("a".repeat(TEXTO_AVISO_MAX)).ok).toBe(true);
    expect(validarTextoAviso(undefined).ok).toBe(false);
    expect(validarTextoAviso({ toString: () => "x" }).ok).toBe(false);
  });

  it("saca los caracteres de control (un NUL rompe Postgres)", () => {
    const r = validarTextoAviso("Promo de hoy\u0000 en cafés\u0007 y medialunas");
    expect(r).toEqual({ ok: true, texto: "Promo de hoy en cafés y medialunas" });
  });

  it("no deja pasar links, ni con http ni disfrazados", () => {
    for (const t of [
      "Mirá la promo en https://oferta.example/hoy",
      "Entrá a www.promo-cafe.com para verla",
      "Promo solo hoy en promos-cafe.com.ar apurate",
      "Escribinos por wa.me/5493515550000 ahora",
      "Visitá hola.io para ver la oferta de hoy",
    ]) {
      const r = validarTextoAviso(t);
      expect(r.ok, t).toBe(false);
    }
  });

  it("no deja pedir ni premiar reseñas (Google no lo permite)", () => {
    for (const t of [
      "Dejá tu reseña y llevate un café gratis",
      "Calificanos con 5 estrellas y te regalamos algo",
      "Contanos tu opinión en Google y ganá un postre",
      "Review en Maps y 2x1 hoy mismo",
    ]) {
      expect(validarTextoAviso(t).ok, t).toBe(false);
    }
  });

  it("no frena palabras comunes que se parecen", () => {
    expect(validarTextoAviso("Pasá puntual que hoy hay medialunas calientes").ok).toBe(true);
  });

  it("rechaza los gritos y el abuso de signos", () => {
    expect(validarTextoAviso("PROMO IMPERDIBLE SOLO HOY EN TODO EL LOCAL").ok).toBe(false);
    expect(validarTextoAviso("Hay promo hoy en el local!!!! Vení").ok).toBe(false);
    expect(validarTextoAviso("Hoy promo de cafés 😀😀😀😀 vení").ok).toBe(false);
    // una sigla en mayúsculas dentro de una frase normal está bien
    expect(validarTextoAviso("Hoy 2x1 en café con leche para socios del club").ok).toBe(true);
  });
});

describe("horario y topes del local", () => {
  it("la hora se mide en Córdoba, no en UTC", () => {
    expect(horaEnCordoba(MEDIODIA)).toBe(15);
    expect(horaEnCordoba(Date.UTC(2026, 11, 10, 2, 30))).toBe(23);
  });

  it("solo de 9:00 a 20:59", () => {
    const hora = (h: number) => Date.UTC(2026, 11, 10, h + 3, 0, 0);
    expect(enHorarioDeAvisos(hora(8) + 59 * 60_000)).toBe(false);
    expect(enHorarioDeAvisos(hora(9))).toBe(true);
    expect(enHorarioDeAvisos(hora(20) + 59 * 60_000)).toBe(true);
    expect(enHorarioDeAvisos(hora(21))).toBe(false);
    expect(enHorarioDeAvisos(hora(3))).toBe(false);
  });

  it("frena de noche y frena al pasarse del tope semanal", () => {
    expect(puedeEnviarAviso({ ahora: MEDIODIA, enviadosLocal7d: 0 }).ok).toBe(true);
    expect(puedeEnviarAviso({ ahora: MEDIODIA, enviadosLocal7d: MAX_AVISOS_LOCAL_7D - 1 }).ok).toBe(true);
    expect(puedeEnviarAviso({ ahora: MEDIODIA, enviadosLocal7d: MAX_AVISOS_LOCAL_7D }).ok).toBe(false);
    expect(puedeEnviarAviso({ ahora: Date.UTC(2026, 11, 10, 4, 0), enviadosLocal7d: 0 }).ok).toBe(false);
  });

  it("el aviso queda a la vista una semana", () => {
    expect(venceElAviso(MEDIODIA).getTime() - MEDIODIA).toBe(7 * DIA);
  });
});

const socio = (n: number, extra: Partial<SocioSeguimiento> = {}): SocioSeguimiento => ({
  membresiaId: `m${n}`,
  nombre: `Socio ${n}`,
  telefono: `351555000${n}`,
  alta: new Date(MEDIODIA - 60 * DIA).toISOString(),
  saldo: 2,
  visitas: 2,
  ultimaVisita: new Date(MEDIODIA - 3 * DIA).toISOString(),
  aceptaPromos: true,
  ...extra,
});

describe("armarAudiencia", () => {
  const socios = [
    socio(1),
    socio(2, { aceptaPromos: false }),
    socio(3),
    socio(4, { saldo: 6 }), // le faltan 2 con meta 8: "cerca"
    socio(5, { saldo: 7, aceptaPromos: false }), // cerca pero sin promos
  ];
  const segmentos = clasificarSocios(socios, { meta: 8, puntosPorVisita: 1, ahora: MEDIODIA });
  const vacio = new Map<string, HistorialAvisoSocio>();

  it("nunca incluye a quien no aceptó promociones, con ningún segmento", () => {
    const todos = armarAudiencia({ socios, segmentos, segmento: "todos", historial: vacio, ahora: MEDIODIA });
    expect(todos.destinatarios.sort()).toEqual(["m1", "m3", "m4"]);
    expect(todos.afuera.sinPromos).toBe(2);
    const cerca = armarAudiencia({ socios, segmentos, segmento: "cerca", historial: vacio, ahora: MEDIODIA });
    expect(cerca.destinatarios).toEqual(["m4"]);
    expect(cerca.afuera.sinPromos).toBe(1);
  });

  it("deja afuera a quien ya recibió un aviso hace menos de una semana", () => {
    const h = new Map([["m1", { ultimoEnMs: MEDIODIA - (DIAS_ENTRE_AVISOS_SOCIO - 1) * DIA, en30d: 1 }]]);
    const r = armarAudiencia({ socios, segmentos, segmento: "todos", historial: h, ahora: MEDIODIA });
    expect(r.destinatarios).not.toContain("m1");
    expect(r.afuera.porTope).toBe(1);
  });

  it("vuelve a incluirlo pasada la semana, mientras no llegue al tope mensual", () => {
    const h = new Map([["m1", { ultimoEnMs: MEDIODIA - (DIAS_ENTRE_AVISOS_SOCIO + 1) * DIA, en30d: 1 }]]);
    expect(armarAudiencia({ socios, segmentos, segmento: "todos", historial: h, ahora: MEDIODIA }).destinatarios).toContain("m1");
    const lleno = new Map([["m1", { ultimoEnMs: MEDIODIA - 20 * DIA, en30d: MAX_AVISOS_SOCIO_30D }]]);
    expect(armarAudiencia({ socios, segmentos, segmento: "todos", historial: lleno, ahora: MEDIODIA }).destinatarios).not.toContain("m1");
  });

  it("no repite a un socio que está en dos segmentos y no inventa segmentos", () => {
    const r = armarAudiencia({ socios, segmentos, segmento: "todos", historial: vacio, ahora: MEDIODIA });
    expect(new Set(r.destinatarios).size).toBe(r.destinatarios.length);
    expect(segmentoAvisoValido("todos")).toBe("todos");
    expect(segmentoAvisoValido("cerca")).toBe("cerca");
    expect(segmentoAvisoValido("'; DROP TABLE socios;--")).toBeNull();
    expect(segmentoAvisoValido(undefined)).toBeNull();
  });
});
