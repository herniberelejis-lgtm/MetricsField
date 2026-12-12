// Genera el sitio público estático de metricsfield.com dentro de
// public/landing/: home, una página por producto, las calculadoras,
// el índice de guías y una página por guía. Se corre a mano después de
// tocar plantilla.mjs o guias.mjs, y el resultado se commitea:
//
//   node scripts/landing/generar.mjs
//
// HTML estático a propósito: carga rápido, lo lee cualquier buscador o
// asistente de IA sin ejecutar JavaScript y no depende de la app.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ACTUALIZADO, GUIAS } from "./guias.mjs";
import { demoHtml } from "./demos.mjs";
import { cartulina, celularPregunta, defsGarabato, marta, sticker } from "./garabatos.mjs";
import { CALCS, ORGANIZACION, SITIO, esc, faqHtml, faqLd, migas, pagina, wa } from "./plantilla.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public", "landing");
const ORG = { "@id": ORGANIZACION["@id"] };
const porSlug = Object.fromEntries(GUIAS.map((g) => [g.slug, g]));
// Las páginas con demostración cargan GSAP (copiado en assets/vendor: la CSP
// de la landing no permite scripts de otros dominios) y las animaciones.
const SCRIPTS_DEMO = ["/landing/assets/vendor/gsap.min.js", "/landing/assets/vendor/ScrollTrigger.min.js", "/landing/assets/demos.js"];

function escribir(ruta, html) {
  const archivo = join(RAIZ, ruta === "/" ? "" : ruta.slice(1), "index.html");
  mkdirSync(dirname(archivo), { recursive: true });
  writeFileSync(archivo, html);
  return ruta;
}

const ext = (href, texto, clase = "btn") => `<a class="${clase}" href="${href}" target="_blank" rel="noopener">${texto}</a>`;

function tarjetaGuia(g, nivel = 3) {
  return `<a class="guia-card" href="/guias/${g.slug}"><span class="tema">${esc(g.tema)}</span><h${nivel}>${esc(g.h1)}</h${nivel}><p>${esc(g.descripcion)}</p></a>`;
}

function encabezado(eyebrow, h2, texto = "", foto = "") {
  const izquierda = foto ? `<div><div class="eyebrow">${eyebrow}</div>${foto}</div>` : `<div class="eyebrow">${eyebrow}</div>`;
  return `<div class="section-head${foto ? " con-foto" : ""}" data-revelar>${izquierda}<div><h2>${h2}</h2>${texto ? `<p class="muted">${texto}</p>` : ""}</div></div>`;
}

// Imágenes de las soluciones (scripts/landing/soluciones.mjs): escenas de
// las demos y un recorte real del panel. 4:3, en 560 y 960 px.
const imgSolucion = (nombre, alt, clase) =>
  `<img class="${clase}" src="/landing/assets/img/soluciones/${nombre}-960.webp" srcset="/landing/assets/img/soluciones/${nombre}-560.webp 560w, /landing/assets/img/soluciones/${nombre}-960.webp 960w" sizes="(max-width: 980px) calc(100vw - 32px), 420px" width="960" height="720" alt="${esc(alt)}" loading="lazy" decoding="async">`;

// ---------------------------------------------------------------- piezas

// Fotos reales de los productos (scripts/landing/fotos.mjs). Mientras no
// estén, cada pieza se muestra con su dibujo.
const MANIFIESTO_FOTOS = join(RAIZ, "assets", "img", "productos", "fotos.json");
const FOTOS = existsSync(MANIFIESTO_FOTOS) ? JSON.parse(readFileSync(MANIFIESTO_FOTOS, "utf8")) : {};

const srcset = (base) => [400, 560, 720, 960].map((a) => `${base}-${a}.webp ${a}w`).join(", ");

function foto(nombre, alt, clase = "foto-producto") {
  const f = FOTOS[nombre];
  if (!f) return null;
  const base = `/landing/assets/img/productos/${nombre}`;
  return `<img class="${clase}" src="${base}-960.webp" srcset="${srcset(base)}" sizes="(max-width: 600px) calc(100vw - 32px), 400px" width="${f.ancho}" height="${f.alto}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
}

const PIEZAS = [
  {
    foto: "standee",
    nombre: "Standee de mostrador",
    precio: 25000,
    texto: "En la caja, cuando el cliente espera el ticket con el celular en la mano.",
    dibujo: `<div class="standee"><b>CONTANOS<br>CÓMO TE FUE</b><div class="nfc"></div>ACERCÁ TU CELULAR</div>`,
  },
  {
    foto: "tarjeta",
    nombre: "Tarjeta PVC",
    precio: 10000,
    texto: "En el bolsillo de cada persona del equipo, para acercarla al cerrar la cuenta.",
    dibujo: `<div class="card-shape"><b>METRICSFIELD</b><div class="nfc" style="width:30px;height:30px;margin:12px auto"></div></div>`,
  },
  {
    foto: "sticker",
    nombre: "Sticker NFC",
    precio: 15000,
    texto: "Compacto para mesas, mostradores y puntos de retiro.",
    dibujo: `<div class="sticker-shape"><b>TOCÁ ACÁ<br>Y CONTANOS</b></div>`,
  },
];
const pesos = (n) => "$" + n.toLocaleString("es-AR");

// Lo que se puede sumar al pedido por WhatsApp (no suma al total de piezas: es
// mensual o una prueba). Lo usan la tienda y las páginas de producto.
// El servicio es UNO: reseñas, club de clientes y carta, con el panel integrado.
const SOFTWARE = {
  servicio: { nombre: "Servicio MetricsField", detalle: "$35.000/mes + IVA, panel integrado, sin permanencia", precio: "$35.000/mes + IVA", texto: "Reseñas en Google, club de clientes, menú y Connect, con un solo panel.", href: "/#como-funciona" },
};
const sumarSoftware = (id, texto = "Sumar a mi pedido", clase = "btn") => {
  const sw = SOFTWARE[id];
  return `<button class="${clase}" type="button" data-add="${sw.nombre}" data-tipo="servicio" data-detalle="${sw.detalle}" data-price="0">${texto}</button>`;
};

function tienda() {
  const sv = SOFTWARE.servicio;
  return `<section id="tienda"><div class="wrap">${encabezado(
    "Las piezas",
    "Tres piezas.<br>El mismo toque.",
    "Cada pieza lleva chip NFC y QR impreso y se paga una sola vez. ¿La querés con tu marca? Consultanos por WhatsApp y la diseñamos con vos. El servicio, con el panel integrado, es mensual y sin permanencia.",
  )}<div class="shop-grid" data-revelar>${PIEZAS.map(
    (p) => `<article class="shop-card">${foto(p.foto, `${p.nombre} de MetricsField con NFC y QR`) ?? `<div class="device" aria-hidden="true">${p.dibujo}</div>`}<h3>${p.nombre}</h3><p class="muted">${p.texto}</p><div class="price">${pesos(p.precio)}</div><small>Pago único · IVA no incluido</small><button class="btn dark" type="button" data-add="${p.nombre}" data-price="${p.precio}">Agregar al carrito</button></article>`,
  ).join("")}</div>
  <p class="tienda-sub">El servicio · sumalo al mismo pedido</p>
  <article class="servicio-card"><h3>${sv.nombre}</h3><span class="precio-grande">$35.000<small> /mes + IVA</small></span><p class="muted" style="margin:0">Un solo panel para tus reseñas en Google y tu club de clientes. Sin permanencia.</p><ul><li>Reseñas en Google: toques al cartel, reseñas nuevas con respuesta sugerida y tu visibilidad.</li><li>Club de clientes con tarjeta en el celular y seguimiento de quién vuelve (hoy en piloto).</li><li>Menú y Connect (tu página con tus links) que cambiás cuando quieras, sin reimprimir.</li></ul>${sumarSoftware("servicio", "Sumar el servicio a mi pedido", "btn dark")}<small class="muted">Los menús con fotos de tus platos son un servicio aparte: <a href="${wa("Hola, quiero consultar por un menú con fotos de mis platos")}" target="_blank" rel="noopener">consultanos por WhatsApp</a>.</small></article>
</div></section>`;
}

// ---------------------------------------------------------------- home

// MetricsField es UNA marca y un panel. Lo que se vende: que te elijan (reseñas
// en Google) y que vuelvan (club de clientes con tarjeta en el celular), más una carta con
// links que se cambia sin reimprimir.
// Cada cosa dice en qué estado está: no se promete lo que no existe todavía.
const barras = (alturas) => `<div class="mini-barras">${alturas.map((h, i) => `<i style="--h:${h}%;--i:${i}"></i>`).join("")}</div>`;

// Las tres puertas de la home: una vista mínima y animada de cada cosa. Datos de ejemplo.
const PUERTAS = [
  {
    href: "/reputacion",
    estado: ["ready", "Disponible"],
    nombre: "Reseñas en Google",
    texto: "Reseñas en Google: un toque y tu cliente cae en la pantalla para opinar.",
    vis: `<div class="vis vis-rep"><div class="rep-top"><b>4,7</b><span class="estrellas">${"<i></i>".repeat(5)}</span></div>${barras([30, 42, 38, 55, 64, 72, 88])}<span class="vis-pie">Reseñas por semana</span></div>`,
  },
  {
    href: "/loyalty",
    estado: ["pilot", "Piloto"],
    nombre: "Club de clientes",
    texto: "Club de clientes: su tarjeta en el celular y tu programa a tu medida.",
    vis: `<div class="vis vis-loy"><div class="sellos">${Array.from({ length: 10 }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</div><span class="premio">Beneficio listo</span></div>`,
  },
  {
    href: "#carta",
    estado: ["ready", "Disponible"],
    nombre: "Menú y Connect",
    texto: "Tu menú y tu página Connect siempre al día, sin reimprimir nada.",
    vis: `<div class="vis vis-car"><i style="width:82%"></i><i style="width:64%"></i><i style="width:74%"></i><span class="premio">Siempre actualizada</span></div>`,
  },
];

const CICLO = [
  ["Te encuentran", "Aparecés cuando te buscan cerca, en Google, en Maps y en las respuestas de la IA.", "Reseñas", "/guias/posicionamiento-en-google-maps"],
  ["Te eligen", "Las reseñas recientes y bien respondidas convencen a quien todavía no te conoce.", "Reseñas", "/guias/como-conseguir-resenas-en-google"],
  ["Vuelven", "Un beneficio claro y la tarjeta en el celular para que la segunda visita llegue antes.", "Club de clientes", "/guias/fidelizacion-de-clientes"],
  ["Te recomiendan", "El cliente fiel cuenta su experiencia y trae al próximo.", "Reseñas + Club", "/guias/ciclo-de-vida-del-cliente"],
];

const FAQ_HOME = [
  ["¿Qué es MetricsField?", "Una empresa de Córdoba, Argentina, que ayuda a comercios locales a posicionarse mejor en Google y a darles a sus clientes una razón para volver. Un sticker o una tarjeta NFC lleva a tus clientes a dejarte una reseña en Google; otra pieza los suma a tu club de clientes con una tarjeta en el celular; y tu menú digital y tu página Connect (con tus links) los cambiás cuando quieras, sin reimprimir. Todo se ve en un solo panel. Además hay calculadoras y guías gratis."],
  ["¿Cuánto cuesta?", "Las piezas se pagan una vez: standee $25.000, tarjeta PVC $10.000 y sticker NFC $15.000, más IVA. El servicio, con el panel integrado, cuesta $35.000 por mes + IVA, sin permanencia. Los menús con fotos de tus platos son un servicio aparte: consultanos."],
  ["¿Mis clientes tienen que instalar una app?", "No. La pieza abre desde el navegador del celular por NFC o QR. La tarjeta del club se guarda en Apple Wallet o se usa desde el navegador; Google Wallet está en camino."],
  ["¿Es seguro para mi ficha de Google?", "Sí. La pieza lleva a todos los clientes al mismo link público de Google para dejar su reseña, sin filtrar por calificación y sin premios a cambio, que es lo que piden las políticas de Google."],
  ["¿El club de clientes ya se puede contratar?", "Está en etapa piloto: lo estamos probando con pocos comercios antes de abrirlo. Si te interesa, escribinos y te sumamos a la lista."],
  ["¿Y las notificaciones a mis clientes?", "Son lo que viene: todavía no las enviamos. Hoy el panel te muestra a quiénes conviene hablarles (los que están cerca del premio, los que hace tiempo no vuelven, los nuevos) y los contactás vos, solo si aceptaron recibir promociones."],
  ["¿Funciona fuera de Córdoba?", "Sí. En Córdoba instalamos las piezas y al resto del país te las enviamos listas para activar, con ayuda por WhatsApp. Las calculadoras y las guías funcionan online en todo el país."],
];

// Primera pantalla: la marca, la promesa (que te elijan y que vuelvan) y cómo
// funciona en tres pasos, para entenderlo sin leer.
const PASOS = [
  ["1", "Acercan el celular", "Tocan la pieza o escanean el QR. Sin app."],
  ["2", "Dejan su reseña o se suman al club", "Una pieza los lleva a tu ficha de Google; la otra, a la tarjeta de tu club."],
  ["3", "Vos lo ves en un solo panel", "Reseñas, toques, quién vuelve y a quién conviene hablarle."],
];

/** La foto del cartel en uso, arriba en la home: es lo primero que se ve
 * en el celular y explica el producto sin leer. Se carga ya (no lazy). */
function fotoHome() {
  const f = FOTOS.local;
  if (!f) return "";
  const base = "/landing/assets/img/productos/local";
  return `<figure class="hero-foto"><img src="${base}-960.webp" srcset="${srcset(base)}" sizes="(max-width: 980px) calc(100vw - 32px), 480px" width="${f.ancho}" height="${f.alto}" alt="Un mozo le acerca al cliente la tarjeta de MetricsField para dejar su reseña en Google" fetchpriority="high" decoding="async"><figcaption>Un toque y tu cliente ya está dejando la reseña.</figcaption></figure>`;
}

function home() {
  const img = (nombre, alt, extra = "") =>
    `<img data-impeccable-ignore="buried-raster" src="/landing/assets/img/home/${nombre}.webp" alt="${esc(alt)}" width="540" height="${nombre.startsWith("panel") ? 1177 : 1038}" decoding="async"${extra}>`;
  const cel = (contenido, clase = "") => `<div class="h-cel ${clase}"><div class="h-cel-in">${contenido}</div></div>`;
  const flecha = `<span aria-hidden="true"> ›</span>`;

  // Una idea por pantalla, mucho aire y un solo visual por bloque. Todo lo que se ve acá existe
  // hoy; lo que todavía no (Google Wallet abierto al público, avisos a los socios) no se promete.
  const cuerpo = `
<section class="m-hero"><div class="wrap m-hero-grid">
  <div class="m-hero-txt">
    <ul class="m-chips" aria-label="Lo que ofrece MetricsField">
      <li><a href="/reputacion">Reseñas en Google</a></li>
      <li><a href="/loyalty">Club de clientes</a></li>
      <li><a href="#carta">Menú y links</a></li>
    </ul>
    <h1 class="m-h1 m-h1-largo">Posicionate mejor en Google.<br><span class="m-azul">Dale a tus clientes una razón para volver.</span></h1>
    <ul class="m-dos">
      <li><b>Para posicionarte</b>Un sticker NFC lleva a tu cliente a dejarte una reseña en Google, con un toque.</li>
      <li><b>Para que vuelva</b>Una tarjeta de sellos en su celular, con tu logo y tu premio.</li>
    </ul>
    <div class="m-acciones">${ext(wa("Hola, quiero una DEMO de MetricsField"), "Pedí tu demo gratis", "m-btn m-btn-pri")}<a class="m-link" href="#uso">Cómo funciona${flecha}</a></div>
  </div>
  <div class="m-vis" role="group" aria-label="El cartel del club en un mostrador, su tarjeta en el Wallet y un sticker para reseñas">
    <img class="v-main" src="/landing/assets/img/home/cartel-club.webp" width="760" height="1013" fetchpriority="high" decoding="async" alt="Cartel del club de clientes de un comercio, en un soporte de acrílico sobre el mostrador, con el QR para sumarse">
    <span class="v-pill v-pill-club">Club de clientes</span>
    <figure class="v-wallet"><img src="/landing/assets/img/home/wallet-club.webp" width="664" height="352" decoding="async" alt="La tarjeta de sellos del club guardada en el Wallet del celular: el premio y los sellos que lleva"></figure>
    <figure class="v-sticker"><img src="/landing/assets/img/productos/sticker-400.webp" srcset="/landing/assets/img/productos/sticker-400.webp 400w, /landing/assets/img/productos/sticker-560.webp 560w" sizes="220px" width="400" height="300" decoding="async" alt="Sticker NFC de MetricsField para pedir la reseña en Google"><span class="v-pill">Reseñas en Google</span></figure>
  </div>
</div></section>

<section class="m-sec m-uso" id="uso"><div class="wrap">
  <p class="m-eyebrow" data-pre>Cómo funciona</p>
  <h2 class="m-h2" data-pre>Así funciona,<br>paso a paso.</h2>
  <div class="m-flujos">
    <article class="m-flujo" data-pre>
      <div class="m-flujo-vis"><img src="/landing/assets/img/productos/local-720.webp" srcset="/landing/assets/img/productos/local-560.webp 560w, /landing/assets/img/productos/local-720.webp 720w, /landing/assets/img/productos/local-960.webp 960w" sizes="(max-width: 900px) calc(100vw - 80px), 520px" width="960" height="720" loading="lazy" decoding="async" alt="Un mozo le acerca a un cliente la tarjeta NFC para que deje su reseña en Google"></div>
      <p class="m-flujo-sub">Para posicionarte</p>
      <h3>Reseñas en Google</h3>
      <ol class="m-pasos-s">
        <li><b>1</b><span>Tu cliente apoya el celular en tu sticker, tarjeta o standee, o escanea el QR.</span></li>
        <li><b>2</b><span>Se abre directo la pantalla de Google para dejar su reseña. Sin apps y sin filtros: el mismo link para todos.</span></li>
        <li><b>3</b><span>Vos ves en tu panel cuánta gente toca cada pieza y cómo van tus reseñas.</span></li>
      </ol>
      <a class="m-mas" href="#tienda">Ver las piezas${flecha}</a>
    </article>
    <article class="m-flujo" data-pre>
      <div class="m-flujo-vis m-flujo-wallet"><img src="/landing/assets/img/home/wallet-club.webp" width="664" height="352" loading="lazy" decoding="async" alt="La tarjeta de sellos del club en el Wallet del celular, con el premio y los sellos que lleva"></div>
      <p class="m-flujo-sub">Para que vuelvan</p>
      <h3>Club de clientes</h3>
      <ol class="m-pasos-s">
        <li><b>1</b><span>Tu cliente escanea el QR de tu cartel, pone su nombre y su celular y guarda su tarjeta en el Wallet.</span></li>
        <li><b>2</b><span>En cada compra, tu cajero escanea su QR y suma un sello. Queda anotado quién lo cargó.</span></li>
        <li><b>3</b><span>Al completar la tarjeta, canjea su premio con el mismo QR.</span></li>
      </ol>
      <a class="m-mas" href="#club">Ver el club${flecha}</a>
    </article>
  </div>
</div></section>
${tienda()}

<section class="h-club" id="club" data-club data-impeccable-ignore="cramped-padding"><div class="h-club-pista"><div class="h-club-pin"><div class="wrap h-club-grid">
  <div>
    <p class="m-eyebrow m-claro">El club</p>
    <h2 class="m-h2">Una tarjeta que <span class="m-azul-claro">da gusto llenar</span>.</h2>
    <div class="h-pasos">
      <div class="h-paso act" data-paso="0"><b>1</b><div><h3>Se suma en segundos</h3><p>Toca la pieza, pone su nombre y su celular. Sin crear cuenta.</p></div></div>
      <div class="h-paso" data-paso="1"><b>2</b><div><h3>Suma un sello por visita</h3><p>Tu cajero escanea su QR y queda anotado quién cargó cada sello.</p></div></div>
      <div class="h-paso" data-paso="2"><b>3</b><div><h3>Canjea el premio</h3><p>Con su QR, una sola vez. Y la tarjeta se pone verde.</p></div></div>
    </div>
    <p class="h-club-nota">Se guarda en Apple Wallet o se usa desde el navegador. Google Wallet está en camino.</p>
  </div>
  <div class="h-club-cel">${cel(["2", "4", "6", "8"].map((n, i) => img(`tarjeta-${n}`, i === 3 ? "Tarjeta completa, en verde" : `Tarjeta con ${n} sellos`, `${i === 0 ? "" : ' style="opacity:0"'} data-sellos="${i}"`)).join(""), "h-cel-g")}</div>
</div></div></div></section>

<section class="m-sec m-panel" id="panel"><div class="wrap m-panel-grid">
  <div data-pre>
    <p class="m-eyebrow">Tu panel</p>
    <h2 class="m-h2">Medí cómo te va<br><span class="m-azul">contra tu competencia.</span></h2>
    <p class="m-lead">Reseñas y club en un solo panel, con reportes que te llegan solos.</p>
    <ul class="m-datos">
      <li><b>Tu competencia, a la vista</b><span>Sumá a tus competidores y compará tu calificación y las reseñas que captás contra las suyas.</span></li>
      <li><b>Un informe cada lunes</b><span>El resumen de tu semana en Google: cómo te encontraron, tus reseñas y cómo te fue contra la competencia.</span></li>
      <li><b>El resumen del mes</b><span>Para ver cómo evolucionás de un mes al otro.</span></li>
      <li><b>Toques, pieza por pieza</b><span>Poné una pieza en cada caja o con cada mozo y mirá cuánta gente toca cada una.</span></li>
      <li><b>Cuántos vuelven y cada cuánto</b><span>Los socios del club, sus visitas y a quién conviene hablarle.</span></li>
      <li><b>Cada uno con su cuenta</b><span>La caja sella, vos ves todo el negocio.</span></li>
    </ul>
    <span class="m-ej m-ej-fijo">Datos de ejemplo</span>
  </div>
  <div class="h-dobles" data-pre>${cel(img("panel-inicio", "Inicio del panel de MetricsField con el resumen del local"))}${cel(img("panel-seguimiento", "Seguimiento del club: cuántos vuelven y con qué frecuencia"))}</div>
</div></section>

<section class="m-sec m-carta" id="carta"><div class="wrap m-split">
  <div data-pre>
    <p class="m-eyebrow">Menú y links</p>
    <h2 class="m-h2">Tu menú,<br><span class="m-azul">sin reimprimir.</span></h2>
    <p class="m-lead">El QR de la mesa siempre abre la versión de hoy. Un plato nuevo, un precio que cambió, el menú del día.</p>
    <p class="m-p">Con Connect, tu página propia: tu menú, tus redes, tu ubicación y tu WhatsApp en un solo link. ¿Querés fotos de tus platos? Las sacamos nosotros.</p>
    <div class="m-acciones">${ext(wa("Hola, quiero consultar por un menú con fotos de mis platos"), "Consultar por el menú con fotos", "m-btn m-btn-pri")}</div>
  </div>
  <div data-pre><div class="h-carta" aria-label="Ejemplo de carta con un precio que cambia">
    <h3>Café de la esquina</h3>
    <div class="h-linea"><span>Café con leche</span><span class="h-precio"><span class="viejo">$3.200</span><span class="nuevo">$3.500</span></span></div>
    <div class="h-linea"><span>Tostado de jamón y queso</span><span class="h-precio"><span>$5.800</span></span></div>
    <div class="h-linea"><span>Medialunas x 3</span><span class="h-precio"><span>$2.900</span></span></div>
    <div class="h-qr"><i aria-hidden="true">${"<b></b>".repeat(9)}</i><span>El mismo QR de siempre. Cambió el precio y ya está.</span></div>
  </div></div>
</div></section>

<section class="m-sec m-empezar" id="empezar"><div class="wrap">
  <p class="m-eyebrow" data-pre>Empezar</p>
  <h2 class="m-h2" data-pre>Es más simple<br>de lo que parece.</h2>
  <ol class="m-pasos">
    <li data-pre><span class="m-n">1</span><h3>Elegís tus piezas</h3><p>Reseñas, club o las dos. Te ayudamos a arrancar por lo que más impacto tiene hoy en tu local.</p></li>
    <li data-pre><span class="m-n">2</span><h3>Lo dejamos funcionando</h3><p>En Córdoba instalamos. En el resto del país te llega listo para activar, con ayuda por WhatsApp.</p></li>
    <li data-pre><span class="m-n">3</span><h3>Medís y decidís</h3><p>El panel ordena la información y te marca el próximo paso.</p></li>
  </ol>
  <p class="m-extra" data-pre><a class="m-mas" href="/herramientas">Hacé la cuenta con tus números${flecha}</a><a class="m-mas" href="/guias">Leé las guías${flecha}</a></p>
</div></section>

<section class="m-sec m-piloto" id="piloto"><div class="wrap">
  <p class="m-eyebrow m-claro">Estamos eligiendo los primeros comercios</p>
  <h2 class="m-h2">Sumate al piloto del club en Córdoba.</h2>
  <p class="m-lead m-lead-claro">Un mes sin cargo para probarlo con tus clientes de verdad. Te abrimos tu panel y armamos tu programa con vos.</p>
  <div class="m-acciones">${ext(wa("Hola, quiero sumarme al piloto del club de MetricsField"), "Quiero sumarme al piloto", "m-btn m-btn-claro")}${ext(wa("Hola, quiero una DEMO de MetricsField"), "Pedir una demo", "m-link m-link-claro")}</div>
</div></section>
<section class="m-sec m-faq" id="faq"><div class="wrap"><p class="m-eyebrow">Preguntas frecuentes</p><h2 class="m-h2">Una respuesta corta<br>para cada duda.</h2>${faqHtml(FAQ_HOME)}</div></section>`;

  return pagina({
    ruta: "/",
    titulo: "MetricsField: reseñas en Google y club de clientes para tu local | Córdoba, Argentina",
    descripcion:
      "Un sticker NFC para recibir reseñas en Google y una tarjeta de sellos en el celular de tus clientes para darles una razón para volver. Un solo panel, y un menú y una página Connect que cambiás cuando quieras. Córdoba, Argentina.",
    cuerpo,
    cssExtra: ["home.css"],
    scripts: ["/landing/assets/home.js"],
    ld: [
      {
        "@type": "WebSite",
        "@id": `${SITIO}/#sitio`,
        url: `${SITIO}/`,
        name: "MetricsField",
        inLanguage: "es-AR",
        publisher: ORG,
      },
      faqLd(FAQ_HOME),
    ],
  });
}

// ---------------------------------------------------------------- verticales

/** El celular con la tarjeta del club sumando sellos (2, 4, 6 y 8), solo con CSS. */
function celularCiclo() {
  const imgs = ["2", "4", "6", "8"]
    .map(
      (n, i) =>
        `<img data-impeccable-ignore="buried-raster" src="/landing/assets/img/home/tarjeta-${n}.webp" alt="${i === 3 ? "Tarjeta de sellos completa: el premio está listo" : "Tarjeta de sellos del club en el celular"}" width="540" height="1038" decoding="async" style="--i:${i}">`,
    )
    .join("");
  return `<div class="h-cel h-cicla"><div class="h-cel-in">${imgs}</div></div>`;
}

function vertical(v) {
  const m = migas([["/", "Inicio"], [v.ruta, v.nombre]]);
  const cuerpo = `${m.html}
${(() => {
  const fotoHero = v.celular
    ? `<div class="h-escena h-escena-int" aria-label="La tarjeta del club en un celular, sumando sellos">${celularCiclo()}<span class="h-ej">Datos de ejemplo</span></div>`
    : v.fotoLocal ? foto("local", v.fotoLocal, "foto-local") : null;
  const textos = `<div class="eyebrow">${v.eyebrow}</div><h1>${v.h1}</h1><p class="lead">${v.lead}</p><div class="actions" style="margin-top:24px">${v.ctas.join("")}</div>`;
  return fotoHero ? `<header class="pagina-hero wrap con-foto${v.celular ? " con-celular" : ""}"><div>${textos}</div>${fotoHero}</header>` : `<header class="pagina-hero wrap">${textos}</header>`;
})()}
${v.fotoLocal && FOTOS.local ? "" : v.captura ? `<div class="wrap"><figure class="captura" style="margin:0"><img src="${v.captura.src}" alt="${esc(v.captura.alt)}" width="${v.captura.w}" height="${v.captura.h}" loading="lazy"></figure></div>` : ""}
${v.demo ? demoHtml(v.demo, encabezado) : ""}
<section style="padding-top:64px"><div class="wrap">${encabezado(v.featuresEyebrow, v.featuresH2)}<div class="features" data-revelar>${v.features
    .map(([h, p]) => `<div class="feature"><h3>${h}</h3><p>${p}</p></div>`)
    .join("")}</div></div></section>
<section style="padding-top:0"><div class="wrap">${encabezado("Cómo funciona", v.pasosH2)}<ol class="ciclo pasos-${v.pasos.length}">${v.pasos
    .map(([h, p], i) => `<li><span class="paso">Paso ${i + 1}</span><h3>${h}</h3><p>${p}</p></li>`)
    .join("")}</ol></div></section>
${v.extra ?? ""}
<section class="intel"><div class="wrap">${encabezado("Para seguir leyendo", "Guías sobre este tema.")}<div class="guias-grid">${v.guias
    .map((s) => tarjetaGuia(porSlug[s]))
    .join("")}</div></div></section>
<section><div class="wrap">${encabezado("Preguntas frecuentes", `Sobre ${v.nombre}.`)}${faqHtml(v.faq)}</div></section>
<section class="cta"><div class="wrap cta-grid"><h2>${v.ctaH2}</h2><div><p>${v.ctaP}</p><div class="actions">${v.ctasFinal.join("")}</div></div></div></section>`;

  return pagina({
    ruta: v.ruta,
    titulo: v.titulo,
    descripcion: v.descripcion,
    cuerpo,
    scripts: v.demo ? SCRIPTS_DEMO : [],
    cssExtra: v.celular ? ["home.css"] : [],
    ld: [
      m.ld,
      {
        "@type": v.tipoLd ?? "Service",
        name: v.nombreLd,
        description: v.descripcion,
        provider: ORG,
        areaServed: { "@type": "Country", name: "Argentina" },
        url: `${SITIO}${v.ruta}`,
        ...(v.ldExtra ?? {}),
      },
      faqLd(v.faq),
    ],
  });
}

const VERTICALES = [
  {
    ruta: "/reputacion",
    nombre: "Reseñas en Google",
    demo: "reputacion",
    nombreLd: "MetricsField: reseñas en Google",
    titulo: "Más reseñas en Google con carteles NFC y QR | MetricsField",
    descripcion:
      "Carteles NFC y QR que llevan a tus clientes directo a tu reseña en Google, y un panel con toques, reseñas y respuestas sugeridas. Córdoba y todo el país.",
    eyebrow: "Reseñas en Google · para posicionarte mejor",
    h1: "Más reseñas en Google, con un toque del celular.",
    lead: "Un cartel en el mostrador lleva a cada cliente directo a la ventana de reseña de tu ficha. Vos ves en un panel cuántos lo usaron, qué reseñas llegaron, qué valoran y qué hay que responder hoy.",
    ctas: [ext(wa("Hola, quiero una DEMO de MetricsField"), "Pedí tu demo gratis", "btn dark"), `<a class="btn" href="#tienda">Ver piezas y precios</a>`],
    // Si hay una foto del cartel en uso (fotos/productos/local.jpg), va esa.
    fotoLocal: "El cartel de MetricsField en el mostrador de un local",
    captura: { src: "/landing/assets/img/panel-resumen.webp", alt: "Resumen del panel con toques, reseñas y calificación", w: 1919, h: 874 },
    featuresEyebrow: "Qué incluye",
    featuresH2: "El cartel, el panel y alguien que te ayuda.",
    features: [
      ["Piezas NFC + QR", "Standee, tarjeta o sticker. Sin batería y sin app: el cliente acerca el celular o escanea, y se abre tu reseña."],
      ["El mismo camino para todos", "Todos los clientes van al mismo link público de Google, sin filtros por calificación ni premios. Lo que Google pide."],
      ["Toques y reseñas", "Cuántas veces se usó cada pieza, a qué hora y qué día, y cuántas reseñas llegaron después."],
      ["Respuestas sugeridas", "Cada reseña nueva llega con un borrador de respuesta para que contestar todas lleve minutos."],
      ["Qué dicen de vos", "Los temas que se repiten en las reseñas: lo que valoran y lo que conviene arreglar."],
      ["Tu visibilidad en Google", "Vistas de la ficha, pedidos de cómo llegar, llamadas y las búsquedas con las que te encontraron."],
    ],
    pasosH2: "En una semana lo tenés andando.",
    pasos: [
      ["Vinculamos tu ficha", "Conectamos el cartel con tu Perfil de Empresa de Google."],
      ["Lo instalamos", "En Córdoba vamos al local; al resto del país te llega listo."],
      ["Lo pide el equipo", "Una frase al cobrar y el cartel hace el resto."],
      ["Medís", "Tu portal privado muestra todo, sin usuario ni contraseña."],
    ],
    extra: tienda(),
    guias: ["como-conseguir-resenas-en-google", "posicionamiento-en-google-maps", "seo-local-posicionamiento-web", "geo-aparecer-en-respuestas-de-ia"],
    faq: [
      ["¿El NFC funciona con iPhone?", "Sí: los iPhone desde el 7 leen NFC sin apps (los más viejos que el XS necesitan abrir el lector desde el centro de control). En Android funciona en la mayoría de los equipos con NFC. Y cada pieza tiene además el QR impreso para cualquier celular."],
      ["¿Es seguro para mi ficha de Google?", "Sí. No compramos reseñas ni pedimos una calificación en particular: el cartel lleva a todos los clientes al mismo link público de Google. Eso es lo que permiten las políticas de Google."],
      ["¿Puedo cambiar a dónde lleva el cartel?", "Sí. El link pasa por nuestros servidores, así que si cambiás de ficha o de sucursal lo actualizamos sin reimprimir nada."],
      ["¿Cuánto cuesta?", "Las piezas se pagan una vez: standee $25.000, tarjeta PVC $10.000 y sticker NFC $15.000, más IVA. El servicio, con el panel integrado, cuesta $35.000 por mes + IVA, sin permanencia mínima."],
      ["¿Qué diferencia hay entre el standee y las tarjetas?", "El standee queda fijo en el mostrador y lo ven todos. Las tarjetas las lleva cada persona del equipo y permiten saber qué reseñas vinieron de quién."],
    ],
    ctaH2: "Que tu ficha te presente antes de conocerte.",
    ctaP: "Escribinos y te mostramos el panel con datos de ejemplo. Si te sirve, en una semana lo tenés en tu mostrador.",
    ctasFinal: [ext(wa("Hola, quiero empezar con MetricsField"), "Hablar por WhatsApp", "btn light"), `<a class="btn" href="/guias/como-conseguir-resenas-en-google">Leer la guía de reseñas</a>`],
    ldExtra: { serviceType: "Gestión de reseñas de Google para comercios" },
  },
  {
    ruta: "/loyalty",
    celular: true,
    nombre: "Club de clientes",
    demo: "loyalty",
    nombreLd: "MetricsField: club de clientes",
    titulo: "Club de clientes con tarjeta en el celular | MetricsField",
    descripcion:
      "Club de beneficios con tarjeta en el celular (Apple Wallet o navegador): alta con un toque, sellos o puntos, canje en el mostrador y quién vuelve. En etapa piloto en Córdoba.",
    eyebrow: "Club de clientes · piloto · una razón para volver",
    h1: "Que tus clientes vuelvan, y saber quiénes son.",
    lead: "Un club de beneficios con la tarjeta en la billetera del celular. El cliente se suma con un toque, junta sellos y canjea en el mostrador. Vos armás el programa a tu medida y sabés quién vuelve, cada cuánto y qué beneficio funciona.",
    ctas: [ext(wa("Hola, quiero ser comercio piloto del club de clientes de MetricsField"), "Quiero ser piloto", "btn dark"), `<a class="btn" href="/guias/tarjeta-de-fidelidad-google-wallet">Cómo funciona Wallet</a>`],
    featuresEyebrow: "Qué incluye el piloto",
    featuresH2: "Una tarjeta que no se pierde.",
    features: [
      ["Tarjeta en el celular", "Se guarda en Apple Wallet o se usa desde el navegador, sin instalar ninguna app. Google Wallet está en camino."],
      ["Tu programa a tu medida", "Elegís el premio, cuántos sellos hacen falta, tu color, tu sello y tu logo, y ves cómo queda la tarjeta antes de publicarla."],
      ["Sellos con un escaneo", "En el mostrador escaneás con el celular el QR de la tarjeta del cliente y le sumás el sello. Cada sello queda a nombre de quien lo cargó."],
      ["Canje seguro", "El código de canje sirve una sola vez y vence en 15 minutos. Cada operación queda registrada y se puede deshacer el mismo día."],
      ["Tu equipo, con su cuenta", "Cada persona entra con su cuenta de Google. Los empleados ven solo la caja; las dueñas ven todo."],
      ["Quién vuelve", "Clientes del club, visitas, cada cuánto vuelven y a quiénes conviene hablarles. Las notificaciones desde el panel son lo que viene."],
    ],
    pasosH2: "Así se suma un cliente.",
    pasos: [
      ["Toca la pieza", "El sticker o la tarjeta del mostrador abre la tarjeta del club."],
      ["Se suma y la guarda", "Con su consentimiento, y un botón la deja en Apple Wallet. También la puede usar desde el navegador."],
      ["Vuelve y muestra su QR", "En el mostrador lo escaneás y le sumás el sello."],
      ["Canjea su premio", "Con un código de un solo uso que validás vos."],
    ],
    extra: `<section class="intel"><div class="wrap">${encabezado(
      "Antes de empezar",
      "¿Cuánto vale que un cliente vuelva?",
      "Hacé la cuenta con los números de tu negocio. Es la pregunta que responde si un club de beneficios te conviene.",
    )}<div class="calcs" style="grid-template-columns:minmax(0,560px)">${CALCS.cliente}</div></div></section>`,
    guias: ["fidelizacion-de-clientes", "tarjeta-de-fidelidad-google-wallet", "clientes-recurrentes", "crm-gestion-de-clientes"],
    faq: [
      ["¿Ya se puede contratar?", "Todavía no como producto terminado: estamos haciendo un piloto con pocos comercios para ajustar el producto con uso real. Si te interesa, escribinos y te sumamos."],
      ["¿Funciona con iPhone?", "Sí. En iPhone la tarjeta se guarda en Apple Wallet. En Android se usa desde el navegador mientras sumamos Google Wallet, que está en camino."],
      ["¿Qué datos de mis clientes se guardan?", "Solo los que el cliente acepta compartir al sumarse, y para lo que se le explicó. Los usás para tu club, no se venden ni se comparten."],
      ["¿Es lo mismo que pedir reseñas a cambio de un premio?", "No. El club premia visitas y compras. Las reseñas de Google no se premian, porque las políticas de Google lo prohíben."],
      ["¿Y las notificaciones a mis clientes?", "Son lo que viene: todavía no las enviamos. Hoy el panel te muestra a quiénes conviene hablarles y los contactás vos, solo si aceptaron recibir promociones."],
    ],
    ctaH2: "La segunda visita es la que hace un cliente.",
    ctaP: "Buscamos comercios de Córdoba que quieran probar el club con nosotros y ayudarnos a mejorarlo.",
    ctasFinal: [ext(wa("Hola, quiero ser comercio piloto del club de clientes de MetricsField"), "Quiero ser piloto", "btn light"), `<a class="btn" href="/guias/fidelizacion-de-clientes">Leer la guía</a>`],
    ldExtra: { serviceType: "Programa de fidelización de clientes con tarjeta en el celular" },
  },
];

// ---------------------------------------------------------------- herramientas

function herramientas() {
  const m = migas([["/", "Inicio"], ["/herramientas", "Calculadoras"]]);
  const bloques = [
    [CALCS.resenas, "Cómo se calcula", `<p>Google muestra el promedio de todas las reseñas redondeado a un decimal. Si hoy tenés un promedio <em>r</em> con <em>n</em> reseñas y querés llegar a un mínimo <em>m</em> (para ver 4,7 alcanza con 4,65), las reseñas de 5★ seguidas que hacen falta son <strong>n × (m − r) ÷ (5 − m)</strong>, redondeado hacia arriba.</p><p>Una reseña de 1★ baja el promedio tanto como suben <strong>(r − 1) ÷ (5 − r)</strong> reseñas de 5★: con un 4,5 hacen falta 7 para compensarla. Por eso responder bien y resolver la queja vale tanto como pedir reseñas.</p>`, "como-conseguir-resenas-en-google"],
    [CALCS.cliente, "Cómo se calcula", `<p>Valor de un cliente = ticket promedio × margen × visitas por mes × meses que sigue viniendo. Es la ganancia que deja, no lo que factura.</p><p>La segunda parte responde cuánto suma lograr que vuelva un 10% más de tus clientes nuevos de cada mes. Sirve para decidir cuánto podés invertir en un beneficio sin perder plata.</p>`, "fidelizacion-de-clientes"],
  ];
  const cuerpo = `${m.html}
<header class="pagina-hero wrap"><div class="eyebrow">Herramientas · gratis, sin registrarte</div><h1>Calculadoras para decidir con números.</h1><p class="lead">Dos preguntas que todo comercio se hace, con la cuenta a la vista. Cambiá los valores y el resultado se actualiza solo.</p></header>
<h2 class="sr-only">Las dos calculadoras</h2>
${bloques
  .map(
    ([calc, h, texto, guia]) => `<section style="padding:40px 0"><div class="wrap articulo" style="padding:0">
  <div>${calc}</div>
  <div class="prosa"><h2 style="margin-top:0">${h}</h2>${texto}<p><a href="/guias/${guia}">Leer la guía: ${esc(porSlug[guia].h1)}</a></p></div></div></section>`,
  )
  .join("")}
${demoHtml("intel", encabezado)}
<section class="intel"><div class="wrap">${encabezado("Guías", "Para entender qué hacer con el resultado.")}<div class="guias-grid" data-revelar>${GUIAS.slice(0, 6).map(tarjetaGuia).join("")}</div></div></section>`;
  return pagina({
    ruta: "/herramientas",
    scripts: SCRIPTS_DEMO,
    titulo: "Calculadoras gratis de reseñas y clientes | MetricsField",
    descripcion:
      "Calculá cuántas reseñas de 5★ te faltan y cuánto vale un cliente que vuelve. Gratis y sin registrarte.",
    cuerpo,
    ld: [
      m.ld,
      ...[
        ["Calculadora de reseñas de Google", "Cuántas reseñas de 5 estrellas hacen falta para llegar a una calificación en Google."],
        ["Calculadora del valor de un cliente", "Ganancia que deja un cliente que vuelve durante todo el tiempo que sigue comprando."],
      ].map(([name, description]) => ({
        "@type": "WebApplication",
        name,
        description,
        url: `${SITIO}/herramientas`,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: "es-AR",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "ARS" },
        provider: ORG,
      })),
    ],
  });
}

// ---------------------------------------------------------------- guías

function indiceGuias() {
  const m = migas([["/", "Inicio"], ["/guias", "Guías"]]);
  const cuerpo = `${m.html}
<header class="pagina-hero wrap"><div class="eyebrow">Guías · actualizadas en 2026</div><h1>Todo lo que hay que saber para que te encuentren, te elijan y vuelvan.</h1><p class="lead">Reseñas de Google, posicionamiento en Maps, SEO local, GEO, fidelización, Google Wallet, clientes recurrentes, CRM y el ciclo de vida del cliente. Sin cifras inventadas y con las reglas de cada plataforma citadas.</p></header>
<section style="padding-top:20px"><div class="wrap"><div class="guias-grid">${GUIAS.map((g) => tarjetaGuia(g, 2)).join("")}</div></div></section>`;
  return pagina({
    ruta: "/guias",
    titulo: "Guías de reseñas, Google Maps y SEO local | MetricsField",
    descripcion:
      "Guías para comercios de Argentina: reseñas de Google, Google Maps, SEO local, GEO, fidelización, Google Wallet y CRM.",
    cuerpo,
    ld: [
      m.ld,
      {
        "@type": "CollectionPage",
        name: "Guías de MetricsField",
        url: `${SITIO}/guias`,
        inLanguage: "es-AR",
        publisher: ORG,
        mainEntity: {
          "@type": "ItemList",
          itemListElement: GUIAS.map((g, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITIO}/guias/${g.slug}`, name: g.h1 })),
        },
      },
    ],
  });
}

function fechaLarga(iso) {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function guia(g) {
  const ruta = `/guias/${g.slug}`;
  const m = migas([["/", "Inicio"], ["/guias", "Guías"], [ruta, g.tema]]);
  const cuerpo = `${m.html}
<header class="pagina-hero wrap"><div class="eyebrow">Guía · ${esc(g.tema)}</div><h1>${esc(g.h1)}</h1><p class="lead">${esc(g.lead)}</p><p class="actualizado">Actualizada el <time datetime="${ACTUALIZADO}">${fechaLarga(ACTUALIZADO)}</time> · Equipo de MetricsField</p></header>
<div class="wrap articulo">
<article class="prosa">
  <div class="resumen"><h2>En corto</h2><ul>${g.resumen.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>
  ${g.secciones.map((s) => `<h2>${esc(s.h2)}</h2>\n${s.html}`).join("\n")}
  ${g.calc ? `<h2>Hacé la cuenta</h2>${CALCS[g.calc]}` : ""}
  <h2>Preguntas frecuentes</h2>
  ${faqHtml(g.faq)}
</article>
<aside class="lateral" aria-label="Relacionado">
  <div class="caja"><h2>${esc(g.producto.nombre)}</h2><p>${esc(g.producto.texto)}</p><a class="btn dark" href="${g.producto.href}">Conocer más</a></div>
  <div class="caja"><h2>Guías relacionadas</h2><ul>${g.relacionadas.map((s) => `<li><a href="/guias/${s}">${esc(porSlug[s].h1)}</a></li>`).join("")}</ul></div>
  <div class="caja"><h2>¿Dudas?</h2><p>Escribinos y te respondemos nosotros, no un bot.</p>${ext(wa(`Hola, leí la guía "${g.h1}" y tengo una consulta`), "Preguntar por WhatsApp")}</div>
</aside>
</div>`;
  return pagina({
    ruta,
    titulo: g.titulo,
    descripcion: g.descripcion,
    cuerpo,
    tipoOg: "article",
    ld: [
      m.ld,
      {
        "@type": "Article",
        headline: g.h1,
        description: g.descripcion,
        inLanguage: "es-AR",
        datePublished: ACTUALIZADO,
        dateModified: ACTUALIZADO,
        author: ORG,
        publisher: ORG,
        mainEntityOfPage: `${SITIO}${ruta}`,
        image: `${SITIO}/landing/assets/img/og-image.jpg`,
        about: g.tema,
      },
      faqLd(g.faq),
    ],
  });
}

// ---------------------------------------------------------------- salida

// Verificación barata: toda guía relacionada tiene que existir.
for (const g of GUIAS) for (const s of g.relacionadas) if (!porSlug[s]) throw new Error(`Guía relacionada inexistente: ${g.slug} → ${s}`);
for (const v of VERTICALES) for (const s of v.guias) if (!porSlug[s]) throw new Error(`Guía inexistente en ${v.ruta}: ${s}`);

const rutas = [
  escribir("/", home()),
  ...VERTICALES.map((v) => escribir(v.ruta, vertical(v))),
  escribir("/herramientas", herramientas()),
  escribir("/guias", indiceGuias()),
  ...GUIAS.map((g) => escribir(`/guias/${g.slug}`, guia(g))),
];

// Lista de rutas para el sitemap (app/sitemap.ts la importa).
writeFileSync(
  join(RAIZ, "..", "..", "lib", "landing-rutas.json"),
  JSON.stringify({ actualizado: ACTUALIZADO, rutas }, null, 2) + "\n",
);
console.log(`Listo: ${rutas.length} páginas en public/landing/.`);
