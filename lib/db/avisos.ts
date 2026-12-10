import "server-only";
import crypto from "node:crypto";
import { sql } from "../sql";
import {
  DIAS_ENTRE_AVISOS_SOCIO,
  MAX_AVISOS_LOCAL_7D,
  MAX_AVISOS_SOCIO_30D,
  type HistorialAvisoSocio,
  type SegmentoAviso,
} from "../loyalty-avisos";

// Avisos del club (migración 026). Todas las consultas parten del comercio: el aislamiento entre
// locales lo hace el código, no la base (ver docs/LOYALTY-PARA-AGENTES.md §2.1).
//
// La base es la que manda en los topes y en el consentimiento: el aviso se registra dentro de una
// transacción con candado por comercio, y a cada socio se lo incluye SOLO si en ese momento (1) es
// de este local, (2) su último consentimiento acepta promociones y (3) no llegó a su tope. Lo que
// calculó la pantalla es una vista previa; esto es lo que vale.

export type AvisoClub = {
  id: string;
  texto: string;
  segmento: string;
  creadoPor: string;
  destinatarios: number;
  creadoEn: string;
  venceEn: string;
};

function mapear(r: Record<string, unknown>): AvisoClub {
  return {
    id: r.id as string,
    texto: r.texto as string,
    segmento: r.segmento as string,
    creadoPor: r.creado_por as string,
    destinatarios: Number(r.destinatarios),
    creadoEn: new Date(r.creado_en as string).toISOString(),
    venceEn: new Date(r.vence_en as string).toISOString(),
  };
}

/** Lo que ya recibió cada socio del local: cuándo fue el último y cuántos en 30 días. */
export async function getHistorialAvisos(comercioId: string): Promise<Map<string, HistorialAvisoSocio>> {
  const rows = await sql`
    SELECT e.membresia_id,
           floor(extract(epoch FROM MAX(e.creado_en)) * 1000)::bigint AS ultimo_ms,
           COUNT(*) FILTER (WHERE e.creado_en > now() - interval '30 days')::int AS en30d
    FROM avisos_envios e
    JOIN avisos_club a ON a.id = e.aviso_id
    WHERE a.comercio_id = ${comercioId}
    GROUP BY e.membresia_id
  `;
  return new Map(rows.map((r) => [r.membresia_id as string, { ultimoEnMs: Number(r.ultimo_ms), en30d: Number(r.en30d) }]));
}

export async function contarAvisosLocal7d(comercioId: string): Promise<number> {
  // Los automáticos ("auto-…") no los manda el dueño: no gastan su cupo semanal.
  const rows = await sql`SELECT COUNT(*)::int AS n FROM avisos_club WHERE comercio_id = ${comercioId} AND creado_en > now() - interval '7 days' AND segmento NOT LIKE 'auto-%'`;
  return Number(rows[0].n);
}

export async function getAvisosRecientes(comercioId: string, limite = 10): Promise<AvisoClub[]> {
  const rows = await sql`SELECT * FROM avisos_club WHERE comercio_id = ${comercioId} ORDER BY creado_en DESC LIMIT ${limite}`;
  return rows.map(mapear);
}

export type ResultadoRegistroAviso =
  | { ok: true; avisoId: string; membresiaIds: string[] }
  | { ok: false; error: string };

/** Registra el aviso y a quiénes llega, todo o nada. Devuelve los socios que de verdad quedaron
 * adentro (pueden ser menos que los pedidos si algo cambió entre la vista previa y el envío). */
export async function registrarAviso(datos: {
  comercioId: string;
  texto: string;
  /** Un segmento del dueño, o el de un aviso automático ("auto-…", ver lib/loyalty-automaticos.ts). */
  segmento: SegmentoAviso | `auto-${string}`;
  creadoPor: string;
  membresiaIds: string[];
  venceEn: Date;
}): Promise<ResultadoRegistroAviso> {
  const automatico = datos.segmento.startsWith("auto-");
  const ids = [...new Set(datos.membresiaIds)];
  if (ids.length === 0) return { ok: false, error: "No hay a quién mandárselo: nadie del grupo aceptó promociones o ya llegó a su tope." };
  return sql.begin(async (tx): Promise<ResultadoRegistroAviso> => {
    // Un solo envío por local a la vez: dos clics o dos pestañas no pueden pasarse del tope.
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`avisos:${datos.comercioId}`}))`;
    // El tope semanal del local es para los avisos del dueño; los automáticos tienen sus propias reglas
    // (lib/loyalty-automaticos.ts) y, como todos, los topes por socio de abajo.
    const semana = await tx`SELECT COUNT(*)::int AS n FROM avisos_club WHERE comercio_id = ${datos.comercioId} AND creado_en > now() - interval '7 days' AND segmento NOT LIKE 'auto-%'`;
    if (!automatico && Number(semana[0].n) >= MAX_AVISOS_LOCAL_7D) {
      return { ok: false, error: `Ya mandaste ${MAX_AVISOS_LOCAL_7D} avisos esta semana. Esperá unos días: pocos avisos se abren más.` };
    }
    const avisoId = crypto.randomUUID();
    await tx`
      INSERT INTO avisos_club (id, comercio_id, texto, segmento, creado_por, vence_en)
      VALUES (${avisoId}, ${datos.comercioId}, ${datos.texto}, ${datos.segmento}, ${datos.creadoPor}, ${datos.venceEn})
    `;
    const dentro = await tx`
      INSERT INTO avisos_envios (aviso_id, membresia_id)
      SELECT ${avisoId}, m.id
      FROM membresias m
      WHERE m.id = ANY(${ids}::text[])
        AND m.comercio_id = ${datos.comercioId}
        AND COALESCE((SELECT co.marketing FROM consentimientos co
              WHERE co.cliente_final_id = m.cliente_final_id AND co.comercio_id = m.comercio_id
              ORDER BY co.creado_en DESC LIMIT 1), FALSE)
        AND (SELECT COUNT(*) FROM avisos_envios e JOIN avisos_club a ON a.id = e.aviso_id
              WHERE e.membresia_id = m.id AND a.comercio_id = m.comercio_id AND e.creado_en > now() - interval '30 days') < ${MAX_AVISOS_SOCIO_30D}
        AND NOT EXISTS (SELECT 1 FROM avisos_envios e JOIN avisos_club a ON a.id = e.aviso_id
              WHERE e.membresia_id = m.id AND a.comercio_id = m.comercio_id
                AND e.creado_en > now() - (${DIAS_ENTRE_AVISOS_SOCIO}::text || ' days')::interval)
      RETURNING membresia_id
    `;
    if (dentro.length === 0) {
      // Todo o nada: sin destinatarios el aviso no queda registrado ni cuenta para el tope del local.
      await tx`DELETE FROM avisos_club WHERE id = ${avisoId}`;
      return { ok: false, error: "No hay a quién mandárselo: nadie del grupo aceptó promociones o ya llegó a su tope." };
    }
    await tx`UPDATE avisos_club SET destinatarios = ${dentro.length} WHERE id = ${avisoId}`;
    return { ok: true, avisoId, membresiaIds: dentro.map((r) => r.membresia_id as string) };
  });
}

/** El aviso que hoy tiene que mostrar el pase de esta tarjeta: el último que le llegó y todavía no venció. */
export async function getAvisoVigenteDeMembresia(membresiaId: string): Promise<{ texto: string; id: string } | null> {
  try {
    const rows = await sql`
      SELECT a.id, a.texto
      FROM avisos_envios e
      JOIN avisos_club a ON a.id = e.aviso_id
      WHERE e.membresia_id = ${membresiaId} AND a.vence_en > now()
      ORDER BY e.creado_en DESC
      LIMIT 1
    `;
    return rows.length === 0 ? null : { id: rows[0].id as string, texto: rows[0].texto as string };
  } catch (e) {
    // Antes de correr la migración 026 la tabla no existe: el pase sale sin aviso, nunca se rompe.
    if (typeof e === "object" && e !== null && (e as { code?: string }).code === "42P01") return null;
    throw e;
  }
}

/** ¿Ya recibió este socio un aviso de sello en las últimas `horas`? (eventos 'aviso_sello'). */
export async function huboAvisoSelloReciente(comercioId: string, clienteFinalId: string, horas: number): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM eventos_loyalty
    WHERE comercio_id = ${comercioId} AND cliente_final_id = ${clienteFinalId} AND tipo = 'aviso_sello'
      AND creado_en > now() - (${horas}::text || ' hours')::interval
    LIMIT 1
  `;
  return rows.length > 0;
}

/** Cuándo recibió cada socio del local su último aviso de un segmento dado (ms), para los automáticos. */
export async function getUltimoAvisoPorSegmento(comercioId: string, segmento: string): Promise<Map<string, number>> {
  const rows = await sql`
    SELECT e.membresia_id, floor(extract(epoch FROM MAX(e.creado_en)) * 1000)::bigint AS ultimo_ms
    FROM avisos_envios e JOIN avisos_club a ON a.id = e.aviso_id
    WHERE a.comercio_id = ${comercioId} AND a.segmento = ${segmento}
    GROUP BY e.membresia_id
  `;
  return new Map(rows.map((r) => [r.membresia_id as string, Number(r.ultimo_ms)]));
}

/** ¿Este socio acepta hoy promociones de este local? Vale su ÚLTIMO consentimiento (la tabla es append-only). */
export async function aceptaPromociones(clienteFinalId: string, comercioId: string): Promise<boolean> {
  const rows = await sql`
    SELECT marketing FROM consentimientos
    WHERE cliente_final_id = ${clienteFinalId} AND comercio_id = ${comercioId}
    ORDER BY creado_en DESC LIMIT 1
  `;
  return rows.length > 0 && Boolean(rows[0].marketing);
}
