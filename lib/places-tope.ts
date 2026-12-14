import "server-only";
import { sql } from "./sql";

// Tope de consultas de rating/reseñas a Places API (New). Esa consulta es el SKU "Place Details Enterprise",
// que Google cobra por cada pedido (alrededor de US$20 cada mil, con una cuota gratis mensual chica). Antes
// no había ningún freno: cada vista del portal, cada competidor y el cron diario podían sumar sin límite.
//
// El contador vive en la tabla `ajustes` (sin migración) y se incrementa con un solo INSERT … ON CONFLICT, así
// que es exacto aunque varias instancias consulten a la vez. Si algo falla al contar, se NO consulta: es
// preferible un dato viejo que una factura.
//
// Se ajusta con variables de entorno: PLACES_TOPE_DIARIO (por defecto 40) y PLACES_TOPE_MENSUAL (por defecto 900,
// debajo de la cuota gratis de 1.000 de Google). Un valor 0 apaga las consultas.

const TOPE_DIARIO_DEFECTO = 40;
const TOPE_MENSUAL_DEFECTO = 900;

function entero(valor: string | undefined, defecto: number): number {
  if (valor === undefined || valor.trim() === "") return defecto;
  const n = Number(valor);
  return Number.isInteger(n) && n >= 0 ? n : defecto;
}

export function topesPlaces(env: Record<string, string | undefined> = process.env): { dia: number; mes: number } {
  return {
    dia: entero(env.PLACES_TOPE_DIARIO, TOPE_DIARIO_DEFECTO),
    mes: entero(env.PLACES_TOPE_MENSUAL, TOPE_MENSUAL_DEFECTO),
  };
}

export function clavesContador(ahora: Date = new Date()): { dia: string; mes: string } {
  const iso = ahora.toISOString();
  return { dia: `places_enterprise_dia:${iso.slice(0, 10)}`, mes: `places_enterprise_mes:${iso.slice(0, 7)}` };
}

async function sumar(clave: string): Promise<number> {
  const filas = await sql`
    INSERT INTO ajustes (clave, valor) VALUES (${clave}, '1')
    ON CONFLICT (clave) DO UPDATE SET valor = ((ajustes.valor)::int + 1)::text, actualizado_en = now()
    RETURNING valor
  `;
  return Number(filas[0].valor);
}

/** Reserva una consulta a Places. false = se alcanzó el tope del día o del mes (o falló el conteo): no consultar. */
export async function reservarConsultaPlaces(ahora: Date = new Date()): Promise<boolean> {
  try {
    const tope = topesPlaces();
    const claves = clavesContador(ahora);
    // Primero el día: un pico no gasta de más la cuota del mes.
    if ((await sumar(claves.dia)) > tope.dia) return false;
    if ((await sumar(claves.mes)) > tope.mes) return false;
    return true;
  } catch (e) {
    console.error("Tope de Places: no se pudo contar, no consulto —", e);
    return false;
  }
}
