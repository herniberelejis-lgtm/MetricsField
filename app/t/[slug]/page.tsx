import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getDatosTap, getLogoActualizadoEn, registrarTap } from "@/lib/db";
import { permitir, limpiarVencidos, ipDelRequest } from "@/lib/ratelimit";
import { urlSegura } from "@/lib/url";
import { paginaEsPublica } from "@/lib/db/pagina";
import { comercioConLoyalty } from "@/lib/loyalty";
import ActivarCartel from "@/components/tap/ActivarCartel";
import RedireccionSuave from "@/components/tap/RedireccionSuave";
import PantallaDuenio from "@/components/tap/PantallaDuenio";
import PuertaPin from "@/components/tap/PuertaPin";
import { leerPiezasDelLlavero, modoSumarActivo } from "@/lib/llavero";
import { accesoAPieza, cuentaActual } from "@/lib/cuenta-piezas";

export const dynamic = "force-dynamic";

// Crawlers y generadores de preview (WhatsApp, Google, etc.) abren esta URL
// sin que nadie haya tocado el cartel — no deben inflar los taps del cliente.
// Solo patrones de fetchers: "whatsapp/" es el bot de previews (el navegador
// in-app de WhatsApp con una persona real no lleva ese token en el UA), y
// "bot" ya cubre TelegramBot, Twitterbot, Googlebot, etc.
const UA_BOT = /bot|crawler|spider|preview|facebookexternalhit|whatsapp\/|slurp|curl/i;

// Cupo por IP compartido entre "código que no existe" y "pieza sin activar":
// alcanza para un revendedor que activa una tanda, no para adivinar códigos.
const CUPO_PIEZA_LIBRE = "tap-libre";
const MAX_PIEZAS_LIBRES = 60;
const VENTANA_PIEZAS_LIBRES = 10 * 60_000;

const DESCRIPCION_RESENA = "Tu reseña nos ayuda muchísimo. Gracias por confiar en nosotros 🙏";

// generateMetadata corre en cada visita a esta ruta, haya o no un logo — el
// body de abajo (TapPage) nunca hace un redirect() de servidor, así que este
// <head> es siempre lo que termina leyendo cualquier generador de preview,
// se identifique o no como bot (ver el comentario largo en TapPage).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const datos = await getDatosTap(slug);
  const nombre = datos?.comercio?.nombre || datos?.link.nombreNegocio || undefined;
  const titulo = nombre ? `${nombre} — Dejanos tu opinión` : "Dejanos tu opinión";
  // WhatsApp cachea la miniatura por URL de imagen, para siempre y sin forma
  // de invalidarla a pedido. Si esa URL nunca cambia, un logo resubido nunca
  // se ve — sigue apuntando al mismo lugar que WhatsApp ya cacheó (incluso
  // si esa primera vez salió mal). El "?t=" con el timestamp del último
  // logo subido hace que cada logo nuevo tenga su propia URL de imagen.
  const actualizadoEn = datos?.comercio?.id
    ? await getLogoActualizadoEn(datos.comercio.id)
    : null;
  const imagenOg = actualizadoEn
    ? `/api/og-resena/${slug}?t=${actualizadoEn}`
    : `/api/og-resena/${slug}`;
  return {
    title: titulo,
    description: DESCRIPCION_RESENA,
    openGraph: {
      title: titulo,
      description: DESCRIPCION_RESENA,
      // Ruta dinámica en vez del PNG estático: usa el logo real del comercio
      // si lo cargó desde /admin (ver app/api/og-resena/[slug]), y cae sola
      // en el genérico de MetricsField si no.
      images: [imagenOg],
    },
  };
}

// La URL corta que va en el cartel NFC: taply.app/t/<slug>. El comercio
// nunca cambia esta URL — el destino se administra desde el panel
// (gestor de links, Fase 1b), así que un mismo cartel físico puede pasar
// de pedir reseñas a mostrar el menú sin reimprimir nada.
export default async function TapPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Una sola consulta con lo justo: link + datos mínimos del comercio.
  const h = await headers();
  const datos = await getDatosTap(slug);
  if (!datos) {
    // Un código que no existe gasta el mismo cupo por IP que ver una pieza
    // sin activar (más abajo): quien prueba códigos al azar se queda sin
    // cupo antes de dar con una pieza libre para activarla antes que quien
    // la compró.
    limpiarVencidos();
    await permitir(`${CUPO_PIEZA_LIBRE}:${ipDelRequest(h)}`, MAX_PIEZAS_LIBRES, VENTANA_PIEZAS_LIBRES);
    notFound();
  }
  const { link, comercio } = datos;

  const userAgent = h.get("user-agent") ?? "";
  const esCrawler = UA_BOT.test(userAgent);
  const esPrefetch =
    h.get("purpose") === "prefetch" || h.get("next-router-prefetch") === "1";
  // Límite generoso por IP+cartel: deja pasar tráfico real de un local
  // concurrido, pero frena un loop de curl (con UA falseado, que ya esquiva
  // el filtro de bots de arriba) inflando los taps que después le mostramos
  // al comercio y sobre los que se factura valor.
  limpiarVencidos();
  const ip = ipDelRequest(h);
  const dentroDelLimite = await permitir(`tap:${ip}:${slug}`, 30, 10 * 60_000);
  // Pieza autogestionada escaneada por quien la maneja (llavero válido con
  // el PIN actual, lib/llavero.ts) o por un navegador que está "sumando
  // piezas": no es un cliente. Se decide acá, antes de contar el toque, y en
  // el servidor (un bot de previews nunca trae estas cookies, así que sigue
  // viendo la redirección de siempre). Solo se consulta la base si el
  // navegador trae algo: el escaneo de un cliente cuesta lo mismo que antes.
  let esDuenio = false;
  let sumando = false;
  if (link.autogestionado && !comercio && link.urlDestino) {
    if ((await leerPiezasDelLlavero()).has(slug) || (await cuentaActual())) {
      esDuenio = Boolean(await accesoAPieza(slug));
    }
    if (!esDuenio) sumando = await modoSumarActivo();
  }

  // Solo cuenta si la pieza ya lleva a algún lado: abrir el formulario de
  // activación de una pieza libre es su dueño configurándola, no un cliente.
  const configurada = Boolean(link.urlDestino || comercio);
  if (configurada && !esPrefetch && !esCrawler && dentroDelLimite && !esDuenio && !sumando) {
    await registrarTap(slug, userAgent || null);
  }

  if (!link.activo) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-6 text-center">
        <p className="text-sm text-slate-500">
          Este cartel está temporalmente desactivado.
        </p>
      </div>
    );
  }

  // Nunca un redirect() de servidor de acá para abajo: un 3xx no tiene body
  // que un generador de preview pueda leer, y UA_BOT (de arriba) no cubre
  // todos los casos — WhatsApp Web/Desktop pide este link con un User-Agent
  // de navegador común, indistinguible de una persona real, así que "esCrawler"
  // daría false y un redirect() lo mandaría derecho al destino sin que nadie
  // viera jamás el <head> con la miniatura. RedireccionSuave sirve siempre
  // 200 con la metadata ya puesta (generateMetadata arriba) y hace el salto
  // real en el cliente con location.replace() — imperceptible para una
  // persona, y para cualquier bot (no ejecuta JS) el body que lee ya trae
  // todo lo necesario.

  // Si la pieza tiene una URL propia cargada, manda ahí siempre — sin
  // importar el "Destino" elegido (incluido "Reseña de Google"). Quien
  // administra la pieza decide a qué apunta cada una; el Destino es solo
  // una etiqueta descriptiva y lo que se usa cuando NO hay URL cargada
  // (ver más abajo). Sin URL propia cargada, cae en la reseña de Google
  // del comercio — el comportamiento de siempre.
  if (link.urlDestino) {
    const url = urlSegura(link.urlDestino);
    if (!url) notFound();
    if (esDuenio) return <PantallaDuenio slug={slug} nombre={link.nombreNegocio} url={url} />;
    if (sumando) {
      return (
        <PuertaPin
          slug={slug}
          nombre={link.nombreNegocio}
          titulo="Sumar esta pieza"
          bajada="Poné su PIN y queda en tus piezas: desde este celular la cambiás sin PIN."
          luego="/t/mis-piezas"
        />
      );
    }
    // El link de vuelta a /t/<slug>/editar solo tiene sentido en una pieza
    // autogestionada (sin cuenta ni portal) — es la única forma de que su
    // dueño vuelva a editarla.
    return (
      <RedireccionSuave url={url} editarHref={link.autogestionado ? `/t/${slug}/editar` : undefined} />
    );
  }

  // Sin URL propia y sin comercio de agencia: pieza libre que nadie activó
  // todavía — primer toque, mostrar el formulario para que se autoconfigure
  // (canal Mercado Libre).
  // Pieza libre de verdad = nunca se usó (sin etiqueta). Un cartel con
  // etiqueta que quedó sin comercio (su cliente se borró) no es inventario:
  // no se ofrece activarlo, y reclamarlo está bloqueado en activarAutogestion.
  if (!comercio) {
    if (link.etiqueta) notFound();
    // Mismo resultado que un código inexistente para quien ya gastó el cupo.
    if (!(await permitir(`${CUPO_PIEZA_LIBRE}:${ip}`, MAX_PIEZAS_LIBRES, VENTANA_PIEZAS_LIBRES))) notFound();
    return <ActivarCartel slug={slug} />;
  }

  // Loyalty: pieza dedicada a fidelización (ej. "sumá puntos" en caja, en
  // vez del cartel que pide reseña). Requiere el flag global Y que el
  // comercio tenga el entitlement — si falta cualquiera de los dos, cae al
  // comportamiento de siempre (reseña de Google) en vez de un callejón sin
  // salida. Módulo aditivo: esta es la ÚNICA rama nueva en esta página.
  // Con RedireccionSuave y no redirect() de servidor, igual que el resto de
  // la página: un 3xx rompe el preview del link en WhatsApp (ver #122).
  // El cartel solo lleva a la tarjeta (alta y saldo). No suma sellos: los carga el
  // local escaneando la tarjeta del socio en la Caja, con su cuenta de Google.
  // Mismo chequeo completo que la landing (flag, entitlement, programa
  // activo, cuenta no pausada ni en baja).
  // El club es de la cuenta: el cartel de cualquier local lleva a la tarjeta de la marca.
  if (link.destino === "loyalty") {
    const club = await comercioConLoyalty(comercio.id);
    if (club) return <RedireccionSuave url={`/l/${encodeURIComponent(club.comercio.id)}`} />;
  }

  // Connect: la pieza lleva a la página del local (botones y carta), con el origen "pieza" para
  // las métricas. Si la página no está publicada, cae al comportamiento de siempre.
  if (link.destino === "pagina" && (await paginaEsPublica(comercio.id))) {
    return <RedireccionSuave url={`/p/${encodeURIComponent(comercio.id)}?src=pieza`} />;
  }

  // Sin URL propia cargada: todo cartel va derecho a la reseña pública de
  // Google del comercio, para todo el mundo — sin pantallas intermedias.
  // El tap ya quedó contado arriba.
  const urlResena = urlSegura(comercio.googleReviewUrl);
  if (!urlResena) notFound();
  return <RedireccionSuave url={urlResena} />;
}
