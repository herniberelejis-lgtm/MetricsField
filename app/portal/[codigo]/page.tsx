import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { permitir, limpiarVencidos, ipDelRequest } from "@/lib/ratelimit";
import {
  getClientePorCodigo,
  getSucursales,
  getTapsPorDiaPorSoporte,
  getTapsPorHoraSemana,
  getPiezaMasUsadaSemana,
  getLinks,
  getLogoActualizadoEn,
  getChecklist,
  getAudits,
  getResenas,
  resenasDeHoy,
  getTapsMesActual,
  fechaHoyCordoba,
  getBenchmarkMensual,
  getSeguimientoCompetencia,
  getCompetidores,
  sincronizarCompetidoresDeComercio,
  cargarDatosConclusiones,
  entradaConclusiones,
  entradaTablero,
  getUbicacionesZona,
  type TopPiezaSemana,
} from "@/lib/db";
import { urlMapaEstatico } from "@/lib/mapa";
import { armarConclusiones } from "@/lib/conclusiones";
import { armarTablero, combinarEntradas, marcadoresZona, rangoDe, RANGOS, type Rango } from "@/lib/tablero";
import type { ResumenLocal } from "@/components/portal/Tablero";
import Conclusiones from "@/components/portal/Conclusiones";
import { resenasApiHabilitada } from "@/lib/google-reviews";
import { businessProfileHabilitado } from "@/lib/gbp";
import { fetchResenasGooglePublicas } from "@/lib/places";
import { vistasMapaResenas, type ResenaParaSemaforo } from "@/lib/semaforo";
import { type LocalConResenasGoogle } from "@/components/portal/ResenasGoogle";
import { portalRequiereLoginGoogle, rolSesionPortal, tieneAccesoPortal } from "@/lib/portal-auth";
import { panelesVisibles, type RolPortal } from "@/lib/portal-roles";
import { oauthVerificado } from "@/lib/google-oauth";
import PortalGateGoogle from "./_components/PortalGateGoogle";
import { metricaActual, metricaAnterior } from "@/lib/types";
import { fmtMes } from "@/lib/format";
import { recomendacionDelMes } from "@/lib/recomendacion";
import { ritmoMensual, sanearHistorico } from "@/lib/historico";
import { waUrl } from "@/lib/whatsapp";
import { Card, PlanBadge } from "@/components/ui";
import { terminosFrecuentes } from "@/lib/keywords";
import { metricasPorEmpleado } from "@/lib/empleados";
import { type DetalleMes } from "@/components/EvolucionMensual";
import { comparativaMensual, mesSiguiente, primerMesComparable } from "@/lib/comparativa-competencia";
import { calcularResumenResenas } from "@/components/ResumenResenas";
import { type Prioridad } from "@/components/portal/CampanaAlertas";
import PortalShell, { type PortalNavEntry } from "@/components/portal/PortalShell";
import AnaliticaPortal from "@/components/portal/AnaliticaPortal";
import { heroDeCalificacion, MENSAJE_GOOGLE, construirNav, datoVisible, hrefRango } from "./_lib";
import PanelLoyalty from "./_components/PanelLoyalty";
import EquipoPortal from "@/components/portal/EquipoPortal";
import { getUsuariosPortal } from "@/lib/db";
import { comercioConLoyalty, origenLoyalty, walletAppleConfigurado, walletGoogleConfigurado } from "@/lib/loyalty";
import PanelTarjeta, { type CartelPrueba } from "./_components/PanelTarjeta";
import MisionesPanel, { type MisionVista } from "@/components/portal/MisionesPanel";
import { etiquetaMision, confirmaElCajero, usuarioDeRed, valorDeMision } from "@/lib/loyalty-misiones";
import PanelSeguimiento from "./_components/PanelSeguimiento";
import AvisosPanel from "@/components/portal/AvisosPanel";
import { avisosHabilitados, audienciasPosibles } from "@/lib/loyalty-avisos-envio";
import { getAvisosRecientes, contarAvisosLocal7d } from "@/lib/db/avisos";
import { MAX_AVISOS_LOCAL_7D, enHorarioDeAvisos } from "@/lib/loyalty-avisos";
import PanelCaja from "./_components/PanelCaja";
import ElegirLocal from "./_components/ElegirLocal";
import ClubPorLocal from "@/components/portal/ClubPorLocal";
import PanelInicio, { type ResumenClubInicio, type ResumenPaginaInicio } from "./_components/PanelInicio";
import EditorPagina from "@/components/pagina/EditorPagina";
import EditorCarta from "@/components/pagina/EditorCarta";
import { getContenidoPagina, getEstadisticasPagina, getTienePagina } from "@/lib/db/pagina";
import { ETIQUETAS_ORIGEN } from "@/lib/pagina";
import { getServicios } from "@/lib/db/servicios";
import { getSerieDiaria } from "@/lib/db/serie";
import { cambioDeCalificacion, cambioDeConteo } from "@/lib/comparar-periodos";
import { emailSesionPortal } from "@/lib/portal-auth";
import { clasificarSocios, cubosFrecuencia } from "@/lib/loyalty-seguimiento";
import { contarRegistrosCampania, getAjustesClub } from "@/lib/db/club-ajustes";
import AvisosAutomaticos from "@/components/portal/AvisosAutomaticos";
import { generarQrPng, urlPublicaDePagina, urlPublicaDeTap } from "@/lib/qr";
import { getActividadPorLocal, contarCumplimientosPorMision, getMisiones, getComparativaClub, contarRechazosCanje, getMovimientosCaja, getPremiosEntregados, contarTarjetasConError, getBeneficios, getPremiosMasCanjeados, getSeguimientoSocios, getToquesClub, getVisitasPorDiaSemana, getCanjesRecientes, getMetricasLoyalty, getProgramaLoyalty, getSociosLoyalty } from "@/lib/db/loyalty";
import PanelResumen from "./_components/PanelResumen";
import PanelResenas from "./_components/PanelResenas";
import PanelDispositivos from "./_components/PanelDispositivos";
import PanelEscaneos from "./_components/PanelEscaneos";
import PanelRating from "./_components/PanelRating";
import PanelCompetidores from "./_components/PanelCompetidores";
import PanelMes from "./_components/PanelMes";

export const dynamic = "force-dynamic";

const AGENCIA_WHATSAPP = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "";

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ codigo: string }>;
  searchParams: Promise<{ google?: string; sucursal?: string; rango?: string }>;
}) {
  const { codigo } = await params;
  const { google, sucursal: sucursalParam, rango: rangoParam } = await searchParams;

  // Límite por IP antes de tocar la base: el código de acceso es la única
  // credencial del portal (sin usuario/contraseña), así que frenar la
  // enumeración acá es la defensa que importa. Mismo resultado (404) que un
  // código inválido, para no confirmarle a quien enumera si pegó cerca.
  limpiarVencidos();
  const ip = ipDelRequest(await headers());
  // Quien ya tiene una sesión de Google firmada (solo la verificación de la firma, sin base)
  // no es quien enumera códigos: va con un presupuesto propio y amplio por cuenta. Si no,
  // cada sello de la Caja (que refresca la página dos veces) agotaba los 20 por IP y el
  // cajero, o varios que comparten el wifi del local, quedaban con una página 404 en plena
  // hora pico. Sin sesión sigue valiendo el límite estricto por IP.
  const emailSesion = await emailSesionPortal();
  const dentroDelLimite = emailSesion
    ? await permitir(`portal-sesion:${emailSesion}`, 600, 10 * 60_000)
    : await permitir(`portal-codigo:${ip}`, 20, 10 * 60_000);
  if (!dentroDelLimite) notFound();

  const crudo = await getClientePorCodigo(codigo);
  if (!crudo || crudo.estado === "baja") notFound();
  // El cliente ve el histórico saneado: un mes que leyó otra ficha de
  // Google no puede ensuciar promedios, tabla ni gráficos (lib/historico.ts).
  const c = { ...crudo, historico: sanearHistorico(crudo.historico) };

  // Gate de Google: solo si el ADMIN cargó al menos un email autorizado
  // para este comercio (portal_usuarios) — sin ninguno, el portal sigue
  // abriendo solo con el código, como siempre. Siempre contra la cuenta
  // raíz `c` (una sucursal nunca tiene su propio gate).
  // Rol de quien mira: la dueña o el dueño ve todo; un empleado, solo la Caja.
  // Sin gate de Google (portal que todavía abre solo con el código) rige lo de siempre.
  let rolPortal: RolPortal = "dueno";
  let portalConLogin = false;
  if (await portalRequiereLoginGoogle(c.id)) {
    portalConLogin = true;
    if (!(await tieneAccesoPortal(c.id))) {
      return <PortalGateGoogle codigo={codigo} error={google} />;
    }
    rolPortal = (await rolSesionPortal(c.id)) ?? "dueno";
  }

  // Multi-sucursal: `c` es siempre la CUENTA (identidad del portal, código
  // de acceso, plan, facturación) — y también, ella misma, el local
  // original (así nació antes de tener sucursales: su propio Google Place
  // ID, historial, reseñas). Las sucursales son locales nuevos que cuelgan
  // de esa cuenta. `ubicaciones` junta ambas cosas para el selector.
  //
  // Con más de un local, el estado por defecto (sin `?sucursal=`, o con
  // `?sucursal=todos`) es el COMBINADO de todos — antes el default caía en
  // la cuenta raíz sola, y no había forma de ver el total sin ir clic a
  // clic por cada local. Elegir un local puntual (`?sucursal=<id>`,
  // cualquiera, incluida la cuenta raíz) hace drill-down a su detalle,
  // exactamente como antes.
  const sucursales = (await getSucursales(c.id)).map((s) => ({
    ...s,
    historico: sanearHistorico(s.historico),
  }));
  const ubicaciones = [c, ...sucursales];
  const modoTodos = sucursales.length > 0 && (!sucursalParam || sucursalParam === "todos");
  const activo = modoTodos
    ? c
    : (ubicaciones.find((u) => u.id === sucursalParam) ?? c);

  const gbpConectado = Boolean(activo.googleConectadoEn);
  const diasConectado = activo.googleConectadoEn
    ? Math.floor((Date.now() - new Date(activo.googleConectadoEn).getTime()) / (1000 * 60 * 60 * 24))
    : null;
  // Sin oauthVerificado(), la app sigue en modo Prueba de Google y el
  // refresh token vence de verdad cada ~7 días — con la verificación hecha,
  // este aviso ya no aplica nunca, sin importar cuántos días pasaron.
  const gbpPorVencer = !oauthVerificado() && diasConectado !== null && diasConectado >= 6;
  // Sin la API de Business Profile aprobada, "en un rato vas a ver visitas
  // y llamadas" sería falso: la conexión queda hecha, los datos llegan cuando
  // Google la habilite.
  const mensajeGoogle =
    google === "conectado" && !businessProfileHabilitado()
      ? {
          texto:
            "Conectaste tu cuenta de Google. Las visitas y llamadas de tu ficha van a aparecer acá apenas Google habilite la integración.",
          tono: "ok" as const,
        }
      : google
        ? MENSAJE_GOOGLE[google]
        : null;

  const [
    tapsPorDiaSoporte,
    horasSemana,
    piezaMasUsada,
    links,
    checklist,
    audits,
    resenas,
    benchmark,
    datosConclusiones,
  ] = await Promise.all([
      getTapsPorDiaPorSoporte(activo.id, 14),
      getTapsPorHoraSemana(activo.id),
      getPiezaMasUsadaSemana(activo.id),
      getLinks(activo.id),
      getChecklist(activo.id),
      getAudits(activo.id),
      getResenas(activo.id),
      getBenchmarkMensual(activo.id),
      // Las conclusiones son de UN local: en el combinado no se calculan.
      modoTodos ? Promise.resolve(null) : cargarDatosConclusiones(activo),
    ]);

  const m = metricaActual(activo);
  const prev = metricaAnterior(activo);
  const esPremium = c.plan === "Premium";
  const recomendacion = m ? recomendacionDelMes(c, m, prev) : null;

  const checklistHechos = checklist.filter((i) => i.hecho).length;
  const checklistPct = checklist.length
    ? Math.round((checklistHechos / checklist.length) * 100)
    : 0;
  const ultimosAudits = audits.slice(0, 3);

  // Drill-down por mes calculado en el servidor: por cada mes del histórico,
  // los temas recurrentes de las reseñas con texto de ese mes. El texto
  // crudo nunca se manda al cliente: solo viaja el agregado.
  const detalleMensual: Record<string, DetalleMes> = {};
  for (const h of activo.historico) {
    const textos = resenas
      .filter((r) => r.fecha.startsWith(h.mes))
      .map((r) => r.texto)
      .filter((t) => t && t.trim().length > 0);
    detalleMensual[h.mes] = {
      terminos: terminosFrecuentes(textos),
      nResenasTexto: textos.length,
    };
  }

  const resenasAutomaticas = resenas.filter((r) => r.publicadaAutomaticamente).slice(0, 5);

  // Personal: taps reales de cada tarjeta NFC personal (links.nombreEmpleado)
  // + menciones de su nombre en el texto de las reseñas de este local. Los
  // taps son exactos; las menciones son un proxy, no atribución exacta
  // (ver lib/empleados.ts).
  const personalEmpleados = metricasPorEmpleado(
    resenas,
    links.map((l) => ({ nombreEmpleado: l.nombreEmpleado, taps: l.taps })),
  );

  // Mes a mes contra la competencia: reseñas captadas en cada mes y
  // calificación al cierre (lib/comparativa-competencia.ts). Las fotos de la
  // competencia y las métricas propias usan el mes en UTC (el del cron).
  const mesEnCursoUtc = new Date().toISOString().slice(0, 7);
  const comparativas = comparativaMensual(benchmark, activo.historico, mesEnCursoUtc);
  // "Tus conclusiones" (lib/conclusiones.ts): cruces de cartel, reseñas y
  // competencia de este local. Se calcula en el servidor y al cliente solo
  // viajan las frases y los agregados, nunca el texto de las reseñas.
  const conclusiones = datosConclusiones
    ? armarConclusiones(entradaConclusiones(activo, datosConclusiones))
    : null;
  // El tablero del Resumen (lib/tablero.ts): mismos datos que las
  // conclusiones, del período elegido (?rango=7|28|90) contra el anterior.
  const rango = rangoDe(rangoParam);
  const tableroLocal = datosConclusiones ? armarTablero(entradaTablero(activo, datosConclusiones, rango)) : null;

  // "Todos" (más de un local): el tablero de todos juntos y, arriba, un
  // adelanto de cada local con sus números clave y su conclusión principal.
  const porLocal = modoTodos
    ? await Promise.all(
        ubicaciones.map(async (u) => {
          const datos = await cargarDatosConclusiones(u);
          const entrada = entradaTablero(u, datos, rango);
          return { u, entrada, tablero: armarTablero(entrada), conclusiones: armarConclusiones(entradaConclusiones(u, datos)) };
        }),
      )
    : null;
  const tablero = porLocal
    ? armarTablero(combinarEntradas(porLocal.map((l) => ({ nombre: l.u.nombre, entrada: l.entrada }))))
    : tableroLocal;
  const resumenLocales: ResumenLocal[] | null = porLocal
    ? (() => {
        const toquesDe = (t: (typeof porLocal)[number]["tablero"]) =>
          t.kpis.find((k) => k.id === "toques")?.serie?.actual.reduce((a, n) => a + n, 0) ?? 0;
        const totalToques = porLocal.reduce((a, l) => a + toquesDe(l.tablero), 0);
        const metricas: [string, string][] = [
          ["vistas", "Te vieron en Google"],
          ["llegar", "Cómo llegar"],
          ["toques", "Toques al cartel"],
          ["resenas", "Reseñas nuevas"],
        ];
        return porLocal.map(({ u, tablero: t, conclusiones: cs }) => {
          const kpi = (id: string) => t.kpis.find((k) => k.id === id);
          const principal = cs.cuesta[0] ? { titulo: cs.cuesta[0].titulo, bien: false } : cs.funciona[0] ? { titulo: cs.funciona[0].titulo, bien: true } : null;
          return {
            id: u.id,
            nombre: u.nombre,
            href: hrefRango(c.codigoAcceso, u.id, rango),
            calificacion: kpi("calificacion")?.valor ?? null,
            totalResenas: u.resenasGoogle ?? null,
            metricas: metricas.map(([id, label]) => ({ label, valor: kpi(id)?.valor ?? null, delta: kpi(id)?.delta ?? null })),
            parteToques: totalToques > 0 ? toquesDe(t) / totalToques : null,
            conclusion: principal,
            enCamino: cs.pendientes.filter((p) => p.tipo === "en_camino").length,
          };
        });
      })()
    : null;
  // Mapa de la zona (Google Maps Static API): solo con la clave cargada y
  // con la ubicación del local y de algún competidor (lib/db/ubicaciones.ts).
  const claveMapa = process.env.GOOGLE_MAPS_STATIC_KEY;
  const mapaZona =
    tableroLocal && claveMapa
      ? await (async () => {
          const u = await getUbicacionesZona(activo.id);
          const marcadores = marcadoresZona(u.propio, u.competidores, tableroLocal.competencia);
          if (marcadores.length === 0) return null;
          return {
            url: urlMapaEstatico(
              marcadores.map((m) => ({ lat: m.lat, lng: m.lng, etiqueta: m.etiqueta ?? undefined, propio: m.propio })),
              { key: claveMapa, secreto: process.env.GOOGLE_MAPS_STATIC_FIRMA || undefined },
            ),
            marcadores: marcadores.map(({ etiqueta, nombre, propio }) => ({ etiqueta, nombre, propio })),
          };
        })()
      : null;
  const hrefsRango = Object.fromEntries(
    RANGOS.map((r) => [r, hrefRango(c.codigoAcceso, modoTodos ? null : (sucursalParam ?? null), r)]),
  ) as Record<Rango, string>;
  const primerMesComparativa =
    comparativas.length > 0 ? null : (primerMesComparable(benchmark) ?? mesSiguiente(mesEnCursoUtc));

  const diasConTaps = [...new Set(tapsPorDiaSoporte.map((d) => d.fecha))].sort();
  const labelsTaps = diasConTaps.map((d) => d.slice(5).replace("-", "/"));
  const nfcPorDia = diasConTaps.map((d) => tapsPorDiaSoporte.find((x) => x.fecha === d)?.nfc ?? 0);
  const qrPorDia = diasConTaps.map((d) => tapsPorDiaSoporte.find((x) => x.fecha === d)?.qr ?? 0);

  const linksConTaps = [...links].sort((a, b) => b.taps - a.taps);
  const totalTapsNfc = links.filter((l) => l.tipo === "nfc").reduce((acc, l) => acc + l.taps, 0);
  const totalTapsQr = links.filter((l) => l.tipo === "qr" || l.tipo === "ambos").reduce((acc, l) => acc + l.taps, 0);
  const tieneSoporteQr = links.some((l) => l.tipo === "qr" || l.tipo === "ambos");

  // "fecha" en resenas es DATE (sin hora, ver db/schema.sql) — comparamos
  // contra la fecha de hoy en el mismo formato que ya usa fechaISO() en
  // lib/db.ts, para que "hoy" siempre coincida con lo que guardó el sync.
  // `totalTapsHistorico` (de acá para abajo) queda SIEMPRE scopeado a
  // `activo` — lo usan Dispositivos y Escaneos, que siguen siendo detalle
  // de un solo local aunque el Resumen esté en modo combinado (si no, el
  // número de arriba de esas pestañas no coincidiría con la tabla de abajo,
  // que sigue mostrando solo los dispositivos de `activo`).
  const totalTapsHistorico = links.reduce((acc, l) => acc + l.taps, 0);

  // Totales SOLO para el Resumen: en modo combinado, se suman taps/reseñas
  // de TODOS los locales — reseñas nuevas salen de `historico` que cada
  // Cliente ya trae cargado (sin queries extra); taps y "reseñas hoy" sí
  // necesitan traer los links/reseñas de cada sucursal aparte.
  let resenasNuevasMesTotal = m?.resenasNuevas ?? 0;

  // Alcance en Google (Business Profile Performance API): visitas al
  // perfil, llamadas y clics "cómo llegar" del mes en curso — solo existe
  // por local si ESE local conectó su propia cuenta (ver
  // sincronizarRendimiento en lib/db/google-sync.ts). En combinado se suma
  // lo que haya de cada uno; `conexionGoogle` es true si AL MENOS uno de
  // los locales conectó, para decidir si mostrar los números o la
  // invitación a conectar.
  let visitasPerfilTotal = m?.visitasPerfil ?? 0;
  let llamadasTotal = m?.llamadas ?? 0;
  let comoLlegarTotal = m?.clicsComoLlegar ?? 0;

  // Reseñas combinadas: en modo "Todos" la pestaña Reseñas (y el resumen de
  // quejas del Resumen) tienen que ver TODAS las reseñas de la cuenta, no
  // solo las de la cuenta raíz — antes de esto, un cliente con reseñas
  // cargadas únicamente en una sucursal veía la pestaña Reseñas directamente
  // desaparecida al mirar el combinado (ver el `if` que la ocultaba más
  // abajo, ahora sacado). Reordenamos por fecha DESC después de concatenar
  // porque cada array llega ordenado por su cuenta, no en conjunto.
  let resenasCombinadas = resenas;

  // Taps por hora (heatmap) y "pieza más usada": igual que todo lo de
  // arriba, en combinado se suman/comparan entre todos los locales. La
  // grilla hora×día se suma celda a celda (misma fecha, mismo huso ya
  // resuelto en la consulta); la mejor pieza se elige por mayor taps de la
  // semana, con el nombre del local para desambiguar si hay más de uno.
  let horasSemanaCombinado = horasSemana;
  let mejorPieza: (TopPiezaSemana & { local?: string }) | null = piezaMasUsada;

  if (modoTodos && sucursales.length > 0) {
    const deLasSucursales = await Promise.all(
      sucursales.map(async (s) => {
        const [resenasS, horasS, piezaS] = await Promise.all([
          getResenas(s.id),
          getTapsPorHoraSemana(s.id),
          getPiezaMasUsadaSemana(s.id),
        ]);
        return { s, resenasS, horasS, piezaS };
      }),
    );
    if (mejorPieza) mejorPieza = { ...mejorPieza, local: activo.nombre };
    for (const { s, resenasS, horasS, piezaS } of deLasSucursales) {
      resenasNuevasMesTotal += metricaActual(s)?.resenasNuevas ?? 0;
      const ms = metricaActual(s);
      visitasPerfilTotal += ms?.visitasPerfil ?? 0;
      llamadasTotal += ms?.llamadas ?? 0;
      comoLlegarTotal += ms?.clicsComoLlegar ?? 0;
      resenasCombinadas = resenasCombinadas.concat(resenasS);
      horasSemanaCombinado = horasSemanaCombinado.map((dia) => {
        const diaS = horasS.find((x) => x.fecha === dia.fecha);
        return diaS ? { fecha: dia.fecha, horas: dia.horas.map((v, h) => v + diaS.horas[h]) } : dia;
      });
      if (piezaS && (!mejorPieza || piezaS.taps > mejorPieza.taps)) {
        mejorPieza = { ...piezaS, local: s.nombre };
      }
    }
    resenasCombinadas = [...resenasCombinadas].sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  // Reseñas de hoy: del total público de Google (ver resenasDeHoy), no de
  // la tabla `resenas`, que sin la API de reseñas aprobada solo se llena a
  // mano — por eso antes daba 0 aunque entraran reseñas reales. null si
  // ningún local tiene place_id: el portal no muestra un 0 inventado.
  const localesDelResumen = modoTodos ? ubicaciones : [activo];
  const resenasHoyPorLocal = await Promise.all(
    localesDelResumen.map((u) => resenasDeHoy(u.id, u.googlePlaceId)),
  );
  const resenasHoyConDato = resenasHoyPorLocal.filter((n): n is number => n !== null);
  const resenasHoy =
    resenasHoyConDato.length > 0 ? resenasHoyConDato.reduce((acc, n) => acc + n, 0) : null;

  // Taps del mes en curso (todos los locales del Resumen) — para "reseñas
  // por cada 10 taps": cuánto convierte el cartel.
  const tapsMes = (await Promise.all(localesDelResumen.map((u) => getTapsMesActual(u.id)))).reduce(
    (acc, n) => acc + n,
    0,
  );

  // Proyección de reseñas nuevas a fin de mes: el número del mes sale de la
  // foto que saca el cron cada medianoche, así que cubre hasta ayer. Solo
  // si esa foto es del mes en curso y ya pasaron unos días (antes, una
  // proyección no dice nada).
  const proyeccionMes = (() => {
    const ahora = new Date();
    const mesHoy = fechaHoyCordoba(ahora).slice(0, 7);
    if (localesDelResumen.some((u) => metricaActual(u)?.mes !== mesHoy)) return null;
    const dia = Number(fechaHoyCordoba(ahora).slice(8, 10));
    if (dia < 6) return null;
    const [anio, mes] = mesHoy.split("-").map(Number);
    const diasDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    const valor = Math.round((resenasNuevasMesTotal / (dia - 1)) * diasDelMes);
    const anteriores = localesDelResumen.map((u) => {
      const p = metricaAnterior(u);
      return p && !p.nuevasSinDato ? p.resenasNuevas : undefined;
    });
    const mesPasado = anteriores.every((n) => typeof n === "number")
      ? anteriores.reduce((acc: number, n) => acc + (n ?? 0), 0)
      : null;
    return { valor, mesPasado };
  })();

  // "Reseñas negativas" y "Sugerencias repetidas" necesitan el texto y las
  // estrellas de cada reseña: solo existen con la API de reseñas de Google
  // o con reseñas cargadas a mano. Sin ninguna de las dos, no se muestran.
  const hayResenasDetalladas = resenasApiHabilitada() || resenasCombinadas.length > 0;

  // Sin reseñas detalladas, la pestaña Reseñas muestra las públicas de
  // Google (Places, hasta 5 por local, en vivo — no se guardan). Solo se
  // piden en ese caso: el campo `reviews` es la SKU más cara de Places.
  let resenasGoogle: LocalConResenasGoogle[] | null = null;
  if (!hayResenasDetalladas) {
    const porLocal = await Promise.all(
      localesDelResumen.map(async (u) => {
        const r = u.googlePlaceId ? await fetchResenasGooglePublicas(u.googlePlaceId) : null;
        return r ? { comercioId: u.id, nombre: u.nombre, ...r } : null;
      }),
    );
    const conDatos = porLocal.filter((x): x is LocalConResenasGoogle => x !== null);
    resenasGoogle = conDatos.length > 0 ? conDatos : null;
  }

  // Semáforo y mapa por hora de "Mi Rating" (del local activo): con reseñas
  // completas, sobre todas; si no, sobre las públicas que muestra Google.
  const semaforoFuente: "todas" | "google" = hayResenasDetalladas ? "todas" : "google";
  const resenasSemaforo: ResenaParaSemaforo[] = hayResenasDetalladas
    ? resenas.map((r) => ({
        estrellas: r.estrellas,
        fecha: r.creadoEn ?? `${r.fecha}T12:00:00-03:00`,
        cuando: new Date(`${r.fecha}T12:00:00`).toLocaleDateString("es-AR"),
      }))
    : (resenasGoogle?.find((l) => l.comercioId === activo.id)?.resenas ?? []).map((r) => ({
        estrellas: r.estrellas,
        fecha: r.fecha,
        cuando: r.haceCuanto,
      }));
  // Mapa de calor (día de la semana × hora) sobre las reseñas del mes o las
  // últimas 100. Solo con reseñas completas y con hora exacta: con las 5 que
  // elige Google por relevancia mostraría un patrón que no existe.
  const vistasMapa = hayResenasDetalladas
    ? vistasMapaResenas(
        resenas
          // Hora real: la del sync de Google, o la que cargó el equipo a mano.
          // Una carga manual sin hora guarda el momento de la carga (no el de
          // la reseña) y cae en otro día: esas quedan afuera.
          .filter(
            (r) =>
              r.plataforma === "google" &&
              r.creadoEn &&
              (r.origenGoogleId !== null || fechaHoyCordoba(new Date(r.creadoEn)) === r.fecha),
          )
          .map((r) => ({ estrellas: r.estrellas, fecha: r.creadoEn })),
      )
    : [];

  const resenasPendientesCombinadas = resenasCombinadas.filter((r) => r.estado === "nueva");
  const resenasNegativasTotal = resenasCombinadas.filter((r) => r.estrellas <= 3).length;
  const resumenResenasCombinado = calcularResumenResenas(resenasCombinadas);

  const conexionGoogle = modoTodos
    ? ubicaciones.some((u) => Boolean(u.googleConectadoEn))
    : gbpConectado;

  // Ritmo de reseñas nuevas por mes: solo meses completos y con dato (el
  // mes en curso y el primero medido no cuentan — ver lib/historico.ts).
  const ritmo = ritmoMensual(activo.historico, fechaHoyCordoba().slice(0, 7));

  const {
    rating: ratingHero,
    totalResenas: resenasHero,
  } = heroDeCalificacion(activo);

  // Competencia cargada para ESTE local — no tiene sentido combinarla entre
  // locales (la competencia de un barrio no es la de otro), así que solo se
  // trae cuando se está viendo un local puntual. Se sincroniza acá mismo
  // (on-demand, cuando el cliente entra a ver su portal) en vez de depender
  // únicamente del cron diario — sincronizarCompetidoresDeComercio no vuelve
  // a pegarle a Google si ya se actualizó hace poco, así que entrar varias
  // veces seguidas no gasta cuota de más.
  const competidoresLive = modoTodos
    ? []
    : await (async () => {
        await sincronizarCompetidoresDeComercio(activo.id);
        return getCompetidores(activo.id);
      })();

  // "Desde que los seguimos": punto de partida guardado el primer día que se
  // mira la competencia. El propio solo cuenta si ya trae datos de Google —
  // un 0 sin Place ID haría que, al cargarlo, aparezcan miles de "captadas".
  const seguimientoCompetencia =
    modoTodos || competidoresLive.length === 0
      ? null
      : await getSeguimientoCompetencia(
          activo.id,
          {
            propio: {
              total: activo.googlePlaceId && ratingHero !== null ? resenasHero : null,
              rating: ratingHero,
            },
            competidores: competidoresLive.map((comp) => ({
              id: comp.id,
              nombre: comp.nombre,
              total: comp.totalResenas,
              rating: comp.rating,
            })),
          },
          fechaHoyCordoba(),
        );

  const posicionCompetencia = (() => {
    if (modoTodos || ratingHero === null) return null;
    const ratingsCompetencia = competidoresLive
      .map((comp) => comp.rating)
      .filter((r): r is number => r !== null);
    if (ratingsCompetencia.length === 0) return null;
    const mejores = ratingsCompetencia.filter((r) => r > ratingHero).length;
    return { puesto: mejores + 1, total: ratingsCompetencia.length + 1 };
  })();

  // Lo que corre arriba de todo: acciones pendientes reales del dueño,
  // ordenadas por urgencia. Todo lo demás del portal es "mirar" — esto es
  // lo único que hay que "hacer", así que va primero pase lo que pase.
  const prioridades: Prioridad[] = [];
  if (resenasPendientesCombinadas.length > 0) {
    prioridades.push({
      texto: `${resenasPendientesCombinadas.length} reseña${resenasPendientesCombinadas.length === 1 ? "" : "s"} esperando tu respuesta`,
      href: "#resenas",
      tono: "urgente",
    });
  }
  // Mientras Google no apruebe Business Profile, conectarlo no trae nada:
  // ni los avisos ni el botón del header (ver lib/gbp.ts).
  const conBusinessProfile = businessProfileHabilitado();
  if (conBusinessProfile && gbpPorVencer) {
    prioridades.push({
      texto: "El permiso de Google vence pronto — reconectá para no cortar la sincronización",
      href: "#rating",
      tono: "atencion",
    });
  }
  if (conBusinessProfile && !gbpConectado) {
    prioridades.push({
      texto: "Conectá tu Google Business Profile para automatizar visitas y llamadas",
      href: "#rating",
      tono: "info",
    });
  }

  // Club de beneficios (Loyalty) del local activo: solo si el módulo está
  // prendido, el local lo tiene contratado y su programa está activo.
  // Si algo de Loyalty falla (ej. la migración no corrió en esta base), el
  // portal sigue andando sin la pestaña: nunca romper Reviews por Loyalty.
  const loyalty = await comercioConLoyalty(activo.id).catch(() => null);

  // Servicios de la cuenta (reseñas, club o los dos). Quien tiene solo el club ve el portal sin
  // reseñas, pero si el club no está disponible en este momento (módulo apagado) se muestran las
  // reseñas: el portal nunca queda vacío.
  const servicios = await getServicios(c.id).catch(() => ({ resenas: true, club: false }));
  const conResenas = servicios.resenas || !loyalty;
  // Connect: el servicio se contrata en la cuenta. Si algo falla (migración 023 sin correr), el portal sigue sin la sección.
  const conPagina = await getTienePagina(c.id).catch(() => false);

  const nav: PortalNavEntry[] = construirNav({
    resenasPendientes: resenasPendientesCombinadas.length,
    conLoyalty: Boolean(loyalty),
    conResenas,
    conPagina,
  });

  const panels: Record<string, ReactNode> = {};

  panels.resumen = (
    <PanelResumen
      mensajeGoogle={mensajeGoogle}
      modoTodos={modoTodos}
      resenasHoy={resenasHoy}
      resenasNuevasMes={resenasNuevasMesTotal}
      tapsMes={tapsMes}
      proyeccionMes={proyeccionMes}
      resenasNegativas={resenasNegativasTotal}
      hayResenasDetalladas={hayResenasDetalladas}
      horasSemana={horasSemanaCombinado}
      piezaMasUsada={mejorPieza}
      posicionCompetencia={posicionCompetencia}
      visitasPerfil={visitasPerfilTotal}
      llamadas={llamadasTotal}
      comoLlegar={comoLlegarTotal}
      conexionGoogle={conexionGoogle}
      ubicaciones={ubicaciones}
      activoId={activo.id}
      activoNombre={activo.nombre}
      codigoAcceso={c.codigoAcceso}
      temasRecurrentes={resumenResenasCombinado.temasRecurrentes}
      tablero={tablero}
      conclusiones={conclusiones}
      hrefsRango={hrefsRango}
      totalResenas={
        modoTodos ? ubicaciones.reduce((a, u) => a + (u.resenasGoogle ?? 0), 0) : (activo.resenasGoogle ?? resenasHero)
      }
      mapaZona={mapaZona}
      locales={resumenLocales}
      competidoresHoy={
        modoTodos || competidoresLive.length === 0
          ? null
          : [
              { nombre: activo.nombre, rating: ratingHero, total: resenasHero, esPropio: true },
              ...competidoresLive.map((comp) => ({ nombre: comp.nombre, rating: comp.rating, total: comp.totalResenas, esPropio: false })),
            ].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.total ?? 0) - (a.total ?? 0))
      }
    />
  );

  // Todas las conclusiones, con su gráfico y "cómo lo calculamos": el
  // Resumen muestra las principales en su panel lateral y "Ver más" trae
  // acá. Son de un local: en el combinado se elige uno.
  panels.conclusiones = conclusiones ? (
    <Conclusiones datos={conclusiones} />
  ) : (
    <section className="rounded-[24px] bg-[#111111] px-6 py-8 text-white sm:px-10 sm:py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">Tus conclusiones · por local</p>
      <p className="mt-5 text-xl font-bold leading-snug sm:text-2xl">
        Lo que Google no te muestra se calcula local por local. Elegí un local para verlas.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        {ubicaciones.map((u) => (
          <a
            key={u.id}
            href={`/portal/${c.codigoAcceso}?sucursal=${u.id}#conclusiones`}
            className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-200"
          >
            {u.nombre} →
          </a>
        ))}
      </div>
    </section>
  );

  // Gestión de reseñas: el dueño edita/aprueba (o aprueba todas de una) la
  // respuesta sugerida para sus reseñas de Google, sin depender del equipo
  // de MetricsField. Siempre se arma, aunque no haya ninguna reseña
  // cargada todavía — antes desaparecía del menú en ese caso (pasaba de
  // verdad con clientes reales sin reseñas tipeadas a mano en el CRM), lo
  // cual confundía más que mostrar el estado vacío. En modo combinado
  // muestra las reseñas de TODOS los locales (resenasCombinadas), con el
  // mismo selector de local que Resumen para poder acotar a uno solo.
  // Personal vive acá también (antes era su propio ítem de menú): son
  // menciones dentro del texto de las reseñas.
  panels.resenas = (
    <PanelResenas
      resenasPendientes={resenasPendientesCombinadas}
      resenasAutomaticas={resenasAutomaticas}
      resumenResenas={resumenResenasCombinado}
      personalEmpleados={personalEmpleados}
      modoTodos={modoTodos}
      ubicaciones={ubicaciones}
      activoId={activo.id}
      activoNombre={activo.nombre}
      codigoAcceso={c.codigoAcceso}
      comercioId={activo.id}
      autoResponderPositivas={activo.autoResponderPositivas}
      autoResponderUmbral={activo.autoResponderUmbral}
      tonoMarca={c.tonoMarca}
      hayResenasDetalladas={hayResenasDetalladas}
      resenasGoogle={resenasGoogle}
    />
  );

  panels.dispositivos = (
    <PanelDispositivos
      linksConTaps={linksConTaps}
      codigoAcceso={c.codigoAcceso}
      comercioId={activo.id}
      tieneSoporteQr={tieneSoporteQr}
      totalTapsHistorico={totalTapsHistorico}
    />
  );

  panels.escaneos = (
    <PanelEscaneos
      totalTapsHistorico={totalTapsHistorico}
      tieneSoporteQr={tieneSoporteQr}
      totalTapsNfc={totalTapsNfc}
      totalTapsQr={totalTapsQr}
      diasConTaps={diasConTaps}
      labelsTaps={labelsTaps}
      nfcPorDia={nfcPorDia}
      qrPorDia={qrPorDia}
      codigoAcceso={c.codigoAcceso}
      comercioId={activo.id}
    />
  );

  panels.rating = (
    <PanelRating
      gbpConectado={gbpConectado}
      diasConectado={diasConectado}
      gbpPorVencer={gbpPorVencer}
      codigoAcceso={c.codigoAcceso}
      comercioId={activo.id}
      ratingHero={ratingHero}
      resenasHero={resenasHero}
      historico={activo.historico}
      vistasMapa={vistasMapa}
      resenasSemaforo={resenasSemaforo}
      semaforoFuente={semaforoFuente}
      ritmoMensual={ritmo?.promedio ?? 0}
      metaExacta={conclusiones?.meta ?? null}
    />
  );

  // Siempre hay pestaña de Competidores: aunque no tenga ninguno, desde acá
  // el cliente suma el primero.
  panels.competidores = (
    <PanelCompetidores
      competidores={competidoresLive}
      nombreLocal={activo.nombre}
      ratingLocal={ratingHero}
      resenasLocal={resenasHero}
      comparativas={comparativas}
      primerMesComparable={primerMesComparativa}
      seguimiento={seguimientoCompetencia}
      modoTodos={modoTodos}
      ubicaciones={ubicaciones}
      activoId={activo.id}
      codigoAcceso={c.codigoAcceso}
      puedeAgregar={Boolean(process.env.GOOGLE_PLACES_API_KEY)}
    />
  );

  let resumenClub: ResumenClubInicio | null = null;
  if (loyalty) {
    // El club es de la CUENTA (la marca): todo lo que sigue se lee y se escribe sobre el club, esté elegido un local o la vista global.
    const clubId = loyalty.comercio.id;
    const [metricasLoyalty, sociosLoyalty, canjesLoyalty, beneficiosLoyalty, programaLoyalty] = await Promise.all([
      getMetricasLoyalty(clubId),
      getSociosLoyalty(clubId),
      getCanjesRecientes(clubId),
      getBeneficios(clubId),
      getProgramaLoyalty(clubId),
    ]);
    // Tarjeta del club (constructor + prueba). El premio de la meta es el
    // beneficio activo más barato; sin ninguno se ofrece un borrador.
    const activosLoyalty = beneficiosLoyalty.filter((b) => b.activo).sort((a, b) => a.costoPuntos - b.costoPuntos);
    // El premio de la meta es el final más barato; el intermedio (si hay) es una parada en el camino.
    const principal = activosLoyalty.find((b) => !b.intermedio) ?? null;
    const intermedioActivo = activosLoyalty.find((b) => b.intermedio) ?? null;
    const prog = programaLoyalty ?? loyalty.programa;
    const [versionLogo, erroresTarjeta] = await Promise.all([getLogoActualizadoEn(clubId), contarTarjetasConError(clubId).catch(() => 0)]);
    const origen = await origenLoyalty();
    const cartelesPrueba: CartelPrueba[] = await Promise.all(
      links
        .filter((l) => l.activo && l.destino === "loyalty")
        .slice(0, 4)
        .map(async (l) => {
          const url = urlPublicaDeTap(l.id, origen);
          const png = await generarQrPng(url).catch(() => null);
          return {
            id: l.id,
            etiqueta: l.etiqueta,
            soporte: l.tipo === "nfc" ? "Chip NFC" : l.tipo === "qr" ? "Código QR" : "NFC y QR",
            url,
            qr: png ? `data:image/png;base64,${png.toString("base64")}` : null,
          };
        }),
    );
    // El link del club y su QR: la puerta de entrada que no depende de que haya un cartel armado.
    const linkDelClub = `${origen}/l/${encodeURIComponent(clubId)}`;
    const qrDelClub = await generarQrPng(linkDelClub).catch(() => null);
    // Ajustes del club (migración 027): avisos automáticos y campaña. Sin la migración, todo apagado.
    const ajustesClub = await getAjustesClub(clubId).catch(() => null);
    const registrosCampania = ajustesClub?.campaniaCodigo ? await contarRegistrosCampania(clubId, ajustesClub.campaniaCodigo).catch(() => 0) : 0;
    panels.tarjeta = (
      <PanelTarjeta
        codigoAcceso={c.codigoAcceso}
        comercioId={clubId}
        nombreLocal={loyalty.comercio.nombre}
        linkClub={linkDelClub}
        qrClub={qrDelClub ? `data:image/png;base64,${qrDelClub.toString("base64")}` : null}
        inicial={{
          color: prog.colorMarca,
          icono: prog.iconoSello,
          premio: principal?.nombre ?? "",
          sellosMeta: principal ? Math.min(12, Math.max(2, Math.ceil(principal.costoPuntos / Math.max(1, prog.puntosPorVisita)))) : 8,
          sellosBienvenida: Math.min(11, Math.floor(prog.puntosBienvenida / Math.max(1, prog.puntosPorVisita))),
          intermedio: intermedioActivo?.nombre ?? "",
          sellosIntermedio: intermedioActivo ? Math.ceil(intermedioActivo.costoPuntos / Math.max(1, prog.puntosPorVisita)) : 0,
        }}
        puntosPorVisita={prog.puntosPorVisita}
        tieneLogo={loyalty.comercio.tieneLogo}
        logoSrc={loyalty.comercio.tieneLogo ? `/api/loyalty/logo/${encodeURIComponent(clubId)}?v=${versionLogo ?? 0}` : null}
        tienePremio={Boolean(principal)}
        googleConectado={walletGoogleConfigurado()}
        claseGoogle={Boolean(prog.googleClassId)}
        appleListo={walletAppleConfigurado()}
        tarjetasConError={erroresTarjeta}
        carteles={cartelesPrueba}
        linkCartel={`/portal/${encodeURIComponent(c.codigoAcceso)}/cartel/${encodeURIComponent(activo.id)}`}
        campania={{ codigo: ajustesClub?.campaniaCodigo ?? null, sellos: ajustesClub?.campaniaSellos ?? 0 }}
        registrosCampania={registrosCampania}
      />
    );

    // Seguimiento del club: se arma con lo que ya hay en la base; solo lectura.
    const [sociosSeg, toquesClub, premiosTop, visitasDia] = await Promise.all([
      getSeguimientoSocios(clubId),
      getToquesClub(clubId),
      getPremiosMasCanjeados(clubId),
      getVisitasPorDiaSemana(clubId),
    ]);
    const metaSeg = principal ? Math.ceil(principal.costoPuntos / Math.max(1, prog.puntosPorVisita)) : 0;
    const segmentosClub = clasificarSocios(sociosSeg, { meta: metaSeg, puntosPorVisita: prog.puntosPorVisita });
    const comparativa = await getComparativaClub(clubId).catch(() => null);
    // Con más de un local: visitas y premios de cada uno (el club es de la marca). Una sola consulta para el Inicio y el Seguimiento.
    const variosLocales = sucursales.length > 0;
    const actividadLocales = variosLocales
      ? await getActividadPorLocal(clubId, 30).catch(() => ({ disponible: false, filas: [] as { localId: string | null; visitas: number; premios: number }[] }))
      : null;
    resumenClub = {
      socios: metricasLoyalty.tarjetas,
      nuevos30d: metricasLoyalty.nuevas30d,
      visitas30d: metricasLoyalty.visitas30d,
      retorno:
        metricasLoyalty.retorno30d.base > 0
          ? `${Math.round((metricasLoyalty.retorno30d.volvieron / metricasLoyalty.retorno30d.base) * 100)}%`
          : "—",
      retornoDetalle:
        metricasLoyalty.retorno30d.base > 0
          ? `${metricasLoyalty.retorno30d.volvieron} de ${metricasLoyalty.retorno30d.base} socios`
          : "Con 30 días de antigüedad",
      canjes30d: metricasLoyalty.canjes30d,
      cercaDelPremio: segmentosClub.find((x) => x.id === "cerca")?.socios.length ?? 0,
      enRiesgo: segmentosClub.find((x) => x.id === "riesgo")?.socios.length ?? 0,
      conCartel: cartelesPrueba.length > 0,
      embudo: { toques: toquesClub, registros: metricasLoyalty.registros30d, wallet: metricasLoyalty.clicsWallet30d },
      visitasPorDia: visitasDia,
      frecuencia: cubosFrecuencia(sociosSeg.map((x) => x.visitas)),
      segmentos: segmentosClub.map((x) => ({ id: x.id, etiqueta: x.titulo, n: x.socios.length })),
      premiosTop: premiosTop.slice(0, 5),
      porLocal:
        actividadLocales?.disponible
          ? ubicaciones.map((u) => ({ nombre: u.nombre, visitas: actividadLocales.filas.find((f) => f.localId === u.id)?.visitas ?? 0, premios: actividadLocales.filas.find((f) => f.localId === u.id)?.premios ?? 0 }))
          : null,
      hoy: comparativa?.hoy ?? { visitas: 0, canjes: 0, nuevos: 0 },
      cambios: {
        visitas: comparativa ? cambioDeConteo(comparativa.visitas.actual, comparativa.visitas.anterior, "los 30 días anteriores") : null,
        nuevos: comparativa ? cambioDeConteo(comparativa.nuevos.actual, comparativa.nuevos.anterior, "los 30 días anteriores") : null,
        canjes: comparativa ? cambioDeConteo(comparativa.canjes.actual, comparativa.canjes.anterior, "los 30 días anteriores") : null,
      },
    };
    let porLocal: ReactNode = null;
    if (variosLocales && actividadLocales) {
      const act = actividadLocales;
      const filasLocal = ubicaciones.map((u) => {
        const f = act.filas.find((x) => x.localId === u.id);
        return { nombre: u.nombre, visitas: f?.visitas ?? 0, premios: f?.premios ?? 0 };
      });
      const sinLocal = act.filas.find((x) => x.localId === null);
      if (sinLocal && (sinLocal.visitas > 0 || sinLocal.premios > 0)) filasLocal.push({ nombre: "Sin local asignado", visitas: sinLocal.visitas, premios: sinLocal.premios });
      porLocal = <ClubPorLocal filas={filasLocal} disponible={act.disponible} />;
    }
    panels.seguimiento = (
      <PanelSeguimiento
        porLocal={porLocal}
        metricas={metricasLoyalty}
        toques30d={toquesClub}
        frecuencia={sociosSeg.map((s) => s.visitas)}
        premios={premiosTop}
        visitasPorDia={visitasDia}
        segmentos={segmentosClub}
        meta={metaSeg}
        conCartel={cartelesPrueba.length > 0}
        socios={sociosSeg}
      />
    );

    // Avisos del club: a quiénes podría llegarles hoy y lo que ya se mandó. Mandar sigue apagado hasta
    // que se cargue LOYALTY_AVISOS_HABILITADOS (falta la revisión legal): sin eso, solo se explica.
    const avisosOn = avisosHabilitados();
    let audienciasAviso: Awaited<ReturnType<typeof audienciasPosibles>> = [];
    let avisosEnviados: Awaited<ReturnType<typeof getAvisosRecientes>> = [];
    let avisosSemana = 0;
    if (avisosOn) {
      try {
        [audienciasAviso, avisosEnviados, avisosSemana] = await Promise.all([audienciasPosibles(clubId), getAvisosRecientes(clubId, 10), contarAvisosLocal7d(clubId)]);
      } catch (e) {
        // Antes de correr la migración 026 las tablas no existen: la pestaña queda vacía, el portal no se cae.
        console.error("Avisos: no se pudo leer:", e instanceof Error ? e.message : e);
      }
    }
    panels.avisos = (
      <div className="space-y-5">
      <Card variant="glass">
        <AvisosAutomaticos
          codigo={c.codigoAcceso}
          comercioId={clubId}
          inicial={{ avisoSello: ajustesClub?.avisoSello ?? false, avisoExtranamos: ajustesClub?.avisoExtranamos ?? false }}
          promosHabilitadas={avisosOn}
          googleConfigurado={walletGoogleConfigurado()}
        />
      </Card>
      <Card variant="glass">
        <p className="mb-3 text-sm font-semibold text-slate-900">Avisos a tus socios</p>
        <AvisosPanel
          codigo={c.codigoAcceso}
          comercioId={clubId}
          nombreLocal={loyalty.comercio.nombre}
          habilitado={avisosOn}
          enHorario={enHorarioDeAvisos(Date.now())}
          restantesSemana={Math.max(0, MAX_AVISOS_LOCAL_7D - avisosSemana)}
          audiencias={audienciasAviso}
          recientes={avisosEnviados.map((a) => ({
            id: a.id,
            texto: a.texto,
            segmento: a.segmento,
            destinatarios: a.destinatarios,
            fecha: new Date(a.creadoEn).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Cordoba" }),
          }))}
        />
      </Card>
      </div>
    );

    // Caja (mostrador): movimientos de hoy, alertas y si cada operación queda a nombre de una persona.
    const [cajaHoy, premiosEntregados, rechazosHora, emailCaja] = await Promise.all([getMovimientosCaja(clubId), getPremiosEntregados(clubId, 40), contarRechazosCanje(clubId, 1), emailSesionPortal()]);
    panels.caja =
      variosLocales && modoTodos ? (
        <ElegirLocal
          codigo={c.codigoAcceso}
          locales={ubicaciones.map((u) => ({ id: u.id, nombre: u.nombre }))}
          destino="caja"
          titulo="¿En qué local estás?"
          bajada="Cada sello y cada canje queda registrado con el local donde se hizo. Elegí el local en el que estás trabajando."
        />
      ) : (
        <PanelCaja
          codigoAcceso={c.codigoAcceso}
          // La Caja opera sobre el club de la marca, pero registra el local desde el que se trabaja.
          comercioId={activo.id}
          movimientos={cajaHoy.filas}
          premiosEntregados={premiosEntregados}
          inicioDelDia={cajaHoy.inicioDelDia}
          migracionPendiente={cajaHoy.migracionPendiente}
          pv={Math.max(1, prog.puntosPorVisita)}
          rechazosHora={rechazosHora}
          identificado={Boolean(emailCaja)}
          esDuena={rolPortal !== "empleado"}
          localActual={variosLocales ? activo.nombre : null}
          nombresLocales={Object.fromEntries(ubicaciones.map((u) => [u.id, u.nombre]))}
        />
      );

    panels.clientes = (
      <PanelLoyalty
        codigoAcceso={c.codigoAcceso}
        comercioId={clubId}
        nombreLocal={loyalty.comercio.nombre}
        linkLanding={`${await origenLoyalty()}/l/${encodeURIComponent(clubId)}`}
        metricas={metricasLoyalty}
        socios={sociosLoyalty}
        canjes={canjesLoyalty}
        beneficios={beneficiosLoyalty}
        vista="clientes"
      />
    );

    const [misionesClub, cumplimientosMisiones] = await Promise.all([getMisiones(clubId), contarCumplimientosPorMision(clubId)]);
    const pvMisiones = Math.max(1, prog.puntosPorVisita);
    const premioMision = (await getBeneficios(clubId, true))[0] ?? null;
    const enSellosMisiones = premioMision ? Math.ceil(premioMision.costoPuntos / pvMisiones) <= 12 : false;
    const misionesVista: MisionVista[] = misionesClub.map((m) => ({
      id: m.id,
      tipo: m.tipo,
      etiqueta: etiquetaMision(m),
      puntos: m.puntos,
      valor: valorDeMision(m.puntos, pvMisiones, enSellosMisiones),
      url: m.url,
      usuario: usuarioDeRed(m.url),
      activa: m.activa,
      cumplidas: cumplimientosMisiones.get(m.id) ?? 0,
      sola: !confirmaElCajero(m.tipo),
    }));
    panels.misiones = (
      <Card variant="glass">
        <p className="text-sm font-semibold text-slate-900">Misiones</p>
        <MisionesPanel codigo={c.codigoAcceso} comercioId={clubId} misiones={misionesVista} puntosPorVisita={pvMisiones} enSellos={enSellosMisiones} />
      </Card>
    );

    panels.ofertas = (
      <PanelLoyalty
        codigoAcceso={c.codigoAcceso}
        comercioId={clubId}
        nombreLocal={loyalty.comercio.nombre}
        linkLanding={`${await origenLoyalty()}/l/${encodeURIComponent(clubId)}`}
        metricas={metricasLoyalty}
        socios={sociosLoyalty}
        canjes={canjesLoyalty}
        beneficios={beneficiosLoyalty}
        vista="ofertas"
      />
    );
  }

  panels.mes = (
    <PanelMes
      m={m}
      prev={prev}
      esPremium={esPremium}
      historico={activo.historico}
      ultimosAudits={ultimosAudits}
      checklistLength={checklist.length}
      checklistHechos={checklistHechos}
      checklistPct={checklistPct}
      recomendacion={recomendacion}
      ritmo={ritmo}
      detalleMensual={detalleMensual}
    />
  );

  // Connect: editor de la página, carta y sus métricas.
  let resumenPagina: ResumenPaginaInicio | null = null;
  if (conPagina) {
    const [contenido, stats] = await Promise.all([getContenidoPagina(activo.id, activo.nombre), getEstadisticasPagina(activo.id)]);
    const origenPagina = await origenLoyalty();
    const linkPagina = urlPublicaDePagina(activo.id, origenPagina);
    if (!contenido) {
      panels.pagina = (
        <div className="mx-auto max-w-2xl rounded-2xl border border-[#E4E6EA] bg-white p-5 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Connect todavía no está listo en esta cuenta.</p>
          <p className="mt-2">Falta una actualización de la base de datos (migración 023). Avisale al equipo de MetricsField.</p>
        </div>
      );
    } else {
      const png = await generarQrPng(`${linkPagina}?src=qr`).catch(() => null);
      const versionLogoPagina = await getLogoActualizadoEn(activo.id).catch(() => null);
      panels.pagina = (
        <div className="mx-auto max-w-5xl">
          <EditorPagina
            codigo={c.codigoAcceso}
            comercioId={activo.id}
            nombreLocal={activo.nombre}
            inicial={{ ...contenido.pagina, links: contenido.links }}
            publicada={Boolean(contenido.pagina.publicadaEn)}
            linkPublico={linkPagina}
            qr={png ? `data:image/png;base64,${png.toString("base64")}` : null}
            logoSrc={versionLogoPagina ? `/p/${encodeURIComponent(activo.id)}/logo?v=${versionLogoPagina}` : null}
            hayCarta={contenido.carta.some((x) => x.items.length > 0)}
          />
        </div>
      );
      panels.carta = (
        <div className="mx-auto max-w-3xl">
          <EditorCarta codigo={c.codigoAcceso} comercioId={activo.id} inicial={contenido.carta} />
        </div>
      );
      const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");
      resumenPagina = {
        publicada: Boolean(contenido.pagina.publicadaEn),
        visitasHoy: stats?.hoy.vistas ?? 0,
        visitas30d: stats?.vistas.actual ?? 0,
        clics30d: stats?.clics.actual ?? 0,
        conClic: stats ? pct(stats.vistasConClic30d, stats.vistas.actual) : "—",
        cambios: {
          visitas: stats ? cambioDeConteo(stats.vistas.actual, stats.vistas.anterior, "los 30 días anteriores") : null,
          clics: stats ? cambioDeConteo(stats.clics.actual, stats.clics.anterior, "los 30 días anteriores") : null,
        },
        botonTop: stats?.porLink[0] ? { etiqueta: stats.porLink[0].etiqueta ?? "Botón eliminado", n: stats.porLink[0].n } : null,
        origenes: (stats?.porOrigen ?? [])
          .slice(0, 3)
          .map((o) => `${ETIQUETAS_ORIGEN[o.origen] ?? o.origen} ${o.n}`)
          .join(" · "),
      };
    }
  }

  // Inicio (con club o con Connect): cómo viene cada servicio, junto. Quien tiene solo reseñas
  // conserva el Resumen de siempre.
  const conInicio = (loyalty && resumenClub) || resumenPagina;
  // Avisos de la campana: lo de reseñas y Google que ya había, más lo del club y de Connect.
  const avisos: Prioridad[] = conResenas ? [...prioridades] : [];
  const sumarAviso = (a: Prioridad) => {
    if (!avisos.some((x) => x.texto === a.texto)) avisos.push(a);
  };
  if (loyalty && resumenClub) {
    const { enRiesgo, cercaDelPremio, conCartel } = resumenClub;
    if (enRiesgo > 0) sumarAviso({ texto: `${enRiesgo} cliente${enRiesgo === 1 ? "" : "s"} que venían seguido no vuelven hace más de 30 días`, href: "#seguimiento", tono: "atencion" });
    if (cercaDelPremio > 0) sumarAviso({ texto: `${cercaDelPremio} cliente${cercaDelPremio === 1 ? "" : "s"} a uno o dos sellos de su premio: buen momento para avisarles`, href: "#seguimiento", tono: "info" });
    if (!conCartel) sumarAviso({ texto: "Todavía no hay un cartel que lleve al club: armá uno en Mi club", href: "#tarjeta", tono: "info" });
  }
  if (resumenPagina && !resumenPagina.publicada) sumarAviso({ texto: "Tu página de Connect todavía no está publicada", href: "#pagina", tono: "atencion" });

  if (conInicio) {
    const hero = heroDeCalificacion(activo);
    // Reseñas mes a mes (los últimos 12 meses con dato) y por estrellas, del local o de todos juntos.
    const fuentesH = modoTodos ? ubicaciones : [activo];
    const mesesH = Array.from(new Set(fuentesH.flatMap((u) => u.historico.map((h) => h.mes)))).sort().slice(-12);
    const reseñasPorMes = mesesH.map((mes) => {
      let nuevas = 0;
      const ratings: number[] = [];
      for (const u of fuentesH) {
        const h = u.historico.find((x) => x.mes === mes);
        if (!h) continue;
        if (!h.nuevasSinDato) nuevas += h.resenasNuevas;
        if (h.ratingPromedio > 0) ratings.push(h.ratingPromedio);
      }
      return { mes, nuevas, rating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null };
    });
    const reseñasPorEstrellas = resenasCombinadas.length > 0 ? [1, 2, 3, 4, 5].map((n) => resenasCombinadas.filter((r) => r.estrellas === n).length) : null;
    const serie = await getSerieDiaria(activo.id, 30, loyalty?.comercio.id ?? activo.id).catch(() => null);
    panels.inicio = (
      <PanelInicio
        nombreLocal={modoTodos ? c.nombre : activo.nombre}
        resenas={
          conResenas
            ? {
                calificacion: hero.rating,
                // Contra el mes anterior; en la vista combinada de varios locales no hay una sola calificación.
                cambioCalificacion: !modoTodos && m && prev ? cambioDeCalificacion(m.ratingPromedio, prev.ratingPromedio, "el mes anterior") : null,
                totalResenas: hero.totalResenas,
                nuevasMes: resenasNuevasMesTotal,
                nuevasMesPasado: !modoTodos && prev ? prev.resenasNuevas : null,
                pendientes: resenasPendientesCombinadas.length,
                toquesMes: tapsMes,
                hoy: resenasHoy,
                porMes: reseñasPorMes,
                estrellas: reseñasPorEstrellas,
              }
            : null
        }
        club={loyalty ? resumenClub : null}
        pagina={resumenPagina}
        serie={serie}
      />
    );
    // Resumen, Conclusiones y Resumen del mes se juntan en una sola pestaña "Informe".
    if (conResenas) {
      panels.informe = (
        <div className="space-y-12">
          {panels.resumen}
          {panels.conclusiones}
          {panels.mes}
        </div>
      );
      for (const id of ["resumen", "conclusiones", "mes"]) delete panels[id];
    }
  }
  // Quien contrató solo el club no recibe los paneles de reseñas: ni se envían al navegador.
  if (!conResenas) {
    for (const id of ["resumen", "conclusiones", "resenas", "rating", "competidores", "mes"]) delete panels[id];
  }

  // Equipo: solo la dueña o el dueño con login de Google. Sin cuentas cargadas (portal que abre solo
  // con el código) no se puede administrar desde acá: la primera la carga el equipo de MetricsField.
  if (rolPortal === "dueno" && portalConLogin && emailSesion) {
    const miembros = await getUsuariosPortal(c.id);
    panels.equipo = (
      <div className="mx-auto max-w-3xl space-y-4 px-1 py-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Equipo</h2>
          <p className="mt-1 text-sm text-slate-600">Quién puede entrar a tu portal y qué ve cada uno. Cada persona entra con su propia cuenta de Google.</p>
        </div>
        <EquipoPortal
          codigo={c.codigoAcceso}
          comercioId={c.id}
          miembros={miembros.map((m) => ({ email: m.email, nombre: m.nombre, rol: m.rol }))}
          yo={emailSesion.trim().toLowerCase()}
          linkPortal={`${await origenLoyalty()}/portal/${encodeURIComponent(c.codigoAcceso)}`}
        />
      </div>
    );
  }

  // El empleado solo recibe el panel de la Caja: lo demás ni se envía al navegador.
  const esEmpleado = rolPortal === "empleado";
  const idsVisibles = new Set(panelesVisibles(rolPortal, Object.keys(panels)));
  const panelsVisibles: Record<string, ReactNode> = Object.fromEntries(
    Object.entries(panels).filter(([id]) => idsVisibles.has(id)),
  );
  if (esEmpleado && !panelsVisibles.caja) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center text-sm text-slate-700">
        <p className="font-semibold text-slate-900">Todavía no hay nada para vos en este portal.</p>
        <p className="mt-2">La Caja aparece cuando el local tiene el club de beneficios activo.</p>
      </main>
    );
  }

  // Estadísticas de uso del portal (Google Analytics), solo si hay ID.
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  const nonce = gaId ? ((await headers()).get("x-nonce") ?? undefined) : undefined;

  return (
    <>
      {gaId && <AnaliticaPortal gaId={gaId} nonce={nonce} comercio={c.nombre} />}
      <PortalShell
        clienteNombre  ={c.nombre}
        clienteSub={[
          // "Otro"/"Otra" son los valores por defecto del alta: no dicen nada,
          // no se muestran ("Otro · Otra · datos a Oct 2026").
          datoVisible(activo.rubro),
          datoVisible(activo.zona),
          sucursales.length > 0 ? (modoTodos ? `Todos los locales (${ubicaciones.length})` : activo.nombre) : null,
          m ? `datos a ${fmtMes(m.mes)}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        planBadge={<PlanBadge plan={c.plan} mono />}
        // "Conectar con Google" siempre visible (celular y compu), aunque la
        // API de Business Profile todavía no esté aprobada: la conexión queda
        // hecha y las visitas/llamadas aparecen solas el día que se prenda
        // GOOGLE_BUSINESS_PROFILE_HABILITADO.
        // Un empleado no ve el botón: conectar la ficha de Google es cosa de la dueña o el dueño.
        google={
          esEmpleado || !conResenas
            ? undefined
            : {
                conectado: gbpConectado,
                conectarHref: `/api/portal/google/oauth/start?codigo=${c.codigoAcceso}&comercioId=${activo.id}`,
                perfilPanelId: "rating",
              }
        }
        whatsappHref={AGENCIA_WHATSAPP ? waUrl(AGENCIA_WHATSAPP, `Hola! Te escribo por mi panel de ${c.nombre}`) : null}
        prioridades={esEmpleado ? [] : avisos}
        mostrarCampana={!esEmpleado}
        nav={esEmpleado ? nav.flatMap((e) => (e.type === "group" ? e.items : [e])).filter((l) => idsVisibles.has(l.id)) : nav}
        panels={panelsVisibles}
        defaultPanel={esEmpleado ? "caja" : panelsVisibles.inicio ? "inicio" : "resumen"}
      />
    </>
  );
}
