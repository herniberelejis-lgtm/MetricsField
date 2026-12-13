/* Movimiento de la home de MetricsField. Sin librerías y sin nada inline (la CSP de la
   landing solo deja scripts propios). Si falla o está desactivado, la página se lee igual:
   todo el contenido está en el HTML y las animaciones solo lo realzan. */
(function () {
  "use strict";
  var reducido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  // Lo que aparece y desaparece (los avisos de la primera pantalla) solo se esconde si el script anda.
  document.documentElement.classList.add("f-js");

  // 1) Aparición suave de los bloques al bajar. Solo se esconde lo que está debajo del pliegue: lo que
  //    ya se ve al cargar no parpadea. El HTML se ve completo; recién acá, con JavaScript andando, se
  //    esconden los que faltan para revelarlos al llegar.
  var bloques = $$("[data-pre]");
  var ioVivo = false;
  if (!reducido && "IntersectionObserver" in window) {
    var alto = window.innerHeight || 800;
    var obs = new IntersectionObserver(function (items) {
      ioVivo = true;
      items.forEach(function (it) {
        if (it.isIntersecting) { it.target.classList.add("h-in"); obs.unobserve(it.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    bloques.forEach(function (b, i) {
      if (b.getBoundingClientRect().top < alto) return;
      b.classList.add("h-pre");
      b.style.transitionDelay = Math.min(i % 4, 3) * 70 + "ms";
      obs.observe(b);
    });
    // Si el observador nunca responde (un navegador raro, una extensión), nada queda escondido.
    setTimeout(function () {
      if (!ioVivo) bloques.forEach(function (b) { b.classList.add("h-in"); });
    }, 2500);
    // Quien navega con el teclado llega a un enlace escondido: se muestra al instante.
    document.addEventListener("focusin", function (e) {
      var b = e.target && e.target.closest ? e.target.closest(".h-pre") : null;
      if (b) { b.classList.add("h-in", "h-ya"); }
    });
  }

  // Pausa de las animaciones (WCAG 2.2.2): detiene el brillo, lo que flota y el bucle de la tarjeta.
  var quieto = false;
  var botonPausa = $("[data-pausa]");
  if (botonPausa) {
    if (reducido) botonPausa.hidden = true;
    botonPausa.addEventListener("click", function () {
      quieto = !quieto;
      document.documentElement.classList.toggle("f-quieto", quieto);
      botonPausa.setAttribute("aria-pressed", quieto ? "true" : "false");
      botonPausa.textContent = quieto ? "Reanudar animaciones" : "Pausar animaciones";
    });
  }

  // 2) La tarjeta del club de ejemplo: n sellos (0 a 8), el texto y el verde al completar.
  function ponerTarjeta(card, n) {
    if (!card) return;
    n = clamp(Math.round(n), 0, 8);
    if (card.getAttribute("data-n") === String(n)) return;
    card.setAttribute("data-n", String(n));
    $$(".f-s", card).forEach(function (s, i) { s.classList.toggle("on", i < n); });
    var c = $("[data-cuenta-n]", card); if (c) c.textContent = n;
    var t = $("[data-card-txt]", card);
    if (t) {
      var f = 8 - n;
      t.textContent = n >= 8 ? "Tarjeta completa. Tu café gratis te espera." : "Te falta" + (f === 1 ? "" : "n") + " " + f + " sello" + (f === 1 ? "" : "s") + " para tu café gratis.";
    }
    card.classList.toggle("listo", n >= 8);
  }

  // 3) Primera pantalla: la tarjeta se llena sola en bucle, con el aviso de "+1 sello" y el de premio
  //    listo; se mueve con el puntero y con el scroll. Se pausa cuando no se ve.
  var hero = $("[data-hero]");
  if (hero) {
    var cardHero = $("[data-card=hero]", hero);
    var toastSello = $("[data-sello]", hero);
    var toastPremio = $("[data-premio]", hero);
    var visible = true, n = 5, timer = 0;
    var destello = function (el, ms) {
      if (!el) return;
      el.classList.add("pop");
      setTimeout(function () { el.classList.remove("pop"); }, ms);
    };
    var paso = function () {
      clearTimeout(timer);
      if (!visible || document.hidden || quieto) { timer = setTimeout(paso, 600); return; }
      if (n >= 8) {
        // Premio listo: se queda un rato en verde y vuelve a empezar.
        destello(toastPremio, 2600);
        timer = setTimeout(function () { n = 0; ponerTarjeta(cardHero, n); timer = setTimeout(paso, 900); }, 3200);
        n = 9; return;
      }
      n += 1;
      ponerTarjeta(cardHero, n);
      if (n < 8) destello(toastSello, 1100);
      timer = setTimeout(paso, n >= 8 ? 300 : 1250);
    };
    if (!reducido) {
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe(hero);
      }
      timer = setTimeout(paso, 1400);
      var escena = $("[data-escena]", hero);
      if (escena && window.matchMedia("(hover: hover)").matches) {
        hero.addEventListener("pointermove", function (e) {
          var r = hero.getBoundingClientRect();
          hero.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 2 - 1).toFixed(3));
          hero.style.setProperty("--my", ((e.clientY - r.top) / r.height * 2 - 1).toFixed(3));
        });
        hero.addEventListener("pointerleave", function () { hero.style.setProperty("--mx", "0"); hero.style.setProperty("--my", "0"); });
      }
    } else {
      ponerTarjeta(cardHero, 5);
    }
  }

  // 4) Movimiento atado al scroll: cada bloque con data-prog recibe --p (0 a 1) según cuánto subió en
  //    la pantalla. El CSS lo usa para encender estrellas, crecer barras y dibujar la línea. La
  //    tarjeta del club (data-prog-card) suma un sello por tramo. Sin JavaScript --p vale 1.
  var progs = $$("[data-prog]");
  var vistos = new Set();
  if (progs.length && "IntersectionObserver" in window) {
    var ver = new IntersectionObserver(function (items) {
      items.forEach(function (it) { if (it.isIntersecting) vistos.add(it.target); else vistos.delete(it.target); });
      pedir();
    }, { rootMargin: "20% 0px 20% 0px" });
    progs.forEach(function (el) { ver.observe(el); });
  }
  var esperando = false;
  function pedir() { if (!esperando) { esperando = true; requestAnimationFrame(tick); } }
  function tick() {
    esperando = false;
    var vh = window.innerHeight || 800;
    if (hero) hero.style.setProperty("--sy", clamp(window.scrollY / Math.max(hero.offsetHeight, 1), 0, 1).toFixed(3));
    vistos.forEach(function (el) {
      var r = el.getBoundingClientRect();
      // 0 cuando el bloque asoma por abajo, 1 cuando ya está casi arriba.
      var p = clamp(1 - (r.top - vh * 0.12) / (vh * 0.72), 0, 1);
      el.style.setProperty("--p", p.toFixed(3));
      if (el.hasAttribute("data-prog-card")) ponerTarjeta($("[data-card]", el), clamp(p * 9, 0, 8.4));
    });
  }
  if (!reducido && progs.length) {
    // Antes del primer tick, lo que está "por entrar" arranca en su estado inicial, no en el final.
    progs.forEach(function (el) { el.style.setProperty("--p", "0"); });
    var tarjetaClub = $("[data-prog-card] [data-card]");
    if (tarjetaClub) ponerTarjeta(tarjetaClub, 0);
    window.addEventListener("scroll", pedir, { passive: true });
    window.addEventListener("resize", pedir);
    pedir();
  } else {
    var tc = $("[data-prog-card] [data-card]");
    if (tc) ponerTarjeta(tc, 8);
  }

  // 5) Las cifras del panel cuentan hasta su valor cuando se ven.
  var cuentas = $$("[data-cuenta]");
  function contar(el) {
    var fin = parseInt(el.getAttribute("data-cuenta"), 10) || 0;
    if (reducido) { el.textContent = fin; return; }
    var t0 = null;
    (function frame(t) {
      if (t0 === null) t0 = t;
      var k = clamp((t - t0) / 1400, 0, 1);
      el.textContent = Math.round(fin * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(frame);
    })(performance.now());
  }
  if (cuentas.length && "IntersectionObserver" in window && !reducido) {
    cuentas.forEach(function (el) { el.textContent = "0"; });
    var oc = new IntersectionObserver(function (items) {
      items.forEach(function (it) { if (it.isIntersecting) { contar(it.target); oc.unobserve(it.target); } });
    }, { threshold: 0.6 });
    cuentas.forEach(function (el) { oc.observe(el); });
  }
})();
