import "server-only";
import { sql } from "../sql";
import { rolPortalValido, type RolPortal } from "../portal-roles";
import { motivoDeRechazo, type CambioEquipo, type MiembroEquipo } from "../portal-equipo";

// ---------- Usuarios del portal (login por Google, allowlist por comercio) ----------
//
// Siempre contra la cuenta raíz — igual que codigo_acceso, una sucursal
// nunca tiene su propia fila acá (ver resolverCuenta en clientes.ts).

export { rolPortalValido };
export type { RolPortal };

export interface UsuarioPortal {
  email: string;
  nombre: string;
  rol: RolPortal;
  creadoEn: string;
}

function mapUsuarioPortal(r: Record<string, unknown>): UsuarioPortal {
  return {
    email: r.email as string,
    nombre: r.nombre as string,
    // Antes de la migración 021 no hay columna: todos eran dueños.
    rol: rolPortalValido(r.rol),
    creadoEn: String(r.creado_en),
  };
}

export async function getUsuariosPortal(comercioId: string): Promise<UsuarioPortal[]> {
  const rows = await sql`
    SELECT * FROM portal_usuarios WHERE comercio_id = ${comercioId} ORDER BY creado_en ASC
  `;
  return rows.map(mapUsuarioPortal);
}

/** true si este comercio exige login con Google para ver su portal — apenas
 * tiene un email cargado. Sin ninguno, el portal sigue abierto solo con el
 * código (comportamiento de siempre). */
export async function portalRequiereLoginGoogle(comercioId: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM portal_usuarios WHERE comercio_id = ${comercioId} LIMIT 1`;
  return rows.length > 0;
}

export async function esEmailAutorizadoPortal(comercioId: string, email: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM portal_usuarios WHERE comercio_id = ${comercioId} AND lower(email) = lower(${email})
  `;
  return rows.length > 0;
}

/** Rol de este email en el portal del comercio, o null si no está autorizado.
 * Si la migración 021 todavía no corrió, quien está en la lista es dueño
 * (como era hasta ahora). */
export async function getRolUsuarioPortal(comercioId: string, email: string): Promise<RolPortal | null> {
  try {
    const rows = await sql`
      SELECT rol FROM portal_usuarios WHERE comercio_id = ${comercioId} AND lower(email) = lower(${email})
    `;
    return rows.length > 0 ? rolPortalValido(rows[0].rol) : null;
  } catch (e) {
    if (typeof e === "object" && e !== null && (e as { code?: string }).code === "42703") {
      return (await esEmailAutorizadoPortal(comercioId, email)) ? "dueno" : null;
    }
    throw e;
  }
}

export async function agregarUsuarioPortal(
  comercioId: string,
  email: string,
  nombre: string,
  rol: RolPortal = "dueno",
): Promise<void> {
  const limpio = email.trim().toLowerCase();
  if (!limpio) throw new Error("Falta el email.");
  try {
    await sql`
      INSERT INTO portal_usuarios (comercio_id, email, nombre, rol) VALUES (${comercioId}, ${limpio}, ${nombre}, ${rol})
      ON CONFLICT (comercio_id, email) DO UPDATE SET nombre = ${nombre}, rol = ${rol}
    `;
  } catch (e) {
    // La migración 021 todavía no corrió en esta base: sin la columna `rol`.
    if (typeof e === "object" && e !== null && (e as { code?: string }).code === "42703") {
      if (rol === "empleado") {
        throw new Error("Para cargar empleados primero hay que correr la migración 021 en la base.");
      }
      await sql`
        INSERT INTO portal_usuarios (comercio_id, email, nombre) VALUES (${comercioId}, ${limpio}, ${nombre})
        ON CONFLICT (comercio_id, email) DO UPDATE SET nombre = ${nombre}
      `;
      return;
    }
    throw e;
  }
}

export async function quitarUsuarioPortal(comercioId: string, email: string): Promise<void> {
  await sql`
    DELETE FROM portal_usuarios WHERE comercio_id = ${comercioId} AND lower(email) = lower(${email})
  `;
}

// ---------- Equipo: lo que administra la dueña desde su portal ----------
// Cada cambio lee el equipo ACTUAL y lo cambia en la misma transacción, con un candado por portal:
// dos cambios a la vez (dos dueñas quitándose una a la otra, por ejemplo) no pueden dejar el
// portal sin ninguna dueña. Las reglas viven en lib/portal-equipo.ts (puras, con tests).

export type ResultadoEquipo = { ok: true } | { ok: false; error: string };

const MSG_FALTA_021 = "Para administrar el equipo primero hay que correr la migración 021 en la base.";

function faltaColumna(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "42703";
}

async function enEquipo(
  comercioId: string,
  actorEmail: string,
  cambio: CambioEquipo,
  aplicar: (tx: typeof sql) => Promise<void>,
): Promise<ResultadoEquipo> {
  try {
    return await sql.begin(async (tx): Promise<ResultadoEquipo> => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${`equipo:${comercioId}`}))`;
      const filas = await tx`SELECT email, nombre, rol FROM portal_usuarios WHERE comercio_id = ${comercioId}`;
      const miembros: MiembroEquipo[] = filas.map((r) => ({
        email: String(r.email).toLowerCase(),
        nombre: String(r.nombre ?? ""),
        rol: rolPortalValido(r.rol),
      }));
      const motivo = motivoDeRechazo(miembros, cambio, actorEmail);
      if (motivo) return { ok: false, error: motivo };
      await aplicar(tx as unknown as typeof sql);
      return { ok: true };
    });
  } catch (e) {
    if (faltaColumna(e)) return { ok: false, error: MSG_FALTA_021 };
    throw e;
  }
}

export function sumarMiembroEquipo(datos: { comercioId: string; actorEmail: string; email: string; nombre: string; rol: RolPortal }): Promise<ResultadoEquipo> {
  const { comercioId, actorEmail, email, nombre, rol } = datos;
  return enEquipo(comercioId, actorEmail, { tipo: "agregar", email }, async (tx) => {
    await tx`INSERT INTO portal_usuarios (comercio_id, email, nombre, rol) VALUES (${comercioId}, ${email}, ${nombre}, ${rol})`;
  });
}

export function cambiarRolMiembroEquipo(datos: { comercioId: string; actorEmail: string; email: string; rol: RolPortal }): Promise<ResultadoEquipo> {
  const { comercioId, actorEmail, email, rol } = datos;
  return enEquipo(comercioId, actorEmail, { tipo: "cambiar_rol", email, rol }, async (tx) => {
    await tx`UPDATE portal_usuarios SET rol = ${rol} WHERE comercio_id = ${comercioId} AND lower(email) = ${email}`;
  });
}

export function quitarMiembroEquipo(datos: { comercioId: string; actorEmail: string; email: string }): Promise<ResultadoEquipo> {
  const { comercioId, actorEmail, email } = datos;
  return enEquipo(comercioId, actorEmail, { tipo: "quitar", email }, async (tx) => {
    await tx`DELETE FROM portal_usuarios WHERE comercio_id = ${comercioId} AND lower(email) = ${email}`;
  });
}
