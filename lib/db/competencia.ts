import "server-only";
import { sql } from "../sql";
import { fetchGooglePlaceStats } from "../places";
import { guardarUbicacion } from "./ubicaciones";
import type { BenchmarkMes, Competidor } from "../types";
import { getAjuste, setAjuste } from "./ajustes";
import {
  completarBase,
  seguimientoDesdeBase,
  type BaseSeguimiento,
  type EstadoActual,
  type Seguimiento,
} from "../seguimiento-competencia";
import { sincronizarEnLotes } from "./_compartido";
import { permitir } from "../ratelimit";

// ---------- Competencia ----------

function mapCompetidor(r: Record<string, unknown>): Competidor {
  return {
    id: Number(r.id),
    comercioId: r.comercio_id as string,
    nombre: r.nombre as string,
    rating: r.rating === null ? null : Number(r.rating),
    totalResenas: r.total_resenas === null ? null : Number(r.total_resenas),
    googlePlaceId: (r.google_place_id as string | null) ?? null,
    actualizadoEn: String(r.actualizado_en),
  };
}

export async function getCompetidores(comercioId: string): Promise<Competidor[]> {
  const rows = await sql`
    SELECT * FROM competidores WHERE comercio_id = ${comercioId} ORDER BY rating DESC NULLS LAST
  `;
  return rows.map(mapCompetidor);
}

export async function crearCompetidor(
  comercioId: string,
  datos: { nombre: string; rating?: number | null; totalResenas?: number | null; googlePlaceId?: string | null },
): Promise<Competidor> {
  const rows = await sql`
    INSERT INTO competidores (comercio_id, nombre, rating, total_resenas, google_place_id)
    VALUES (${comercioId}, ${datos.nombre}, ${datos.rating ?? null}, ${datos.totalResenas ?? null}, ${datos.googlePlaceId ?? null})
    RETURNING *
  `;
  return mapCompetidor(rows[0]);
}

export async function actualizarCompetidor(
  id: number,
  datos: Partial<{ nombre: string; rating: number | null; totalResenas: number | null; googlePlaceId: string | null }>,
): Promise<Competidor> {
  const rows = await sql`
    UPDATE competidores SET
      nombre = COALESCE(${datos.nombre ?? null}, nombre),
      rating = ${datos.rating === undefined ? sql`rating` : datos.rating},
      total_resenas = ${datos.totalResenas === undefined ? sql`total_resenas` : datos.totalResenas},
      google_place_id = ${datos.googlePlaceId === undefined ? sql`google_place_id` : datos.googlePlaceId},
      actualizado_en = now()
    WHERE id = ${id}
    RETURNING *
  `;
  if (rows.length === 0) throw new Error(`Competidor no encontrado: ${id}`);
  return mapCompetidor(rows[0]);
}

/** Alta con tope atómico: el conteo y el INSERT van en la misma transacción
 * bajo un candado por comercio, así N altas simultáneas no pasan el tope
 * (cada una ve el conteo real que dejó la anterior). */
export async function crearCompetidorConTope(
  comercioId: string,
  datos: { nombre: string; googlePlaceId: string },
  maximo: number,
): Promise<{ ok: true; competidor: Competidor } | { ok: false; motivo: "duplicado" | "tope" }> {
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`competidores:${comercioId}`}))`;
    const actuales = await tx`SELECT google_place_id FROM competidores WHERE comercio_id = ${comercioId}`;
    if (actuales.some((r) => r.google_place_id === datos.googlePlaceId)) return { ok: false as const, motivo: "duplicado" as const };
    if (actuales.length >= maximo) return { ok: false as const, motivo: "tope" as const };
    const rows = await tx`
      INSERT INTO competidores (comercio_id, nombre, google_place_id)
      VALUES (${comercioId}, ${datos.nombre}, ${datos.googlePlaceId})
      RETURNING *
    `;
    return { ok: true as const, competidor: mapCompetidor(rows[0]) };
  });
}

export async function eliminarCompetidor(id: number): Promise<void> {
  await sql`DELETE FROM competidores WHERE id = ${id}`;
}

/** Trae rating/reseñas actuales de un competidor desde Google Places API —
 * mismo mecanismo que sincronizarGoogle() para el propio comercio, pero acá
 * no hace falta ningún permiso del dueño: el place_id de un negocio ajeno
 * es dato público. Si no tiene place_id cargado, no hace nada (el
 * competidor sigue siendo editable a mano). */
export async function sincronizarCompetidor(id: number): Promise<boolean> {
  const rows = await sql`SELECT google_place_id FROM competidores WHERE id = ${id}`;
  const placeId = rows[0]?.google_place_id as string | null | undefined;
  if (!placeId) return false;
  return (await sincronizarLugarCompetidor(placeId)) > 0;
}

/** Una sola consulta a Google por lugar, aplicada a TODOS los competidores que apuntan a ese place_id (varios
 * clientes de la misma zona suelen cargar a los mismos rivales: antes cada fila pagaba su propia consulta).
 * Devuelve cuántas filas se actualizaron (0 si Google no devolvió datos o el tope de consultas está agotado). */
async function sincronizarLugarCompetidor(placeId: string): Promise<number> {
  const stats = await fetchGooglePlaceStats(placeId);
  if (!stats) return 0;
  const filas = await sql`
    UPDATE competidores SET
      rating = ${stats.rating},
      total_resenas = ${stats.totalReseñas},
      actualizado_en = now()
    WHERE google_place_id = ${placeId}
    RETURNING id
  `;
  for (const f of filas) await guardarUbicacion("competidor", Number(f.id), stats.ubicacion);
  return filas.length;
}

/** Sincroniza todos los competidores con place_id cargado — corre en el
 * cron diario, antes de congelar la foto mensual (snapshotCompetenciaMensual),
 * así el benchmarking histórico se arma con datos frescos y no con lo
 * último que alguien tipeó a mano. */
/** Cada cuántos días se vuelve a pedir el rating de un competidor (cron y vista del portal). */
export const DIAS_ENTRE_SYNC_COMPETIDOR = 7;

export async function sincronizarCompetidoresTodos(): Promise<{ total: number; actualizados: number }> {
  // Solo competidores de clientes ACTIVOS (un prospecto, un pausado o uno dado de baja no mira su competencia) y
  // un pedido por LUGAR distinto, no por fila: el mismo rival cargado por tres clientes cuesta una consulta.
  // Solo los que pasaron DIAS_ENTRE_SYNC_COMPETIDOR sin actualizarse (el rating casi no se mueve de un día al
  // otro y cada consulta a Places se cobra), los más viejos primero.
  const rows = await sql`
    SELECT c.google_place_id AS place_id
    FROM competidores c
    JOIN comercios m ON m.id = c.comercio_id
    WHERE m.estado = 'activo'
      AND c.google_place_id IS NOT NULL AND c.google_place_id != ''
    GROUP BY c.google_place_id
    HAVING MIN(c.actualizado_en) < now() - (${DIAS_ENTRE_SYNC_COMPETIDOR}::text || ' days')::interval
    ORDER BY MIN(c.actualizado_en) ASC
  `;
  const lugares = rows.map((r) => r.place_id as string);
  const resultados = await sincronizarEnLotes(lugares, sincronizarLugarCompetidor);
  return { total: lugares.length, actualizados: resultados.filter((n) => n > 0).length };
}

/** Sincroniza los competidores de UN comercio puntual — se dispara cuando
 * el cliente entra a ver su portal (ver pestaña Competidores en
 * app/portal/[codigo]/page.tsx), no depende de esperar al cron diario. Solo
 * pega contra Places API si hace más de `minHoras` que no se actualiza cada
 * competidor Y no hubo otro intento en esa ventana, para no gastar cuota ni
 * sumar latencia si alguien recarga la página varias veces seguidas. */
export async function sincronizarCompetidoresDeComercio(
  comercioId: string,
  minHoras = DIAS_ENTRE_SYNC_COMPETIDOR * 24,
): Promise<void> {
  const rows = await sql`
    SELECT id FROM competidores
    WHERE comercio_id = ${comercioId}
      AND google_place_id IS NOT NULL AND google_place_id != ''
      AND (actualizado_en IS NULL OR actualizado_en < now() - (${minHoras}::text || ' hours')::interval)
  `;
  // actualizado_en solo avanza cuando Places devuelve datos: un competidor
  // cuyo lookup falla seguiría "vencido" y cada vista del portal volvería a
  // pagar una llamada. Cada intento (salga bien o mal) reserva la ventana.
  const ids: number[] = [];
  for (const r of rows) {
    if (await permitir(`sync-competidor:${Number(r.id)}`, 1, minHoras * 3_600_000)) ids.push(Number(r.id));
  }
  if (ids.length === 0) return;
  await sincronizarEnLotes(ids, sincronizarCompetidor);
}

// ---------- Benchmarking histórico (fotos mensuales de competencia) ----------

function mesActual(): string {
  return new Date().toISOString().slice(0, 7);
}

/** Guarda la foto del mes en curso de TODOS los competidores cargados: su
 * rating y total de reseñas actuales. Idempotente por (competidor, mes) —
 * correrla varias veces en el mismo mes solo actualiza la fila; al cambiar
 * de mes, la del mes anterior queda congelada. Pensada para el cron diario. */
export async function snapshotCompetenciaMensual(mes = mesActual()): Promise<number> {
  const rows = await sql`
    INSERT INTO competidores_snapshots (competidor_id, comercio_id, nombre, mes, rating, total_resenas)
    SELECT id, comercio_id, nombre, ${mes}, rating, total_resenas FROM competidores
    ON CONFLICT (competidor_id, mes) DO UPDATE SET
      nombre = EXCLUDED.nombre,
      rating = EXCLUDED.rating,
      total_resenas = EXCLUDED.total_resenas,
      comercio_id = EXCLUDED.comercio_id,
      capturado_en = now()
    RETURNING competidor_id
  `;
  return rows.length;
}

/** Benchmarking mensual de un comercio: por cada mes con foto de competencia,
 * nuestras métricas de ese mes (del histórico propio) + la foto de cada
 * competidor. Orden descendente por mes (más reciente primero). */
export async function getBenchmarkMensual(comercioId: string): Promise<BenchmarkMes[]> {
  const [snaps, propias] = await Promise.all([
    sql`
      SELECT competidor_id, mes, nombre, rating, total_resenas
      FROM competidores_snapshots
      WHERE comercio_id = ${comercioId}
      ORDER BY mes DESC, nombre ASC
    `,
    sql`
      SELECT mes, resenas_total, rating_promedio
      FROM metricas_mensuales
      WHERE comercio_id = ${comercioId}
    `,
  ]);

  const propiaPorMes = new Map<string, { resenas: number; rating: number }>();
  for (const r of propias) {
    propiaPorMes.set(r.mes as string, {
      resenas: Number(r.resenas_total),
      rating: Number(r.rating_promedio),
    });
  }

  const porMes = new Map<string, BenchmarkMes>();
  for (const r of snaps) {
    const mes = r.mes as string;
    let fila = porMes.get(mes);
    if (!fila) {
      const propia = propiaPorMes.get(mes);
      fila = {
        mes,
        propioResenas: propia ? propia.resenas : null,
        propioRating: propia ? propia.rating : null,
        competidores: [],
      };
      porMes.set(mes, fila);
    }
    fila.competidores.push({
      id: Number(r.competidor_id),
      nombre: r.nombre as string,
      rating: r.rating === null ? null : Number(r.rating),
      totalResenas: r.total_resenas === null ? null : Number(r.total_resenas),
    });
  }

  return [...porMes.values()];
}

// ---------- "Desde que los seguimos" ----------

/** Compara al comercio contra su competencia desde el primer día en que se
 * los siguió (ver lib/seguimiento-competencia.ts). El punto de partida vive
 * en `ajustes` como JSON; acá se completa con lo que falte (el comercio o un
 * competidor nuevo) y se guarda solo si cambió. */
export async function getSeguimientoCompetencia(
  comercioId: string,
  actual: EstadoActual,
  hoy: string,
): Promise<Seguimiento | null> {
  const clave = `competencia_seguimiento:${comercioId}`;
  let base: BaseSeguimiento | null = null;
  const guardado = await getAjuste(clave);
  if (guardado) {
    try {
      base = JSON.parse(guardado) as BaseSeguimiento;
    } catch {
      base = null; // valor corrupto: arranca de nuevo desde hoy
    }
  }
  const { base: completa, cambio } = completarBase(base, actual, hoy);
  if (cambio) await setAjuste(clave, JSON.stringify(completa));
  return seguimientoDesdeBase(completa, actual, hoy);
}
