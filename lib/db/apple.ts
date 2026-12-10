import "server-only";
import { sql } from "../sql";

// Registro de celulares con pases de Apple Wallet (migración 025) y marca de
// última modificación de cada pase. Todas las consultas parten de la membresía
// o del celular: ninguna acepta un comercio que venga de afuera sin que la
// membresía lo respalde.

export interface DispositivoApple {
  dispositivoId: string;
  pushToken: string;
}

/** Registra (o actualiza) el celular y lo asocia a la tarjeta. Devuelve true
 * si la asociación era nueva (Apple espera 201) y false si ya existía (200). */
export async function registrarDispositivoApple(dispositivoId: string, pushToken: string, membresiaId: string): Promise<boolean> {
  await sql`
    INSERT INTO apple_dispositivos (dispositivo_id, push_token)
    VALUES (${dispositivoId}, ${pushToken})
    ON CONFLICT (dispositivo_id) DO UPDATE SET push_token = EXCLUDED.push_token, actualizado_en = now()
  `;
  const filas = await sql`
    INSERT INTO apple_registros (dispositivo_id, membresia_id)
    VALUES (${dispositivoId}, ${membresiaId})
    ON CONFLICT DO NOTHING
    RETURNING membresia_id
  `;
  return filas.length > 0;
}

/** Saca la tarjeta del celular; si era la última, saca también el celular. */
export async function quitarRegistroApple(dispositivoId: string, membresiaId: string): Promise<void> {
  await sql`DELETE FROM apple_registros WHERE dispositivo_id = ${dispositivoId} AND membresia_id = ${membresiaId}`;
  await sql`
    DELETE FROM apple_dispositivos d
    WHERE d.dispositivo_id = ${dispositivoId}
      AND NOT EXISTS (SELECT 1 FROM apple_registros r WHERE r.dispositivo_id = d.dispositivo_id)
  `;
}

/** El celular dejó de existir para Apple (410): se borra con todos sus registros. */
export async function borrarDispositivoApple(dispositivoId: string): Promise<void> {
  await sql`DELETE FROM apple_dispositivos WHERE dispositivo_id = ${dispositivoId}`;
}

export async function estaRegistradoEnApple(dispositivoId: string, membresiaId: string): Promise<boolean> {
  const filas = await sql`SELECT 1 FROM apple_registros WHERE dispositivo_id = ${dispositivoId} AND membresia_id = ${membresiaId}`;
  return filas.length > 0;
}

/** Tarjetas de ese celular modificadas después de `desdeMs` (null = todas), con
 * la marca más nueva para que el celular la devuelva la próxima vez. La marca
 * es el instante en milisegundos: la comparación se hace con la misma
 * precisión, así una fila no vuelve a aparecer por decimales de más. */
export async function pasesActualizadosApple(
  dispositivoId: string,
  desdeMs: number | null,
): Promise<{ seriales: string[]; marca: number }> {
  const filas = await sql`
    SELECT m.id, floor(extract(epoch FROM m.apple_actualizado_en) * 1000)::bigint AS ms
    FROM apple_registros r
    JOIN membresias m ON m.id = r.membresia_id
    WHERE r.dispositivo_id = ${dispositivoId}
      AND (${desdeMs}::bigint IS NULL OR floor(extract(epoch FROM m.apple_actualizado_en) * 1000)::bigint > ${desdeMs}::bigint)
    ORDER BY ms
  `;
  const marca = filas.reduce((mx, f) => Math.max(mx, Number(f.ms)), desdeMs ?? 0);
  return { seriales: filas.map((f) => f.id as string), marca };
}

/** Última modificación del pase, en milisegundos (para Last-Modified). */
export async function marcaPaseApple(membresiaId: string): Promise<number | null> {
  const filas = await sql`SELECT floor(extract(epoch FROM apple_actualizado_en) * 1000)::bigint AS ms FROM membresias WHERE id = ${membresiaId}`;
  return filas.length === 0 ? null : Number(filas[0].ms);
}

/** Marca el pase como modificado ahora. */
export async function marcarPaseAppleActualizado(membresiaId: string): Promise<void> {
  await sql`UPDATE membresias SET apple_actualizado_en = now() WHERE id = ${membresiaId}`;
}

/** Marca como modificadas las tarjetas de ese comercio que están en algún
 * celular (cambió el diseño o el premio) y devuelve sus ids. */
export async function marcarPasesAppleDeComercio(comercioId: string): Promise<string[]> {
  const filas = await sql`
    UPDATE membresias SET apple_actualizado_en = now()
    WHERE comercio_id = ${comercioId} AND id IN (SELECT membresia_id FROM apple_registros)
    RETURNING id
  `;
  return filas.map((f) => f.id as string);
}

/** Marca como modificados los pases de estas tarjetas que están en algún celular (solo las del comercio). */
export async function marcarPasesAppleDeMembresias(comercioId: string, membresiaIds: string[]): Promise<string[]> {
  if (membresiaIds.length === 0) return [];
  const filas = await sql`
    UPDATE membresias SET apple_actualizado_en = now()
    WHERE comercio_id = ${comercioId} AND id IN ${sql(membresiaIds)}
      AND id IN (SELECT membresia_id FROM apple_registros)
    RETURNING id
  `;
  return filas.map((f) => f.id as string);
}

export async function dispositivosDeMembresias(membresiaIds: string[], limite = 2000): Promise<DispositivoApple[]> {
  if (membresiaIds.length === 0) return [];
  const filas = await sql`
    SELECT DISTINCT d.dispositivo_id, d.push_token
    FROM apple_registros r
    JOIN apple_dispositivos d ON d.dispositivo_id = r.dispositivo_id
    WHERE r.membresia_id IN ${sql(membresiaIds)}
    LIMIT ${limite}
  `;
  return filas.map((f) => ({ dispositivoId: f.dispositivo_id as string, pushToken: f.push_token as string }));
}
