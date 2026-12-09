import "server-only";
import { sql } from "../sql";
import type { Servicios } from "../servicios";

// Servicios por comercio (migración 022): `tiene_resenas` convive con
// `tiene_loyalty`. Mientras la 022 no corrió en una base, todo comercio sigue
// teniendo las reseñas: el portal no cambia para nadie.

export const MSG_FALTA_022 = "Para elegir los servicios primero hay que correr la migración 022 en la base.";

function faltaColumna(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "42703";
}

export async function getServicios(comercioId: string): Promise<Servicios> {
  try {
    const rows = await sql`SELECT tiene_resenas, tiene_loyalty FROM comercios WHERE id = ${comercioId}`;
    if (rows.length === 0) return { resenas: true, club: false };
    const club = Boolean(rows[0].tiene_loyalty);
    // Sin ningún servicio (un dato roto) se muestra como reseñas: es lo que tenía todo cliente hasta hoy.
    return { resenas: Boolean(rows[0].tiene_resenas) || !club, club };
  } catch (e) {
    if (!faltaColumna(e)) throw e;
    try {
      const rows = await sql`SELECT tiene_loyalty FROM comercios WHERE id = ${comercioId}`;
      return { resenas: true, club: rows.length > 0 && Boolean(rows[0].tiene_loyalty) };
    } catch (e2) {
      if (!faltaColumna(e2)) throw e2;
      return { resenas: true, club: false };
    }
  }
}

export async function setServicios(comercioId: string, s: Servicios): Promise<void> {
  if (!s.resenas && !s.club) throw new Error("Tiene que haber al menos un servicio.");
  try {
    await sql`UPDATE comercios SET tiene_resenas = ${s.resenas}, tiene_loyalty = ${s.club} WHERE id = ${comercioId}`;
  } catch (e) {
    if (faltaColumna(e)) throw new Error(MSG_FALTA_022);
    throw e;
  }
}
