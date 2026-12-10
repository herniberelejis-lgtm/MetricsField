import { describe, it, expect } from "vitest";
import {
  AJUSTES_CLUB_POR_DEFECTO,
  DIAS_ENTRE_EXTRANAMOS,
  DIAS_EXTRANAMOS_HASTA,
  SEGMENTO_EXTRANAMOS,
  codigoCampaniaValido,
  elegiblesExtranamos,
  esSegmentoAutomatico,
  sellosCampaniaValidos,
  sellosDeCampania,
  textoAvisoSello,
  textoExtranamos,
} from "@/lib/loyalty-automaticos";
import { calcularSellos } from "@/lib/loyalty-sellos";
import { DIAS_EN_RIESGO, nuevosVsRecurrentes, topClientes, type SocioSeguimiento } from "@/lib/loyalty-seguimiento";

const DIA = 24 * 60 * 60 * 1000;
const AHORA = Date.UTC(2026, 11, 10, 15);
const haceDias = (d: number) => new Date(AHORA - d * DIA).toISOString();

function socio(p: Partial<SocioSeguimiento> & { membresiaId: string }): SocioSeguimiento {
  return { nombre: "Ana", telefono: "3515551234", alta: haceDias(200), saldo: 0, visitas: 3, ultimaVisita: haceDias(45), aceptaPromos: true, ...p };
}

describe("aviso después de un sello", () => {
  const base = { nombreComercio: "Nemo Café", premio: "Café gratis", costoPremio: 8 };

  it("dice cuántos faltan y para qué premio", () => {
    const estado = calcularSellos({ saldo: 5, puntosPorVisita: 1, costoMasBarato: 8 });
    expect(textoAvisoSello({ ...base, estado, saldo: 5 })).toEqual({ header: "Nemo Café", body: "¡Sumaste un sello! Te faltan 3 para Café gratis." });
  });

  it("en singular cuando falta uno", () => {
    const estado = calcularSellos({ saldo: 7, puntosPorVisita: 1, costoMasBarato: 8 });
    expect(textoAvisoSello({ ...base, estado, saldo: 7 }).body).toBe("¡Sumaste un sello! Te falta 1 para Café gratis.");
  });

  it("al completar avisa que el premio lo espera", () => {
    const estado = calcularSellos({ saldo: 8, puntosPorVisita: 1, costoMasBarato: 8 });
    expect(textoAvisoSello({ ...base, estado, saldo: 8 }).body).toBe("¡Completaste tu tarjeta! Café gratis te espera: mostrá tu QR en la caja.");
  });

  it("en modo puntos (premio de más de 12 sellos) habla de puntos", () => {
    const estado = calcularSellos({ saldo: 40, puntosPorVisita: 1, costoMasBarato: 50 });
    expect(textoAvisoSello({ ...base, estado, saldo: 40, costoPremio: 50 }).body).toBe("¡Sumaste puntos! Tenés 40: te faltan 10 para Café gratis.");
  });

  it("sin nombre de local no queda un encabezado vacío", () => {
    const estado = calcularSellos({ saldo: 1, puntosPorVisita: 1, costoMasBarato: 8 });
    expect(textoAvisoSello({ ...base, nombreComercio: "  ", estado, saldo: 1 }).header).toBe("Tu tarjeta");
  });
});

describe("te extrañamos", () => {
  it("el texto nombra al local y no lleva links", () => {
    const t = textoExtranamos("Nemo Café");
    expect(t).toContain("Nemo Café");
    expect(t).not.toMatch(/https?:|www\./);
  });

  it("solo a quien aceptó promociones, vino alguna vez y no viene hace más de 30 días", () => {
    const socios = [
      socio({ membresiaId: "ok" }),
      socio({ membresiaId: "sin-promos", aceptaPromos: false }),
      socio({ membresiaId: "nunca-vino", visitas: 0, ultimaVisita: null }),
      socio({ membresiaId: "vino-hace-poco", ultimaVisita: haceDias(DIAS_EN_RIESGO) }),
      socio({ membresiaId: "perdido", ultimaVisita: haceDias(DIAS_EXTRANAMOS_HASTA + 1) }),
    ];
    expect(elegiblesExtranamos(socios, new Map(), AHORA)).toEqual(["ok"]);
  });

  it("no repite antes de 60 días", () => {
    const socios = [socio({ membresiaId: "a" }), socio({ membresiaId: "b" })];
    const ultimos = new Map([
      ["a", AHORA - (DIAS_ENTRE_EXTRANAMOS - 1) * DIA],
      ["b", AHORA - (DIAS_ENTRE_EXTRANAMOS + 1) * DIA],
    ]);
    expect(elegiblesExtranamos(socios, ultimos, AHORA)).toEqual(["b"]);
  });

  it("el segmento automático se reconoce y no es uno del dueño", () => {
    expect(esSegmentoAutomatico(SEGMENTO_EXTRANAMOS)).toBe(true);
    expect(esSegmentoAutomatico("riesgo")).toBe(false);
  });
});

describe("link de campaña", () => {
  it("el código es corto, en minúsculas y sin caracteres raros", () => {
    expect(codigoCampaniaValido(" Instagram ")).toBe("instagram");
    expect(codigoCampaniaValido("volante-dic")).toBe("volante-dic");
    for (const malo of ["", "a", "con espacio", "x".repeat(31), "a/b", "<script>", 12, null]) expect(codigoCampaniaValido(malo)).toBeNull();
  });

  it("los sellos de regalo no pueden hacer nacer la tarjeta completa", () => {
    expect(sellosCampaniaValidos("2", 8, 1)).toBe(2);
    expect(sellosCampaniaValidos("6", 8, 1)).toBe(6);
    expect(sellosCampaniaValidos("7", 8, 1)).toBeNull();
    expect(sellosCampaniaValidos("0", 8, 0)).toBeNull();
    expect(sellosCampaniaValidos("1.5", 8, 0)).toBeNull();
    expect(sellosCampaniaValidos("11", 0, 0)).toBe(11);
    expect(sellosCampaniaValidos("12", 0, 0)).toBeNull();
  });

  it("solo regala con el código de la campaña activa", () => {
    const ajustes = { ...AJUSTES_CLUB_POR_DEFECTO, campaniaCodigo: "instagram", campaniaSellos: 2 };
    expect(sellosDeCampania({ codigoPedido: "instagram", ajustes, meta: 8, sellosBienvenida: 0 })).toBe(2);
    expect(sellosDeCampania({ codigoPedido: "INSTAGRAM", ajustes, meta: 8, sellosBienvenida: 0 })).toBe(2);
    expect(sellosDeCampania({ codigoPedido: "otra", ajustes, meta: 8, sellosBienvenida: 0 })).toBe(0);
    expect(sellosDeCampania({ codigoPedido: "", ajustes, meta: 8, sellosBienvenida: 0 })).toBe(0);
    expect(sellosDeCampania({ codigoPedido: "instagram", ajustes: AJUSTES_CLUB_POR_DEFECTO, meta: 8, sellosBienvenida: 0 })).toBe(0);
  });

  it("si el premio bajó después de armar la campaña, recorta para que no nazca completa", () => {
    const ajustes = { ...AJUSTES_CLUB_POR_DEFECTO, campaniaCodigo: "instagram", campaniaSellos: 6 };
    expect(sellosDeCampania({ codigoPedido: "instagram", ajustes, meta: 4, sellosBienvenida: 1 })).toBe(2);
    expect(sellosDeCampania({ codigoPedido: "instagram", ajustes, meta: 2, sellosBienvenida: 1 })).toBe(0);
  });
});

describe("métricas del seguimiento", () => {
  it("top de clientes por visitas, sin los que nunca vinieron", () => {
    const socios = [
      socio({ membresiaId: "a", nombre: "Ana", visitas: 3 }),
      socio({ membresiaId: "b", nombre: "Beto", visitas: 9 }),
      socio({ membresiaId: "c", nombre: "Caro", visitas: 0, ultimaVisita: null }),
      socio({ membresiaId: "d", nombre: "Dani", visitas: 3, ultimaVisita: haceDias(2) }),
    ];
    expect(topClientes(socios).map((s) => s.membresiaId)).toEqual(["b", "d", "a"]);
    expect(topClientes(socios, 1)).toHaveLength(1);
  });

  it("nuevos contra recurrentes en 30 días", () => {
    const socios = [
      socio({ membresiaId: "nuevo", alta: haceDias(5), visitas: 1, ultimaVisita: haceDias(5) }),
      socio({ membresiaId: "volvio", alta: haceDias(90), ultimaVisita: haceDias(3) }),
      socio({ membresiaId: "no-volvio", alta: haceDias(90), ultimaVisita: haceDias(40) }),
    ];
    expect(nuevosVsRecurrentes(socios, AHORA)).toEqual({ nuevos: 1, recurrentes: 1 });
  });
});
