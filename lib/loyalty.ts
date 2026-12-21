import "server-only";
import { headers } from "next/headers";
import { origenCanonico } from "./google-oauth";
import { claveLoyalty, crearCodigoSocio, crearTokenTarjeta } from "./loyalty-firma";
import {
  clubDeLocal,
  getBeneficios,
  getComercioLoyalty,
  getMisiones,
  getObjetosGoogleDeCuenta,
  liberarTelefono,
  getProgramaLoyalty,
  marcarEstadoGoogle,
  registrarEventoLoyalty,
  setGoogleClassId,
  type ComercioLoyalty,
  type Membresia,
} from "./db/loyalty";
import {
  actualizarPuntos,
  actualizarTarjeta,
  cambiarClaseObjeto,
  crearClase,
  crearOActualizarObjeto,
  desactivarObjeto,
  enviarAvisoConNotificacion,
  idClasePremio,
  tarjetaGoogleRicaActiva,
  urlLogoTarjeta,
} from "./wallet/google";
import { avisoPremioListo, camposTarjetaGoogle, fraseDelPase, ubicacionValida } from "./wallet/vista-tarjeta";
import { calcularSellos } from "./loyalty-sellos";
import { lineasDeMisionesParaPase } from "./loyalty-misiones";
import { HORAS_ENTRE_AVISOS_SELLO, textoAvisoSello } from "./loyalty-automaticos";
import { getAjustesClub } from "./db/club-ajustes";
import { huboAvisoSelloReciente } from "./db/avisos";
import { avisarSaldoAApple } from "./wallet/apple-aviso";
import type { ProgramaLoyalty } from "./types";

// Orquestación de Loyalty: une la base (fuente de verdad) con Google Wallet
// (una proyección). Regla de §11 del doc: si Google falla, NUNCA se pierde
// un punto — el movimiento ya quedó en la base; la tarjeta se marca con
// error y se reintenta la próxima vez que el cliente abre su página.

/** Versión del texto legal que acepta el cliente al registrarse. Si cambia
 * el texto de la sección Loyalty de /privacidad, subir esto. */
export const VERSION_CONSENTIMIENTO = "2026-10";

/** Loyalty prendido de verdad: el flag global y la clave para firmar las
 * credenciales del cliente final (sin clave, fallar cerrado). */
export function loyaltyHabilitado(): boolean {
  return process.env.LOYALTY_ENABLED === "true" && claveLoyalty() !== null;
}

export function walletGoogleConfigurado(): boolean {
  return Boolean(
    process.env.GOOGLE_WALLET_ISSUER_ID &&
      process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL &&
      process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY,
  );
}

export function walletAppleConfigurado(): boolean {
  return Boolean(
    process.env.APPLE_TEAM_ID &&
      process.env.APPLE_PASS_TYPE_ID &&
      process.env.APPLE_PASS_CERT &&
      process.env.APPLE_PASS_KEY &&
      process.env.APPLE_WWDR_CERT,
  );
}

/** Estados de cuenta en los que Loyalty no atiende: ni landing, ni sumar
 * puntos, ni canjes, ni logo público. */
const ESTADOS_SIN_LOYALTY = new Set(["baja", "pausado"]);

/** Comercio con Loyalty activo y su programa, o null (la landing da 404).
 * El club es de la CUENTA: si `comercioId` es un local (sucursal), se resuelve al club de su cuenta, y el
 * `comercio` devuelto es el de la cuenta (`comercio.id` es el id del club: usalo para todo lo que siga).
 * Siguen valiendo las cuatro condiciones de siempre. Mira el estado del local Y el de su cuenta raíz: dar de
 * baja o pausar la cuenta corta también a sus sucursales, y una sucursal en baja o pausada no atiende. */
export async function comercioConLoyalty(
  comercioId: string,
): Promise<{ comercio: ComercioLoyalty; programa: ProgramaLoyalty } | null> {
  if (!loyaltyHabilitado()) return null;
  const clubId = await clubDeLocal(comercioId);
  const comercio = await getComercioLoyalty(clubId);
  if (!comercio || !comercio.tieneLoyalty) return null;
  if (ESTADOS_SIN_LOYALTY.has(comercio.estado) || ESTADOS_SIN_LOYALTY.has(comercio.estadoRaiz)) return null;
  if (clubId !== comercioId) {
    const local = await getComercioLoyalty(comercioId);
    if (!local || ESTADOS_SIN_LOYALTY.has(local.estado)) return null;
  }
  const programa = await getProgramaLoyalty(clubId);
  if (!programa || !programa.activo) return null;
  return { comercio, programa };
}

/** Origen para los links absolutos que viajan dentro de la tarjeta: el
 * dominio canónico si está configurado; en previews, la URL fija de la rama
 * que pone Vercel; solo en local, el host del request. Un link que queda
 * guardado en un pase de Wallet no debería depender de un header. */
export async function origenLoyalty(): Promise<string> {
  if (process.env.NEXT_PUBLIC_BASE_URL) return origenCanonico("");
  const rama = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  if (rama) return `https://${rama.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return origenCanonico(`${proto}://${host}`);
}

export function linkTarjeta(origen: string, comercioId: string, membresiaId: string): string {
  return `${origen}/l/${encodeURIComponent(comercioId)}/entrar?tarjeta=${encodeURIComponent(crearTokenTarjeta(membresiaId))}`;
}

/** Crea (o actualiza) la LoyaltyClass del comercio en Google y guarda su id.
 * Se llama al guardar el programa en el panel o la tarjeta en el portal, al
 * cambiar el logo y, por las dudas, antes de emitir la primera tarjeta. El logo
 * va con una versión nueva en cada llamada para que Google lo vuelva a bajar
 * (el dibujo depende del logo y también del color). */
export async function sincronizarClaseGoogle(comercio: ComercioLoyalty, colorMarca?: string): Promise<string> {
  const datos = { id: comercio.id, nombre: comercio.nombre, logoUrl: urlLogoTarjeta(comercio.id, Date.now()), colorHex: colorMarca };
  const classId = await crearClase(datos);
  await setGoogleClassId(comercio.id, classId);
  // La gemela verde (premio listo) con el mismo nombre y logo. Si falla no frena nada: se vuelve a
  // intentar la primera vez que un socio complete la tarjeta (ver colorDePremioEnGoogle).
  await crearClase({ ...datos, premioListo: true }).catch((e) =>
    console.error("Loyalty: Google no aceptó la clase verde de premio listo:", e instanceof Error ? e.message : e),
  );
  return classId;
}

/** La tarjeta de Google se pone verde cuando el socio completa la tarjeta y vuelve al color del local
 * cuando le entregan el premio, como el pase de Apple y la tarjeta web (misma regla: `completa` de
 * calcularSellos con el premio más barato). Google no deja cambiar el color de una tarjeta sola, así que
 * se la pasa de la clase del local a su gemela verde y viceversa. Best-effort y nunca tira: es solo el
 * color, el saldo ya quedó en la base y en la tarjeta. */
async function colorDePremioEnGoogle(objectId: string, comercioId: string, saldo: number): Promise<void> {
  try {
    const ctx = await comercioConLoyalty(comercioId);
    const classId = ctx?.programa.googleClassId;
    if (!ctx || !classId) return;
    const premio = (await getBeneficios(comercioId, true))[0] ?? null;
    const { completa } = calcularSellos({ saldo, puntosPorVisita: ctx.programa.puntosPorVisita, costoMasBarato: premio?.costoPuntos ?? null });
    const destino = completa ? idClasePremio(classId) : classId;
    try {
      await cambiarClaseObjeto(objectId, destino);
    } catch (e) {
      // Un local que ya tenía clase antes de que existiera la verde: se crea acá, una vez, y se reintenta.
      if (!completa) throw e;
      await crearClase({
        id: ctx.comercio.id,
        nombre: ctx.comercio.nombre,
        logoUrl: urlLogoTarjeta(ctx.comercio.id, Date.now()),
        colorHex: ctx.programa.colorMarca,
        premioListo: true,
      });
      await cambiarClaseObjeto(objectId, destino);
    }
  } catch (e) {
    console.error("Loyalty: no se pudo cambiar el color de premio listo en Google:", e instanceof Error ? e.message : e);
  }
}

/** El logo del local cambió (se subió o se quitó): la clase de Google se vuelve a mandar para que las
 * tarjetas guardadas lo tomen. Solo si el local ya tiene clase en Google (si no, se crea con el logo nuevo
 * al emitir la primera tarjeta). Best-effort y nunca tira: el logo ya quedó guardado en la base. */
export async function avisarLogoAGoogle(comercioId: string): Promise<void> {
  if (!walletGoogleConfigurado()) return;
  try {
    const [comercio, programa] = await Promise.all([getComercioLoyalty(comercioId), getProgramaLoyalty(comercioId)]);
    if (!comercio || !programa?.googleClassId) return;
    await sincronizarClaseGoogle(comercio, programa.colorMarca);
  } catch (e) {
    console.error("Loyalty: el logo se guardó, pero Google no actualizó la clase:", e instanceof Error ? e.message : e);
  }
}

/** Emite (o re-emite) la tarjeta de Google de una membresía con su saldo
 * actual. Nunca tira: si Google falla, deja la membresía en 'error' y
 * devuelve null — el cliente igual tiene su tarjeta web con los puntos. */
export async function emitirTarjetaGoogle(datos: {
  comercio: ComercioLoyalty;
  programa: ProgramaLoyalty;
  membresia: Membresia;
  nombreCliente: string;
  saldo: number;
  origen: string;
}): Promise<{ classId: string; objectId: string } | null> {
  if (!walletGoogleConfigurado()) return null;
  try {
    const classId = datos.programa.googleClassId || (await sincronizarClaseGoogle(datos.comercio, datos.programa.colorMarca));
    const objectId = await crearOActualizarObjeto({
      classId,
      membresiaId: datos.membresia.id,
      nombreCliente: datos.nombreCliente,
      saldo: datos.saldo,
      linkTarjeta: linkTarjeta(datos.origen, datos.comercio.id, datos.membresia.id),
      codigoSocio: crearCodigoSocio(datos.membresia.id),
    });
    await marcarEstadoGoogle(datos.membresia.id, "emitido", objectId);
    // Una tarjeta re-emitida puede nacer ya completa (si Google falló y el socio siguió sumando).
    await colorDePremioEnGoogle(objectId, datos.comercio.id, datos.saldo);
    // Los campos nuevos van DESPUÉS de crear la tarjeta de siempre: si Google los rechaza, la tarjeta
    // se guarda igual (solo se ve sin sellos ni ubicación) y no se marca error.
    if (tarjetaGoogleRicaActiva()) {
      await camposRicosGoogle(datos.comercio, datos.programa, datos.saldo)
        .then(({ campos }) => actualizarTarjeta(objectId, campos))
        .catch((e) => console.error("Loyalty: Google no aceptó los sellos en la tarjeta nueva:", e instanceof Error ? e.message : e));
    }
    return { classId, objectId };
  } catch (e) {
    console.error("Loyalty: no se pudo emitir la tarjeta de Google:", e instanceof Error ? e.message : e);
    await marcarEstadoGoogle(datos.membresia.id, "error").catch(() => {});
    return null;
  }
}

/** Refleja el saldo nuevo en la tarjeta que el cliente ya tiene en su
 * Wallet. Si falla, la marca para re-emitir (la base ya tiene los puntos). */
export async function reflejarSaldoEnWallet(membresia: Membresia, saldo: number, opciones: { saldoAntes?: number } = {}): Promise<void> {
  // Apple primero y sin esperar a Google: cada wallet falla por su lado y
  // ninguna frena a la otra (los dos avisos son best-effort, nunca tiran).
  const apple = avisarSaldoAApple(membresia.id);
  try {
    await reflejarEnGoogle(membresia, saldo, opciones.saldoAntes);
  } finally {
    await apple;
  }
}

/** Lo que Google muestra de la tarjeta además del saldo: sellos, premio, ubicación del local. */
async function camposRicosGoogle(comercio: ComercioLoyalty, programa: ProgramaLoyalty, saldo: number) {
  const beneficios = await getBeneficios(comercio.id, true);
  const premio = beneficios[0] ?? null;
  const estado = calcularSellos({ saldo, puntosPorVisita: programa.puntosPorVisita, costoMasBarato: premio?.costoPuntos ?? null });
  const misiones = lineasDeMisionesParaPase(await getMisiones(comercio.id, true).catch(() => []), programa.puntosPorVisita, estado.modo === "sellos");
  const vista = {
    estado,
    saldo,
    premio: premio?.nombre ?? null,
    frase: fraseDelPase(estado, saldo, premio?.costoPuntos ?? null),
    ubicacion: ubicacionValida(comercio.lat, comercio.lng),
    misiones,
  };
  return { vista, campos: camposTarjetaGoogle(vista), costoPremio: premio?.costoPuntos ?? null };
}

/** La actualización completa (solo con la variable prendida). Devuelve false si Google la rechazó, para que
 * el que llama vuelva a la actualización de siempre: lo nuevo nunca puede romper lo que ya anda. */
async function intentarTarjetaRica(membresia: Membresia, saldo: number, saldoAntes: number | undefined): Promise<boolean> {
  try {
    const ctx = await comercioConLoyalty(membresia.comercioId);
    if (!ctx) return false;
    const { vista, campos, costoPremio } = await camposRicosGoogle(ctx.comercio, ctx.programa, saldo);
    await actualizarTarjeta(membresia.googleObjectId, campos);
    // Aviso con notificación UNA vez, justo cuando la tarjeta se completa (no en cada actualización).
    if (saldoAntes !== undefined && vista.estado.completa && costoPremio !== null && saldoAntes < costoPremio) {
      await enviarAvisoConNotificacion(membresia.googleObjectId, avisoPremioListo(ctx.comercio.nombre, vista.premio)).catch((e) =>
        console.error("Loyalty: no se pudo avisar el premio listo en Google:", e instanceof Error ? e.message : e),
      );
    }
    return true;
  } catch (e) {
    console.error("Loyalty: Google rechazó la tarjeta con sellos; sigo con la actualización de siempre:", e instanceof Error ? e.message : e);
    return false;
  }
}

async function reflejarEnGoogle(membresia: Membresia, saldo: number, saldoAntes?: number): Promise<void> {
  if (!walletGoogleConfigurado() || membresia.estadoGoogle !== "emitido" || !membresia.googleObjectId) return;
  const rica = tarjetaGoogleRicaActiva() && (await intentarTarjetaRica(membresia, saldo, saldoAntes));
  if (!rica) {
    try {
      await actualizarPuntos(membresia.googleObjectId, saldo);
    } catch (e) {
      console.error("Loyalty: no se pudo actualizar el saldo en Google:", e instanceof Error ? e.message : e);
      await marcarEstadoGoogle(membresia.id, "error").catch(() => {});
      return;
    }
  }
  await colorDePremioEnGoogle(membresia.googleObjectId, membresia.comercioId, saldo);
  // Solo cuando SUMÓ (sello de la Caja o misión: los únicos que pasan saldoAntes), nunca en un canje.
  if (saldoAntes !== undefined && saldo > saldoAntes) await avisoSelloEnGoogle(membresia, saldo, saldoAntes, rica);
}

/** El aviso con notificación después de un sello, si el local lo prendió (lib/loyalty-automaticos.ts). En
 * Apple no hace falta: el pase ya muestra "Tu tarjeta ahora tiene…" en la pantalla bloqueada al actualizarse.
 * Best-effort y nunca tira: el sello ya está en la base y en la tarjeta. */
async function avisoSelloEnGoogle(membresia: Membresia, saldo: number, saldoAntes: number, rica: boolean): Promise<void> {
  try {
    const ajustes = await getAjustesClub(membresia.comercioId);
    if (!ajustes.avisoSello) return;
    const ctx = await comercioConLoyalty(membresia.comercioId);
    if (!ctx) return;
    const premio = (await getBeneficios(membresia.comercioId, true))[0] ?? null;
    const costo = premio?.costoPuntos ?? null;
    const estado = calcularSellos({ saldo, puntosPorVisita: ctx.programa.puntosPorVisita, costoMasBarato: costo });
    // Con la tarjeta con sellos prendida, el "premio listo" ya salió en intentarTarjetaRica: no se repite.
    const recienCompleta = costo !== null && saldo >= costo && saldoAntes < costo;
    if (rica && recienCompleta) return;
    // Uno cada tantas horas como mucho: Google deja 3 por tarjeta por día y también los usan otros avisos.
    // Completar la tarjeta sí avisa aunque ya haya salido otro hoy: es el aviso que más importa.
    if (!recienCompleta && (await huboAvisoSelloReciente(membresia.comercioId, membresia.clienteFinalId, HORAS_ENTRE_AVISOS_SELLO))) return;
    await enviarAvisoConNotificacion(
      membresia.googleObjectId,
      textoAvisoSello({ nombreComercio: ctx.comercio.nombre, estado, saldo, premio: premio?.nombre ?? null, costoPremio: costo }),
    );
    await registrarEventoLoyalty({ comercioId: membresia.comercioId, clienteFinalId: membresia.clienteFinalId, tipo: "aviso_sello" });
  } catch (e) {
    console.error("Loyalty: no se pudo mandar el aviso del sello en Google:", e instanceof Error ? e.message : e);
  }
}

/** Antes de borrar un cliente: desactiva en Google las tarjetas de sus socios
 * (las de la cuenta y sus sucursales) para que no queden pases "vivos" de un
 * comercio que ya no existe. Best-effort y nunca tira — si Loyalty todavía
 * no tiene sus tablas en esta base, o Google falla, el borrado sigue. */
export async function desactivarTarjetasDeCuenta(comercioId: string): Promise<void> {
  if (!walletGoogleConfigurado()) return;
  let ids: string[];
  try {
    ids = await getObjetosGoogleDeCuenta(comercioId);
  } catch {
    return;
  }
  await desactivarEnTandas(ids, comercioId);
}

async function desactivarEnTandas(ids: string[], contexto: string): Promise<void> {
  for (let i = 0; i < ids.length; i += 10) {
    const tanda = await Promise.allSettled(ids.slice(i, i + 10).map((id) => desactivarObjeto(id)));
    const fallidas = tanda.filter((r) => r.status === "rejected").length;
    if (fallidas > 0) console.error(`Loyalty: ${fallidas} tarjetas (${contexto}) no se pudieron desactivar en Google.`);
  }
}

/** Libera un teléfono tomado por otra persona (ver liberarTelefono) y
 * desactiva sus tarjetas en Google. Devuelve si había algo para liberar. */
export async function liberarTelefonoYTarjetas(telefono: string, clienteFinalId: string): Promise<boolean> {
  const r = await liberarTelefono(telefono, clienteFinalId);
  if (r.liberado && walletGoogleConfigurado()) await desactivarEnTandas(r.objetosGoogle, "liberar teléfono");
  return r.liberado;
}
