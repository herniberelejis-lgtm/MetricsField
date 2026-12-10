import "server-only";
import { sql } from "../sql";
import { AJUSTES_CLUB_POR_DEFECTO, type AjustesClub } from "../loyalty-automaticos";

// Ajustes del club de cada local (migración 027): avisos automáticos y link de campaña. Todas las
// consultas parten del comercio (el aislamiento entre locales lo hace el código, ver
// docs/LOYALTY-PARA-AGENTES.md §2.1). Sin la migración, todo queda apagado: nunca se rompe el club.

/** Postgres 42P01 = la tabla no existe todavía (migración 027 sin correr). */
function faltaTabla(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "42P01";
}

export class FaltaMigracionAjustes extends Error {
  constructor() {
    super("Falta correr la migración 027 en la base para guardar esto. Pedíselo al equipo de MetricsField.");
  }
}

function mapear(r: Record<string, unknown>): AjustesClub {
  return {
    avisoSello: Boolean(r.aviso_sello),
    avisoExtranamos: Boolean(r.aviso_extranamos),
    campaniaCodigo: (r.campania_codigo as string | null) ?? null,
    campaniaSellos: Number(r.campania_sellos) || 0,
  };
}

export async function getAjustesClub(comercioId: string): Promise<AjustesClub> {
  try {
    const rows = await sql`SELECT * FROM club_ajustes WHERE comercio_id = ${comercioId}`;
    return rows.length === 0 ? { ...AJUSTES_CLUB_POR_DEFECTO } : mapear(rows[0]);
  } catch (e) {
    if (faltaTabla(e)) return { ...AJUSTES_CLUB_POR_DEFECTO };
    throw e;
  }
}

/** Guarda solo los avisos automáticos (no toca la campaña). */
export async function guardarAvisosAutomaticos(comercioId: string, avisos: { avisoSello: boolean; avisoExtranamos: boolean }): Promise<void> {
  try {
    await sql`
      INSERT INTO club_ajustes (comercio_id, aviso_sello, aviso_extranamos)
      VALUES (${comercioId}, ${avisos.avisoSello}, ${avisos.avisoExtranamos})
      ON CONFLICT (comercio_id) DO UPDATE SET
        aviso_sello = EXCLUDED.aviso_sello,
        aviso_extranamos = EXCLUDED.aviso_extranamos,
        actualizado_en = now()
    `;
  } catch (e) {
    if (faltaTabla(e)) throw new FaltaMigracionAjustes();
    throw e;
  }
}

/** Guarda solo la campaña (no toca los avisos). Código null = sin campaña. */
export async function guardarCampania(comercioId: string, campania: { codigo: string | null; sellos: number }): Promise<void> {
  try {
    await sql`
      INSERT INTO club_ajustes (comercio_id, campania_codigo, campania_sellos)
      VALUES (${comercioId}, ${campania.codigo}, ${campania.sellos})
      ON CONFLICT (comercio_id) DO UPDATE SET
        campania_codigo = EXCLUDED.campania_codigo,
        campania_sellos = EXCLUDED.campania_sellos,
        actualizado_en = now()
    `;
  } catch (e) {
    if (faltaTabla(e)) throw new FaltaMigracionAjustes();
    throw e;
  }
}

/** Los locales que prendieron el "te extrañamos". El resto de las condiciones (club activo, flag global)
 * las mira quien envía. */
export async function getComerciosConExtranamos(): Promise<string[]> {
  try {
    const rows = await sql`SELECT comercio_id FROM club_ajustes WHERE aviso_extranamos`;
    return rows.map((r) => r.comercio_id as string);
  } catch (e) {
    if (faltaTabla(e)) return [];
    throw e;
  }
}

/** Registros que entraron por el link de campaña en los últimos `dias` (eventos 'registro' con detalle
 * "campania:<código>"). */
export async function contarRegistrosCampania(comercioId: string, codigo: string, dias = 30): Promise<number> {
  const rows = await sql`
    SELECT COUNT(*)::int AS n FROM eventos_loyalty
    WHERE comercio_id = ${comercioId} AND tipo = 'registro' AND detalle = ${`campania:${codigo}`}
      AND creado_en > now() - (${dias}::text || ' days')::interval
  `;
  return Number(rows[0].n);
}
