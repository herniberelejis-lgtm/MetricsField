import "server-only";
import crypto from "node:crypto";
import { sql } from "../sql";
import type postgres from "postgres";
import type { BeneficioLoyalty, MisionLoyalty, ProgramaLoyalty, TipoMisionLoyalty } from "../types";
import type { TipoEventoLoyalty } from "../loyalty-antifraude";
import type { SocioSeguimiento } from "../loyalty-seguimiento";
import { MAX_SELLOS_LOCAL_DIA, MAX_SELLOS_SOCIO_DIA, MAX_RESULTADOS_BUSQUEDA, verificarTopes, verificarTopesCanje, type Consulta, verificarTopesMision } from "../loyalty-caja";
import type { MovimientoCrudo } from "../loyalty-historial";
import type { ResumenCanjesSocio } from "../loyalty-canje";
import { confirmaElCajero } from "../loyalty-misiones";
import { COLOR_MARCA_DEFAULT, ICONO_SELLO_DEFAULT, colorMarcaValido, normalizarIconoSello } from "../loyalty-sellos";

// Capa de datos del módulo Loyalty. Vive en lib/db/ (no en lib/db.ts) porque
// el brief original ya anticipó este split — a diferencia de lib/types.ts,
// acá no hay colisión de convención: lib/db.ts sigue existiendo intacto,
// este archivo es aditivo puro. Mismo patrón que el resto del repo: SQL
// directo (sin ORM), mapeo explícito snake_case -> camelCase, prefijo `get`
// para lecturas (igual que getCliente/getClientes en lib/db.ts).
//
// Regla del ledger: el saldo es SIEMPRE SUM(delta) de movimientos_puntos,
// nunca un número guardado aparte. Toda escritura de puntos lleva una
// idem_clave única, así un doble click o un reintento de red no duplican.

const MAX_REFERIDOS = 20;
const CANJE_VALIDEZ_MIN = 15;

// ---------- Comercio y programa ----------

export interface ComercioLoyalty {
  id: string;
  nombre: string;
  tieneLoyalty: boolean;
  /** "baja" = el comercio dejó de ser cliente: Loyalty se apaga con él. */
  estado: string;
  /** Estado de la cuenta raíz (el propio si no es sucursal): una sucursal
   * de una cuenta en baja o pausada tampoco tiene Loyalty. */
  estadoRaiz: string;
  googleReviewUrl: string;
  tieneLogo: boolean;
  /** Dónde está el local (la geocodificación de su dirección), o null si todavía no se calculó. */
  lat: number | null;
  lng: number | null;
}

/** Lo mínimo para la landing de Loyalty: no usa getCliente() de lib/db.ts a
 * propósito — ese mapea el objeto Cliente completo (usado en todo el panel
 * de admin). Acá alcanza con una consulta chica y propia. */
export async function getComercioLoyalty(comercioId: string): Promise<ComercioLoyalty | null> {
  const rows = await sql`
    SELECT co.id, co.nombre, co.tiene_loyalty, co.estado, co.google_review_url, co.lat, co.lng,
           COALESCE(padre.estado, co.estado) AS estado_raiz,
           EXISTS (SELECT 1 FROM comercio_logos l WHERE l.comercio_id = co.id) AS tiene_logo
    FROM comercios co
    LEFT JOIN comercios padre ON padre.id = co.comercio_padre_id
    WHERE co.id = ${comercioId}
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: r.id as string,
    nombre: r.nombre as string,
    tieneLoyalty: Boolean(r.tiene_loyalty),
    estado: (r.estado as string) ?? "",
    estadoRaiz: (r.estado_raiz as string) ?? "",
    googleReviewUrl: (r.google_review_url as string) ?? "",
    tieneLogo: Boolean(r.tiene_logo),
    lat: r.lat === null || r.lat === undefined ? null : Number(r.lat),
    lng: r.lng === null || r.lng === undefined ? null : Number(r.lng),
  };
}

/** A qué club pertenece un local: al de su CUENTA (la raíz), porque el Club es de la marca y se usa en cualquiera
 * de sus locales. Una cuenta raíz es su propio club. Salvaguarda: una sucursal que YA tiene socios propios
 * conserva su club (no se deja huérfano a nadie); eso solo pasa si alguien le armó un club aparte antes de
 * que el club fuera de la marca. Si el comercio no existe devuelve el mismo id (los demás chequeos lo rechazan). */
export async function clubDeLocal(comercioId: string): Promise<string> {
  const rows = await sql`
    SELECT co.comercio_padre_id AS padre,
           EXISTS (SELECT 1 FROM membresias m WHERE m.comercio_id = co.id) AS con_socios_propios
    FROM comercios co
    WHERE co.id = ${comercioId}
  `;
  if (rows.length === 0) return comercioId;
  const padre = rows[0].padre as string | null;
  if (!padre || Boolean(rows[0].con_socios_propios)) return comercioId;
  return padre;
}

export async function setTieneLoyalty(comercioId: string, valor: boolean): Promise<void> {
  await sql`UPDATE comercios SET tiene_loyalty = ${valor} WHERE id = ${comercioId}`;
}

function mapPrograma(r: Record<string, unknown>): ProgramaLoyalty {
  return {
    comercioId: r.comercio_id as string,
    googleClassId: r.google_class_id as string,
    applePassTypeId: r.apple_pass_type_id as string,
    puntosBienvenida: Number(r.puntos_bienvenida),
    puntosPorVisita: Number(r.puntos_por_visita),
    activo: Boolean(r.activo),
    colorMarca: colorMarcaValido(r.color_marca) ?? COLOR_MARCA_DEFAULT,
    iconoSello: normalizarIconoSello(r.icono_sello) ?? ICONO_SELLO_DEFAULT,
  };
}

/** Postgres 42703 = columna inexistente: la migración 017 todavía no se corrió. */
function faltaColumna(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "42703";
}

/** El programa de fidelización de un comercio, o null si nunca se creó. */
export async function getProgramaLoyalty(comercioId: string): Promise<ProgramaLoyalty | null> {
  let rows;
  try {
    rows = await sql`
      SELECT comercio_id, google_class_id, apple_pass_type_id, puntos_bienvenida,
             puntos_por_visita, activo, color_marca, icono_sello
      FROM programas_loyalty
      WHERE comercio_id = ${comercioId}
    `;
  } catch (e) {
    if (!faltaColumna(e)) throw e;
    // Sin la migración 017 el club sigue andando, con el aspecto por defecto.
    rows = await sql`
      SELECT comercio_id, google_class_id, apple_pass_type_id, puntos_bienvenida,
             puntos_por_visita, activo
      FROM programas_loyalty
      WHERE comercio_id = ${comercioId}
    `;
  }
  return rows.length === 0 ? null : mapPrograma(rows[0]);
}

export async function guardarProgramaLoyalty(
  comercioId: string,
  datos: { puntosBienvenida: number; puntosPorVisita: number; activo: boolean; colorMarca: string; iconoSello: string },
): Promise<ProgramaLoyalty> {
  let rows;
  try {
    rows = await sql`
      INSERT INTO programas_loyalty (comercio_id, puntos_bienvenida, puntos_por_visita, activo, color_marca, icono_sello)
      VALUES (${comercioId}, ${datos.puntosBienvenida}, ${datos.puntosPorVisita}, ${datos.activo}, ${datos.colorMarca}, ${datos.iconoSello})
      ON CONFLICT (comercio_id) DO UPDATE SET
        puntos_bienvenida = EXCLUDED.puntos_bienvenida,
        puntos_por_visita = EXCLUDED.puntos_por_visita,
        activo = EXCLUDED.activo,
        color_marca = EXCLUDED.color_marca,
        icono_sello = EXCLUDED.icono_sello,
        actualizado_en = now()
      RETURNING comercio_id, google_class_id, apple_pass_type_id, puntos_bienvenida,
                puntos_por_visita, activo, color_marca, icono_sello
    `;
  } catch (e) {
    if (!faltaColumna(e)) throw e;
    rows = await sql`
      INSERT INTO programas_loyalty (comercio_id, puntos_bienvenida, puntos_por_visita, activo)
      VALUES (${comercioId}, ${datos.puntosBienvenida}, ${datos.puntosPorVisita}, ${datos.activo})
      ON CONFLICT (comercio_id) DO UPDATE SET
        puntos_bienvenida = EXCLUDED.puntos_bienvenida,
        puntos_por_visita = EXCLUDED.puntos_por_visita,
        activo = EXCLUDED.activo,
        actualizado_en = now()
      RETURNING comercio_id, google_class_id, apple_pass_type_id, puntos_bienvenida,
                puntos_por_visita, activo
    `;
  }
  return mapPrograma(rows[0]);
}

export async function setGoogleClassId(comercioId: string, classId: string): Promise<void> {
  await sql`
    UPDATE programas_loyalty SET google_class_id = ${classId}, actualizado_en = now()
    WHERE comercio_id = ${comercioId}
  `;
}

// ---------- Catálogo: beneficios y misiones ----------

function mapBeneficio(r: Record<string, unknown>): BeneficioLoyalty {
  return {
    id: r.id as string,
    comercioId: r.comercio_id as string,
    nombre: r.nombre as string,
    costoPuntos: Number(r.costo_puntos),
    activo: Boolean(r.activo),
    intermedio: Boolean(r.intermedio),
  };
}

/** Los premios del local. Los finales van PRIMERO (del más barato al más caro) y los intermedios al final:
 * todo el código toma `[0]` como el premio de la meta de la tarjeta, y un intermedio nunca lo es. */
export async function getBeneficios(comercioId: string, soloActivos = false): Promise<BeneficioLoyalty[]> {
  let rows;
  try {
    rows = soloActivos
      ? await sql`SELECT * FROM beneficios WHERE comercio_id = ${comercioId} AND activo ORDER BY intermedio, costo_puntos, nombre`
      : await sql`SELECT * FROM beneficios WHERE comercio_id = ${comercioId} ORDER BY activo DESC, intermedio, costo_puntos, nombre`;
  } catch (e) {
    if (!faltaColumna(e)) throw e;
    // Sin la migración 028 no hay intermedios: el orden de siempre.
    rows = soloActivos
      ? await sql`SELECT * FROM beneficios WHERE comercio_id = ${comercioId} AND activo ORDER BY costo_puntos, nombre`
      : await sql`SELECT * FROM beneficios WHERE comercio_id = ${comercioId} ORDER BY activo DESC, costo_puntos, nombre`;
  }
  return rows.map(mapBeneficio);
}

export async function getBeneficio(comercioId: string, id: string): Promise<BeneficioLoyalty | null> {
  const rows = await sql`SELECT * FROM beneficios WHERE id = ${id} AND comercio_id = ${comercioId}`;
  return rows.length === 0 ? null : mapBeneficio(rows[0]);
}

export async function crearBeneficio(comercioId: string, nombre: string, costoPuntos: number): Promise<void> {
  await sql`
    INSERT INTO beneficios (id, comercio_id, nombre, costo_puntos)
    VALUES (${crypto.randomUUID()}, ${comercioId}, ${nombre}, ${costoPuntos})
  `;
}

export class FaltaMigracionIntermedio extends Error {
  constructor() {
    super("Para el premio intermedio falta correr la migración 028 en la base. Pedíselo al equipo de MetricsField.");
  }
}

/** Deja el premio intermedio del local como se pide: lo crea, lo actualiza o (con null) apaga el que hubiera.
 * Uno solo por local, desde el constructor. */
export async function guardarPremioIntermedio(comercioId: string, intermedio: { nombre: string; costoPuntos: number } | null): Promise<void> {
  try {
    const actual = await sql`SELECT id FROM beneficios WHERE comercio_id = ${comercioId} AND intermedio AND activo ORDER BY costo_puntos LIMIT 1`;
    if (!intermedio) {
      await sql`UPDATE beneficios SET activo = FALSE WHERE comercio_id = ${comercioId} AND intermedio`;
      return;
    }
    if (actual.length > 0) {
      await sql`UPDATE beneficios SET nombre = ${intermedio.nombre}, costo_puntos = ${intermedio.costoPuntos} WHERE id = ${actual[0].id as string} AND comercio_id = ${comercioId}`;
    } else {
      await sql`
        INSERT INTO beneficios (id, comercio_id, nombre, costo_puntos, intermedio)
        VALUES (${crypto.randomUUID()}, ${comercioId}, ${intermedio.nombre}, ${intermedio.costoPuntos}, TRUE)`;
    }
  } catch (e) {
    if (faltaColumna(e)) {
      // Sin la columna no hay intermedios que apagar: pedir "ninguno" no es un error.
      if (!intermedio) return;
      throw new FaltaMigracionIntermedio();
    }
    throw e;
  }
}

export async function contarBeneficios(comercioId: string): Promise<number> {
  const rows = await sql`SELECT count(*)::int AS n FROM beneficios WHERE comercio_id = ${comercioId}`;
  return Number(rows[0].n);
}

/** Cambia nombre y costo. Los canjes ya validados guardan el costo del momento, así que no se alteran. */
export async function actualizarBeneficio(comercioId: string, id: string, nombre: string, costoPuntos: number): Promise<boolean> {
  const rows = await sql`
    UPDATE beneficios SET nombre = ${nombre}, costo_puntos = ${costoPuntos}
    WHERE id = ${id} AND comercio_id = ${comercioId}
    RETURNING id
  `;
  return rows.length > 0;
}

/** Los beneficios no se borran (un canje viejo los referencia): se apagan. */
export async function setBeneficioActivo(comercioId: string, id: string, activo: boolean): Promise<void> {
  await sql`UPDATE beneficios SET activo = ${activo} WHERE id = ${id} AND comercio_id = ${comercioId}`;
}

function mapMision(r: Record<string, unknown>): MisionLoyalty {
  return {
    id: r.id as string,
    comercioId: r.comercio_id as string,
    tipo: r.tipo as TipoMisionLoyalty,
    puntos: Number(r.puntos),
    verificacion: r.verificacion as MisionLoyalty["verificacion"],
    url: (r.url as string) ?? "",
    activa: Boolean(r.activa),
  };
}

export async function getMisiones(comercioId: string, soloActivas = false): Promise<MisionLoyalty[]> {
  const rows = soloActivas
    ? await sql`SELECT * FROM misiones WHERE comercio_id = ${comercioId} AND activa ORDER BY creado_en`
    : await sql`SELECT * FROM misiones WHERE comercio_id = ${comercioId} ORDER BY activa DESC, creado_en`;
  return rows.map(mapMision);
}

export async function crearMision(
  comercioId: string,
  datos: { tipo: TipoMisionLoyalty; puntos: number; url: string; activa?: boolean },
): Promise<void> {
  // Solo el referido se verifica solo (el amigo tiene que registrarse de
  // verdad); reseña y redes las confirma el cajero en la Caja.
  const verificacion = datos.tipo === "referido" ? "automatica" : "autodeclarada";
  await sql`
    INSERT INTO misiones (id, comercio_id, tipo, puntos, verificacion, url, activa)
    VALUES (${crypto.randomUUID()}, ${comercioId}, ${datos.tipo}, ${datos.puntos}, ${verificacion}, ${datos.url}, ${datos.activa ?? true})
  `;
}

export async function contarMisiones(comercioId: string): Promise<number> {
  const rows = await sql`SELECT count(*)::int AS n FROM misiones WHERE comercio_id = ${comercioId}`;
  return Number(rows[0].n);
}

/** Cuántos socios cumplieron cada misión de ESTE local (las que pagó el cajero y los referidos). */
export async function contarCumplimientosPorMision(comercioId: string): Promise<Map<string, number>> {
  const rows = await sql`
    SELECT mp.mision_id, count(*)::int AS n
    FROM movimientos_puntos mp JOIN membresias m ON m.id = mp.membresia_id
    WHERE m.comercio_id = ${comercioId} AND mp.mision_id IS NOT NULL AND mp.motivo IN ('mision', 'referido')
    GROUP BY mp.mision_id`;
  return new Map(rows.map((r) => [r.mision_id as string, Number(r.n)]));
}

/** Para cada socio, las misiones activas que confirma el cajero y todavía no cobró. */
export async function getMisionesPendientesPorSocio(comercioId: string, membresiaIds: string[]): Promise<Map<string, MisionLoyalty[]>> {
  const resultado = new Map<string, MisionLoyalty[]>();
  if (membresiaIds.length === 0) return resultado;
  const activas = (await getMisiones(comercioId, true)).filter((m) => confirmaElCajero(m.tipo));
  if (activas.length === 0) return resultado;
  // Solo socios de ESTE local: aunque quien llame pase un id de otro, no se le ofrecen misiones ajenas.
  const propios = await sql`SELECT id FROM membresias WHERE comercio_id = ${comercioId} AND id IN ${sql(membresiaIds)}`;
  const ids = propios.map((r) => r.id as string);
  if (ids.length === 0) return resultado;
  const filas = await sql`
    SELECT membresia_id, mision_id FROM movimientos_puntos
    WHERE membresia_id IN ${sql(ids)} AND motivo = 'mision' AND mision_id IS NOT NULL`;
  const cobradas = new Map<string, Set<string>>();
  for (const f of filas) {
    const k = f.membresia_id as string;
    if (!cobradas.has(k)) cobradas.set(k, new Set());
    cobradas.get(k)!.add(f.mision_id as string);
  }
  for (const id of ids) resultado.set(id, activas.filter((m) => !cobradas.get(id)?.has(m.id)));
  return resultado;
}

export type ResultadoMisionCaja =
  | { ok: true; repetido: boolean; saldo: number; puntos: number; nombre: string }
  | { ok: false; error: string };

/** El cajero confirma una misión que no se puede comprobar sola (seguir en redes, opinar en Google).
 * Una sola vez por socio (la clave de idempotencia lo garantiza aunque dos cajeros toquen a la vez),
 * solo misiones ACTIVAS de ESTE local y a socios de ESTE local; queda registrado con quién la confirmó. */
export async function acreditarMisionCaja(datos: {
  comercioId: string;
  membresiaId: string;
  misionId: string;
  actor: string;
  /** En qué local se hizo (migración 029). */
  localId?: string;
}): Promise<ResultadoMisionCaja> {
  const { comercioId, membresiaId, misionId, actor, localId } = datos;
  const conLocal = await columnasDeLocalDisponibles();
  try {
    return await sql.begin(async (tx): Promise<ResultadoMisionCaja> => {
      // El mismo candado de la Caja: dos cajeros a la vez no pueden pasarse del tope diario.
      await tx`SELECT pg_advisory_xact_lock(hashtext(${`caja:${comercioId}`}))`;
      const mis = await tx`SELECT * FROM misiones WHERE id = ${misionId} AND comercio_id = ${comercioId}`;
      if (mis.length === 0) return { ok: false, error: "Esa misión no es de este local." };
      const mision = mapMision(mis[0]);
      if (!mision.activa) return { ok: false, error: "Esa misión está pausada." };
      if (!confirmaElCajero(mision.tipo)) return { ok: false, error: "Esa misión se acredita sola cuando el amigo se registra." };
      const mem = await tx`
        SELECT m.id, m.cliente_final_id, cf.nombre
        FROM membresias m JOIN clientes_finales cf ON cf.id = m.cliente_final_id
        WHERE m.id = ${membresiaId} AND m.comercio_id = ${comercioId}`;
      if (mem.length === 0) return { ok: false, error: "No encontramos a ese socio en este local." };
      await bloquearSaldo(tx, membresiaId);
      const clave = `mision:${membresiaId}:${misionId}`;
      const ya = await tx`SELECT 1 FROM movimientos_puntos WHERE idem_clave = ${clave}`;
      if (ya.length === 0) {
        // Tope aparte del de las compras: las misiones que confirmó la Caja hoy (no las que se acreditan solas).
        const hoySocio = await tx`
          SELECT COUNT(*)::int AS n FROM eventos_loyalty
          WHERE comercio_id = ${comercioId} AND cliente_final_id = ${mem[0].cliente_final_id as string}
            AND tipo = 'mision_completada' AND detalle LIKE 'caja:%'
            AND creado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})`;
        const hoyLocal = await tx`
          SELECT COUNT(*)::int AS n FROM eventos_loyalty
          WHERE comercio_id = ${comercioId} AND tipo = 'mision_completada' AND detalle LIKE 'caja:%'
            AND creado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})`;
        const tope = verificarTopesMision({ misionesSocioHoy: Number(hoySocio[0].n), misionesLocalHoy: Number(hoyLocal[0].n) });
        if (!tope.ok) {
          await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${mem[0].cliente_final_id as string}, 'mision_rechazada', 'tope')`;
          return { ok: false, error: tope.error };
        }
        await tx`
          INSERT INTO movimientos_puntos (membresia_id, delta, motivo, mision_id, idem_clave, actor${colLocal(tx, conLocal, localId)})
          VALUES (${membresiaId}, ${mision.puntos}, 'mision', ${misionId}, ${clave}, ${actor}${valLocal(tx, conLocal, localId)})`;
        await tx`
          INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle)
          VALUES (${comercioId}, ${mem[0].cliente_final_id as string}, 'mision_completada', ${`caja:${mision.tipo}:${mision.id}`})`;
      }
      const s = await tx`SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}`;
      return { ok: true, repetido: ya.length > 0, saldo: Number(s[0].saldo), puntos: mision.puntos, nombre: mem[0].nombre as string };
    });
  } catch (e) {
    if (esColumnaFaltante(e)) return { ok: false, error: MSG_FALTA_018 };
    throw e;
  }
}

/** Cambia los puntos (y el link, si la misión lo tiene) de una misión de ESTE local. Lo ya acreditado no se
 * toca: el libro de puntos no se edita; solo cambia lo que se acredite de ahora en más. */
export async function actualizarMision(comercioId: string, id: string, cambios: { puntos: number; url?: string }): Promise<boolean> {
  const filas =
    cambios.url === undefined
      ? await sql`UPDATE misiones SET puntos = ${cambios.puntos} WHERE id = ${id} AND comercio_id = ${comercioId} RETURNING id`
      : await sql`UPDATE misiones SET puntos = ${cambios.puntos}, url = ${cambios.url} WHERE id = ${id} AND comercio_id = ${comercioId} RETURNING id`;
  return filas.length > 0;
}

export async function setMisionActiva(comercioId: string, id: string, activa: boolean): Promise<void> {
  await sql`UPDATE misiones SET activa = ${activa} WHERE id = ${id} AND comercio_id = ${comercioId}`;
}

// ---------- Identidad del cliente final ----------

export interface ClienteFinal {
  id: string;
  telefono: string;
  nombre: string;
  email: string;
}

export async function getClienteFinal(id: string): Promise<ClienteFinal | null> {
  const rows = await sql`SELECT id, telefono, nombre, email FROM clientes_finales WHERE id = ${id}`;
  if (rows.length === 0) return null;
  const r = rows[0];
  return { id: r.id as string, telefono: r.telefono as string, nombre: r.nombre as string, email: r.email as string };
}

/** Alta por teléfono (ya normalizado). Si el teléfono ya existe NO toca sus
 * datos y avisa con `existente`: sin verificar el número (no hay SMS), quien
 * escribe un teléfono ajeno no puede pisar el nombre de esa persona ni
 * quedarse con su tarjeta. La forma de recuperar la tarjeta propia es el
 * link "Ver mis puntos" que viene dentro del pase de Wallet. */
export async function crearClienteFinal(datos: {
  telefono: string;
  nombre: string;
  email: string;
}): Promise<{ id: string; existente: boolean }> {
  const rows = await sql`
    INSERT INTO clientes_finales (id, telefono, nombre, email)
    VALUES (${crypto.randomUUID()}, ${datos.telefono}, ${datos.nombre}, ${datos.email})
    ON CONFLICT (telefono) DO NOTHING
    RETURNING id
  `;
  if (rows.length > 0) return { id: rows[0].id as string, existente: false };
  const previo = await sql`SELECT id FROM clientes_finales WHERE telefono = ${datos.telefono}`;
  return { id: previo[0].id as string, existente: true };
}

export interface ResumenTelefono {
  id: string;
  nombre: string;
  email: string;
  creadoEn: string;
  locales: { comercio: string; saldo: number }[];
}

/** Lo que el equipo ve ANTES de liberar un teléfono: de quién es la
 * tarjeta, en qué locales y con cuántos puntos. */
export async function getResumenTelefono(telefono: string): Promise<ResumenTelefono | null> {
  const persona = await sql`SELECT id, nombre, email, creado_en FROM clientes_finales WHERE telefono = ${telefono}`;
  if (persona.length === 0) return null;
  const locales = await sql`
    SELECT co.nombre, COALESCE((SELECT SUM(delta) FROM movimientos_puntos mp WHERE mp.membresia_id = m.id), 0) AS saldo
    FROM membresias m JOIN comercios co ON co.id = m.comercio_id
    WHERE m.cliente_final_id = ${persona[0].id as string}
    ORDER BY co.nombre
  `;
  return {
    id: persona[0].id as string,
    nombre: persona[0].nombre as string,
    email: (persona[0].email as string) ?? "",
    creadoEn: new Date(persona[0].creado_en as string).toISOString(),
    locales: locales.map((r) => ({ comercio: r.nombre as string, saldo: Number(r.saldo) })),
  };
}

/** Libera un teléfono: borra la identidad que lo tiene (con sus
 * membresías, puntos, canjes y consentimientos, en cascada) y devuelve las
 * tarjetas de Google que había que desactivar. Es la salida cuando alguien
 * registró un número que no era suyo — sin verificación por SMS, el dueño
 * real queda afuera hasta que el equipo lo libera. */
export async function liberarTelefono(
  telefono: string,
  clienteFinalId: string,
): Promise<{ liberado: boolean; objetosGoogle: string[] }> {
  return sql.begin(async (tx) => {
    // Atado a la persona que el equipo vio en la vista previa: si el número
    // cambió de dueño entre medio, no se borra al nuevo.
    const persona = await tx`
      SELECT id FROM clientes_finales WHERE telefono = ${telefono} AND id = ${clienteFinalId} FOR UPDATE
    `;
    if (persona.length === 0) return { liberado: false, objetosGoogle: [] };
    const id = persona[0].id as string;
    const objetos = await tx`
      SELECT google_object_id FROM membresias WHERE cliente_final_id = ${id} AND google_object_id <> ''
    `;
    await tx`DELETE FROM clientes_finales WHERE id = ${id}`;
    return { liberado: true, objetosGoogle: objetos.map((r) => r.google_object_id as string) };
  });
}

/** Consentimiento versionado (Ley 25.326): append-only, nunca se edita. */
export async function registrarConsentimiento(datos: {
  clienteFinalId: string;
  comercioId: string;
  version: string;
  datos: boolean;
  wallet: boolean;
  marketing: boolean;
}): Promise<void> {
  await sql`
    INSERT INTO consentimientos (cliente_final_id, comercio_id, version, datos, wallet, marketing)
    VALUES (${datos.clienteFinalId}, ${datos.comercioId}, ${datos.version}, ${datos.datos}, ${datos.wallet}, ${datos.marketing})
  `;
}

// ---------- Membresías ----------

export interface Membresia {
  id: string;
  clienteFinalId: string;
  comercioId: string;
  googleObjectId: string;
  appleSerialNumber: string;
  estadoGoogle: "pendiente" | "emitido" | "error";
  estadoApple: "pendiente" | "emitido" | "error";
}

function mapearMembresia(r: Record<string, unknown>): Membresia {
  return {
    id: r.id as string,
    clienteFinalId: r.cliente_final_id as string,
    comercioId: r.comercio_id as string,
    googleObjectId: r.google_object_id as string,
    appleSerialNumber: r.apple_serial_number as string,
    estadoGoogle: r.estado_google as Membresia["estadoGoogle"],
    estadoApple: r.estado_apple as Membresia["estadoApple"],
  };
}

export async function getMembresia(clienteFinalId: string, comercioId: string): Promise<Membresia | null> {
  const rows = await sql`
    SELECT * FROM membresias WHERE cliente_final_id = ${clienteFinalId} AND comercio_id = ${comercioId}
  `;
  return rows.length === 0 ? null : mapearMembresia(rows[0]);
}

export async function getMembresiaPorId(id: string): Promise<Membresia | null> {
  const rows = await sql`SELECT * FROM membresias WHERE id = ${id}`;
  return rows.length === 0 ? null : mapearMembresia(rows[0]);
}

/** Devuelve la membresía de un cliente en un comercio, o la crea con el
 * movimiento de bienvenida ya cargado (idempotente: si ya existe, no
 * duplica ni el alta ni los puntos de bienvenida). */
export async function obtenerOCrearMembresia(
  clienteFinalId: string,
  comercioId: string,
): Promise<Membresia & { nueva: boolean }> {
  const existente = await getMembresia(clienteFinalId, comercioId);
  if (existente) return { ...existente, nueva: false };

  const creada = await sql`
    INSERT INTO membresias (id, cliente_final_id, comercio_id)
    VALUES (${crypto.randomUUID()}, ${clienteFinalId}, ${comercioId})
    ON CONFLICT (cliente_final_id, comercio_id) DO NOTHING
    RETURNING *
  `;
  // Otra request concurrente la creó en el medio: devolver esa.
  if (creada.length === 0) {
    const otra = await getMembresia(clienteFinalId, comercioId);
    return { ...(otra as Membresia), nueva: false };
  }
  const membresia = mapearMembresia(creada[0]);

  const programa = await getProgramaLoyalty(comercioId);
  if (programa && programa.puntosBienvenida > 0) {
    await registrarMovimiento({
      membresiaId: membresia.id,
      delta: programa.puntosBienvenida,
      motivo: "bienvenida",
      idemClave: `bienvenida:${membresia.id}`,
    });
  }
  return { ...membresia, nueva: true };
}

export async function marcarEstadoGoogle(
  membresiaId: string,
  estado: Membresia["estadoGoogle"],
  objectId?: string,
): Promise<void> {
  if (objectId) {
    await sql`UPDATE membresias SET estado_google = ${estado}, google_object_id = ${objectId} WHERE id = ${membresiaId}`;
  } else {
    await sql`UPDATE membresias SET estado_google = ${estado} WHERE id = ${membresiaId}`;
  }
}

/** Baja pedida por el propio cliente (derecho de supresión, Ley 25.326):
 * borra su membresía en este comercio con sus puntos y canjes. Si ya no le
 * queda ninguna otra, borra también su identidad. Los consentimientos de
 * este comercio se borran y sus eventos quedan, pero anónimos. */
export async function eliminarMembresiaYDatos(clienteFinalId: string, membresiaId: string): Promise<void> {
  await sql.begin(async (tx) => {
    const borrada = await tx`
      DELETE FROM membresias WHERE id = ${membresiaId} AND cliente_final_id = ${clienteFinalId}
      RETURNING comercio_id
    `;
    if (borrada.length === 0) return;
    // Lo de ESTE comercio se va ya, aunque la persona siga siendo socia de otro.
    const comercioId = borrada[0].comercio_id as string;
    await tx`DELETE FROM consentimientos WHERE cliente_final_id = ${clienteFinalId} AND comercio_id = ${comercioId}`;
    await tx`
      UPDATE eventos_loyalty SET cliente_final_id = NULL
      WHERE cliente_final_id = ${clienteFinalId} AND comercio_id = ${comercioId}
    `;
    const quedan = await tx`SELECT 1 FROM membresias WHERE cliente_final_id = ${clienteFinalId} LIMIT 1`;
    if (quedan.length === 0) {
      await tx`DELETE FROM clientes_finales WHERE id = ${clienteFinalId}`;
    }
  });
}

/** Ids de las tarjetas de Google emitidas para una cuenta y sus sucursales:
 * al borrar el cliente hay que desactivarlas antes de que la base las olvide. */
export async function getObjetosGoogleDeCuenta(comercioId: string): Promise<string[]> {
  const rows = await sql`
    SELECT m.google_object_id FROM membresias m
    JOIN comercios c ON c.id = m.comercio_id
    WHERE (c.id = ${comercioId} OR c.comercio_padre_id = ${comercioId}) AND m.google_object_id <> ''
  `;
  return rows.map((r) => r.google_object_id as string);
}

// ---------- Ledger de puntos (append-only) ----------

export type MotivoMovimiento = "bienvenida" | "visita" | "mision" | "referido" | "canje" | "ajuste_manual" | "compra";

/** Inserta un movimiento en el ledger y devuelve el saldo resultante.
 * `idemClave` es la defensa contra doble-submit: un mismo movimiento
 * reenviado (doble click, retry de red) no duplica puntos porque choca
 * contra el UNIQUE y no inserta una segunda fila. */
export async function registrarMovimiento(datos: {
  membresiaId: string;
  delta: number;
  motivo: MotivoMovimiento;
  idemClave: string;
  misionId?: string;
}): Promise<{ saldo: number; aplicado: boolean }> {
  const insertado = await sql`
    INSERT INTO movimientos_puntos (membresia_id, delta, motivo, mision_id, idem_clave)
    VALUES (${datos.membresiaId}, ${datos.delta}, ${datos.motivo}, ${datos.misionId ?? null}, ${datos.idemClave})
    ON CONFLICT (idem_clave) DO NOTHING
    RETURNING id
  `;
  const saldo = await calcularSaldo(datos.membresiaId);
  return { saldo, aplicado: insertado.length > 0 };
}

export async function calcularSaldo(membresiaId: string): Promise<number> {
  const rows = await sql`
    SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}
  `;
  return Number(rows[0].saldo);
}

/** Ids de las misiones que esta membresía ya cobró (cada una paga una vez). */
export async function getMisionesCumplidas(membresiaId: string): Promise<Set<string>> {
  const rows = await sql`
    SELECT DISTINCT mision_id FROM movimientos_puntos
    WHERE membresia_id = ${membresiaId} AND motivo = 'mision' AND mision_id IS NOT NULL
  `;
  return new Set(rows.map((r) => r.mision_id as string));
}

/** Premio al que trajo a un amigo: solo cuando el amigo es una persona
 * nueva (teléfono que nunca se registró) y con tope por membresía, para
 * que inventar teléfonos no sea una fuente infinita de puntos. */
export async function acreditarReferido(
  referidorMembresiaId: string,
  nuevaMembresiaId: string,
  mision: MisionLoyalty,
): Promise<{ aplicado: boolean; saldo: number }> {
  // Conteo e inserción bajo el candado de saldo del referidor: varios
  // registros simultáneos no pasan el tope.
  return sql.begin(async (tx) => {
    await bloquearSaldo(tx, referidorMembresiaId);
    const previos = await tx`
      SELECT COUNT(*)::int AS n FROM movimientos_puntos
      WHERE membresia_id = ${referidorMembresiaId} AND motivo = 'referido'
    `;
    let aplicado = false;
    if (Number(previos[0].n) < MAX_REFERIDOS) {
      const insertado = await tx`
        INSERT INTO movimientos_puntos (membresia_id, delta, motivo, mision_id, idem_clave)
        VALUES (${referidorMembresiaId}, ${mision.puntos}, 'referido', ${mision.id}, ${`referido:${nuevaMembresiaId}`})
        ON CONFLICT (idem_clave) DO NOTHING
        RETURNING id
      `;
      aplicado = insertado.length > 0;
    }
    const saldo = await tx`
      SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${referidorMembresiaId}
    `;
    return { aplicado, saldo: Number(saldo[0].saldo) };
  });
}

// ---------- Canje en mostrador ----------

// Sin 0/O, 1/I/L: se dicta y se tipea en caja sin confundirse.
const ALFABETO_CANJE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function codigoCanje(): string {
  // randomInt reparte parejo (sin el sesgo de módulo de `byte % 31`).
  return Array.from({ length: 6 }, () => ALFABETO_CANJE[crypto.randomInt(ALFABETO_CANJE.length)]).join("");
}

/** Candado de saldo por membresía (vive hasta el fin de la transacción).
 * Toda escritura que depende del saldo — pedir un canje, validarlo — lo toma
 * antes de leer SUM(delta), así dos operaciones concurrentes se ordenan. */
/** ¿El premio (alias de tabla `alias`) es intermedio? Por to_jsonb y no por la columna: sin la migración 028
 * la columna no existe y la consulta tiene que seguir andando (da false). */
function esIntermedioSql(tx: postgres.Sql | postgres.TransactionSql, alias: "b" | "b2") {
  return tx`COALESCE((to_jsonb(${tx.unsafe(alias)})->>'intermedio')::boolean, FALSE)`;
}

/** El intermedio ya se entregó en esta vuelta de tarjeta: hay un canje suyo (no deshecho) posterior al último
 * premio FINAL canjeado (no deshecho) por el socio. Canjear un premio final abre una vuelta nueva. */
function intermedioCobradoEnVuelta(tx: postgres.Sql | postgres.TransactionSql, membresiaId: string, beneficioId: string) {
  return tx`
    SELECT 1 FROM canjes c
    WHERE c.membresia_id = ${membresiaId} AND c.beneficio_id = ${beneficioId} AND c.validado
      AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer-premio:' || c.id)
      AND c.validado_en > COALESCE((
        SELECT MAX(c2.validado_en) FROM canjes c2 JOIN beneficios b2 ON b2.id = c2.beneficio_id
        WHERE c2.membresia_id = ${membresiaId} AND c2.validado AND NOT ${esIntermedioSql(tx, "b2")}
          AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u2 WHERE u2.idem_clave = 'deshacer-premio:' || c2.id)
      ), '-infinity'::timestamptz)
    LIMIT 1`;
}

/** Los premios intermedios que este socio ya cobró en la vuelta de tarjeta actual (ids de beneficio). */
export async function getIntermediosCobrados(membresiaId: string): Promise<Set<string>> {
  const rows = await sql`
    SELECT DISTINCT c.beneficio_id FROM canjes c JOIN beneficios b ON b.id = c.beneficio_id
    WHERE c.membresia_id = ${membresiaId} AND c.validado AND ${esIntermedioSql(sql, "b")}
      AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer-premio:' || c.id)
      AND c.validado_en > COALESCE((
        SELECT MAX(c2.validado_en) FROM canjes c2 JOIN beneficios b2 ON b2.id = c2.beneficio_id
        WHERE c2.membresia_id = ${membresiaId} AND c2.validado AND NOT ${esIntermedioSql(sql, "b2")}
          AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u2 WHERE u2.idem_clave = 'deshacer-premio:' || c2.id)
      ), '-infinity'::timestamptz)`;
  return new Set(rows.map((r) => r.beneficio_id as string));
}

async function bloquearSaldo(tx: postgres.TransactionSql, membresiaId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`saldo:${membresiaId}`}))`;
  // Y la fila de la membresía en modo "clave compartida": un borrado (baja,
  // liberar teléfono, borrar cliente) espera acá en vez de trabarse a mitad
  // de su cascada con el INSERT de esta transacción (deadlock).
  await tx`SELECT 1 FROM membresias WHERE id = ${membresiaId} FOR KEY SHARE`;
}

export interface CanjePendiente {
  codigo: string;
  beneficio: string;
  costoPuntos: number;
  expiraEn: string;
}

/** El cliente pide canjear: se genera un código de 6 letras que vence en 15
 * minutos. Los puntos NO se descuentan acá — recién cuando el comercio lo
 * valida en caja. Pedir otro anula el anterior. */
export async function crearCanje(
  membresiaId: string,
  comercioId: string,
  beneficio: BeneficioLoyalty,
): Promise<{ ok: true; canje: CanjePendiente } | { ok: false; error: string }> {
  // Todo bajo el candado de saldo de la membresía: dos pedidos simultáneos
  // no pueden dejar dos códigos vivos (cada uno anula al anterior en orden).
  if (beneficio.intermedio) {
    return { ok: false, error: "Este premio te lo entrega el local escaneando tu QR: mostráselo en la caja." };
  }
  return sql.begin(async (tx) => {
    await bloquearSaldo(tx, membresiaId);
    const saldoRows = await tx`
      SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}
    `;
    const saldo = Number(saldoRows[0].saldo);
    if (saldo < beneficio.costoPuntos) {
      return { ok: false as const, error: `Te faltan ${beneficio.costoPuntos - saldo} puntos para este beneficio.` };
    }
    await tx`
      UPDATE canjes SET expira_en = now()
      WHERE membresia_id = ${membresiaId} AND NOT validado AND expira_en > now()
    `;
    const codigo = codigoCanje();
    const rows = await tx`
      INSERT INTO canjes (id, membresia_id, beneficio_id, comercio_id, costo_puntos, expira_en)
      VALUES (${codigo}, ${membresiaId}, ${beneficio.id}, ${comercioId}, ${beneficio.costoPuntos},
              now() + ${`${CANJE_VALIDEZ_MIN} minutes`}::interval)
      RETURNING expira_en
    `;
    return {
      ok: true as const,
      canje: {
        codigo,
        beneficio: beneficio.nombre,
        costoPuntos: beneficio.costoPuntos,
        expiraEn: new Date(rows[0].expira_en as string).toISOString(),
      },
    };
  });
}

export async function getCanjePendiente(membresiaId: string): Promise<CanjePendiente | null> {
  const rows = await sql`
    SELECT c.id, c.costo_puntos, c.expira_en, b.nombre
    FROM canjes c JOIN beneficios b ON b.id = c.beneficio_id
    WHERE c.membresia_id = ${membresiaId} AND NOT c.validado AND c.expira_en > now()
    ORDER BY c.creado_en DESC LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    codigo: r.id as string,
    beneficio: r.nombre as string,
    costoPuntos: Number(r.costo_puntos),
    expiraEn: new Date(r.expira_en as string).toISOString(),
  };
}

export type ResultadoValidacion =
  | {
      ok: true;
      /** El código ya normalizado (6 caracteres, mayúsculas). */
      codigo: string;
      beneficio: string;
      cliente: string;
      costoPuntos: number;
      saldo: number;
      membresiaId: string;
      googleObjectId: string;
    }
  | { ok: false; error: string };

/** El comercio valida en caja el código que le muestra el cliente. Todo en
 * una transacción con el canje bloqueado (FOR UPDATE): dos cajeros que
 * validan el mismo código a la vez no descuentan dos veces, y el código
 * tiene que ser de ESTE comercio. Además se toma el candado de saldo de la
 * membresía antes de leer el saldo: dos códigos distintos de la misma
 * persona validados a la vez no gastan dos veces los mismos puntos. */
export async function validarCanje(comercioId: string, codigoCrudo: string, quien: string, localId?: string): Promise<ResultadoValidacion> {
  const conLocal = await columnasDeLocalDisponibles();
  const codigo = String(codigoCrudo ?? "").slice(0, 40).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (codigo.length !== 6) return { ok: false, error: "El código tiene 6 letras y números." };
  return sql.begin(async (tx): Promise<ResultadoValidacion> => {
    // Orden de candados: el del local (el mismo que toma canjearPremioCaja, para los topes del día), el de
    // saldo de la membresía (como crearCanje) y recién después la fila del canje. Con otro orden, un cliente
    // que pide un código nuevo mientras el cajero valida el anterior, o un canje con QR al mismo tiempo, se
    // trababan entre sí (deadlock).
    const duenio = await tx`SELECT membresia_id FROM canjes WHERE id = ${codigo} AND comercio_id = ${comercioId}`;
    if (duenio.length === 0) return { ok: false, error: "Ese código no existe en este local." };
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`caja:${comercioId}`}))`;
    await bloquearSaldo(tx, duenio[0].membresia_id as string);
    const rows = await tx`
      SELECT c.id, c.membresia_id, c.validado, c.expira_en > now() AS vigente, c.costo_puntos,
             b.nombre AS beneficio, b.activo AS premio_activo, cf.nombre AS cliente, m.google_object_id,
             ${esIntermedioSql(tx, "b")} AS intermedio
      FROM canjes c
      JOIN beneficios b ON b.id = c.beneficio_id
      JOIN membresias m ON m.id = c.membresia_id
      JOIN clientes_finales cf ON cf.id = m.cliente_final_id
      WHERE c.id = ${codigo} AND c.comercio_id = ${comercioId} AND c.membresia_id = ${duenio[0].membresia_id as string}
      FOR UPDATE OF c
    `;
    if (rows.length === 0) return { ok: false, error: "Ese código no existe en este local." };
    const c = rows[0];
    if (c.validado) return { ok: false, error: "Ese código ya se usó." };
    // Los intermedios se entregan solo con el QR (canjearPremioCaja), que controla la vuelta de tarjeta.
    if (c.intermedio) return { ok: false, error: "Ese premio se entrega escaneando el QR del socio, en Canjear un premio." };
    // El vencimiento se compara con el reloj de la base (el mismo que lo fijó).
    if (!c.vigente) {
      return { ok: false, error: "Ese código venció. Pedile al cliente que genere uno nuevo." };
    }
    // Un premio que el dueño pausó después de que el cliente pidió el código ya no se entrega.
    if (!c.premio_activo) return { ok: false, error: "Ese premio está pausado: el local lo sacó de la lista." };
    // Mismos topes del día que el canje con QR (antes, por este camino se podían entregar premios sin límite).
    const hoySocio = await tx`
      SELECT COUNT(*)::int AS n FROM canjes cc
      WHERE cc.membresia_id = ${c.membresia_id as string} AND cc.validado
        AND cc.validado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})
        AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer-premio:' || cc.id)`;
    const hoyLocal = await tx`
      SELECT COUNT(*)::int AS n FROM canjes cc
      WHERE cc.comercio_id = ${comercioId} AND cc.validado
        AND cc.validado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})
        AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer-premio:' || cc.id)`;
    const tope = verificarTopesCanje({ canjesSocioHoy: Number(hoySocio[0].n), canjesLocalHoy: Number(hoyLocal[0].n) });
    // El rechazo lo anota quien llama (accionValidarCanjePortal): acá no, para no contarlo dos veces.
    if (!tope.ok) return { ok: false, error: tope.error };
    const costo = Number(c.costo_puntos);
    const saldoRows = await tx`
      SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${c.membresia_id as string}
    `;
    const saldo = Number(saldoRows[0].saldo);
    if (saldo < costo) return { ok: false, error: `Al cliente no le alcanzan los puntos (tiene ${saldo}).` };
    await tx`
      INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave${colLocal(tx, conLocal, localId)})
      VALUES (${c.membresia_id as string}, ${-costo}, 'canje', ${`canje:${codigo}`}${valLocal(tx, conLocal, localId)})
    `;
    await tx`
      UPDATE canjes SET validado = TRUE, validado_en = now(), admin_email = ${quien}${conLocal && localId ? tx`, local_id = ${localId}` : tx``} WHERE id = ${codigo}
    `;
    return {
      ok: true,
      codigo,
      beneficio: c.beneficio as string,
      cliente: c.cliente as string,
      costoPuntos: costo,
      saldo: saldo - costo,
      membresiaId: c.membresia_id as string,
      googleObjectId: c.google_object_id as string,
    };
  });
}

// ---------- Eventos ----------
// hashearIp vive en lib/loyalty-antifraude.ts (no acá) porque no toca la
// base — separarlo lo hace testeable sin DATABASE_URL configurada.

export async function registrarEventoLoyalty(datos: {
  comercioId: string;
  clienteFinalId?: string;
  tipo: TipoEventoLoyalty;
  detalle?: string;
  ipHash?: string;
}): Promise<void> {
  await sql`
    INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle, ip_hash)
    VALUES (${datos.comercioId}, ${datos.clienteFinalId ?? null}, ${datos.tipo}, ${datos.detalle ?? ""}, ${datos.ipHash || null})
  `;
}

// ---------- Qué cuenta como una visita ----------
// Desde que el sello lo carga el local (Caja), una visita es un sello cargado
// ('compra' con puntos a favor) que no se deshizo. Se sigue contando el
// motivo 'visita' de los datos anteriores, cuando el toque al cartel sumaba solo.
// El alias de la tabla tiene que ser `mp` (movimientos_puntos).
export const esVisita = () => sql`(mp.motivo = 'visita' OR (mp.motivo = 'compra' AND mp.delta > 0 AND NOT EXISTS (
  SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer:' || mp.id::text)))`;

// ---------- Métricas para el portal y el panel ----------

export interface MetricasLoyalty {
  tarjetas: number;
  tarjetasEnWallet: number;
  nuevas30d: number;
  visitas30d: number;
  /** De los socios que ya tenían tarjeta hace 30 días, cuántos volvieron. */
  retorno30d: { volvieron: number; base: number };
  canjes30d: number;
  /** Registros y clics en "Guardar en Google Wallet" (KPI tap → wallet). */
  registros30d: number;
  clicsWallet30d: number;
}

export async function getMetricasLoyalty(comercioId: string): Promise<MetricasLoyalty> {
  const [tarjetas, eventos, retorno, canjes, visitas] = await Promise.all([
    sql`
      SELECT COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE estado_google = 'emitido')::int AS en_wallet,
             COUNT(*) FILTER (WHERE creado_en > now() - interval '30 days')::int AS nuevas
      FROM membresias WHERE comercio_id = ${comercioId}
    `,
    sql`
      SELECT tipo, COUNT(*)::int AS n FROM eventos_loyalty
      WHERE comercio_id = ${comercioId} AND creado_en > now() - interval '30 days'
        AND tipo IN ('registro', 'wallet_guardada')
      GROUP BY tipo
    `,
    sql`
      SELECT COUNT(*)::int AS base,
             COUNT(*) FILTER (WHERE EXISTS (
               SELECT 1 FROM movimientos_puntos mp
               WHERE mp.membresia_id = m.id AND ${esVisita()}
                 AND mp.creado_en > now() - interval '30 days'
             ))::int AS volvieron
      FROM membresias m
      WHERE m.comercio_id = ${comercioId} AND m.creado_en <= now() - interval '30 days'
    `,
    sql`
      SELECT COUNT(*)::int AS n FROM canjes
      WHERE comercio_id = ${comercioId} AND validado AND validado_en > now() - interval '30 days'
    `,
    sql`
      SELECT COUNT(*)::int AS n
      FROM movimientos_puntos mp JOIN membresias m ON m.id = mp.membresia_id
      WHERE m.comercio_id = ${comercioId} AND mp.creado_en > now() - interval '30 days' AND ${esVisita()}
    `,
  ]);
  const ev = (tipo: string) => Number(eventos.find((e) => e.tipo === tipo)?.n ?? 0);
  return {
    tarjetas: Number(tarjetas[0].total),
    tarjetasEnWallet: Number(tarjetas[0].en_wallet),
    nuevas30d: Number(tarjetas[0].nuevas),
    visitas30d: Number(visitas[0].n),
    retorno30d: { volvieron: Number(retorno[0].volvieron), base: Number(retorno[0].base) },
    canjes30d: Number(canjes[0].n),
    registros30d: ev("registro"),
    clicsWallet30d: ev("wallet_guardada"),
  };
}

// ---------- Comparativa y "hoy" para el Inicio del portal ----------

export interface ComparativaClub {
  /** Lo de hoy (día de Córdoba). */
  hoy: { visitas: number; canjes: number; nuevos: number };
  /** Los últimos 30 días contra los 30 anteriores. */
  visitas: { actual: number; anterior: number };
  nuevos: { actual: number; anterior: number };
  canjes: { actual: number; anterior: number };
}

export async function getComparativaClub(comercioId: string): Promise<ComparativaClub> {
  const inicioHoy = sql`(date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})`;
  const [visitas, canjes, nuevos] = await Promise.all([
    sql`
      SELECT COUNT(*) FILTER (WHERE mp.creado_en >= ${inicioHoy})::int AS hoy,
             COUNT(*) FILTER (WHERE mp.creado_en > now() - interval '30 days')::int AS actual,
             COUNT(*) FILTER (WHERE mp.creado_en <= now() - interval '30 days')::int AS anterior
      FROM movimientos_puntos mp JOIN membresias m ON m.id = mp.membresia_id
      WHERE m.comercio_id = ${comercioId} AND mp.creado_en > now() - interval '60 days' AND ${esVisita()}
    `,
    sql`
      SELECT COUNT(*) FILTER (WHERE validado_en >= ${inicioHoy})::int AS hoy,
             COUNT(*) FILTER (WHERE validado_en > now() - interval '30 days')::int AS actual,
             COUNT(*) FILTER (WHERE validado_en <= now() - interval '30 days')::int AS anterior
      FROM canjes
      WHERE comercio_id = ${comercioId} AND validado AND validado_en > now() - interval '60 days'
    `,
    sql`
      SELECT COUNT(*) FILTER (WHERE creado_en >= ${inicioHoy})::int AS hoy,
             COUNT(*) FILTER (WHERE creado_en > now() - interval '30 days')::int AS actual,
             COUNT(*) FILTER (WHERE creado_en <= now() - interval '30 days')::int AS anterior
      FROM membresias WHERE comercio_id = ${comercioId} AND creado_en > now() - interval '60 days'
    `,
  ]);
  return {
    hoy: { visitas: Number(visitas[0].hoy), canjes: Number(canjes[0].hoy), nuevos: Number(nuevos[0].hoy) },
    visitas: { actual: Number(visitas[0].actual), anterior: Number(visitas[0].anterior) },
    canjes: { actual: Number(canjes[0].actual), anterior: Number(canjes[0].anterior) },
    nuevos: { actual: Number(nuevos[0].actual), anterior: Number(nuevos[0].anterior) },
  };
}

export interface SocioLoyalty {
  membresiaId: string;
  nombre: string;
  telefono: string;
  email: string;
  saldo: number;
  alta: string;
  ultimaVisita: string | null;
  aceptaMarketing: boolean;
}

/** Los socios del comercio, para su portal. Datos personales que el cliente
 * aceptó compartir con ESTE comercio al registrarse (consentimiento "datos"). */
export async function getSociosLoyalty(comercioId: string, limite = 300): Promise<SocioLoyalty[]> {
  const rows = await sql`
    SELECT m.id AS membresia_id, cf.nombre, cf.telefono, cf.email, m.creado_en AS alta,
           COALESCE((SELECT SUM(delta) FROM movimientos_puntos mp WHERE mp.membresia_id = m.id), 0) AS saldo,
           (SELECT MAX(creado_en) FROM movimientos_puntos mp
             WHERE mp.membresia_id = m.id AND (${esVisita()} OR mp.motivo = 'bienvenida')) AS ultima_visita,
           COALESCE((SELECT co.marketing FROM consentimientos co
             WHERE co.cliente_final_id = cf.id AND co.comercio_id = m.comercio_id
             ORDER BY co.creado_en DESC LIMIT 1), FALSE) AS marketing
    FROM membresias m JOIN clientes_finales cf ON cf.id = m.cliente_final_id
    WHERE m.comercio_id = ${comercioId}
    ORDER BY ultima_visita DESC NULLS LAST
    LIMIT ${limite}
  `;
  return rows.map((r) => ({
    membresiaId: r.membresia_id as string,
    nombre: r.nombre as string,
    telefono: r.telefono as string,
    email: r.email as string,
    saldo: Number(r.saldo),
    alta: new Date(r.alta as string).toISOString(),
    ultimaVisita: r.ultima_visita ? new Date(r.ultima_visita as string).toISOString() : null,
    aceptaMarketing: Boolean(r.marketing),
  }));
}

export interface CanjeReciente {
  beneficio: string;
  cliente: string;
  costoPuntos: number;
  validadoEn: string;
}

export async function getCanjesRecientes(comercioId: string, limite = 20): Promise<CanjeReciente[]> {
  const rows = await sql`
    SELECT b.nombre AS beneficio, cf.nombre AS cliente, c.costo_puntos, c.validado_en
    FROM canjes c
    JOIN beneficios b ON b.id = c.beneficio_id
    JOIN membresias m ON m.id = c.membresia_id
    JOIN clientes_finales cf ON cf.id = m.cliente_final_id
    WHERE c.comercio_id = ${comercioId} AND c.validado
    ORDER BY c.validado_en DESC
    LIMIT ${limite}
  `;
  return rows.map((r) => ({
    beneficio: r.beneficio as string,
    cliente: r.cliente as string,
    costoPuntos: Number(r.costo_puntos),
    validadoEn: new Date(r.validado_en as string).toISOString(),
  }));
}

/** Membresías cuya tarjeta de Google quedó sin emitir (API caída, error):
 * el panel las muestra y se reintentan al próximo ingreso del cliente. */
export async function contarTarjetasConError(comercioId: string): Promise<number> {
  const rows = await sql`
    SELECT COUNT(*)::int AS n FROM membresias WHERE comercio_id = ${comercioId} AND estado_google = 'error'
  `;
  return Number(rows[0].n);
}


// ---------- Caja (mostrador) ----------
// Lo más sensible del club: acá se suman sellos y se entregan premios. Todo corre
// en transacciones con candado, los topes se verifican DENTRO de la transacción
// (no antes: dos cajeros a la vez no pueden pasarse del tope juntos), y cada
// movimiento guarda quién lo hizo (columna `actor`, migración 018). Aislamiento:
// toda consulta exige comercio_id y la membresía tiene que ser de ese local.

const TZ_CAJA = "America/Argentina/Cordoba";
// ---------- En qué local se hizo cada cosa (migración 029) ----------
// El club es de la marca y se usa en varios locales: cada sello y cada canje guarda el local donde se hizo.
// El código tiene que andar CON o SIN la migración (los cambios de esquema no se aplican solos): sin las
// columnas, todo se registra igual, solo que sin el local.

let cacheLocal: { ok: boolean; hasta: number } | null = null;

/** ¿Existen las columnas `local_id` (migración 029)? Una vez que existen no se vuelve a preguntar; si faltan, se
 * vuelve a mirar cada minuto (para notar la migración sin reiniciar nada). */
export async function columnasDeLocalDisponibles(): Promise<boolean> {
  const ahora = Date.now();
  if (cacheLocal && (cacheLocal.ok || ahora < cacheLocal.hasta)) return cacheLocal.ok;
  try {
    const r = await sql`
      SELECT COUNT(*)::int AS n FROM information_schema.columns
      WHERE table_schema = current_schema() AND column_name = 'local_id' AND table_name IN ('movimientos_puntos', 'canjes')`;
    cacheLocal = { ok: Number(r[0].n) === 2, hasta: ahora + 60_000 };
  } catch {
    cacheLocal = { ok: false, hasta: ahora + 60_000 };
  }
  return cacheLocal.ok;
}

/** Solo para pruebas: `false` simula que la migración 029 no está aplicada, `true` que sí, y `null` vuelve a mirar la
 * base de verdad. Así una prueba puede recorrer el camino "sin migración" sin tocar el esquema de una base compartida. */
export function forzarColumnasDeLocalParaPruebas(valor: boolean | null): void {
  cacheLocal = valor === null ? null : { ok: valor, hasta: Number.POSITIVE_INFINITY };
}

/** Para sumar `, local_id` a la lista de columnas y `, <valor>` a los valores de un INSERT (vacío sin migración). */
function colLocal(tx: postgres.Sql | postgres.TransactionSql, conLocal: boolean, localId: string | undefined) {
  return conLocal && localId ? tx`, local_id` : tx``;
}
function valLocal(tx: postgres.Sql | postgres.TransactionSql, conLocal: boolean, localId: string | undefined) {
  return conLocal && localId ? tx`, ${localId}` : tx``;
}

const MSG_FALTA_018 = "Falta aplicar la migración 018 en la base de datos. Avisale al equipo de MetricsField.";

function esColumnaFaltante(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "42703";
}

export type SocioCaja = { membresiaId: string; nombre: string; telefono: string; saldo: number };

/** Busca socios de ESTE local por nombre o por los últimos dígitos del celular. Devuelve el celular
 * completo: quien llama lo enmascara antes de mandarlo al navegador. */
export async function buscarSociosCaja(comercioId: string, consulta: Consulta, limite = MAX_RESULTADOS_BUSQUEDA): Promise<SocioCaja[]> {
  const tope = Math.min(Math.max(1, Math.floor(limite)), MAX_RESULTADOS_BUSQUEDA);
  const rows =
    consulta.tipo === "telefono"
      ? await sql`
          SELECT m.id AS membresia_id, cf.nombre, cf.telefono,
                 COALESCE((SELECT SUM(delta) FROM movimientos_puntos mp WHERE mp.membresia_id = m.id), 0) AS saldo
          FROM membresias m JOIN clientes_finales cf ON cf.id = m.cliente_final_id
          WHERE m.comercio_id = ${comercioId} AND cf.telefono LIKE ${"%" + consulta.valor + "%"}
          ORDER BY cf.nombre LIMIT ${tope}`
      : await sql`
          SELECT m.id AS membresia_id, cf.nombre, cf.telefono,
                 COALESCE((SELECT SUM(delta) FROM movimientos_puntos mp WHERE mp.membresia_id = m.id), 0) AS saldo
          FROM membresias m JOIN clientes_finales cf ON cf.id = m.cliente_final_id
          WHERE m.comercio_id = ${comercioId} AND cf.nombre ILIKE ${"%" + consulta.valor + "%"} ESCAPE '\\'
          ORDER BY cf.nombre LIMIT ${tope}`;
  return rows.map((r) => ({ membresiaId: r.membresia_id as string, nombre: r.nombre as string, telefono: r.telefono as string, saldo: Number(r.saldo) }));
}

/** Un socio de ESTE local por su membresía (lo que se escaneó del QR). Si la membresía existe pero
 * es de otro local, devuelve null: el aislamiento entre comercios lo hace el código, no la base. */
export async function getSocioCajaPorMembresia(comercioId: string, membresiaId: string): Promise<SocioCaja | null> {
  const rows = await sql`
    SELECT m.id AS membresia_id, cf.nombre, cf.telefono,
           COALESCE((SELECT SUM(delta) FROM movimientos_puntos mp WHERE mp.membresia_id = m.id), 0) AS saldo
    FROM membresias m JOIN clientes_finales cf ON cf.id = m.cliente_final_id
    WHERE m.id = ${membresiaId} AND m.comercio_id = ${comercioId}
    LIMIT 1`;
  if (rows.length === 0) return null;
  const r = rows[0];
  return { membresiaId: r.membresia_id as string, nombre: r.nombre as string, telefono: r.telefono as string, saldo: Number(r.saldo) };
}

export type ResultadoSumaCaja =
  | { ok: true; repetido: boolean; saldo: number; sellos: number; nombre: string }
  | { ok: false; error: string };

/** Suma sellos por una compra. Candado por local (los topes del local no se pasan aunque haya dos cajeros
 * a la vez) y por socio. `clave` hace idempotente la operación: reenviarla no suma dos veces. */
export async function acreditarSellosCaja(datos: {
  comercioId: string;
  membresiaId: string;
  sellos: number;
  puntosPorVisita: number;
  clave: string;
  actor: string;
  /** En qué local se hizo (migración 029). */
  localId?: string;
}): Promise<ResultadoSumaCaja> {
  const { comercioId, membresiaId, sellos, puntosPorVisita, clave, actor, localId } = datos;
  const conLocal = await columnasDeLocalDisponibles();
  const claveIdem = `compra:${membresiaId}:${clave}`;
  try {
    return await sql.begin(async (tx): Promise<ResultadoSumaCaja> => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${`caja:${comercioId}`}))`;
      const mem = await tx`
        SELECT m.id, m.cliente_final_id, cf.nombre
        FROM membresias m JOIN clientes_finales cf ON cf.id = m.cliente_final_id
        WHERE m.id = ${membresiaId} AND m.comercio_id = ${comercioId}`;
      if (mem.length === 0) return { ok: false, error: "Ese socio no es de este local." };
      await bloquearSaldo(tx, membresiaId);
      const nombre = mem[0].nombre as string;

      const ya = await tx`SELECT delta FROM movimientos_puntos WHERE idem_clave = ${claveIdem}`;
      if (ya.length > 0) {
        const s = await tx`SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}`;
        return { ok: true, repetido: true, saldo: Number(s[0].saldo), sellos: Math.round(Number(ya[0].delta) / Math.max(1, puntosPorVisita)), nombre };
      }

      // Sellos por compra de hoy, NETOS de lo que se deshizo (hora de Córdoba).
      const hoySocio = await tx`
        SELECT COALESCE(SUM(delta), 0)::int AS n FROM movimientos_puntos
        WHERE membresia_id = ${membresiaId}
          AND (motivo = 'compra' OR (motivo = 'ajuste_manual' AND idem_clave LIKE 'deshacer:%'))
          AND creado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})`;
      const hoyLocal = await tx`
        SELECT COALESCE(SUM(mp.delta), 0)::int AS n
        FROM movimientos_puntos mp JOIN membresias m ON m.id = mp.membresia_id
        WHERE m.comercio_id = ${comercioId}
          AND (mp.motivo = 'compra' OR (mp.motivo = 'ajuste_manual' AND mp.idem_clave LIKE 'deshacer:%'))
          AND mp.creado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})`;
      const pv = Math.max(1, puntosPorVisita);
      const tope = verificarTopes({
        sellos,
        sellosSocioHoy: Math.floor(Number(hoySocio[0].n) / pv),
        sellosLocalHoy: Math.floor(Number(hoyLocal[0].n) / pv),
      });
      if (!tope.ok) {
        await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${mem[0].cliente_final_id as string}, 'compra_rechazada', 'tope')`;
        return { ok: false, error: tope.error };
      }
      await tx`
        INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, actor${colLocal(tx, conLocal, localId)})
        VALUES (${membresiaId}, ${sellos * pv}, 'compra', ${claveIdem}, ${actor}${valLocal(tx, conLocal, localId)})`;
      await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${mem[0].cliente_final_id as string}, 'compra_acreditada', ${`+${sellos}`})`;
      const s = await tx`SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}`;
      return { ok: true, repetido: false, saldo: Number(s[0].saldo), sellos, nombre };
    });
  } catch (e) {
    if (esColumnaFaltante(e)) return { ok: false, error: MSG_FALTA_018 };
    throw e;
  }
}

// ---------- Premios entregados desde la Caja ----------

export type ResultadoCanjeCaja =
  | { ok: true; repetido: boolean; saldo: number; beneficio: string; cliente: string; costoPuntos: number; membresiaId: string }
  | { ok: false; error: string };

/** Entrega un premio con el QR del socio: el cajero escaneó la tarjeta, vio quién es y confirmó.
 * Es el mismo canje que con el código de 6 letras, sin el paso del código.
 *
 * Qué lo hace a prueba de trampa:
 *  - Todo en UNA transacción bajo el candado del local y el de saldo del socio: dos cajeros a la vez
 *    no pueden gastar los mismos puntos ni pasarse de los topes.
 *  - El saldo se lee ADENTRO, después del candado, y el premio se descuenta de ese saldo: si no
 *    alcanza, no se entrega. Con el descuento hecho, el mismo QR ya no sirve para el mismo premio.
 *  - `clave` es el identificador de la operación (lo genera la pantalla): un doble toque o un
 *    reintento de red devuelve lo ya hecho, nunca un segundo descuento.
 *  - El premio y el socio tienen que ser de ESTE local, y el premio tiene que estar activo.
 *  - Anula los códigos de canje que el cliente tuviera pendientes: no se puede cobrar el mismo premio
 *    por los dos caminos.
 *  - Queda a nombre de quien lo entregó. El libro de puntos no se edita. */
export async function canjearPremioCaja(datos: {
  comercioId: string;
  membresiaId: string;
  beneficioId: string;
  clave: string;
  actor: string;
  /** En qué local se hizo (migración 029). */
  localId?: string;
}): Promise<ResultadoCanjeCaja> {
  const { comercioId, membresiaId, beneficioId, clave, actor, localId } = datos;
  const conLocal = await columnasDeLocalDisponibles();
  // El prefijo evita que un identificador de operación choque con un código de 6 letras.
  const canjeId = `qr-${clave}`;
  const claveIdem = `canje:${canjeId}`;
  try {
    return await sql.begin(async (tx): Promise<ResultadoCanjeCaja> => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${`caja:${comercioId}`}))`;
      const mem = await tx`
        SELECT m.id, m.cliente_final_id, cf.nombre
        FROM membresias m JOIN clientes_finales cf ON cf.id = m.cliente_final_id
        WHERE m.id = ${membresiaId} AND m.comercio_id = ${comercioId}`;
      if (mem.length === 0) return { ok: false, error: "Ese socio no es de este local." };
      await bloquearSaldo(tx, membresiaId);
      const nombre = mem[0].nombre as string;

      const ya = await tx`
        SELECT c.membresia_id, c.costo_puntos, b.nombre
        FROM canjes c JOIN beneficios b ON b.id = c.beneficio_id
        WHERE c.id = ${canjeId} AND c.comercio_id = ${comercioId}`;
      if (ya.length > 0) {
        if (ya[0].membresia_id !== membresiaId) return { ok: false, error: "Recargá la página y probá de nuevo." };
        const s = await tx`SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}`;
        return { ok: true, repetido: true, saldo: Number(s[0].saldo), beneficio: ya[0].nombre as string, cliente: nombre, costoPuntos: Number(ya[0].costo_puntos), membresiaId };
      }

      const premio = await tx`
        SELECT b.id, b.nombre, b.costo_puntos, ${esIntermedioSql(tx, "b")} AS intermedio
        FROM beneficios b WHERE b.id = ${beneficioId} AND b.comercio_id = ${comercioId} AND b.activo`;
      if (premio.length === 0) return { ok: false, error: "Ese premio no existe o está pausado." };
      const costo = Number(premio[0].costo_puntos);
      // Un premio intermedio se alcanza con `costo` pero NO lo descuenta: se cobra 0 y una sola vez por vuelta.
      const intermedio = Boolean(premio[0].intermedio);
      const cobro = intermedio ? 0 : costo;

      const s = await tx`SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}`;
      const saldo = Number(s[0].saldo);
      if (saldo < costo) {
        await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${mem[0].cliente_final_id as string}, 'canje_rechazado', 'saldo')`;
        return { ok: false, error: `Al socio no le alcanzan los puntos (tiene ${saldo}, el premio cuesta ${costo}).` };
      }

      if (intermedio) {
        const yaEnLaVuelta = await intermedioCobradoEnVuelta(tx, membresiaId, beneficioId);
        if (yaEnLaVuelta.length > 0) {
          await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${mem[0].cliente_final_id as string}, 'canje_rechazado', 'intermedio_repetido')`;
          return { ok: false, error: "Ese premio ya se le entregó en esta vuelta de tarjeta. Vuelve a estar disponible cuando canjee el premio final." };
        }
      }

      // Un premio deshecho no cuenta para el tope: se corrigió y se puede volver a entregar bien.
      const hoySocio = await tx`
        SELECT COUNT(*)::int AS n FROM canjes c
        WHERE c.membresia_id = ${membresiaId} AND c.validado
          AND c.validado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})
          AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer-premio:' || c.id)`;
      const hoyLocal = await tx`
        SELECT COUNT(*)::int AS n FROM canjes c
        WHERE c.comercio_id = ${comercioId} AND c.validado
          AND c.validado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})
          AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer-premio:' || c.id)`;
      const tope = verificarTopesCanje({ canjesSocioHoy: Number(hoySocio[0].n), canjesLocalHoy: Number(hoyLocal[0].n) });
      if (!tope.ok) {
        await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${mem[0].cliente_final_id as string}, 'canje_rechazado', 'tope')`;
        return { ok: false, error: tope.error };
      }

      // Los códigos que el cliente tuviera pendientes dejan de valer: este premio ya se entregó. Un intermedio
      // no gasta sellos, así que no anula los códigos de un premio final que el cliente haya pedido.
      if (!intermedio) await tx`UPDATE canjes SET expira_en = now() WHERE membresia_id = ${membresiaId} AND NOT validado AND expira_en > now()`;
      // costo_puntos del canje = lo que se descontó (0 en un intermedio): deshacerlo devuelve eso y nada más.
      await tx`
        INSERT INTO canjes (id, membresia_id, beneficio_id, comercio_id, costo_puntos, validado, validado_en, admin_email, expira_en${colLocal(tx, conLocal, localId)})
        VALUES (${canjeId}, ${membresiaId}, ${beneficioId}, ${comercioId}, ${cobro}, TRUE, now(), ${actor}, now()${valLocal(tx, conLocal, localId)})`;
      if (cobro > 0) {
        await tx`
          INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, actor${colLocal(tx, conLocal, localId)})
          VALUES (${membresiaId}, ${-cobro}, 'canje', ${claveIdem}, ${actor}${valLocal(tx, conLocal, localId)})`;
      }
      await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${mem[0].cliente_final_id as string}, 'canje_validado', ${intermedio ? "qr_intermedio" : "qr"})`;
      return { ok: true, repetido: false, saldo: saldo - cobro, beneficio: premio[0].nombre as string, cliente: nombre, costoPuntos: cobro, membresiaId };
    });
  } catch (e) {
    if (esColumnaFaltante(e)) return { ok: false, error: MSG_FALTA_018 };
    throw e;
  }
}

export type PremioEntregado = {
  id: string;
  beneficio: string;
  cliente: string;
  costoPuntos: number;
  entregadoEn: string;
  /** Quién lo entregó (mail del cajero). */
  actor: string;
  /** Cómo se canjeó: con el QR del socio o con el código de 6 letras. */
  via: "qr" | "codigo";
  /** La dueña lo deshizo (se entregó por error): los sellos volvieron a la tarjeta. */
  deshecho: boolean;
  /** En qué local se entregó (migración 029). null = sin dato (antes de la migración o de antes del club por marca). */
  localId?: string | null;
};

/** Premios entregados en ESTE local, del más nuevo al más viejo. Registro propio, aparte de las compras del día. */
export async function getPremiosEntregados(comercioId: string, limite = 40): Promise<PremioEntregado[]> {
  const rows = await sql`
    SELECT c.id, b.nombre AS beneficio, cf.nombre AS cliente, c.costo_puntos, c.validado_en, c.admin_email,
           EXISTS (SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer-premio:' || c.id) AS deshecho
    FROM canjes c
    JOIN beneficios b ON b.id = c.beneficio_id
    JOIN membresias m ON m.id = c.membresia_id
    JOIN clientes_finales cf ON cf.id = m.cliente_final_id
    WHERE c.comercio_id = ${comercioId} AND c.validado
    ORDER BY c.validado_en DESC, c.id DESC
    LIMIT ${limite}`;
  // En qué local se entregó cada uno (migración 029): consulta aparte para que esta ande también sin la migración.
  let locales = new Map<string, string | null>();
  if (rows.length > 0 && (await columnasDeLocalDisponibles())) {
    const ids = rows.map((r) => r.id as string);
    const l = await sql`SELECT id, local_id FROM canjes WHERE id IN ${sql(ids)}`;
    locales = new Map(l.map((x) => [x.id as string, (x.local_id as string | null) ?? null]));
  }
  return rows.map((r) => ({
    id: r.id as string,
    beneficio: r.beneficio as string,
    cliente: r.cliente as string,
    costoPuntos: Number(r.costo_puntos),
    entregadoEn: new Date(r.validado_en as string).toISOString(),
    actor: (r.admin_email as string) || "",
    via: (r.id as string).startsWith("qr-") ? "qr" : "codigo",
    deshecho: Boolean(r.deshecho),
    localId: locales.get(r.id as string) ?? null,
  }));
}

/** Lo que el cajero tiene que saber de cada socio antes de entregarle un premio. Una sola consulta
 * para varios socios; solo de ESTE local. */
export async function getResumenCanjesSocios(comercioId: string, membresiaIds: string[]): Promise<Map<string, ResumenCanjesSocio>> {
  const salida = new Map<string, ResumenCanjesSocio>();
  const ids = [...new Set(membresiaIds)].slice(0, 50);
  if (ids.length === 0) return salida;
  const rows = await sql`
    SELECT m.id, m.creado_en AS socio_desde,
           COUNT(c.id) FILTER (WHERE c.validado)::int AS total,
           COUNT(c.id) FILTER (WHERE c.validado AND c.validado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA}))::int AS hoy,
           MAX(c.validado_en) FILTER (WHERE c.validado) AS ultimo_en,
           (SELECT b2.nombre FROM canjes c2 JOIN beneficios b2 ON b2.id = c2.beneficio_id
             WHERE c2.membresia_id = m.id AND c2.validado
               AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u2 WHERE u2.idem_clave = 'deshacer-premio:' || c2.id)
             ORDER BY c2.validado_en DESC LIMIT 1) AS ultimo_premio
    FROM membresias m
    LEFT JOIN canjes c ON c.membresia_id = m.id
      AND NOT EXISTS (SELECT 1 FROM movimientos_puntos u WHERE u.idem_clave = 'deshacer-premio:' || c.id)
    WHERE m.comercio_id = ${comercioId} AND m.id IN ${sql(ids)}
    GROUP BY m.id, m.creado_en`;
  for (const r of rows) {
    salida.set(r.id as string, {
      total: Number(r.total),
      hoy: Number(r.hoy),
      ultimoEn: r.ultimo_en ? new Date(r.ultimo_en as string).toISOString() : null,
      ultimoPremio: (r.ultimo_premio as string) || null,
      socioDesde: new Date(r.socio_desde as string).toISOString(),
    });
  }
  return salida;
}

/** El libro de un socio, del más nuevo al más viejo, con lo que hace falta para explicar cada fila.
 * Solo de ESTE local. `conActor` es solo para el personal: el cliente no ve quién lo cargó. */
export async function getHistorialSocio(comercioId: string, membresiaId: string, opciones: { limite?: number; conActor?: boolean } = {}): Promise<MovimientoCrudo[]> {
  const limite = Math.max(1, Math.min(100, Math.floor(opciones.limite ?? 40)));
  const rows = await sql`
    SELECT mp.id, mp.motivo, mp.delta, mp.idem_clave, mp.creado_en,
           COALESCE(NULLIF(mp.actor, ''), cj.admin_email, '') AS actor,
           mi.tipo AS mision_tipo, mi.url AS mision_url, b.nombre AS premio
    FROM movimientos_puntos mp
    JOIN membresias m ON m.id = mp.membresia_id
    LEFT JOIN misiones mi ON mi.id = mp.mision_id
    LEFT JOIN canjes cj ON mp.motivo = 'canje' AND mp.idem_clave = 'canje:' || cj.id
    LEFT JOIN beneficios b ON b.id = cj.beneficio_id
    WHERE mp.membresia_id = ${membresiaId} AND m.comercio_id = ${comercioId}
    ORDER BY mp.creado_en DESC, mp.id DESC
    LIMIT ${limite}`;
  return rows.map((r) => ({
    id: Number(r.id),
    motivo: r.motivo as string,
    delta: Number(r.delta),
    idemClave: r.idem_clave as string,
    creadoEn: new Date(r.creado_en as string).toISOString(),
    actor: opciones.conActor ? ((r.actor as string) || "") : "",
    misionTipo: (r.mision_tipo as TipoMisionLoyalty | null) ?? null,
    misionUrl: (r.mision_url as string | null) ?? null,
    premio: (r.premio as string | null) ?? null,
  }));
}

export type FilaMovimientoCaja = {
  id: number;
  motivo: string;
  delta: number;
  creadoEn: string;
  actor: string;
  socio: string;
  deshecho: boolean;
  /** En qué local se hizo (migración 029). null = sin dato (antes de la migración o de antes del club por marca). */
  localId?: string | null;
};

/** Movimientos de caja de hoy (compras y sus ajustes) de ESTE local, y cuándo empezó el día. Los premios
 * entregados NO van acá: tienen su propio registro (getPremiosEntregados), para que no se mezclen con
 * los escaneos del día. */
export async function getMovimientosCaja(comercioId: string, limite = 60): Promise<{ filas: FilaMovimientoCaja[]; inicioDelDia: number; migracionPendiente: boolean }> {
  const inicio = await sql`SELECT (extract(epoch FROM (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})) * 1000)::float8 AS ms`;
  const inicioDelDia = Number(inicio[0].ms);
  try {
    const rows = await sql`
      SELECT mp.id, mp.motivo, mp.delta, mp.creado_en, cf.nombre,
             -- En un canje, quién lo entregó está en el propio canje (no se toca el flujo de validación).
             COALESCE(NULLIF(mp.actor, ''), cj.admin_email, '') AS actor,
             EXISTS (SELECT 1 FROM movimientos_puntos r WHERE r.idem_clave = 'deshacer:' || mp.id::text) AS deshecho
      FROM movimientos_puntos mp
      JOIN membresias m ON m.id = mp.membresia_id
      JOIN clientes_finales cf ON cf.id = m.cliente_final_id
      LEFT JOIN canjes cj ON mp.motivo = 'canje' AND mp.idem_clave = 'canje:' || cj.id
      WHERE m.comercio_id = ${comercioId}
        AND (mp.motivo = 'compra' OR (mp.motivo = 'ajuste_manual' AND mp.idem_clave LIKE 'deshacer:%'))
        AND mp.creado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA})
      ORDER BY mp.creado_en DESC, mp.id DESC
      LIMIT ${limite}`;
    // En qué local se hizo cada uno (migración 029): consulta aparte para que esta ande también sin la migración.
    let locales = new Map<number, string | null>();
    if (rows.length > 0 && (await columnasDeLocalDisponibles())) {
      const ids = rows.map((r) => Number(r.id));
      const l = await sql`SELECT id, local_id FROM movimientos_puntos WHERE id IN ${sql(ids)}`;
      locales = new Map(l.map((x) => [Number(x.id), (x.local_id as string | null) ?? null]));
    }
    return {
      inicioDelDia,
      migracionPendiente: false,
      filas: rows.map((r) => ({
        id: Number(r.id),
        motivo: r.motivo as string,
        delta: Number(r.delta),
        creadoEn: new Date(r.creado_en as string).toISOString(),
        actor: (r.actor as string) || "",
        socio: r.nombre as string,
        deshecho: Boolean(r.deshecho),
        localId: locales.get(Number(r.id)) ?? null,
      })),
    };
  } catch (e) {
    if (esColumnaFaltante(e)) return { filas: [], inicioDelDia, migracionPendiente: true };
    throw e;
  }
}

export type ResultadoDeshacer = { ok: true; repetido: boolean; saldo: number; membresiaId: string } | { ok: false; error: string };

/** Deshace una suma por compra de HOY con un ajuste compensatorio (nunca borra ni edita el original). */
export async function deshacerCompraCaja(datos: {
  comercioId: string;
  movimientoId: number;
  actor: string;
  /** Si viene, solo se puede deshacer lo que cargó esa persona (un empleado no deshace lo de otro). */
  soloDe?: string;
  /** En qué local se hizo (migración 029). */
  localId?: string;
}): Promise<ResultadoDeshacer> {
  const { comercioId, movimientoId, actor, soloDe, localId } = datos;
  const conLocal = await columnasDeLocalDisponibles();
  try {
    return await sql.begin(async (tx): Promise<ResultadoDeshacer> => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${`caja:${comercioId}`}))`;
      const rows = await tx`
        SELECT mp.id, mp.delta, mp.membresia_id, m.cliente_final_id, mp.actor,
               mp.creado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA}) AS es_de_hoy
        FROM movimientos_puntos mp JOIN membresias m ON m.id = mp.membresia_id
        WHERE mp.id = ${movimientoId} AND m.comercio_id = ${comercioId} AND mp.motivo = 'compra' AND mp.delta > 0`;
      if (rows.length === 0) return { ok: false, error: "No encontramos esa operación en este local." };
      const mov = rows[0];
      if (soloDe !== undefined && String(mov.actor ?? "") !== soloDe) {
        return { ok: false, error: "Solo podés deshacer lo que cargaste vos. Pedile a la dueña o al dueño que lo revise." };
      }
      if (!mov.es_de_hoy) return { ok: false, error: "Solo se pueden deshacer las operaciones de hoy." };
      const membresiaId = mov.membresia_id as string;
      await bloquearSaldo(tx, membresiaId);
      const s = await tx`SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}`;
      const saldo = Number(s[0].saldo);
      const claveIdem = `deshacer:${movimientoId}`;
      const ya = await tx`SELECT 1 FROM movimientos_puntos WHERE idem_clave = ${claveIdem}`;
      if (ya.length > 0) return { ok: true, repetido: true, saldo, membresiaId };
      const delta = Number(mov.delta);
      if (saldo < delta) return { ok: false, error: "El socio ya usó esos sellos en un canje: no se puede deshacer." };
      await tx`
        INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, actor${colLocal(tx, conLocal, localId)})
        VALUES (${membresiaId}, ${-delta}, 'ajuste_manual', ${claveIdem}, ${actor}${valLocal(tx, conLocal, localId)})`;
      await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${mov.cliente_final_id as string}, 'compra_deshecha', ${`-${delta}`})`;
      return { ok: true, repetido: false, saldo: saldo - delta, membresiaId };
    });
  } catch (e) {
    if (esColumnaFaltante(e)) return { ok: false, error: MSG_FALTA_018 };
    throw e;
  }
}

export type ResultadoDeshacerPremio =
  | { ok: true; repetido: boolean; saldo: number; membresiaId: string; beneficio: string; cliente: string }
  | { ok: false; error: string };

/** La dueña deshace un premio que se entregó por error. El libro de puntos solo recibe INSERT: se agrega un
 * movimiento compensatorio que devuelve los sellos, con clave propia (una sola vez por premio, aunque se
 * toque dos veces). Solo premios de HOY y de ESTE local; queda a nombre de quien lo deshizo. */
export async function deshacerPremioEntregado(datos: {
  comercioId: string;
  canjeId: string;
  actor: string;
  /** En qué local se hizo (migración 029). */
  localId?: string;
}): Promise<ResultadoDeshacerPremio> {
  const { comercioId, canjeId, actor, localId } = datos;
  const conLocal = await columnasDeLocalDisponibles();
  try {
    return await sql.begin(async (tx): Promise<ResultadoDeshacerPremio> => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${`caja:${comercioId}`}))`;
      const rows = await tx`
        SELECT c.id, c.membresia_id, c.costo_puntos, m.cliente_final_id, b.nombre AS beneficio, cf.nombre AS cliente,
               c.validado_en >= (date_trunc('day', now() AT TIME ZONE ${TZ_CAJA}) AT TIME ZONE ${TZ_CAJA}) AS es_de_hoy
        FROM canjes c
        JOIN membresias m ON m.id = c.membresia_id
        JOIN beneficios b ON b.id = c.beneficio_id
        JOIN clientes_finales cf ON cf.id = m.cliente_final_id
        WHERE c.id = ${canjeId} AND c.comercio_id = ${comercioId} AND m.comercio_id = ${comercioId} AND c.validado`;
      if (rows.length === 0) return { ok: false, error: "No encontramos ese premio en este local." };
      const c = rows[0];
      const membresiaId = c.membresia_id as string;
      await bloquearSaldo(tx, membresiaId);
      const claveIdem = `deshacer-premio:${canjeId}`;
      const s = await tx`SELECT COALESCE(SUM(delta), 0) AS saldo FROM movimientos_puntos WHERE membresia_id = ${membresiaId}`;
      const saldo = Number(s[0].saldo);
      const ya = await tx`SELECT 1 FROM movimientos_puntos WHERE idem_clave = ${claveIdem}`;
      if (ya.length > 0) {
        return { ok: true, repetido: true, saldo, membresiaId, beneficio: c.beneficio as string, cliente: c.cliente as string };
      }
      if (!c.es_de_hoy) return { ok: false, error: "Solo se pueden deshacer los premios entregados hoy." };
      const costo = Number(c.costo_puntos);
      if (!Number.isFinite(costo) || costo < 0) return { ok: false, error: "Ese premio no tiene un costo válido para devolver." };
      // Un premio intermedio se entregó sin descontar (costo 0): el movimiento de 0 deja la marca de "deshecho"
      // (el premio vuelve a estar disponible en la vuelta) sin tocar el saldo.
      await tx`
        INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, actor${colLocal(tx, conLocal, localId)})
        VALUES (${membresiaId}, ${costo}, 'ajuste_manual', ${claveIdem}, ${actor}${valLocal(tx, conLocal, localId)})`;
      await tx`INSERT INTO eventos_loyalty (comercio_id, cliente_final_id, tipo, detalle) VALUES (${comercioId}, ${c.cliente_final_id as string}, 'premio_deshecho', ${`+${costo}`})`;
      return { ok: true, repetido: false, saldo: saldo + costo, membresiaId, beneficio: c.beneficio as string, cliente: c.cliente as string };
    });
  } catch (e) {
    if (esColumnaFaltante(e)) return { ok: false, error: MSG_FALTA_018 };
    throw e;
  }
}

export type ConsultaCanje =
  | { ok: true; codigo: string; cliente: string; beneficio: string; costoPuntos: number; saldo: number; segundosRestantes: number }
  | { ok: false; error: string; motivo: "formato" | "no_existe" | "usado" | "vencido" | "saldo" | "pausado" };

/** Mira un código de canje SIN consumirlo: el cajero ve de quién es y qué premio es antes de entregarlo. */
export async function consultarCanje(comercioId: string, codigoCrudo: string): Promise<ConsultaCanje> {
  const codigo = String(codigoCrudo ?? "").slice(0, 40).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (codigo.length !== 6) return { ok: false, motivo: "formato", error: "El código tiene 6 letras y números." };
  const rows = await sql`
    SELECT c.validado, c.costo_puntos, GREATEST(0, extract(epoch FROM (c.expira_en - now())))::int AS segundos,
           c.expira_en > now() AS vigente, b.nombre AS beneficio, b.activo AS premio_activo, cf.nombre AS cliente,
           COALESCE((SELECT SUM(delta) FROM movimientos_puntos mp WHERE mp.membresia_id = c.membresia_id), 0) AS saldo
    FROM canjes c
    JOIN beneficios b ON b.id = c.beneficio_id
    JOIN membresias m ON m.id = c.membresia_id
    JOIN clientes_finales cf ON cf.id = m.cliente_final_id
    WHERE c.id = ${codigo} AND c.comercio_id = ${comercioId}`;
  if (rows.length === 0) return { ok: false, motivo: "no_existe", error: "Ese código no existe en este local." };
  const c = rows[0];
  if (c.validado) return { ok: false, motivo: "usado", error: "Ese código ya se usó." };
  if (!c.vigente) return { ok: false, motivo: "vencido", error: "Ese código venció. Pedile al cliente que genere uno nuevo." };
  if (!c.premio_activo) return { ok: false, motivo: "pausado", error: "Ese premio está pausado: el local lo sacó de la lista." };
  const costo = Number(c.costo_puntos);
  const saldo = Number(c.saldo);
  if (saldo < costo) return { ok: false, motivo: "saldo", error: `Al cliente no le alcanzan los puntos (tiene ${saldo}).` };
  return { ok: true, codigo, cliente: c.cliente as string, beneficio: c.beneficio as string, costoPuntos: costo, saldo, segundosRestantes: Number(c.segundos) };
}

/** Cuántos códigos inválidos se probaron en el local en la última hora (señal de alguien adivinando). */
export async function contarRechazosCanje(comercioId: string, horas = 1): Promise<number> {
  const rows = await sql`
    SELECT COUNT(*)::int AS n FROM eventos_loyalty
    WHERE comercio_id = ${comercioId} AND tipo = 'canje_rechazado'
      AND creado_en > now() - (${horas}::text || ' hours')::interval`;
  return Number(rows[0].n);
}

export const TOPES_CAJA = { socioPorDia: MAX_SELLOS_SOCIO_DIA, localPorDia: MAX_SELLOS_LOCAL_DIA };

// ---------- Seguimiento del club (portal del dueño) ----------
// Solo lectura. Toda consulta filtra por comercio_id: el aislamiento entre
// comercios lo hace el código, no la base (ver docs/LOYALTY-PARA-AGENTES.md §2.1).

const TZ_SEGUIMIENTO = "America/Argentina/Cordoba";

/** Una fila por socio con lo necesario para armar los segmentos: saldo (suma del
 * ledger), cantidad de visitas reales, última visita y si aceptó promociones. */
export async function getSeguimientoSocios(comercioId: string, limite = 2000): Promise<SocioSeguimiento[]> {
  const rows = await sql`
    SELECT m.id AS membresia_id, cf.nombre, cf.telefono, m.creado_en AS alta,
           COALESCE(SUM(mp.delta), 0) AS saldo,
           COUNT(*) FILTER (WHERE ${esVisita()}) AS visitas,
           MAX(mp.creado_en) FILTER (WHERE ${esVisita()} OR mp.motivo = 'bienvenida') AS ultima_visita,
           COALESCE((SELECT co.marketing FROM consentimientos co
             WHERE co.cliente_final_id = cf.id AND co.comercio_id = m.comercio_id
             ORDER BY co.creado_en DESC LIMIT 1), FALSE) AS marketing
    FROM membresias m
    JOIN clientes_finales cf ON cf.id = m.cliente_final_id
    LEFT JOIN movimientos_puntos mp ON mp.membresia_id = m.id
    WHERE m.comercio_id = ${comercioId}
    GROUP BY m.id, cf.id, cf.nombre, cf.telefono, m.creado_en
    LIMIT ${limite}
  `;
  return rows.map((r) => ({
    membresiaId: r.membresia_id as string,
    nombre: r.nombre as string,
    telefono: r.telefono as string,
    alta: new Date(r.alta as string).toISOString(),
    saldo: Number(r.saldo),
    visitas: Number(r.visitas),
    ultimaVisita: r.ultima_visita ? new Date(r.ultima_visita as string).toISOString() : null,
    aceptaPromos: Boolean(r.marketing),
  }));
}

/** Toques a las piezas de ESTE local que llevan al club, en los últimos `dias`. */
export async function getToquesClub(comercioId: string, dias = 30): Promise<number> {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM taps t JOIN links_nfc l ON l.id = t.link_id
    WHERE l.comercio_id = ${comercioId} AND l.destino = 'loyalty'
      AND t.creado_en > now() - (${dias}::text || ' days')::interval
  `;
  return Number(rows[0].n);
}

/** Visitas por día de la semana (lunes primero), hora de Córdoba. */
export async function getVisitasPorDiaSemana(comercioId: string, dias = 90): Promise<number[]> {
  const rows = await sql`
    SELECT EXTRACT(ISODOW FROM (mp.creado_en AT TIME ZONE ${TZ_SEGUIMIENTO}))::int AS dia, COUNT(*)::int AS n
    FROM movimientos_puntos mp JOIN membresias m ON m.id = mp.membresia_id
    WHERE m.comercio_id = ${comercioId} AND ${esVisita()}
      AND mp.creado_en > now() - (${dias}::text || ' days')::interval
    GROUP BY 1
  `;
  const out = [0, 0, 0, 0, 0, 0, 0];
  for (const r of rows) {
    const i = Number(r.dia) - 1;
    if (i >= 0 && i < 7) out[i] = Number(r.n);
  }
  return out;
}

/** Los premios que más se canjearon (canjes validados) en los últimos `dias`. */
export async function getPremiosMasCanjeados(comercioId: string, dias = 30, limite = 5): Promise<{ nombre: string; canjes: number }[]> {
  const rows = await sql`
    SELECT b.nombre, COUNT(*)::int AS n
    FROM canjes c JOIN beneficios b ON b.id = c.beneficio_id
    WHERE c.comercio_id = ${comercioId} AND c.validado
      AND c.validado_en > now() - (${dias}::text || ' days')::interval
    GROUP BY b.nombre
    ORDER BY n DESC, b.nombre
    LIMIT ${limite}
  `;
  return rows.map((r) => ({ nombre: r.nombre as string, canjes: Number(r.n) }));
}

// ---------- Actividad del club por local ----------

export type ActividadLocal = {
  /** null = sin local asignado (movimientos de antes de la migración 029 o de antes del club por marca). */
  localId: string | null;
  visitas: number;
  premios: number;
};

/** Visitas (compras acreditadas en la Caja) y premios entregados de los últimos `dias` días, por local, del club
 * de la cuenta `clubId`. No cuenta lo que se deshizo. `disponible: false` si todavía falta la migración 029. */
export async function getActividadPorLocal(clubId: string, dias = 30): Promise<{ disponible: boolean; filas: ActividadLocal[] }> {
  if (!(await columnasDeLocalDisponibles())) return { disponible: false, filas: [] };
  const rows = await sql`
    SELECT mp.local_id,
           COUNT(*) FILTER (WHERE mp.motivo = 'compra' AND mp.delta > 0)::int AS visitas,
           COUNT(*) FILTER (WHERE mp.motivo = 'canje')::int AS premios
    FROM movimientos_puntos mp
    JOIN membresias m ON m.id = mp.membresia_id
    WHERE m.comercio_id = ${clubId}
      AND mp.motivo IN ('compra', 'canje')
      AND mp.creado_en >= now() - (${String(Math.max(1, Math.floor(dias)))}::text || ' days')::interval
      AND NOT EXISTS (
        SELECT 1 FROM movimientos_puntos u
        WHERE u.idem_clave = CASE WHEN mp.motivo = 'compra' THEN 'deshacer:' || mp.id::text
                                  ELSE 'deshacer-premio:' || substr(mp.idem_clave, 7) END
      )
    GROUP BY mp.local_id`;
  return {
    disponible: true,
    filas: rows.map((r) => ({ localId: (r.local_id as string | null) ?? null, visitas: Number(r.visitas), premios: Number(r.premios) })),
  };
}
