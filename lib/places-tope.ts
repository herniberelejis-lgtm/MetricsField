import "server-only";
import { sql } from "./sql";

// Topes de consultas pagas a Places API (New). Hay dos SKUs que cobran por pedido y tienen una cuota gratis chica:
//
// - "enterprise": rating y cantidad de reseñas (Place Details Enterprise). US$20 cada mil, 1.000 gratis por mes.
// - "resenas": las reseñas públicas que muestra el portal (campo `reviews`, Place Details Enterprise + Atmosphere).
//   US$25 cada mil, 1.000 gratis por mes. Antes no tenía ningún freno: cada vista del portal podía consultar.
//
// Sin freno, en diciembre de 2026 Google cobró US$20,78 en 14 días solo de "enterprise". Por eso cada tipo tiene su
// contador (en la tabla `ajustes`, sin migración, con un solo INSERT … ON CONFLICT: exacto aunque varias instancias
// consulten a la vez) y un tope diario y mensual por debajo de la cuota gratis. Si algo falla al contar, NO se
// consulta: es preferible un dato viejo que una factura.
//
// Variables de entorno (un valor 0 apaga ese tipo de consulta):
//   PLACES_TOPE_DIARIO / PLACES_TOPE_MENSUAL                  "enterprise" — 29 y 900 por defecto (29 × 31 = 899)
//   PLACES_RESENAS_TOPE_DIARIO / PLACES_RESENAS_TOPE_MENSUAL  "resenas"    — 25 y 750 por defecto
//   PLACES_PAUSA_HASTA=AAAA-MM-DD   apaga las dos hasta esa fecha (UTC), sin tocar los topes: se reactiva sola.

export type TipoConsultaPlaces = "enterprise" | "resenas";

const DEFECTOS: Record<TipoConsultaPlaces, { dia: number; mes: number }> = {
  enterprise: { dia: 29, mes: 900 },
  resenas: { dia: 25, mes: 750 },
};

const VARIABLES: Record<TipoConsultaPlaces, { dia: string; mes: string }> = {
  enterprise: { dia: "PLACES_TOPE_DIARIO", mes: "PLACES_TOPE_MENSUAL" },
  resenas: { dia: "PLACES_RESENAS_TOPE_DIARIO", mes: "PLACES_RESENAS_TOPE_MENSUAL" },
};

const PREFIJOS: Record<TipoConsultaPlaces, string> = {
  enterprise: "places_enterprise",
  resenas: "places_resenas",
};

function entero(valor: string | undefined, defecto: number): number {
  if (valor === undefined || valor.trim() === "") return defecto;
  const n = Number(valor);
  return Number.isInteger(n) && n >= 0 ? n : defecto;
}

export function topesPlaces(
  env: Record<string, string | undefined> = process.env,
  tipo: TipoConsultaPlaces = "enterprise",
): { dia: number; mes: number } {
  return {
    dia: entero(env[VARIABLES[tipo].dia], DEFECTOS[tipo].dia),
    mes: entero(env[VARIABLES[tipo].mes], DEFECTOS[tipo].mes),
  };
}

/** true si PLACES_PAUSA_HASTA es una fecha válida (AAAA-MM-DD) y todavía no llegó (en UTC). Una fecha mal
 * escrita no pausa: para apagar del todo está el tope en 0. */
export function placesEnPausa(
  env: Record<string, string | undefined> = process.env,
  ahora: Date = new Date(),
): boolean {
  const hasta = env.PLACES_PAUSA_HASTA?.trim();
  if (!hasta || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return false;
  const fin = new Date(`${hasta}T00:00:00Z`);
  if (Number.isNaN(fin.getTime())) return false;
  return ahora.getTime() < fin.getTime();
}

export function clavesContador(
  ahora: Date = new Date(),
  tipo: TipoConsultaPlaces = "enterprise",
): { dia: string; mes: string } {
  const iso = ahora.toISOString();
  const p = PREFIJOS[tipo];
  return { dia: `${p}_dia:${iso.slice(0, 10)}`, mes: `${p}_mes:${iso.slice(0, 7)}` };
}

async function sumar(clave: string): Promise<number> {
  const filas = await sql`
    INSERT INTO ajustes (clave, valor) VALUES (${clave}, '1')
    ON CONFLICT (clave) DO UPDATE SET valor = ((ajustes.valor)::int + 1)::text, actualizado_en = now()
    RETURNING valor
  `;
  return Number(filas[0].valor);
}

/** Reserva una consulta a Places del tipo dado. false = pausa, tope del día o del mes alcanzado (o falló el
 * conteo): no consultar. */
export async function reservarConsultaPlaces(
  ahora: Date = new Date(),
  tipo: TipoConsultaPlaces = "enterprise",
): Promise<boolean> {
  try {
    if (placesEnPausa(process.env, ahora)) return false;
    const tope = topesPlaces(process.env, tipo);
    // Con el tope en 0 ni se cuenta: no hace falta escribir en la base para decir que no.
    if (tope.dia === 0 || tope.mes === 0) return false;
    const claves = clavesContador(ahora, tipo);
    // Primero el día: un pico no gasta de más la cuota del mes.
    if ((await sumar(claves.dia)) > tope.dia) return false;
    if ((await sumar(claves.mes)) > tope.mes) return false;
    return true;
  } catch (e) {
    console.error("Tope de Places: no se pudo contar, no consulto —", e);
    return false;
  }
}
