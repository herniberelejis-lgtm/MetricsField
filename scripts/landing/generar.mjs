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
import { CALCS, ORGANIZACION, RETAIL_APP, SITIO, esc, faqHtml, faqLd, migas, pagina, wa } from "./plantilla.mjs";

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

function tarjetaGuia(g) {
  return `<a class="guia-card" href="/guias/${g.slug}"><span class="tema">${esc(g.tema)}</span><h3>${esc(g.h1)}</h3><p>${esc(g.descripcion)}</p></a>`;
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
  servicio: { nombre: "Servicio MetricsField", detalle: "$35.000/mes + IVA, panel integrado, sin permanencia", precio: "$35.000/mes + IVA", texto: "Reseñas en Google, club de clientes y carta, con un solo panel.", href: "/#como-funciona" },
  retail: { nombre: "Prueba de Retail", detalle: "30 días gratis, sin tarjeta", precio: "30 días gratis", texto: "La ganancia real de cada venta en Mercado Libre.", href: "/retail" },
};
const sumarSoftware = (id, texto = "Sumar a mi pedido", clase = "btn") => {
  const sw = SOFTWARE[id];
  return `<button class="${clase}" type="button" data-add="${sw.nombre}" data-tipo="servicio" data-detalle="${sw.detalle}" data-price="0">${texto}</button>`;
};

function tienda() {
  const sv = SOFTWARE.servicio;
  return `<section id="tienda"><div class="wrap">${encabezado(
    "Piezas NFC + QR y el servicio",
    "Elegí dónde empieza el contacto.",
    "Cada pieza lleva chip NFC y QR impreso, y se paga una vez. El servicio, con el panel integrado, es mensual y sin permanencia.",
  )}<div class="shop-grid" data-revelar>${PIEZAS.map(
    (p) => `<article class="shop-card">${foto(p.foto, `${p.nombre} de MetricsField con NFC y QR`) ?? `<div class="device" aria-hidden="true">${p.dibujo}</div>`}<h3>${p.nombre}</h3><p class="muted">${p.texto}</p><div class="price">${pesos(p.precio)}</div><small>Pago único · IVA no incluido</small><button class="btn dark" type="button" data-add="${p.nombre}" data-price="${p.precio}">Agregar al carrito</button></article>`,
  ).join("")}</div>
  <p class="tienda-sub">El servicio · sumalo al mismo pedido</p>
  <article class="servicio-card"><h3>${sv.nombre}</h3><span class="precio-grande">$35.000<small> /mes + IVA</small></span><p class="muted" style="margin:0">Un solo panel para que te elijan y para que vuelvan. Sin permanencia.</p><ul><li>Reseñas en Google: toques al cartel, reseñas nuevas con respuesta sugerida y tu visibilidad.</li><li>Club de clientes con tarjeta en Google Wallet y seguimiento de quién vuelve (hoy en piloto).</li><li>Carta y links que cambiás cuando quieras, sin reimprimir.</li></ul>${sumarSoftware("servicio", "Sumar el servicio a mi pedido", "btn dark")}<small class="muted">Las cartas con fotos de tus platos son un servicio aparte: <a href="${wa("Hola, quiero consultar por una carta con fotos de mis platos")}" target="_blank" rel="noopener">consultanos por WhatsApp</a>.</small></article>
  <p class="tienda-sub">Otro producto</p>
  <div class="software-grid" style="grid-template-columns:minmax(0,520px)">${["retail"]
    .map((id) => {
      const sw = SOFTWARE[id];
      return `<article class="software-card"><h3>Retail para Mercado Libre</h3><p>${sw.texto} <a href="${sw.href}">Ver más</a></p><span class="precio-sw">${sw.precio}</span>${sumarSoftware(id, "Sumar a mi pedido", "btn dark")}</article>`;
    })
    .join("")}</div></div></section>`;
}

// ---------------------------------------------------------------- home

// MetricsField es UNA marca y un panel. Lo que se vende: que te elijan (reseñas
// en Google) y que vuelvan (club de clientes en Google Wallet), más una carta con
// links que se cambia sin reimprimir. Retail (Mercado Libre) es un producto aparte.
// Cada cosa dice en qué estado está: no se promete lo que no existe todavía.
const barras = (alturas) => `<div class="mini-barras">${alturas.map((h, i) => `<i style="--h:${h}%;--i:${i}"></i>`).join("")}</div>`;

// Las tres puertas de la home: una vista mínima y animada de cada cosa. Datos de ejemplo.
const PUERTAS = [
  {
    href: "/reputacion",
    estado: ["ready", "Disponible"],
    nombre: "Reseñas en Google",
    texto: "Que te elijan: más reseñas y mejor reputación, con un toque.",
    vis: `<div class="vis vis-rep"><div class="rep-top"><b>4,7</b><span class="estrellas">${"<i></i>".repeat(5)}</span></div>${barras([30, 42, 38, 55, 64, 72, 88])}<span class="vis-pie">Reseñas por semana</span></div>`,
  },
  {
    href: "/loyalty",
    estado: ["pilot", "Piloto"],
    nombre: "Club de clientes",
    texto: "Que vuelvan: su tarjeta en el celular y tu programa a tu medida.",
    vis: `<div class="vis vis-loy"><div class="sellos">${Array.from({ length: 10 }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</div><span class="premio">Beneficio listo</span></div>`,
  },
  {
    href: "#carta",
    estado: ["ready", "Disponible"],
    nombre: "Carta y links",
    texto: "Tu carta y tus links siempre al día, sin reimprimir nada.",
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
  ["¿Qué es MetricsField?", "Una empresa de Córdoba, Argentina, que ayuda a comercios locales a que los elijan y a que vuelvan. Un sticker o una tarjeta NFC lleva a tus clientes a dejarte una reseña en Google; otra pieza los suma a tu club de clientes en Google Wallet; y tu carta y tus links los cambiás cuando quieras, sin reimprimir. Todo se ve en un solo panel. Además hay calculadoras y guías gratis y, aparte, Retail para vendedores de Mercado Libre."],
  ["¿Cuánto cuesta?", "Las piezas se pagan una vez: standee $25.000, tarjeta PVC $10.000 y sticker NFC $15.000, más IVA. El servicio, con el panel integrado, cuesta $35.000 por mes + IVA, sin permanencia. Las cartas con fotos de tus platos son un servicio aparte: consultanos."],
  ["¿Mis clientes tienen que instalar una app?", "No. La pieza abre desde el navegador del celular por NFC o QR, y la tarjeta del club vive en Google Wallet, que ya viene en Android."],
  ["¿Es seguro para mi ficha de Google?", "Sí. La pieza lleva a todos los clientes al mismo link público de Google para dejar su reseña, sin filtrar por calificación y sin premios a cambio, que es lo que piden las políticas de Google."],
  ["¿El club de clientes ya se puede contratar?", "Está en etapa piloto: lo estamos probando con pocos comercios antes de abrirlo. Si te interesa, escribinos y te sumamos a la lista."],
  ["¿Y las notificaciones a mis clientes?", "Son lo que viene: todavía no las enviamos. Hoy el panel te muestra a quiénes conviene hablarles (los que están cerca del premio, los que hace tiempo no vuelven, los nuevos) y los contactás vos, solo si aceptaron recibir promociones."],
  ["¿Qué es Retail?", "Un producto aparte, para quienes venden en Mercado Libre: calcula la ganancia real de cada venta, con comisión, envío, publicidad, impuestos y costo. La prueba gratis dura 30 días."],
  ["¿Funciona fuera de Córdoba?", "Sí. En Córdoba instalamos las piezas y al resto del país te las enviamos listas para activar, con ayuda por WhatsApp. Retail y las calculadoras funcionan online en todo el país."],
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
  const cuerpo = `<section class="hero"><div class="wrap">
  <div class="hero-cabeza"><div class="eyebrow">MetricsField · La forma nueva de hacer crecer tu local</div><h1>Más clientes nuevos.<span>Más clientes que vuelven.</span></h1></div>
  <div class="hero-grid"><div class="hero-main"><p class="lead hero-lead">Reseñas en Google que te traen gente nueva, y un club en el celular que hace volver a los de siempre. Un solo panel, y una carta que cambiás cuando quieras.</p>
  <div><div class="actions">${ext(
    wa("Hola, quiero una DEMO de MetricsField"),
    "Pedí tu demo gratis",
    "btn dark",
  )}<a class="btn" href="#tienda">Ver precios</a></div>
  <p class="precio-linea">Piezas desde <b>$10.000</b> + IVA, pago único · Servicio con el panel integrado <b>$35.000/mes</b> + IVA, sin permanencia</p>
  <ul class="trust"><li>Demo gratis por WhatsApp</li><li>Sin apps para tus clientes</li><li>Hecho en Córdoba, Argentina</li></ul></div></div>
  <div class="hero-side">${fotoHome()}<div class="cuenta"><p class="cuenta-t">Hacé la cuenta</p><p>Con un ticket de $10.000, <b>5 clientes más que vuelvan cada mes</b> ya superan en facturación lo que cuesta el servicio.</p><a href="/herramientas">Calculá con tu ticket</a></div></div></div>
  <div class="portal-title"><h2>Una sola marca, tres cosas para tu local</h2><p>Se contratan juntas o de a una, y se ven en el mismo panel.</p></div>
  <nav class="switchboard switchboard-otras" aria-label="Qué incluye MetricsField">${PUERTAS.map(
    (p, i) =>
      `<a class="door" href="${p.href}" data-animar><span class="door-top"><span class="num">0${i + 1}</span><span class="status ${p.estado[0]}">${p.estado[1]}</span></span><div class="vis-caja" aria-hidden="true">${p.vis}</div><div class="door-txt"><p class="door-titulo">${p.nombre}</p><p>${p.texto}</p></div><span class="ir">Ver más <span aria-hidden="true">→</span></span></a>`,
  ).join("")}</nav></div>
  <div class="ticker"><div class="wrap ticker-in">
    <div class="proof"><b>Gente nueva</b><span>más reseñas en tu ficha de Google para que te elijan cuando buscan cerca</span></div>
    <div class="proof"><b>Clientes que vuelven</b><span>una tarjeta de sellos en el celular: un motivo para volver</span></div>
    <div class="proof"><b>Costo bajo</b><span>desde $35.000/mes + IVA, sin permanencia y sin apps para tus clientes</span></div>
    <div class="proof"><b>Todo a la vista</b><span>reseñas, clientes que vuelven y tu carta en un solo panel</span></div>
  </div></div>
</section>
<section id="asi-funciona" style="padding-bottom:0"><div class="wrap">${encabezado(
    "Así funciona",
    "Un toque y el cliente ya está adentro.",
  )}<div class="features" data-revelar>${PASOS.map(
    ([n, titulo, texto]) => `<div class="feature"><span class="sol-icono" aria-hidden="true">${n}</span><h3>${titulo}</h3><p>${texto}</p></div>`,
  ).join("")}</div></div></section>
<section id="como-funciona"><div class="wrap">${encabezado(
    "Dos gestos, un solo panel",
    "Para que te elijan. Para que vuelvan.",
    "Cada cliente que entra a tu local puede hacer las dos cosas con el celular, y vos lo ves todo junto.",
  )}<div class="features dos" data-revelar>
  <article class="feature gesto"><span class="status ready">Disponible</span><h3>Para que te elijan</h3><p>Un sticker, una tarjeta o un standee con NFC y QR lleva a cada cliente directo a dejar su reseña en tu ficha de Google. El mismo camino para todos.</p><ul><li>Cuántos tocaron, a qué hora y qué día.</li><li>Las reseñas nuevas, con una respuesta sugerida.</li><li>Qué valoran y qué hay que arreglar.</li></ul><p><a href="/reputacion">Ver cómo funciona</a></p></article>
  <article class="feature gesto"><span class="status pilot">Piloto</span><h3>Para que vuelvan</h3><p>Otra pieza lleva al cliente a sumarse a tu club y guardar la tarjeta en Google Wallet. Vos armás tu programa a tu medida y sumás sellos escaneando su tarjeta con el celular.</p><ul><li>Tu premio, tu color, tu logo y tu sello.</li><li>Quién vuelve, cada cuánto y quién está por completar la tarjeta.</li><li>Tu equipo, con su propia cuenta y solo lo que le corresponde.</li></ul><p class="proximamente"><span class="status soon">Próximamente</span> Notificaciones a tus clientes, para avisarles directo desde el panel.</p><p><a href="/loyalty">Ver cómo funciona</a></p></article>
  </div></div></section>
<section id="carta" style="padding-top:0"><div class="wrap">${encabezado(
    "Carta y links",
    "Tu carta y tus links, siempre al día.",
    "Una página tuya con lo que el cliente busca: tu carta, tus redes y los botones para escribirte. La personalizás y la cambiás todas las veces que quieras, sin imprimir nada.",
  )}<div class="features" data-revelar>
  <div class="feature"><h3>Tu carta, a tu manera</h3><p>La armás con tu estilo y la modificás cuando quieras: un plato nuevo, un precio que cambió, el menú del día.</p></div>
  <div class="feature"><h3>Sin reimprimir</h3><p>El QR de la mesa o del cartel es dinámico: siempre abre la versión de hoy. Cambiás la carta y listo, el QR sigue siendo el mismo.</p></div>
  <div class="feature"><h3>Todos tus links en uno</h3><p>Carta, Instagram, ubicación y WhatsApp en una sola página, para que el cliente encuentre todo con un toque.</p></div></div>
  <div class="aparte" data-revelar><div><h3>¿Querés una carta con fotos de tus platos?</h3><p>Sacamos las fotos en tu local y armamos la carta con imágenes. Es un servicio aparte, que se coordina según tu local.</p></div><div class="actions">${ext(
    wa("Hola, quiero consultar por una carta con fotos de mis platos"),
    "Consultar por la carta con fotos",
    "btn dark",
  )}</div></div></div></section>
<section class="intel" id="intel"><div class="wrap">${encabezado(
    "Herramientas · gratis, desde hoy",
    "Tres preguntas que conviene contestar con números.",
    "Usalas sin registrarte. Las cuentas están explicadas al lado de cada resultado, y cada una tiene su guía para entender qué hacer después.",
    imgSolucion("panel", "Panel de métricas de MetricsField: toques al cartel por día, por NFC y por QR", "seccion-foto"),
  )}<div class="calcs" data-revelar>${CALCS.resenas}${CALCS.ml}${CALCS.cliente}</div>
  <p class="actualizado"><a href="/herramientas">Ver las calculadoras con la explicación completa</a> · <a href="/guias">Leer las guías</a></p></div></section>
<section id="ciclo" style="padding-top:0"><div class="wrap">${encabezado(
    "El ciclo completo del cliente",
    "Del primer “cerca de mí” a la recomendación.",
    "Cada etapa tiene un número que la mide. Nosotros nos ocupamos de que lo veas, en un solo panel.",
  )}<ol class="ciclo pasos-4" data-revelar>${CICLO.map(
    ([h, p, quien, guia], i) => `<li><span class="paso">Etapa ${i + 1}</span><p class="ciclo-titulo">${h}</p><p>${p}</p><a class="quien" href="${guia}">${quien} · leer la guía</a></li>`,
  ).join("")}</ol></div></section>
<section id="retail-aparte" style="padding-top:0"><div class="wrap"><div class="aparte" data-revelar><div><span class="status ready">Prueba gratis 30 días</span><h3>Otro producto: Retail, para vendedores de Mercado Libre</h3><p>Vendiste en Mercado Libre. Ahora sabé cuánto ganaste: comisión, envío, publicidad, impuestos y costo del producto, venta por venta.</p></div><div class="actions"><a class="btn dark" href="/retail">Conocer Retail</a>${ext(RETAIL_APP, "Pedir la prueba")}</div></div></div></section>
<section id="demo" style="padding-top:0"><div class="wrap">${encabezado(
    "Producto, no promesa",
    "Mirá qué decisiones te ayuda a tomar.",
    "Esta demo usa información de ejemplo. Sirve para entender el producto; no representa resultados de un cliente.",
  )}<div class="demo-shell" data-revelar><div class="demo-top"><div class="tabs" role="tablist" aria-label="Qué ves en el panel">
    <button class="tab" type="button" role="tab" aria-selected="true" data-demo="reputacion">Reseñas</button><button class="tab" type="button" role="tab" aria-selected="false" data-demo="loyalty">Club</button><button class="tab" type="button" role="tab" aria-selected="false" data-demo="retail">Retail</button><button class="tab" type="button" role="tab" aria-selected="false" data-demo="intel">Herramientas</button></div><span class="demo-label">Demo · datos de ejemplo</span></div>
  <div class="demo-content" aria-live="polite"><div class="demo-copy"><div class="eyebrow" data-demo-kicker>Reseñas y reputación en Google</div><h3 data-demo-title>La opinión aparece mientras todavía importa.</h3><p data-demo-text>Toques al cartel, reseñas nuevas, qué valoran y qué hay que responder hoy.</p></div>
  <div class="metric-grid"><div class="metric"><small data-metric-a-label>Toques al cartel</small><strong data-metric-a>148</strong></div><div class="metric"><small data-metric-b-label>Terminan en reseña</small><strong data-metric-b>62%</strong></div>
  <div class="chart" role="img" aria-label="Gráfico ilustrativo de una semana"><i class="bar" style="height:32%"></i><i class="bar" style="height:47%"></i><i class="bar" style="height:39%"></i><i class="bar" style="height:68%"></i><i class="bar" style="height:82%"></i><i class="bar" style="height:74%"></i><i class="bar" style="height:94%"></i></div></div></div></div></div></section>
${tienda()}
<section id="guias" class="intel"><div class="wrap">${encabezado(
    "Guías",
    "Lo que hay que saber, explicado sin vueltas.",
    "Reseñas, Google Maps, SEO local, GEO, fidelización, Mercado Libre y gestión de clientes. Escritas para servirte aunque nunca nos compres nada.",
  )}<div class="guias-grid" data-revelar>${GUIAS.slice(0, 6).map(tarjetaGuia).join("")}</div>
  <p class="actualizado"><a class="btn dark" href="/guias">Ver las ${GUIAS.length} guías</a></p></div></section>
<section class="start"><div class="wrap">${encabezado("De la idea al uso", "Empezar es simple.")}<div class="start-grid" data-revelar>
  <article class="start-item"><span class="num-paso" aria-hidden="true">01</span><h3>Elegís tus piezas</h3><p>Te ayudamos a empezar por lo que más impacto tiene hoy en tu local: reseñas, club o las dos.</p></article>
  <article class="start-item"><span class="num-paso" aria-hidden="true">02</span><h3>Lo dejamos funcionando</h3><p>En Córdoba instalamos. En el resto del país te llega listo para activar, con ayuda por WhatsApp.</p></article>
  <article class="start-item"><span class="num-paso" aria-hidden="true">03</span><h3>Medís y decidís</h3><p>El panel ordena la información y marca el próximo paso.</p></article></div></div></section>
<section id="faq" style="padding-top:0"><div class="wrap">${encabezado("Preguntas frecuentes", "Una respuesta corta para cada duda.")}${faqHtml(FAQ_HOME)}</div></section>
<section class="cta"><div class="wrap cta-grid"><h2>Pedí tu demo gratis.</h2><div><p>Escribinos <b>DEMO</b> por WhatsApp y coordinamos para mostrarte, con tu negocio, qué vas a ver en el panel y qué decisiones te ayudan a tomar.</p><div class="actions">${ext(
    wa("Hola, quiero una DEMO de MetricsField"),
    "Pedir demo por WhatsApp",
    "btn light",
  )}<a class="btn" href="#como-funciona">Ver cómo funciona</a></div></div></div></section>`;

  return pagina({
    ruta: "/",
    titulo: "MetricsField: más clientes nuevos y más clientes que vuelven | Córdoba, Argentina",
    descripcion:
      "Reseñas en Google que te traen gente nueva y un club de clientes en el celular que hace volver a los de siempre. Un solo panel, y una carta que cambiás cuando quieras. Córdoba, Argentina.",
    cuerpo,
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

function vertical(v) {
  const m = migas([["/", "Inicio"], [v.ruta, v.nombre]]);
  const cuerpo = `${m.html}
${(() => {
  const fotoHero = v.fotoLocal ? foto("local", v.fotoLocal, "foto-local") : null;
  const textos = `<div class="eyebrow">${v.eyebrow}</div><h1>${v.h1}</h1><p class="lead">${v.lead}</p><div class="actions" style="margin-top:24px">${v.ctas.join("")}</div>`;
  return fotoHero ? `<header class="pagina-hero wrap con-foto"><div>${textos}</div>${fotoHero}</header>` : `<header class="pagina-hero wrap">${textos}</header>`;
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
    eyebrow: "Reseñas en Google · para que te elijan",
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
    ctaH2: "Que te elijan antes de conocerte.",
    ctaP: "Escribinos y te mostramos el panel con datos de ejemplo. Si te sirve, en una semana lo tenés en tu mostrador.",
    ctasFinal: [ext(wa("Hola, quiero empezar con MetricsField"), "Hablar por WhatsApp", "btn light"), `<a class="btn" href="/guias/como-conseguir-resenas-en-google">Leer la guía de reseñas</a>`],
    ldExtra: { serviceType: "Gestión de reseñas de Google para comercios" },
  },
  {
    ruta: "/retail",
    nombre: "Retail",
    demo: "retail",
    nombreLd: "MetricsField Retail",
    tipoLd: "SoftwareApplication",
    titulo: "Ganancia real de cada venta en Mercado Libre | MetricsField Retail",
    descripcion:
      "Conectá Mercado Libre y mirá la ganancia real de cada venta: comisión, envío, publicidad, IVA, impuestos y costo. Prueba gratis de 30 días, sin tarjeta.",
    eyebrow: "Retail · Mercado Libre",
    h1: "Vendiste. Ahora sabé cuánto ganaste de verdad.",
    lead: "Mercado Libre te muestra cuánto facturaste. Retail te muestra cuánto te quedó: descuenta comisión, envío, publicidad, IVA, otros impuestos y el costo de cada producto, venta por venta.",
    ctas: [ext(RETAIL_APP, "Pedir la prueba gratis", "btn dark"), sumarSoftware("retail", "Pedirla por WhatsApp")],
    featuresEyebrow: "Qué ves",
    featuresH2: "El número que importa, sin planilla.",
    features: [
      ["Ganancia neta por venta", "Precio menos comisión, cargo fijo, envío, publicidad, IVA, otros impuestos y costo del producto."],
      ["Margen por producto", "Cuáles te dejan plata, cuáles apenas y cuáles venden a pérdida sin que se note."],
      ["Costos con historial", "Cargás el costo una vez y, si cambia, el pasado se sigue calculando con el costo de ese momento."],
      ["Publicidad que rinde", "Mercado Ads y la publicidad externa que cargues, comparadas con la ganancia que trajeron."],
      ["Fiscalidad argentina", "IVA de Responsable Inscripto sobre las ventas reales e Ingresos Brutos configurable."],
      ["Honesto con los datos", "Si a una venta le falta el costo, la mostramos aparte en vez de contarla como ganancia."],
    ],
    pasosH2: "Del primer ingreso al número real.",
    pasos: [
      ["Pedís la prueba", "30 días gratis, sin tarjeta."],
      ["Conectás Mercado Libre", "Con el permiso oficial, sin compartir tu contraseña."],
      ["Cargás tus costos", "Una vez por producto; te ayudamos con los primeros."],
      ["Ves tu margen", "Por venta, producto y mes, con el detalle de cada descuento."],
    ],
    extra: `<section class="intel"><div class="wrap">${encabezado(
      "Probalo ya",
      "Hacé la cuenta con una venta tuya.",
      "La misma cuenta que hace Retail, para una sola venta. Retail la hace sola para todas, con los datos reales de tu cuenta.",
    )}<div class="calcs" style="grid-template-columns:minmax(0,560px)">${CALCS.ml}</div></div></section>`,
    guias: ["rentabilidad-real-mercado-libre", "clientes-recurrentes", "ciclo-de-vida-del-cliente"],
    faq: [
      ["¿Cómo calcula la ganancia real?", "Toma de Mercado Libre la comisión, el envío y la publicidad de cada operación, suma IVA y los otros impuestos que configures, y resta el costo del producto que cargaste. Lo que queda es la ganancia neta."],
      ["¿Tengo que darles mi contraseña de Mercado Libre?", "No. Te conectás con el permiso oficial de Mercado Libre (OAuth) y podés revocarlo cuando quieras desde tu cuenta."],
      ["¿Cuánto dura la prueba?", "30 días, sin tarjeta. Te ayudamos a conectar la cuenta y a cargar los primeros costos."],
      ["¿Sirve si vendo poco?", "Sí: con pocas ventas un producto a pérdida pesa más. Lo importante es tener cargado el costo de lo que vendés."],
      ["¿Mis datos los ve otro vendedor?", "No. Cada cuenta está aislada en la base de datos: aunque hubiera un error en el código, la base no deja ver datos de otra cuenta."],
    ],
    ctaH2: "Facturar más no siempre es ganar más.",
    ctaP: "Pedí la prueba y en unos días sabés qué productos te dejan plata y cuáles no.",
    ctasFinal: [ext(RETAIL_APP, "Pedir la prueba gratis", "btn light"), `<a class="btn" href="/guias/rentabilidad-real-mercado-libre">Leer la guía</a>`],
    ldExtra: { applicationCategory: "BusinessApplication", operatingSystem: "Web", offers: { "@type": "Offer", price: "0", priceCurrency: "ARS", description: "Prueba gratis de 30 días" } },
  },
  {
    ruta: "/loyalty",
    nombre: "Club de clientes",
    demo: "loyalty",
    nombreLd: "MetricsField: club de clientes",
    titulo: "Club de clientes con Google Wallet | MetricsField",
    descripcion:
      "Club de beneficios con tarjeta en Google Wallet: alta con un toque, sellos o puntos, canje en el mostrador y quién vuelve. En etapa piloto en Córdoba.",
    eyebrow: "Club de clientes · piloto · para que vuelvan",
    h1: "Que tus clientes vuelvan, y saber quiénes son.",
    lead: "Un club de beneficios con la tarjeta en la billetera del celular. El cliente se suma con un toque, junta sellos y canjea en el mostrador. Vos armás el programa a tu medida y sabés quién vuelve, cada cuánto y qué beneficio funciona.",
    ctas: [ext(wa("Hola, quiero ser comercio piloto del club de clientes de MetricsField"), "Quiero ser piloto", "btn dark"), `<a class="btn" href="/guias/tarjeta-de-fidelidad-google-wallet">Cómo funciona Wallet</a>`],
    featuresEyebrow: "Qué incluye el piloto",
    featuresH2: "Una tarjeta que no se pierde.",
    features: [
      ["Tarjeta en Google Wallet", "Se guarda en la billetera del celular, como una tarjeta de embarque. No hay app para instalar."],
      ["Tu programa a tu medida", "Elegís el premio, cuántos sellos hacen falta, tu color, tu sello y tu logo, y ves cómo queda la tarjeta antes de publicarla."],
      ["Sellos con un escaneo", "En el mostrador escaneás con el celular el QR de la tarjeta del cliente y le sumás el sello. Cada sello queda a nombre de quien lo cargó."],
      ["Canje seguro", "El código de canje sirve una sola vez y vence en 15 minutos. Cada operación queda registrada y se puede deshacer el mismo día."],
      ["Tu equipo, con su cuenta", "Cada persona entra con su cuenta de Google. Los empleados ven solo la caja; las dueñas ven todo."],
      ["Quién vuelve", "Clientes del club, visitas, cada cuánto vuelven y a quiénes conviene hablarles. Las notificaciones desde el panel son lo que viene."],
    ],
    pasosH2: "Así se suma un cliente.",
    pasos: [
      ["Toca la pieza", "El sticker o la tarjeta del mostrador abre la tarjeta del club."],
      ["Se suma y la guarda", "Con su consentimiento, y un botón la deja en Google Wallet."],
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
      ["¿Funciona con iPhone?", "La tarjeta del piloto es de Google Wallet, que viene en Android. En iPhone el cliente puede usar el club desde el navegador mientras sumamos Apple Wallet."],
      ["¿Qué datos de mis clientes se guardan?", "Solo los que el cliente acepta compartir al sumarse, y para lo que se le explicó. Los usás para tu club, no se venden ni se comparten."],
      ["¿Es lo mismo que pedir reseñas a cambio de un premio?", "No. El club premia visitas y compras. Las reseñas de Google no se premian, porque las políticas de Google lo prohíben."],
      ["¿Y las notificaciones a mis clientes?", "Son lo que viene: todavía no las enviamos. Hoy el panel te muestra a quiénes conviene hablarles y los contactás vos, solo si aceptaron recibir promociones."],
    ],
    ctaH2: "La segunda visita es la que hace un cliente.",
    ctaP: "Buscamos comercios de Córdoba que quieran probar el club con nosotros y ayudarnos a mejorarlo.",
    ctasFinal: [ext(wa("Hola, quiero ser comercio piloto del club de clientes de MetricsField"), "Quiero ser piloto", "btn light"), `<a class="btn" href="/guias/fidelizacion-de-clientes">Leer la guía</a>`],
    ldExtra: { serviceType: "Programa de fidelización de clientes con Google Wallet" },
  },
];

// ---------------------------------------------------------------- herramientas

function herramientas() {
  const m = migas([["/", "Inicio"], ["/herramientas", "Calculadoras"]]);
  const bloques = [
    [CALCS.resenas, "Cómo se calcula", `<p>Google muestra el promedio de todas las reseñas redondeado a un decimal. Si hoy tenés un promedio <em>r</em> con <em>n</em> reseñas y querés llegar a un mínimo <em>m</em> (para ver 4,7 alcanza con 4,65), las reseñas de 5★ seguidas que hacen falta son <strong>n × (m − r) ÷ (5 − m)</strong>, redondeado hacia arriba.</p><p>Una reseña de 1★ baja el promedio tanto como suben <strong>(r − 1) ÷ (5 − r)</strong> reseñas de 5★: con un 4,5 hacen falta 7 para compensarla. Por eso responder bien y resolver la queja vale tanto como pedir reseñas.</p>`, "como-conseguir-resenas-en-google"],
    [CALCS.ml, "Cómo se calcula", `<p>Ganancia = precio − costo − (comisión × precio) − cargo fijo − envío a tu cargo − publicidad por venta − (impuestos × precio).</p><p>La comisión depende de la categoría y del tipo de publicación, y el cargo fijo aplica a los productos más baratos: usá los valores que figuran en el detalle de tu venta. Si sos Responsable Inscripto, sumá en impuestos el IVA que no recuperás y los Ingresos Brutos.</p>`, "rentabilidad-real-mercado-libre"],
    [CALCS.cliente, "Cómo se calcula", `<p>Valor de un cliente = ticket promedio × margen × visitas por mes × meses que sigue viniendo. Es la ganancia que deja, no lo que factura.</p><p>La segunda parte responde cuánto suma lograr que vuelva un 10% más de tus clientes nuevos de cada mes. Sirve para decidir cuánto podés invertir en un beneficio sin perder plata.</p>`, "fidelizacion-de-clientes"],
  ];
  const cuerpo = `${m.html}
<header class="pagina-hero wrap"><div class="eyebrow">Herramientas · gratis, sin registrarte</div><h1>Calculadoras para decidir con números.</h1><p class="lead">Tres preguntas que todo comercio y vendedor se hace, con la cuenta a la vista. Cambiá los valores y el resultado se actualiza solo.</p></header>
<h2 class="sr-only">Las tres calculadoras</h2>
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
    titulo: "Calculadoras gratis de reseñas, ventas y clientes | MetricsField",
    descripcion:
      "Calculá cuántas reseñas de 5★ te faltan, cuánto ganás de verdad por venta en Mercado Libre y cuánto vale un cliente que vuelve. Gratis y sin registrarte.",
    cuerpo,
    ld: [
      m.ld,
      ...[
        ["Calculadora de reseñas de Google", "Cuántas reseñas de 5 estrellas hacen falta para llegar a una calificación en Google."],
        ["Calculadora de ganancia en Mercado Libre", "Ganancia real de una venta en Mercado Libre después de comisión, envío, publicidad, impuestos y costo."],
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
<header class="pagina-hero wrap"><div class="eyebrow">Guías · actualizadas en 2026</div><h1>Todo lo que hay que saber para que te encuentren, te elijan y vuelvan.</h1><p class="lead">Reseñas de Google, posicionamiento en Maps, SEO local, GEO, rentabilidad en Mercado Libre, fidelización, Google Wallet, clientes recurrentes, CRM y el ciclo de vida del cliente. Sin cifras inventadas y con las reglas de cada plataforma citadas.</p></header>
<section style="padding-top:20px"><div class="wrap"><div class="guias-grid">${GUIAS.map(tarjetaGuia).join("")}</div></div></section>`;
  return pagina({
    ruta: "/guias",
    titulo: "Guías de reseñas, Google Maps y SEO local | MetricsField",
    descripcion:
      "Guías para comercios de Argentina: reseñas de Google, Google Maps, SEO local, GEO, rentabilidad en Mercado Libre, fidelización, Google Wallet y CRM.",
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
