"use server";

import { headers } from "next/headers";
import { enviarAvisoDelClub } from "@/lib/loyalty-avisos-envio";
import { revalidatePath } from "next/cache";
import {
  getClientePorCodigo,
  getCliente,
  getResenas,
  actualizarResena,
  actualizarAutomatizacionResenas,
  responderResenaEnGoogle,
  getTapsPorHora,
  desconectarGoogleComercio,
  getLink,
  actualizarLink,
  getCompetidores,
  crearCompetidorConTope,
  sincronizarCompetidor,
  eliminarCompetidor,
  guardarLogoComercio,
  eliminarLogoComercio,
  registrarAuditoria,
  sumarMiembroEquipo,
  cambiarRolMiembroEquipo,
  quitarMiembroEquipo,
  type TapsPorHora,
} from "@/lib/db";
import { searchGooglePlace, SESGO_CORDOBA } from "@/lib/places";
import { MAX_COMPETIDORES_PORTAL } from "@/lib/competencia-portal";
import type { BeneficioLoyalty, Cliente } from "@/lib/types";
import { urlSegura } from "@/lib/url";
import { getContenidoPagina, getTienePagina, guardarCarta, guardarFotoPlato, guardarPaginaYLinks, quitarFotoPlato, setPaginaPublicada, type LinkEntrada, type SeccionEntrada } from "@/lib/db/pagina";
import { FOTO_ENTRADA_MAXIMA, procesarFotoPlato } from "@/lib/foto-plato";
import { permitir, limpiarVencidos, ipDelRequest } from "@/lib/ratelimit";
import { avisarLogoAGoogle, comercioConLoyalty, reflejarSaldoEnWallet, sincronizarClaseGoogle, walletGoogleConfigurado } from "@/lib/loyalty";
import { avisarDisenoAApple } from "@/lib/wallet/apple-aviso";
import {
  MAX_CONFIRMACIONES_LOCAL_DIA,
  MAX_MISIONES,
  MAX_PUNTOS_MISION,
  etiquetaMision,
  pedidoDelCajero,
  pideLinkDePerfil,
  valorDeMision,
  puntosMisionValidos,
  tipoMisionValido,
  validarUrlRed,
} from "@/lib/loyalty-misiones";
import { calcularSellos, colorMarcaValido, normalizarIconoSello } from "@/lib/loyalty-sellos";
import { evaluarCanje, type AvisoCanje } from "@/lib/loyalty-canje";
import { describirMovimiento, type MovimientoVista } from "@/lib/loyalty-historial";
import { componerMiniaturaLogo } from "@/lib/imagenLogo";
import { MENSAJE_SOLO_LECTURA, portalSoloLectura } from "@/lib/portal-demo";
import {
  acreditarMisionCaja,
  acreditarSellosCaja,
  actualizarBeneficio,
  actualizarMision,
  buscarSociosCaja,
  canjearPremioCaja,
  deshacerPremioEntregado,
  getHistorialSocio,
  getResumenCanjesSocios,
  getSocioCajaPorMembresia,
  consultarCanje,
  contarBeneficios,
  contarRechazosCanje,
  deshacerCompraCaja,
  crearBeneficio,
  guardarPremioIntermedio,
  crearMision,
  getMisiones,
  getMisionesPendientesPorSocio,
  getIntermediosCobrados,
  setMisionActiva,
  getBeneficio,
  getBeneficios,
  getComercioLoyalty,
  getProgramaLoyalty,
  guardarProgramaLoyalty,
  getMembresiaPorId,
  registrarEventoLoyalty,
  setBeneficioActivo,
  validarCanje,
} from "@/lib/db/loyalty";
import { emailSesionPortal, portalRequiereLoginGoogle, rolSesionPortal } from "@/lib/portal-auth";
import { rolAlcanza, rolPortalValido, type RolPortal } from "@/lib/portal-roles";
import { emailMiembroValido, nombreMiembroLimpio } from "@/lib/portal-equipo";
import { leerCodigoSocio } from "@/lib/loyalty-firma";
import { guardarAvisosAutomaticos, guardarCampania } from "@/lib/db/club-ajustes";
import { codigoCampaniaValido, sellosCampaniaValidos } from "@/lib/loyalty-automaticos";
import {
  MAX_RESULTADOS_BUSQUEDA,
  RECHAZOS_ALERTA_HORA,
  actorDeOperacion,
  enmascararTelefono,
  normalizarConsulta,
  operacionValida,
  sellosOperacionValidos,
} from "@/lib/loyalty-caja";
import {
  LOGO_TAMANO_MAXIMO,
  sellosBienvenidaValida,
  sellosMetaValida,
  tipoImagenReal,
  MAX_BENEFICIOS,
  costoBeneficioValido,
  nombreBeneficioValido,
  premioIntermedioValido,
} from "@/lib/loyalty-panel";

// Server actions públicas del portal: no hay sesión de admin, el código de
// acceso privado ES la credencial — pero esa credencial vive en la CUENTA
// (fila raíz), y multi-sucursal permite operar sobre cualquiera de sus
// locales. Toda acción resuelve primero la cuenta por el código y después
// confirma que `comercioId` es la cuenta misma o una sucursal que cuelga de
// ella — nunca confiar en un comercioId suelto que manda el formulario.
//
// Además repite los chequeos que hace la página del portal antes de
// mostrar nada — una server action se puede invocar directo, sin pasar por
// la página, así que si no los repite acá no existen:
// - rate limit por IP antes de tocar la base (frena enumerar códigos);
// - cuenta dada de baja = portal inexistente;
// - cuenta demo con código publicado = solo lectura (lib/portal-demo.ts);
// - gate de Google: si el comercio cargó emails en portal_usuarios, el
//   código ya no alcanza solo (ej. un ex empleado que se quedó con el link
//   no puede cambiar el destino de los carteles ni desconectar Google).

async function comercioAutorizado(
  codigo: string,
  comercioId: string,
  modo: "escritura" | "lectura" = "escritura",
  opciones: {
    /** Rol mínimo. Por defecto "dueno": una acción sin clasificar queda cerrada para empleados. */
    rol?: RolPortal;
    /** La acción mueve valor del club: no alcanza el código solo, hace falta una cuenta de Google. */
    identificado?: boolean;
  } = {},
): Promise<Cliente> {
  limpiarVencidos();
  const ip = ipDelRequest(await headers());
  // Con sesión de Google, el límite es por cuenta y más amplio: una Caja ocupada hace
  // decenas de acciones en pocos minutos, y varios del local comparten la misma IP.
  const emailSesion = await emailSesionPortal();
  const dentroDelLimite = emailSesion
    ? await permitir(`portal-accion-sesion:${emailSesion}`, 400, 10 * 60_000)
    : await permitir(`portal-accion:${ip}`, 60, 10 * 60_000);
  if (!dentroDelLimite) {
    throw new Error("Demasiados intentos. Probá de nuevo en un rato.");
  }
  const cuenta = await getClientePorCodigo(codigo);
  if (!cuenta || cuenta.estado === "baja") throw new Error("Portal inválido.");
  // Cuentas demo/seed con código publicado: se miran, no se tocan.
  if (modo === "escritura" && portalSoloLectura(codigo)) throw new Error(MENSAJE_SOLO_LECTURA);
  const exigeLogin = await portalRequiereLoginGoogle(cuenta.id);
  if (opciones.identificado && !exigeLogin) {
    throw new Error("Para operar la Caja el local necesita al menos una cuenta de Google cargada. Pedísela al equipo de MetricsField.");
  }
  if (exigeLogin) {
    const rol = await rolSesionPortal(cuenta.id);
    if (!rol) throw new Error("Iniciá sesión con Google para hacer cambios en este portal.");
    if (!rolAlcanza(rol, opciones.rol ?? "dueno")) {
      throw new Error("Esta acción es solo para la dueña o el dueño del local.");
    }
  }
  if (comercioId === cuenta.id) return cuenta;
  const sucursal = await getCliente(comercioId);
  if (!sucursal || sucursal.comercioPadreId !== cuenta.id || sucursal.estado === "baja") {
    throw new Error("Ese local no pertenece a este portal.");
  }
  return sucursal;
}

async function reseñaDelComercio(codigo: string, comercioId: string, resenaId: number) {
  const comercio = await comercioAutorizado(codigo, comercioId);
  const resenas = await getResenas(comercio.id);
  const resena = resenas.find((r) => r.id === resenaId);
  if (!resena) throw new Error("Esa reseña no pertenece a este local.");
  return { comercio, resena };
}

export async function accionAprobarResenaPortal(fd: FormData): Promise<{ publicada: boolean }> {
  const codigo = String(fd.get("codigo") ?? "");
  const comercioId = String(fd.get("comercioId") ?? "");
  const id = Number(fd.get("id"));
  const respuesta = String(fd.get("respuesta") ?? "").trim().slice(0, 2000);
  const { resena } = await reseñaDelComercio(codigo, comercioId, id);
  if (!respuesta) throw new Error("La respuesta no puede quedar vacía.");

  // Si la reseña vino sincronizada de Google y ya tenemos acceso a la
  // Reviews API, "aprobar" la publica de una en la ficha real — antes
  // quedaba SIEMPRE en modo copiar y pegar, incluso el día que Google
  // apruebe el acceso. Sin esas dos condiciones (o si Google la rechaza),
  // cae al comportamiento de siempre; el llamador (portal) le muestra al
  // dueño cuál de los dos pasó.
  const publicada = resena.origenGoogleId
    ? await responderResenaEnGoogle(comercioId, resena.origenGoogleId, respuesta)
    : false;

  await actualizarResena(id, {
    respuestaSugerida: respuesta,
    respuestaPublicada: publicada,
    estado: "respondida",
  });
  revalidatePath(`/portal/${codigo}`);
  return { publicada };
}

export async function accionDescartarResenaPortal(fd: FormData): Promise<void> {
  const codigo = String(fd.get("codigo") ?? "");
  const comercioId = String(fd.get("comercioId") ?? "");
  const id = Number(fd.get("id"));
  await reseñaDelComercio(codigo, comercioId, id);

  await actualizarResena(id, { estado: "escalada" });
  revalidatePath(`/portal/${codigo}`);
}

export async function accionActualizarAutomatizacionResenasPortal(fd: FormData): Promise<void> {
  const codigo = String(fd.get("codigo") ?? "");
  const comercioId = String(fd.get("comercioId") ?? "");
  const comercio = await comercioAutorizado(codigo, comercioId);

  const autoResponderPositivas = fd.get("autoResponderPositivas") === "on";
  const umbral = Number(fd.get("autoResponderUmbral"));
  const autoResponderUmbral = umbral === 5 ? 5 : 4;

  await actualizarAutomatizacionResenas(comercio.id, { autoResponderPositivas, autoResponderUmbral });
  revalidatePath(`/portal/${codigo}`);
}

/** El propio comercio revoca la conexión de Google desde su portal — sin
 * esto, la única forma de desconectar era que el equipo lo hiciera desde
 * /admin, lo cual no coincidía con lo que dice /privacidad ("o desde el
 * botón de desconexión de su propio portal"). */
export async function accionDesconectarGoogleComercioPortal(fd: FormData): Promise<void> {
  const codigo = String(fd.get("codigo") ?? "");
  const comercioId = String(fd.get("comercioId") ?? "");
  const comercio = await comercioAutorizado(codigo, comercioId);
  await desconectarGoogleComercio(comercio.id);
  revalidatePath(`/portal/${codigo}`);
}

/** Autogestión de un dispositivo desde el portal: el dueño cambia su nombre
 * (para poder identificarlo por mozo, caja, mesa, lo que sea) y/o a dónde
 * manda, sin depender del equipo interno. El QR/NFC impreso nunca cambia —
 * ver arquitectura en app/t/[slug]/page.tsx: "urlDestino" manda siempre si
 * está cargada. `etiqueta` es independiente de `nombreEmpleado`: esta acción
 * solo toca la primera (el rótulo visible del dispositivo) — el campo de
 * empleado sigue siendo cosa del equipo interno, porque además dispara la
 * búsqueda de menciones en el texto de las reseñas (ver lib/empleados.ts) y
 * cambiarlo sin avisar rompería esa correlación en silencio.
 *
 * No usa throw+redirect para los errores porque esta acción se llama directo
 * desde un componente cliente (no un <form action=>) y un throw sin capturar
 * tumbaría el panel entero — se devuelve un resultado explícito en cambio. */
export async function accionActualizarUrlLinkPortal(
  fd: FormData,
): Promise<{ ok: boolean; error?: string }> {
  const codigo = String(fd.get("codigo") ?? "");
  const comercioId = String(fd.get("comercioId") ?? "");
  const linkId = String(fd.get("linkId") ?? "");
  const nuevaUrl = String(fd.get("urlDestino") ?? "").trim();
  const nuevaEtiqueta = String(fd.get("etiqueta") ?? "").trim().slice(0, 60);

  let comercio: Cliente;
  try {
    comercio = await comercioAutorizado(codigo, comercioId);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No autorizado." };
  }
  const link = await getLink(linkId);
  if (!link || link.comercioId !== comercio.id) {
    throw new Error("Ese dispositivo no pertenece a este portal.");
  }

  if (!nuevaEtiqueta) {
    return { ok: false, error: "El nombre no puede quedar vacío." };
  }

  if (!nuevaUrl) {
    await actualizarLink(linkId, { etiqueta: nuevaEtiqueta, urlDestino: null });
    revalidatePath(`/portal/${codigo}`);
    return { ok: true };
  }

  const limpia = urlSegura(nuevaUrl);
  if (!limpia) {
    return { ok: false, error: "Esa URL no parece válida — revisala e intentá de nuevo." };
  }

  await actualizarLink(linkId, { etiqueta: nuevaEtiqueta, urlDestino: limpia });
  revalidatePath(`/portal/${codigo}`);
  return { ok: true };
}

/** Desglose hora a hora de un día — para expandir el gráfico de "Taps por
 * día". Se llama directo desde el cliente (no un <form>), así que valida el
 * formato de la fecha a mano en vez de confiar en el tipo del parámetro. */
export async function accionObtenerTapsPorHora(codigo: string, comercioId: string, fecha: string): Promise<TapsPorHora[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha))) return [];
  const comercio = await comercioAutorizado(String(codigo), String(comercioId), "lectura").catch(() => null);
  if (!comercio) return [];
  return getTapsPorHora(comercio.id, fecha);
}

// ---------- Competidores: el cliente arma su propia lista ----------
// Antes solo el equipo podía cargar competidores (con el Place ID a mano o
// el buscador del admin). Ahora el dueño los busca por nombre, como en
// Google Maps, y los agrega con un toque. Cada competidor cuesta cuota paga
// de Places (sync diario + al abrir el portal), y cada búsqueda también:
// por eso hay tope de competidores por local y límite de búsquedas.

export interface LugarEncontrado {
  placeId: string;
  nombre: string;
  direccion: string;
  /** Ya está en la lista o es el propio local: se muestra sin botón. */
  estado: "disponible" | "agregado" | "propio";
}

type ResultadoBusqueda = { ok: true; lugares: LugarEncontrado[] } | { ok: false; error: string };

// Un Place ID de Google: letras, números, "-" y "_". Si empieza con "-" o
// "_", es uno que se copió cortado (doble clic corta en el guion).
function placeIdValido(placeId: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{9,299}$/.test(placeId);
}

export async function accionBuscarLugarPortal(
  codigo: string,
  comercioId: string,
  texto: string,
): Promise<ResultadoBusqueda> {
  const consulta = String(texto ?? "").trim().slice(0, 120);
  if (consulta.length < 3) return { ok: true, lugares: [] };

  let comercio: Cliente;
  try {
    comercio = await comercioAutorizado(String(codigo), String(comercioId));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No autorizado." };
  }
  // Cada búsqueda se paga: límite por IP y, aparte, por local (para que
  // rotar IPs no sirva para gastar la cuota de un cliente).
  const ip = ipDelRequest(await headers());
  if (
    !(await permitir(`portal-buscar-lugar:${ip}`, 40, 10 * 60_000)) ||
    !(await permitir(`portal-buscar-lugar-local:${comercio.id}`, 120, 60 * 60_000))
  ) {
    return { ok: false, error: "Hiciste muchas búsquedas seguidas. Esperá unos minutos y probá de nuevo." };
  }

  const r = await searchGooglePlace(consulta, SESGO_CORDOBA);
  if (!r.ok) {
    return { ok: false, error: "El buscador de Google no está disponible ahora. Probá de nuevo en un rato." };
  }
  const yaAgregados = new Set(
    (await getCompetidores(comercio.id)).map((c) => c.googlePlaceId).filter(Boolean),
  );
  return {
    ok: true,
    lugares: r.resultados.slice(0, 8).map((l) => ({
      placeId: l.placeId,
      nombre: l.nombre,
      direccion: l.direccion,
      estado:
        l.placeId === comercio.googlePlaceId ? "propio" : yaAgregados.has(l.placeId) ? "agregado" : "disponible",
    })),
  };
}

export async function accionAgregarCompetidorPortal(
  codigo: string,
  comercioId: string,
  placeId: string,
  nombre: string,
): Promise<{ ok: true; nombre: string } | { ok: false; error: string }> {
  const id = String(placeId ?? "").trim();
  // El nombre viene del resultado de la búsqueda; solo lo ve este mismo
  // local, pero igual se limpia y se acota.
  const nombreLimpio = String(nombre ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || "Competidor";
  if (!placeIdValido(id)) return { ok: false, error: "Ese lugar no es válido. Buscalo de nuevo." };

  let comercio: Cliente;
  try {
    comercio = await comercioAutorizado(String(codigo), String(comercioId));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No autorizado." };
  }
  const ip = ipDelRequest(await headers());
  // Por IP y por local: cada alta paga una llamada a Places, y el gasto es
  // del local (muchas IPs contra el mismo local también se cortan).
  if (
    !(await permitir(`portal-agregar-competidor:${ip}`, 20, 10 * 60_000)) ||
    !(await permitir(`portal-agregar-competidor-local:${comercio.id}`, 30, 60 * 60_000))
  ) {
    return { ok: false, error: "Demasiados intentos. Probá de nuevo en un rato." };
  }

  if (id === comercio.googlePlaceId) return { ok: false, error: "Ese es tu propio local." };
  const alta = await crearCompetidorConTope(
    comercio.id,
    { nombre: nombreLimpio, googlePlaceId: id },
    MAX_COMPETIDORES_PORTAL,
  );
  if (!alta.ok) {
    return {
      ok: false,
      error:
        alta.motivo === "duplicado"
          ? `${nombreLimpio} ya está en tu lista.`
          : `Ya tenés ${MAX_COMPETIDORES_PORTAL} competidores. Quitá alguno para sumar otro.`,
    };
  }
  const nuevo = alta.competidor;

  // Ya creado, se trae su calificación de una: si Google no devuelve datos
  // para ese lugar, no se deja una fila vacía en la lista.
  const conDatos = await sincronizarCompetidor(nuevo.id).catch(() => false);
  if (!conDatos) {
    await eliminarCompetidor(nuevo.id);
    return { ok: false, error: "No pudimos leer los datos de ese lugar en Google. Probá con otro resultado." };
  }
  revalidatePath(`/portal/${codigo}`);
  return { ok: true, nombre: nombreLimpio };
}

export async function accionQuitarCompetidorPortal(
  codigo: string,
  comercioId: string,
  competidorId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let comercio: Cliente;
  try {
    comercio = await comercioAutorizado(String(codigo), String(comercioId));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No autorizado." };
  }
  // Nunca borrar por un id suelto: tiene que ser un competidor de ESTE local.
  const competidor = (await getCompetidores(comercio.id)).find((c) => c.id === Number(competidorId));
  if (!competidor) return { ok: false, error: "Ese competidor no está en tu lista." };
  await eliminarCompetidor(competidor.id);
  revalidatePath(`/portal/${codigo}`);
  return { ok: true };
}


// ---------- Loyalty: validar un canje en caja ----------
// La primera escritura del portal que mueve plata del comercio (un café
// gratis): misma autorización que el resto del portal (comercioAutorizado:
// código + gate de Google + el local tiene que ser de esta cuenta) y además
// un límite propio por local, para que nadie pruebe códigos al azar.

export type ResultadoCanjePortal =
  | { ok: true; beneficio: string; cliente: string; costoPuntos: number; saldo: number }
  | { ok: false; error: string };

export async function accionValidarCanjePortal(
  codigo: string,
  comercioId: string,
  codigoCanje: string,
): Promise<ResultadoCanjePortal> {
  try {
    const comercio = await comercioAutorizado(String(codigo), String(comercioId), "escritura", { rol: "empleado", identificado: true });
    if (!(await permitir(`portal-canje:${comercio.id}`, 30, 10 * 60_000))) {
      return { ok: false, error: "Demasiados intentos seguidos. Esperá unos minutos." };
    }
    const club = await comercioConLoyalty(comercio.id);
    if (!club) {
      return { ok: false, error: "Este local no tiene el club de beneficios activo." };
    }
    // El club es de la cuenta: el canje se valida contra el club, aunque se haga desde un local.
    const clubId = club.comercio.id;
    // Candado contra adivinar códigos: muchos inválidos seguidos frenan el canje un rato.
    if ((await contarRechazosCanje(clubId, 1)) >= RECHAZOS_BLOQUEO_HORA) {
      return { ok: false, error: "Hubo demasiados códigos inválidos en la última hora. Esperá un rato o avisale al equipo de MetricsField." };
    }
    const actor = actorDeOperacion(await emailSesionPortal());
    const r = await validarCanje(clubId, String(codigoCanje ?? ""), actor, comercio.id);
    if (!r.ok) {
      await registrarEventoLoyalty({ comercioId: clubId, tipo: "canje_rechazado", detalle: "validar" }).catch(() => {});
      return r;
    }
    // El canje YA quedó validado: lo que sigue es accesorio y un fallo acá no
    // puede decirle al cajero "probá de nuevo" (vería "ya se usó" y le
    // negaría el beneficio a quien ya pagó con sus puntos).
    try {
      await registrarEventoLoyalty({ comercioId: clubId, tipo: "canje_validado", detalle: r.codigo });
      const membresia = await getMembresiaPorId(r.membresiaId);
      if (membresia) await reflejarSaldoEnWallet(membresia, r.saldo);
      revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    } catch (e) {
      console.error("Canje validado, pero falló el registro posterior:", e instanceof Error ? e.message : e);
    }
    return { ok: true, beneficio: r.beneficio, cliente: r.cliente, costoPuntos: r.costoPuntos, saldo: r.saldo };
  } catch (e) {
    // Errores de autorización (los de comercioAutorizado) se muestran; uno de
    // la base (ej. un conflicto de concurrencia) no: se pide reintentar.
    const mensaje = e instanceof Error ? e.message : "";
    const deLaBase = typeof e === "object" && e !== null && "code" in e;
    if (deLaBase) console.error("Canje: error de base al validar:", mensaje);
    return { ok: false, error: deLaBase || !mensaje ? "No se pudo validar el código. Probá de nuevo." : mensaje };
  }
}


// ---------- Loyalty: lo que el dueño maneja solo ----------
// Beneficios (qué se puede canjear) y puntos a mano (sumarle a un socio por
// una compra). Mismas guardas que validar un canje (código + gate de Google +
// local de esta cuenta + club activo) y topes propios: estas escrituras mueven
// valor del comercio.

export type ResultadoPanel = { ok: true; mensaje: string } | { ok: false; error: string };

/** Las acciones del club. `caja` = lo que hace el mostrador (el empleado puede, siempre con
 * cuenta de Google); el resto (premios, tarjeta, logo) es solo de la dueña o el dueño. */
async function autorizarClub(codigo: string, comercioId: string, limite: string, caja = false): Promise<Cliente & { localId: string }> {
  const comercio = await comercioAutorizado(
    String(codigo),
    String(comercioId),
    "escritura",
    caja ? { rol: "empleado", identificado: true } : { rol: "dueno", identificado: true },
  );
  // La Caja busca y suma en cada venta: tiene más margen que los cambios de premios o tarjeta.
  // Los topes de negocio (2 por socio y 300 por local por día) son los que frenan el abuso.
  const maximo = caja ? 300 : 60;
  if (!(await permitir(`${limite}:${comercio.id}`, maximo, 10 * 60_000))) throw new Error("Demasiados cambios seguidos. Esperá unos minutos.");
  const club = await comercioConLoyalty(comercio.id);
  if (!club) throw new Error("Este local no tiene el club de beneficios activo.");
  // El club es de la CUENTA: lo que devuelve esta función es el comercio del club (su `id` es el de la cuenta),
  // aunque la acción se haya hecho desde un local. Todo lo que sigue (socios, premios, canjes) opera sobre el club.
  // `localId` es el local desde el que se opera (para registrar en cuál se hizo cada sello o canje).
  return { ...comercio, id: club.comercio.id, localId: comercio.id };
}

function errorPanel(e: unknown): { ok: false; error: string } {
  const deLaBase = typeof e === "object" && e !== null && "code" in e;
  if (deLaBase) console.error("Panel club: error de base:", e instanceof Error ? e.message : e);
  const mensaje = e instanceof Error ? e.message : "";
  return { ok: false, error: deLaBase || !mensaje ? "No se pudo guardar. Probá de nuevo." : mensaje };
}

export async function accionGuardarBeneficioPortal(
  codigo: string,
  comercioId: string,
  beneficioId: string | null,
  nombre: string,
  costo: string,
): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-beneficio");
    const n = nombreBeneficioValido(nombre);
    const c = costoBeneficioValido(costo);
    if (!n) return { ok: false, error: "Poné un nombre de entre 2 y 80 letras." };
    if (!c) return { ok: false, error: "El costo tiene que ser un número entero entre 1 y 100.000." };
    if (beneficioId) {
      // Nunca por un id suelto: tiene que ser un beneficio de ESTE local.
      if (!(await getBeneficio(comercio.id, String(beneficioId)))) return { ok: false, error: "Ese beneficio no es de este local." };
      await actualizarBeneficio(comercio.id, String(beneficioId), n, c);
    } else {
      if ((await contarBeneficios(comercio.id)) >= MAX_BENEFICIOS) {
        return { ok: false, error: `Ya tenés ${MAX_BENEFICIOS} beneficios. Pausá o editá alguno en vez de sumar otro.` };
      }
      await crearBeneficio(comercio.id, n, c);
    }
    await avisarDisenoAApple(comercio.id);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: beneficioId ? "Beneficio actualizado." : "Beneficio creado." };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionActivarBeneficioPortal(
  codigo: string,
  comercioId: string,
  beneficioId: string,
  activo: boolean,
): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-beneficio");
    if (!(await getBeneficio(comercio.id, String(beneficioId)))) return { ok: false, error: "Ese beneficio no es de este local." };
    await setBeneficioActivo(comercio.id, String(beneficioId), Boolean(activo));
    await avisarDisenoAApple(comercio.id);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: activo ? "Beneficio activado." : "Beneficio pausado." };
  } catch (e) {
    return errorPanel(e);
  }
}

// ---------- Loyalty: constructor de la tarjeta ----------
// El dueño arma su propia tarjeta: color, sello, premio, meta y regalo de
// bienvenida. Modelo: 1 visita = 1 sello = 1 punto (puntosPorVisita queda en 1).
// El premio de la meta es el beneficio activo más barato; si no hay ninguno, se
// crea. Al guardar se actualiza la clase de Google Wallet; si Google falla, lo
// guardado en la base queda y se avisa (la base es la verdad, Google una copia).

export type ResultadoTarjeta =
  | { ok: true; mensaje: string; google: "ok" | "error" | "omitido" }
  | { ok: false; error: string };

export async function accionGuardarTarjetaPortal(
  codigo: string,
  comercioId: string,
  datos: { color: string; icono: string; premio: string; sellosMeta: string; sellosBienvenida: string; intermedio?: string; sellosIntermedio?: string },
): Promise<ResultadoTarjeta> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-tarjeta");
    const programa = await getProgramaLoyalty(comercio.id);
    if (!programa) return { ok: false, error: "Este local todavía no tiene su club armado. Pedíselo al equipo." };
    const color = colorMarcaValido(datos?.color);
    const icono = normalizarIconoSello(datos?.icono);
    const premio = nombreBeneficioValido(datos?.premio);
    const meta = sellosMetaValida(datos?.sellosMeta);
    if (!color) return { ok: false, error: "El color no es válido." };
    if (!icono) return { ok: false, error: "Elegí uno de los sellos de la lista." };
    if (!premio) return { ok: false, error: "Poné el nombre del premio, de 2 a 80 letras." };
    if (!meta) return { ok: false, error: "La meta tiene que ser de 2 a 12 sellos." };
    const bienvenida = sellosBienvenidaValida(datos?.sellosBienvenida, meta);
    if (bienvenida === null) return { ok: false, error: `Los sellos de bienvenida van de 0 a ${meta - 1}: la tarjeta no puede nacer completa.` };
    // Premio intermedio opcional: se valida antes de escribir nada, así un error no deja la tarjeta a medias.
    const intermedio = premioIntermedioValido(datos?.intermedio, datos?.sellosIntermedio, meta);
    if (!intermedio.ok) return { ok: false, error: intermedio.error };

    await guardarProgramaLoyalty(comercio.id, {
      puntosBienvenida: bienvenida,
      puntosPorVisita: 1,
      activo: programa.activo,
      colorMarca: color,
      iconoSello: icono,
    });
    const activos = await getBeneficios(comercio.id, true);
    // El premio final (la meta). Nunca el intermedio, aunque fuera el único activo.
    const principal = activos.find((b) => !b.intermedio);
    if (principal) await actualizarBeneficio(comercio.id, principal.id, premio, meta);
    else await crearBeneficio(comercio.id, premio, meta);
    // Con 1 sello = 1 punto, los sellos del intermedio son su costo (lo que hay que alcanzar, no lo que descuenta).
    await guardarPremioIntermedio(
      comercio.id,
      intermedio.intermedio ? { nombre: intermedio.intermedio.nombre, costoPuntos: intermedio.intermedio.sellos } : null,
    );

    let google: "ok" | "error" | "omitido" = "omitido";
    if (walletGoogleConfigurado()) {
      try {
        const local = await getComercioLoyalty(comercio.id);
        if (local) await sincronizarClaseGoogle(local, color);
        google = "ok";
      } catch (e) {
        google = "error";
        console.error("Tarjeta guardada, pero Google no actualizó la clase:", e instanceof Error ? e.message : e);
      }
    }
    // El pase de Apple de cada socio toma el color, el sello y el premio nuevos.
    await avisarDisenoAApple(comercio.id);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: "Tarjeta guardada.", google };
  } catch (e) {
    return errorPanel(e);
  }
}

/** Sube o reemplaza el logo del local. Se mira el formato por los bytes del
 * archivo, no por lo que declare el navegador. */
export async function accionSubirLogoPortal(fd: FormData): Promise<ResultadoPanel> {
  try {
    const codigo = String(fd.get("codigo") ?? "");
    const comercio = await autorizarClub(codigo, String(fd.get("comercioId") ?? ""), "portal-logo");
    const archivo = fd.get("logo");
    if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: "Elegí una imagen antes de subir." };
    if (archivo.size > LOGO_TAMANO_MAXIMO) return { ok: false, error: "La imagen pesa más de 2 MB. Achicala y probá de nuevo." };
    const datosImg = Buffer.from(await archivo.arrayBuffer());
    const tipo = tipoImagenReal(datosImg);
    if (!tipo) return { ok: false, error: "Formato no soportado: usá PNG, JPG o WEBP." };
    let miniatura: Buffer | null = null;
    try {
      miniatura = await componerMiniaturaLogo(datosImg, tipo);
    } catch {
      miniatura = null; // el logo se guarda igual; la miniatura de WhatsApp cae a la genérica
    }
    await guardarLogoComercio(comercio.id, datosImg, tipo, miniatura);
    await avisarDisenoAApple(comercio.id);
    await avisarLogoAGoogle(comercio.id);
    revalidatePath(`/portal/${encodeURIComponent(codigo)}`);
    return { ok: true, mensaje: "Logo actualizado." };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionQuitarLogoPortal(codigo: string, comercioId: string): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-logo");
    await eliminarLogoComercio(comercio.id);
    await avisarDisenoAApple(comercio.id);
    await avisarLogoAGoogle(comercio.id);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: "Logo quitado." };
  } catch (e) {
    return errorPanel(e);
  }
}


// ---------- Caja (mostrador) ----------
// Sumar sellos por una compra, entregar premios y deshacer un error. Es lo más
// sensible del club: cada operación pasa por comercioAutorizado, tiene su propio
// límite de intentos, suma pocos sellos con topes por socio y por local (dentro de
// la transacción, en lib/db/loyalty.ts) y queda registrada con quién la hizo.

/** Después de esta cantidad de códigos inválidos en una hora, el canje se frena un rato. */
const RECHAZOS_BLOQUEO_HORA = Math.max(RECHAZOS_ALERTA_HORA * 4, 20);

/** Una misión que el socio dice haber cumplido y el cajero tiene que confirmar. `valor` ya viene en sellos o
 * puntos según la tarjeta; `pedido` es lo que conviene pedirle al socio que muestre. */
export type MisionPendienteVista = { id: string; etiqueta: string; puntos: number; valor: string; pedido: string };
/** Un premio que el socio ya puede cobrar: el cajero lo entrega con el QR, sin pedirle ningún código. */
export type PremioCajaVista = { id: string; nombre: string; costoPuntos: number; sellos: number; intermedio: boolean };
/** Lo que el cajero tiene que saber antes de entregar: si es el primero, si ya canjeó otros, si hay algo raro. */
export type CanjesSocioVista = { total: number; avisos: AvisoCanje[]; pideConfirmacionExtra: boolean };
export type SocioCajaVista = {
  membresiaId: string;
  nombre: string;
  telefono: string;
  sellos: number;
  saldo: number;
  misiones: MisionPendienteVista[];
  premios: PremioCajaVista[];
  canjes: CanjesSocioVista;
};
export type ResultadoBusquedaCaja =
  | { ok: true; socios: SocioCajaVista[]; meta: number }
  | { ok: false; error: string };

async function metaDelClub(comercioId: string): Promise<{ meta: number; pv: number; beneficios: BeneficioLoyalty[] }> {
  const [programa, activos] = await Promise.all([getProgramaLoyalty(comercioId), getBeneficios(comercioId, true)]);
  const pv = Math.max(1, programa?.puntosPorVisita ?? 1);
  const principal = activos[0];
  return { pv, meta: principal ? Math.ceil(principal.costoPuntos / pv) : 0, beneficios: activos };
}

type SocioCajaDb = { membresiaId: string; nombre: string; telefono: string; saldo: number };

/** Lo que muestra la Caja de cada socio: sellos, misiones pendientes, premios que ya puede cobrar y el
 * resumen de sus canjes anteriores. Todo de ESTE local; las consultas filtran por comercio. */
async function vistaDeSocios(comercioId: string, encontrados: SocioCajaDb[]): Promise<{ meta: number; socios: SocioCajaVista[] }> {
  const ids = encontrados.map((s) => s.membresiaId);
  const [{ meta, pv, beneficios }, pendientes, resumenes] = await Promise.all([
    metaDelClub(comercioId),
    getMisionesPendientesPorSocio(comercioId, ids),
    getResumenCanjesSocios(comercioId, ids),
  ]);
  const ahora = Date.now();
  const enSellos = calcularSellos({ saldo: 0, puntosPorVisita: pv, costoMasBarato: beneficios[0]?.costoPuntos ?? null }).modo === "sellos";
  // Los intermedios que cada socio ya cobró en esta vuelta de tarjeta no se le vuelven a ofrecer (el servidor
  // igual lo vuelve a controlar al entregar). Solo se consulta si el local tiene alguno.
  const hayIntermedios = beneficios.some((b) => b.intermedio);
  const cobrados = new Map<string, Set<string>>(
    hayIntermedios ? await Promise.all(ids.map(async (id) => [id, await getIntermediosCobrados(id)] as const)) : [],
  );
  return {
    meta,
    socios: encontrados.map((s) => {
      const resumen = resumenes.get(s.membresiaId);
      const evaluacion = resumen ? evaluarCanje(resumen, ahora) : { avisos: [], pideConfirmacionExtra: false };
      return {
        membresiaId: s.membresiaId,
        nombre: s.nombre,
        telefono: enmascararTelefono(s.telefono),
        saldo: s.saldo,
        sellos: meta > 0 ? Math.min(meta, Math.floor(Math.max(0, s.saldo) / pv)) : 0,
        misiones: (pendientes.get(s.membresiaId) ?? []).map((m) => ({ id: m.id, etiqueta: etiquetaMision(m), puntos: m.puntos, valor: valorDeMision(m.puntos, pv, enSellos), pedido: pedidoDelCajero(m.tipo) })),
        premios: beneficios
          .filter((b) => b.costoPuntos <= s.saldo && !(b.intermedio && cobrados.get(s.membresiaId)?.has(b.id)))
          .map((b) => ({ id: b.id, nombre: b.nombre, costoPuntos: b.costoPuntos, sellos: Math.ceil(b.costoPuntos / pv), intermedio: b.intermedio })),
        canjes: { total: resumen?.total ?? 0, avisos: evaluacion.avisos, pideConfirmacionExtra: evaluacion.pideConfirmacionExtra },
      };
    }),
  };
}

export async function accionBuscarSociosPortal(codigo: string, comercioId: string, texto: string): Promise<ResultadoBusquedaCaja> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-caja", true);
    // Tope propio para que nadie recorra la lista de socios a fuerza de búsquedas.
    if (!(await permitir(`portal-busqueda:${comercio.id}`, 40, 10 * 60_000))) {
      return { ok: false, error: "Demasiadas búsquedas seguidas. Esperá unos minutos." };
    }
    const consulta = normalizarConsulta(texto);
    if (!consulta) return { ok: false, error: "Escribí al menos 3 letras del nombre o 4 números del celular." };
    const encontrados = await buscarSociosCaja(comercio.id, consulta, MAX_RESULTADOS_BUSQUEDA);
    const { meta, socios } = await vistaDeSocios(comercio.id, encontrados);
    return { ok: true, meta, socios };
  } catch (e) {
    return errorPanel(e);
  }
}

/** El local escaneó el QR de la tarjeta de un socio. Devuelve al socio para confirmar quién es
 * antes de sumar el sello (el empleado ve el nombre y compara con la persona que tiene adelante).
 * El código solo identifica una membresía; que sea de ESTE local lo comprueba el servidor. */
export async function accionEscanearSocioPortal(codigo: string, comercioId: string, textoLeido: string): Promise<ResultadoBusquedaCaja> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-caja", true);
    const membresiaId = leerCodigoSocio(String(textoLeido ?? ""));
    // Mismo mensaje para un código falso, vencido o de otro local: no se le dice a nadie cuál fue el motivo.
    const rechazo: ResultadoBusquedaCaja = { ok: false, error: "Ese código no es de una tarjeta de este local. Probá de nuevo o buscá al socio por nombre." };
    if (!membresiaId) {
      await registrarEventoLoyalty({ comercioId: comercio.id, tipo: "escaneo_rechazado", detalle: "firma" }).catch(() => {});
      return rechazo;
    }
    const socio = await getSocioCajaPorMembresia(comercio.id, membresiaId);
    if (!socio) {
      await registrarEventoLoyalty({ comercioId: comercio.id, tipo: "escaneo_rechazado", detalle: "otro_local" }).catch(() => {});
      return rechazo;
    }
    const { meta, socios } = await vistaDeSocios(comercio.id, [socio]);
    return { ok: true, meta, socios };
  } catch (e) {
    return errorPanel(e);
  }
}

// ---------- Misiones ----------

export type ResultadoConfirmaMision = { ok: true; mensaje: string; repetido: boolean; saldo: number } | { ok: false; error: string };

/** El cajero confirma una misión que no se comprueba sola (seguir en redes, opinar en Google):
 * una vez por socio, a su nombre, con tope diario por local. Reflejada también en la wallet. */
export async function accionConfirmarMisionPortal(codigo: string, comercioId: string, membresiaId: string, misionId: string): Promise<ResultadoConfirmaMision> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-caja", true);
    if (!(await permitir(`portal-mision-dia:${comercio.id}`, MAX_CONFIRMACIONES_LOCAL_DIA, 24 * 60 * 60_000))) {
      return { ok: false, error: "Llegaste al máximo de misiones confirmadas por hoy. Mañana se renueva." };
    }
    const actor = actorDeOperacion(await emailSesionPortal());
    const { pv, beneficios } = await metaDelClub(comercio.id);
    const enSellos = calcularSellos({ saldo: 0, puntosPorVisita: pv, costoMasBarato: beneficios[0]?.costoPuntos ?? null }).modo === "sellos";
    const r = await acreditarMisionCaja({ comercioId: comercio.id, membresiaId: String(membresiaId), misionId: String(misionId), actor, localId: comercio.localId });
    if (!r.ok) return r;
    if (!r.repetido) {
      // Lo accesorio no puede hacer que parezca que falló: los puntos ya están en la base.
      try {
        const membresia = await getMembresiaPorId(String(membresiaId));
        if (membresia) await reflejarSaldoEnWallet(membresia, r.saldo, { saldoAntes: r.saldo - r.puntos });
        revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
      } catch (e) {
        console.error("Misión confirmada, pero falló el reflejo posterior:", e instanceof Error ? e.message : e);
      }
    }
    return {
      ok: true,
      repetido: r.repetido,
      saldo: r.saldo,
      mensaje: r.repetido ? `${r.nombre} ya tenía esa misión.` : `Sumaste ${valorDeMision(r.puntos, pv, enSellos)} a ${r.nombre}.`,
    };
  } catch (e) {
    return errorPanel(e);
  }
}

/** La dueña o el dueño arma una misión. La de reseñas nace pausada: se activa aparte, leyendo el aviso. */
export async function accionCrearMisionPortal(codigo: string, comercioId: string, tipo: string, puntos: string, url: string): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-mision");
    if (!tipoMisionValido(tipo)) return { ok: false, error: "Elegí qué tipo de misión querés crear." };
    const pts = puntosMisionValidos(puntos);
    if (!pts) return { ok: false, error: `Los puntos tienen que ser un número entero entre 1 y ${MAX_PUNTOS_MISION}.` };
    const existentes = await getMisiones(comercio.id);
    if (existentes.length >= MAX_MISIONES) return { ok: false, error: `Ya tenés ${MAX_MISIONES} misiones. Pausá o cambiá alguna en vez de sumar otra.` };
    let urlFinal = "";
    if (pideLinkDePerfil(tipo)) {
      const v = validarUrlRed(url, { conHistorias: tipo === "historia" });
      if (!v.ok) return { ok: false, error: v.error };
      urlFinal = v.url;
      if (existentes.some((m) => m.tipo === tipo && m.url === urlFinal)) return { ok: false, error: "Ya tenés una misión con ese link." };
    } else if (existentes.some((m) => m.tipo === tipo)) {
      return { ok: false, error: "Ya tenés una misión de ese tipo." };
    }
    await crearMision(comercio.id, { tipo, puntos: pts, url: urlFinal, activa: tipo !== "resena_google" });
    await registrarEventoLoyalty({ comercioId: comercio.id, tipo: "mision_creada", detalle: tipo }).catch(() => {});
    await avisarDisenoAApple(comercio.id);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: tipo === "resena_google" ? "Misión creada y pausada. Leé el aviso antes de activarla." : "Misión creada." };
  } catch (e) {
    return errorPanel(e);
  }
}

/** Cambia los puntos de una misión (y el link, si la misión lo tiene). Hace falta porque solo se permite una
 * misión de cada tipo y no se pueden borrar: sin esto, un valor mal puesto no tendría arreglo. Lo que ya se
 * acreditó no cambia (el libro de puntos no se edita); cambia lo que se acredite de ahora en más. */
export async function accionEditarMisionPortal(codigo: string, comercioId: string, misionId: string, puntos: string, url: string): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-mision");
    const todas = await getMisiones(comercio.id);
    const mision = todas.find((m) => m.id === String(misionId));
    if (!mision) return { ok: false, error: "Esa misión no es de este local." };
    const pts = puntosMisionValidos(puntos);
    if (!pts) return { ok: false, error: `Los puntos tienen que ser un número entero entre 1 y ${MAX_PUNTOS_MISION}.` };
    let urlNueva: string | undefined;
    if (pideLinkDePerfil(mision.tipo)) {
      const v = validarUrlRed(url, { conHistorias: mision.tipo === "historia" });
      if (!v.ok) return { ok: false, error: v.error };
      urlNueva = v.url;
      if (todas.some((m) => m.id !== mision.id && m.tipo === mision.tipo && m.url === urlNueva)) return { ok: false, error: "Ya tenés una misión con ese link." };
    }
    if (!(await actualizarMision(comercio.id, mision.id, { puntos: pts, url: urlNueva }))) return { ok: false, error: "Esa misión no es de este local." };
    const quien = actorDeOperacion(await emailSesionPortal());
    await registrarEventoLoyalty({ comercioId: comercio.id, tipo: "mision_editada", detalle: `${mision.tipo}:${mision.puntos}->${pts}:${quien}` }).catch(() => {});
    await avisarDisenoAApple(comercio.id);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: "Misión actualizada. Vale desde ahora: lo que ya se sumó no cambia." };
  } catch (e) {
    return errorPanel(e);
  }
}

/** Activa o pausa una misión. Activar la de reseñas exige haber leído el aviso de Google, y queda anotado quién lo hizo. */
export async function accionActivarMisionPortal(codigo: string, comercioId: string, misionId: string, activa: boolean, entiendeElRiesgo = false): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-mision");
    const mision = (await getMisiones(comercio.id)).find((m) => m.id === String(misionId));
    if (!mision) return { ok: false, error: "Esa misión no es de este local." };
    const prender = activa === true;
    if (prender && mision.tipo === "resena_google" && entiendeElRiesgo !== true) {
      return { ok: false, error: "Para activar la misión de reseñas tenés que confirmar que leíste el aviso de Google." };
    }
    await setMisionActiva(comercio.id, mision.id, prender);
    const quien = actorDeOperacion(await emailSesionPortal());
    await registrarEventoLoyalty({ comercioId: comercio.id, tipo: prender ? "mision_activada" : "mision_pausada", detalle: `${mision.tipo}:${quien}` }).catch(() => {});
    await avisarDisenoAApple(comercio.id);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: prender ? "Misión activada." : "Misión pausada." };
  } catch (e) {
    return errorPanel(e);
  }
}

export type ResultadoSumaCajaVista = { ok: true; nombre: string; sellos: number; sellosTotales: number; meta: number; repetido: boolean } | { ok: false; error: string };

export async function accionSumarSellosPortal(
  codigo: string,
  comercioId: string,
  membresiaId: string,
  sellos: string,
  operacion: string,
): Promise<ResultadoSumaCajaVista> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-caja", true);
    const n = sellosOperacionValidos(sellos);
    const clave = operacionValida(operacion);
    if (!n) return { ok: false, error: "Se pueden sumar 1 o 2 sellos por operación." };
    if (!clave) return { ok: false, error: "Recargá la página y probá de nuevo." };
    const { meta, pv } = await metaDelClub(comercio.id);
    const actor = actorDeOperacion(await emailSesionPortal());
    const r = await acreditarSellosCaja({ comercioId: comercio.id, membresiaId: String(membresiaId), sellos: n, puntosPorVisita: pv, clave, actor, localId: comercio.localId });
    if (!r.ok) return r;
    if (!r.repetido) {
      // Lo accesorio no puede hacer que parezca que falló: los puntos ya están en la base.
      try {
        const membresia = await getMembresiaPorId(String(membresiaId));
        if (membresia) await reflejarSaldoEnWallet(membresia, r.saldo, { saldoAntes: r.saldo - r.sellos * pv });
        revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
      } catch (e) {
        console.error("Sellos sumados, pero falló el reflejo posterior:", e instanceof Error ? e.message : e);
      }
    }
    return { ok: true, nombre: r.nombre, sellos: r.sellos, sellosTotales: meta > 0 ? Math.min(meta, Math.floor(Math.max(0, r.saldo) / pv)) : 0, meta, repetido: r.repetido };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionDeshacerPortal(codigo: string, comercioId: string, movimientoId: number): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-caja", true);
    const id = Number(movimientoId);
    if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: "Operación inválida." };
    const actor = actorDeOperacion(await emailSesionPortal());
    // Un empleado deshace solo lo que cargó él; la dueña o el dueño, cualquier operación del día.
    const cuenta = await getClientePorCodigo(String(codigo));
    const rol = cuenta ? await rolSesionPortal(cuenta.id) : null;
    const r = await deshacerCompraCaja({
      comercioId: comercio.id,
      movimientoId: id,
      actor,
      soloDe: rol === "empleado" ? actor : undefined,
      localId: comercio.localId,
    });
    if (!r.ok) return r;
    if (!r.repetido) {
      // Lo accesorio no puede hacer que parezca que falló: el ajuste ya está en la base.
      try {
        const membresia = await getMembresiaPorId(r.membresiaId);
        if (membresia) await reflejarSaldoEnWallet(membresia, r.saldo);
      } catch (e) {
        console.error("Operación deshecha, pero falló el reflejo en la wallet:", e instanceof Error ? e.message : e);
      }
    }
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: r.repetido ? "Esa operación ya estaba deshecha." : "Operación deshecha." };
  } catch (e) {
    return errorPanel(e);
  }
}

export type ResultadoEntregaPremio =
  | { ok: true; repetido: boolean; beneficio: string; cliente: string; costoPuntos: number; saldo: number; socio: SocioCajaVista }
  | { ok: false; error: string };

/** El cajero escaneó el QR del socio, vio quién es y confirmó la entrega de un premio. Se descuenta
 * del saldo, queda a nombre del cajero y el pase del socio se actualiza solo. Los candados, los topes
 * y la protección contra reintentos están en `canjearPremioCaja` (lib/db/loyalty.ts). */
export async function accionEntregarPremioPortal(
  codigo: string,
  comercioId: string,
  membresiaId: string,
  beneficioId: string,
  operacion: string,
): Promise<ResultadoEntregaPremio> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-caja", true);
    const clave = operacionValida(operacion);
    if (!clave) return { ok: false, error: "Recargá la página y probá de nuevo." };
    if (!(await permitir(`portal-premio:${comercio.id}`, 30, 10 * 60_000))) {
      return { ok: false, error: "Demasiados intentos seguidos. Esperá unos minutos." };
    }
    const actor = actorDeOperacion(await emailSesionPortal());
    const r = await canjearPremioCaja({
      comercioId: comercio.id,
      membresiaId: String(membresiaId ?? "").slice(0, 64),
      beneficioId: String(beneficioId ?? "").slice(0, 64),
      clave,
      actor,
      localId: comercio.localId,
    });
    if (!r.ok) return r;
    if (!r.repetido) {
      // El premio YA se entregó: lo que sigue es accesorio y un fallo acá no puede hacerle creer al
      // cajero que no se entregó (volvería a entregarlo).
      try {
        const membresia = await getMembresiaPorId(r.membresiaId);
        if (membresia) await reflejarSaldoEnWallet(membresia, r.saldo);
        revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
      } catch (e) {
        console.error("Premio entregado, pero falló el reflejo posterior:", e instanceof Error ? e.message : e);
      }
    }
    const socioDb = await getSocioCajaPorMembresia(comercio.id, r.membresiaId);
    const vista = socioDb ? (await vistaDeSocios(comercio.id, [socioDb])).socios[0] : null;
    if (!vista) return { ok: false, error: "El premio se entregó, pero no pudimos actualizar la pantalla. Recargá la página." };
    return { ok: true, repetido: r.repetido, beneficio: r.beneficio, cliente: r.cliente, costoPuntos: r.costoPuntos, saldo: r.saldo, socio: vista };
  } catch (e) {
    return errorPanel(e);
  }
}

/** La dueña o el dueño deshace un premio que se entregó por error (solo de hoy): los sellos vuelven a la
 * tarjeta con un movimiento compensatorio. Un empleado no puede: un premio mueve valor del local. */
export async function accionDeshacerPremioPortal(codigo: string, comercioId: string, canjeId: string): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-caja", true);
    const id = String(canjeId ?? "").slice(0, 80);
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) return { ok: false, error: "Operación inválida." };
    const cuenta = await getClientePorCodigo(String(codigo));
    const rol = cuenta ? await rolSesionPortal(cuenta.id) : null;
    if (rol === "empleado") {
      return { ok: false, error: "Solo la dueña o el dueño puede deshacer un premio. Pedile que lo revise." };
    }
    if (!(await permitir(`portal-premio-deshacer:${comercio.id}`, 10, 10 * 60_000))) {
      return { ok: false, error: "Demasiados intentos seguidos. Esperá unos minutos." };
    }
    const actor = actorDeOperacion(await emailSesionPortal());
    const r = await deshacerPremioEntregado({ comercioId: comercio.id, canjeId: id, actor, localId: comercio.localId });
    if (!r.ok) return r;
    if (!r.repetido) {
      // El ajuste ya está en la base: lo que sigue es accesorio y no puede hacer que parezca que falló.
      try {
        const membresia = await getMembresiaPorId(r.membresiaId);
        if (membresia) await reflejarSaldoEnWallet(membresia, r.saldo);
      } catch (e) {
        console.error("Premio deshecho, pero falló el reflejo en la wallet:", e instanceof Error ? e.message : e);
      }
    }
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return {
      ok: true,
      mensaje: r.repetido ? "Ese premio ya estaba deshecho." : `Premio deshecho: le devolvimos los sellos a ${r.cliente}.`,
    };
  } catch (e) {
    return errorPanel(e);
  }
}

export type ResultadoHistorialSocio = { ok: true; movimientos: MovimientoVista[] } | { ok: false; error: string };

/** El registro de un socio para el personal del local: cada sello y su motivo, con quién lo cargó. */
export async function accionHistorialSocioPortal(codigo: string, comercioId: string, membresiaId: string): Promise<ResultadoHistorialSocio> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-caja", true);
    if (!(await permitir(`portal-historial:${comercio.id}`, 60, 10 * 60_000))) {
      return { ok: false, error: "Demasiadas consultas seguidas. Esperá unos minutos." };
    }
    const [{ pv, beneficios }, filas] = await Promise.all([
      metaDelClub(comercio.id),
      getHistorialSocio(comercio.id, String(membresiaId ?? "").slice(0, 64), { limite: 40, conActor: true }),
    ]);
    const enSellos = calcularSellos({ saldo: 0, puntosPorVisita: pv, costoMasBarato: beneficios[0]?.costoPuntos ?? null }).modo === "sellos";
    return { ok: true, movimientos: filas.map((f) => describirMovimiento(f, { puntosPorVisita: pv, enSellos })) };
  } catch (e) {
    return errorPanel(e);
  }
}

export type ConsultaCanjeVista =
  | { ok: true; codigo: string; cliente: string; beneficio: string; costoPuntos: number; saldo: number; segundosRestantes: number }
  | { ok: false; error: string };

/** Primer paso del canje: mira el código SIN consumirlo, para verificar de quién es antes de entregar. */
export async function accionConsultarCanjePortal(codigo: string, comercioId: string, codigoCanje: string): Promise<ConsultaCanjeVista> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-canje-consulta", true);
    if ((await contarRechazosCanje(comercio.id, 1)) >= RECHAZOS_BLOQUEO_HORA) {
      return { ok: false, error: "Hubo demasiados códigos inválidos en la última hora. Esperá un rato o avisale al equipo de MetricsField." };
    }
    const r = await consultarCanje(comercio.id, String(codigoCanje ?? ""));
    if (!r.ok) {
      // Un código mal tipeado no cuenta como ataque; uno que no existe, ya usado o vencido, sí queda anotado.
      if (r.motivo !== "formato") await registrarEventoLoyalty({ comercioId: comercio.id, tipo: "canje_rechazado", detalle: r.motivo }).catch(() => {});
      return { ok: false, error: r.error };
    }
    return r;
  } catch (e) {
    return errorPanel(e);
  }
}


// ---------- Equipo: la dueña administra las cuentas de su portal ----------
// Solo una dueña o un dueño identificado con su cuenta de Google (nunca el código solo, ni un
// empleado). Las cuentas viven en la CUENTA RAÍZ, aunque se opere desde una sucursal. Cada cambio
// queda en la auditoría con el mail de quien lo hizo. Las reglas (última dueña, uno mismo, tope)
// están en lib/portal-equipo.ts y se aplican dentro de una transacción con candado.

async function autorizarEquipo(codigo: string, comercioId: string): Promise<{ cuentaId: string; actor: string }> {
  await comercioAutorizado(String(codigo), String(comercioId), "escritura", { rol: "dueno", identificado: true });
  const cuenta = await getClientePorCodigo(String(codigo));
  const actor = (await emailSesionPortal())?.trim().toLowerCase();
  if (!cuenta || !actor) throw new Error("Iniciá sesión con Google para administrar el equipo.");
  if (!(await permitir(`portal-equipo:${cuenta.id}`, 30, 10 * 60_000))) throw new Error("Demasiados cambios seguidos. Esperá unos minutos.");
  return { cuentaId: cuenta.id, actor };
}

export async function accionAgregarMiembroPortal(codigo: string, comercioId: string, email: string, nombre: string, rol: string): Promise<ResultadoPanel> {
  try {
    const { cuentaId, actor } = await autorizarEquipo(codigo, comercioId);
    const mail = emailMiembroValido(email);
    if (!mail) return { ok: false, error: "Revisá el mail: tiene que ser la cuenta de Google de la persona, por ejemplo nombre@gmail.com." };
    const rolValido: RolPortal = rolPortalValido(rol);
    const r = await sumarMiembroEquipo({ comercioId: cuentaId, actorEmail: actor, email: mail, nombre: nombreMiembroLimpio(nombre), rol: rolValido });
    if (!r.ok) return r;
    await registrarAuditoria(actor, "portal_equipo_agregar", `${cuentaId}: ${mail} (${rolValido})`);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: `${mail} ya puede entrar con su cuenta de Google.` };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionCambiarRolMiembroPortal(codigo: string, comercioId: string, email: string, rol: string): Promise<ResultadoPanel> {
  try {
    const { cuentaId, actor } = await autorizarEquipo(codigo, comercioId);
    const mail = emailMiembroValido(email);
    if (!mail) return { ok: false, error: "Cuenta inválida." };
    const rolValido: RolPortal = rolPortalValido(rol);
    const r = await cambiarRolMiembroEquipo({ comercioId: cuentaId, actorEmail: actor, email: mail, rol: rolValido });
    if (!r.ok) return r;
    await registrarAuditoria(actor, "portal_equipo_cambiar_rol", `${cuentaId}: ${mail} → ${rolValido}`);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: rolValido === "dueno" ? `${mail} ahora es dueña o dueño: ve todo.` : `${mail} ahora es empleado: solo ve la Caja.` };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionQuitarMiembroPortal(codigo: string, comercioId: string, email: string): Promise<ResultadoPanel> {
  try {
    const { cuentaId, actor } = await autorizarEquipo(codigo, comercioId);
    const mail = emailMiembroValido(email);
    if (!mail) return { ok: false, error: "Cuenta inválida." };
    const r = await quitarMiembroEquipo({ comercioId: cuentaId, actorEmail: actor, email: mail });
    if (!r.ok) return r;
    await registrarAuditoria(actor, "portal_equipo_quitar", `${cuentaId}: ${mail}`);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: `${mail} ya no puede entrar al portal.` };
  } catch (e) {
    return errorPanel(e);
  }
}


// ---------- Connect ----------
// La página pública del local (botones y carta). Solo la dueña o el dueño la edita; cada cambio se
// guarda entero en una transacción y se valida en el servidor, sin confiar en lo que mande el navegador.

async function autorizarPagina(codigo: string, comercioId: string, limite: { clave: string; max: number } = { clave: "portal-pagina", max: 60 }): Promise<Cliente> {
  const comercio = await comercioAutorizado(String(codigo), String(comercioId), "escritura", { rol: "dueno" });
  if (!(await permitir(`${limite.clave}:${comercio.id}`, limite.max, 10 * 60_000))) throw new Error("Demasiados cambios seguidos. Esperá unos minutos.");
  // El servicio se contrata en la cuenta: una sucursal usa el de su cuenta raíz.
  if (!(await getTienePagina(comercio.comercioPadreId ?? comercio.id))) throw new Error("Este local no tiene Connect contratado.");
  return comercio;
}

export async function accionGuardarPaginaPortal(
  codigo: string,
  comercioId: string,
  datos: { titulo?: unknown; subtitulo?: unknown; descripcion?: unknown; tema?: unknown; color?: unknown },
  links: LinkEntrada[],
): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarPagina(codigo, comercioId);
    const r = await guardarPaginaYLinks(
      comercio.id,
      { titulo: String(datos?.titulo ?? ""), subtitulo: String(datos?.subtitulo ?? ""), descripcion: String(datos?.descripcion ?? ""), tema: datos?.tema, color: datos?.color },
      Array.isArray(links) ? links : [],
    );
    if (!r.ok) return r;
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    revalidatePath(`/p/${encodeURIComponent(comercio.id)}`);
    return { ok: true, mensaje: "Cambios guardados." };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionGuardarCartaPortal(codigo: string, comercioId: string, secciones: SeccionEntrada[]): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarPagina(codigo, comercioId);
    const r = await guardarCarta(comercio.id, Array.isArray(secciones) ? secciones : []);
    if (!r.ok) return r;
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    revalidatePath(`/p/${encodeURIComponent(comercio.id)}`);
    return { ok: true, mensaje: "Carta guardada." };
  } catch (e) {
    return errorPanel(e);
  }
}

// Foto de un plato: la sube la dueña, se reprocesa en el servidor (nunca se guarda lo que llega) y solo
// se puede asociar a un plato de SU local. Un plato nuevo necesita estar guardado antes de tener foto.
export async function accionSubirFotoPlatoPortal(fd: FormData): Promise<ResultadoPanel> {
  try {
    const codigo = String(fd.get("codigo") ?? "");
    const comercio = await autorizarPagina(codigo, String(fd.get("comercioId") ?? ""), { clave: "portal-foto", max: 40 });
    const itemId = String(fd.get("itemId") ?? "");
    if (!/^[0-9a-f-]{36}$/.test(itemId)) return { ok: false, error: "Ese plato todavía no está guardado. Guardá la carta primero." };
    const archivo = fd.get("foto");
    if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: "Elegí una foto antes de subir." };
    if (archivo.size > FOTO_ENTRADA_MAXIMA) return { ok: false, error: "La foto pesa demasiado. Probá con otra o sacala con menos calidad." };
    const procesada = await procesarFotoPlato(Buffer.from(await archivo.arrayBuffer()));
    if (!procesada.ok) return { ok: false, error: procesada.error };
    const guardada = await guardarFotoPlato(comercio.id, itemId, procesada.webp);
    if (!guardada.ok) return { ok: false, error: guardada.error };
    revalidatePath(`/portal/${encodeURIComponent(codigo)}`);
    revalidatePath(`/p/${encodeURIComponent(comercio.id)}`);
    return { ok: true, mensaje: "Foto guardada." };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionQuitarFotoPlatoPortal(codigo: string, comercioId: string, itemId: string): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarPagina(codigo, comercioId, { clave: "portal-foto", max: 40 });
    if (!/^[0-9a-f-]{36}$/.test(String(itemId))) return { ok: false, error: "Ese plato no existe." };
    await quitarFotoPlato(comercio.id, String(itemId));
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    revalidatePath(`/p/${encodeURIComponent(comercio.id)}`);
    return { ok: true, mensaje: "Foto quitada." };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionPublicarPaginaPortal(codigo: string, comercioId: string, publicar: boolean): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarPagina(codigo, comercioId);
    if (publicar) {
      const c = await getContenidoPagina(comercio.id, comercio.nombre);
      const hayAlgo = Boolean(c && (c.links.some((l) => l.activo) || c.carta.some((s) => s.activa && s.items.length > 0)));
      if (!hayAlgo) return { ok: false, error: "Agregá al menos un botón o un plato antes de publicar." };
    }
    await setPaginaPublicada(comercio.id, Boolean(publicar), comercio.nombre);
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    revalidatePath(`/p/${encodeURIComponent(comercio.id)}`);
    return { ok: true, mensaje: publicar ? "Tu página ya está publicada." : "Tu página quedó como borrador: ya no se ve en público." };
  } catch (e) {
    return errorPanel(e);
  }
}

/** La dueña o el dueño le manda un aviso a un grupo de su club. Todo lo importante (consentimiento, topes,
 * horario, texto) se vuelve a verificar en el servidor: lo que muestra la pantalla es solo una guía. */
export async function accionEnviarAvisoPortal(codigo: string, comercioId: string, segmento: string, texto: string): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-aviso");
    const actor = actorDeOperacion(await emailSesionPortal());
    const r = await enviarAvisoDelClub({ comercioId: comercio.id, texto, segmento, actor });
    if (!r.ok) return { ok: false, error: r.error };
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    const quedaron = r.afuera.sinPromos + r.afuera.porTope;
    return {
      ok: true,
      mensaje:
        `Aviso enviado a ${r.destinatarios} ${r.destinatarios === 1 ? "socio" : "socios"}.` +
        (quedaron > 0 ? ` ${quedaron} quedaron afuera: no aceptaron promociones o ya recibieron los avisos de este mes.` : ""),
    };
  } catch (e) {
    return errorPanel(e);
  }
}

// ---------- Avisos automáticos y link de campaña (migración 027) ----------
// Solo la dueña o el dueño (autorizarClub sin Caja). Cada cambio queda en eventos_loyalty con quién lo hizo.

export async function accionGuardarAvisosAutoPortal(
  codigo: string,
  comercioId: string,
  datos: { avisoSello: boolean; avisoExtranamos: boolean },
): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-ajustes");
    const avisoSello = datos?.avisoSello === true;
    const avisoExtranamos = datos?.avisoExtranamos === true;
    await guardarAvisosAutomaticos(comercio.id, { avisoSello, avisoExtranamos });
    const quien = actorDeOperacion(await emailSesionPortal());
    await registrarEventoLoyalty({ comercioId: comercio.id, tipo: "ajustes_club", detalle: `avisos:${avisoSello ? 1 : 0}${avisoExtranamos ? 1 : 0}:${quien}` }).catch(() => {});
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: "Avisos automáticos guardados." };
  } catch (e) {
    return errorPanel(e);
  }
}

export async function accionGuardarCampaniaPortal(
  codigo: string,
  comercioId: string,
  datos: { codigo: string; sellos: string; activa: boolean },
): Promise<ResultadoPanel> {
  try {
    const comercio = await autorizarClub(codigo, comercioId, "portal-ajustes");
    const quien = actorDeOperacion(await emailSesionPortal());
    if (datos?.activa !== true) {
      await guardarCampania(comercio.id, { codigo: null, sellos: 0 });
      await registrarEventoLoyalty({ comercioId: comercio.id, tipo: "ajustes_club", detalle: `campania:apagada:${quien}` }).catch(() => {});
      revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
      return { ok: true, mensaje: "Campaña apagada: el link deja de regalar sellos." };
    }
    const cod = codigoCampaniaValido(datos?.codigo);
    if (!cod) return { ok: false, error: "El nombre de la campaña va de 2 a 30 letras minúsculas, números o guiones (por ejemplo: instagram)." };
    const { meta, pv } = await metaDelClub(comercio.id);
    const programa = await getProgramaLoyalty(comercio.id);
    const bienvenida = Math.floor((programa?.puntosBienvenida ?? 0) / pv);
    const sellos = sellosCampaniaValidos(datos?.sellos, meta, bienvenida);
    if (sellos === null) {
      const max = meta > 0 ? meta - 1 - bienvenida : 11;
      return {
        ok: false,
        error: max < 1 ? "Con los sellos de bienvenida que ya regalás, la tarjeta nacería completa: bajá la bienvenida o subí la meta." : `Los sellos de regalo van de 1 a ${max}: la tarjeta no puede nacer completa.`,
      };
    }
    await guardarCampania(comercio.id, { codigo: cod, sellos });
    await registrarEventoLoyalty({ comercioId: comercio.id, tipo: "ajustes_club", detalle: `campania:${cod}:${sellos}:${quien}` }).catch(() => {});
    revalidatePath(`/portal/${encodeURIComponent(String(codigo))}`);
    return { ok: true, mensaje: "Campaña guardada." };
  } catch (e) {
    return errorPanel(e);
  }
}
