import "server-only";
import { sql } from "../sql";
import { esVisita } from "./loyalty";

// Series diarias de los últimos 30 días para los gráficos del Inicio. Solo lectura, todo filtrado por
// comercio_id. Cada serie es tolerante: si falta una tabla (migración sin correr) o falla la consulta,
// esa serie queda en ceros y el Inicio se ve igual, sin romper el portal.

const TZ = "America/Argentina/Cordoba";

export interface SerieDiaria {
  /** Fechas "YYYY-MM-DD" (hora de Córdoba), la última es hoy. */
  dias: string[];
  sellos: number[];
  socios: number[];
  /** Premios entregados por día (canjes validados). */
  premios: number[];
  paginas: number[];
  toques: number[];
}

async function porDia(consulta: Promise<Record<string, unknown>[]>, dias: string[]): Promise<number[]> {
  try {
    const filas = await consulta;
    const mapa = new Map(filas.map((f) => [String(f.dia), Number(f.n)]));
    return dias.map((d) => mapa.get(d) ?? 0);
  } catch {
    return dias.map(() => 0);
  }
}

/** `clubId` es el club de la cuenta (la marca): las visitas con sello, los socios y los premios son del club y no de
 * cada local. Los toques de los carteles y las visitas a Connect siguen siendo de `comercioId`. */
export async function getSerieDiaria(comercioId: string, cantidad = 30, clubId: string = comercioId): Promise<SerieDiaria> {
  const filasDias = await sql`
    SELECT to_char(d, 'YYYY-MM-DD') AS dia
    FROM generate_series(((now() AT TIME ZONE ${TZ})::date - ${cantidad - 1}::int)::timestamp, (now() AT TIME ZONE ${TZ})::date::timestamp, interval '1 day') AS d
    ORDER BY 1
  `;
  const dias = filasDias.map((f) => String(f.dia));
  const [sellos, socios, premios, paginas, toques] = await Promise.all([
    porDia(
      sql`SELECT to_char((mp.creado_en AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS dia, COUNT(*)::int AS n
          FROM movimientos_puntos mp JOIN membresias m ON m.id = mp.membresia_id
          WHERE m.comercio_id = ${clubId} AND mp.creado_en > now() - interval '32 days' AND ${esVisita()} GROUP BY 1`,
      dias,
    ),
    porDia(
      sql`SELECT to_char((creado_en AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS dia, COUNT(*)::int AS n
          FROM membresias WHERE comercio_id = ${clubId} AND creado_en > now() - interval '32 days' GROUP BY 1`,
      dias,
    ),
    porDia(
      sql`SELECT to_char((validado_en AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS dia, COUNT(*)::int AS n
          FROM canjes WHERE comercio_id = ${clubId} AND validado AND validado_en > now() - interval '32 days' GROUP BY 1`,
      dias,
    ),
    porDia(
      sql`SELECT to_char((creado_en AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS dia, COUNT(*)::int AS n
          FROM eventos_pagina WHERE comercio_id = ${comercioId} AND tipo = 'vista' AND creado_en > now() - interval '32 days' GROUP BY 1`,
      dias,
    ),
    porDia(
      sql`SELECT to_char((t.creado_en AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS dia, COUNT(*)::int AS n
          FROM taps t JOIN links_nfc l ON l.id = t.link_id
          WHERE l.comercio_id = ${comercioId} AND t.creado_en > now() - interval '32 days' GROUP BY 1`,
      dias,
    ),
  ]);
  return { dias, sellos, socios, premios, paginas, toques };
}
