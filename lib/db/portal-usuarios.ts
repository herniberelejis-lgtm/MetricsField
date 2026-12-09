import "server-only";
import { sql } from "../sql";
import { rolPortalValido, type RolPortal } from "../portal-roles";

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
