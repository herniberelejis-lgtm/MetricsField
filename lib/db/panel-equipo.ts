import "server-only";
import { sql } from "../sql";

// Consultas del tablero del equipo (/admin): series y rankings de TODA la cartera de comercios activos.
// Solo agregados (conteos por día, por cliente, del club): ningún dato personal de socios.

// Mismo huso que el resto de los gráficos (ver lib/db/links.ts): un toque de las 21:00 locales no
// puede caer en el día siguiente.
const TZ = "America/Argentina/Cordoba";

export interface TapsDiaCartera {
  fecha: string; // YYYY-MM-DD
  nfc: number;
  qr: number; // incluye tipo 'ambos'
}

/** Toques de la cartera día por día (comercios activos). Los días sin toques no vienen: los completa la página. */
export async function getTapsPorDiaPortfolio(desde: string, hasta: string): Promise<TapsDiaCartera[]> {
  const rows = await sql`
    SELECT to_char((t.creado_en AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS fecha,
           COUNT(*) FILTER (WHERE l.tipo = 'nfc')::int AS nfc,
           COUNT(*) FILTER (WHERE l.tipo IN ('qr', 'ambos'))::int AS qr
    FROM taps t
    JOIN links_nfc l ON l.id = t.link_id
    JOIN comercios c ON c.id = l.comercio_id
    WHERE c.estado = 'activo'
      AND (t.creado_en AT TIME ZONE ${TZ})::date BETWEEN ${desde}::date AND ${hasta}::date
    GROUP BY 1
    ORDER BY 1 ASC
  `;
  return rows.map((r) => ({ fecha: r.fecha as string, nfc: Number(r.nfc), qr: Number(r.qr) }));
}

export interface TapsClienteCartera {
  comercioId: string;
  nombre: string;
  taps: number;
}

/** Los clientes con más toques en el período (comercios activos), de mayor a menor. */
export async function getTapsPorClientePortfolio(desde: string, hasta: string, limite = 8): Promise<TapsClienteCartera[]> {
  const rows = await sql`
    SELECT c.id AS comercio_id, c.nombre, COUNT(*)::int AS taps
    FROM taps t
    JOIN links_nfc l ON l.id = t.link_id
    JOIN comercios c ON c.id = l.comercio_id
    WHERE c.estado = 'activo'
      AND (t.creado_en AT TIME ZONE ${TZ})::date BETWEEN ${desde}::date AND ${hasta}::date
    GROUP BY c.id, c.nombre
    ORDER BY taps DESC, c.nombre ASC
    LIMIT ${limite}
  `;
  return rows.map((r) => ({ comercioId: r.comercio_id as string, nombre: r.nombre as string, taps: Number(r.taps) }));
}

export interface ClubCartera {
  /** Locales que ya tienen al menos un socio. */
  locales: number;
  socios: number;
  sociosNuevos: number;
  /** Sellos cargados en el período (compras y visitas; no descuenta lo que se deshizo). */
  sellos: number;
  premiosEntregados: number;
}

/** Totales del club de toda la cartera. Devuelve null si todavía no están las tablas del club (migración
 * sin correr): el tablero simplemente no muestra esa fila. */
export async function getClubPortfolio(desde: string, hasta: string): Promise<ClubCartera | null> {
  try {
    const [r] = await sql`
      SELECT
        (SELECT COUNT(DISTINCT m.comercio_id) FROM membresias m JOIN comercios c ON c.id = m.comercio_id WHERE c.estado = 'activo')::int AS locales,
        (SELECT COUNT(*) FROM membresias m JOIN comercios c ON c.id = m.comercio_id WHERE c.estado = 'activo')::int AS socios,
        (SELECT COUNT(*) FROM membresias m JOIN comercios c ON c.id = m.comercio_id
          WHERE c.estado = 'activo' AND (m.creado_en AT TIME ZONE ${TZ})::date BETWEEN ${desde}::date AND ${hasta}::date)::int AS socios_nuevos,
        (SELECT COUNT(*) FROM movimientos_puntos mp
          JOIN membresias m ON m.id = mp.membresia_id JOIN comercios c ON c.id = m.comercio_id
          WHERE c.estado = 'activo' AND mp.motivo IN ('visita', 'compra') AND mp.delta > 0
            AND (mp.creado_en AT TIME ZONE ${TZ})::date BETWEEN ${desde}::date AND ${hasta}::date)::int AS sellos,
        (SELECT COUNT(*) FROM canjes cj JOIN comercios c ON c.id = cj.comercio_id
          WHERE c.estado = 'activo' AND cj.validado
            AND (cj.validado_en AT TIME ZONE ${TZ})::date BETWEEN ${desde}::date AND ${hasta}::date)::int AS premios
    `;
    return {
      locales: Number(r?.locales ?? 0),
      socios: Number(r?.socios ?? 0),
      sociosNuevos: Number(r?.socios_nuevos ?? 0),
      sellos: Number(r?.sellos ?? 0),
      premiosEntregados: Number(r?.premios ?? 0),
    };
  } catch {
    return null;
  }
}
