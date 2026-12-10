/* Movimiento de la home de MetricsField. Sin librerías y sin nada inline (la CSP de la
   landing solo deja scripts propios). Si falla o está desactivado, la página se lee igual:
   todo el contenido está en el HTML y las animaciones solo lo realzan. */
(function () {
  "use strict";
  var reducido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 1) Aparición suave de los bloques al bajar. Solo se esconde lo que está debajo del
  //    pliegue: lo que ya se ve al cargar no parpadea.
  // El HTML marca esos bloques con data-pre y se ven siempre; recién acá, con JavaScript
  // andando, se esconden los que están bajo el pliegue para revelarlos al llegar.
  var bloques = document.querySelectorAll("[data-pre]");
  if (!reducido && "IntersectionObserver" in window) {
    var alto = window.innerHeight || 800;
    var obs = new IntersectionObserver(function (items) {
      items.forEach(function (it) {
        if (it.isIntersecting) {
          it.target.classList.add("h-in");
          obs.unobserve(it.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    Array.prototype.forEach.call(bloques, function (b, i) {
      if (b.getBoundingClientRect().top < alto) return;
      b.classList.add("h-pre");
      // Escalonado corto entre hermanos, sin pasarse.
      b.style.transitionDelay = Math.min(i % 4, 3) * 70 + "ms";
      obs.observe(b);
    });
  }

  // 2) El club: al bajar, la tarjeta suma sellos y el paso activo cambia.
  var club = document.querySelector("[data-club]");
  if (!club) return;
  var pista = club.querySelector(".h-club-pista");
  var imgs = club.querySelectorAll("img[data-sellos]");
  var pasos = club.querySelectorAll(".h-paso");
  var escritorio = window.matchMedia("(min-width: 900px) and (min-height: 760px)");
  var actual = -1;

  function mostrar(i) {
    if (i === actual) return;
    actual = i;
    Array.prototype.forEach.call(imgs, function (im, k) { im.style.opacity = k === i ? "1" : "0"; });
    // Los tres pasos del texto acompañan a la tarjeta: 2 → paso 1, 4 y 6 → paso 2, 8 → paso 3.
    var paso = i === 0 ? 0 : i === 3 ? 2 : 1;
    Array.prototype.forEach.call(pasos, function (p, k) { p.classList.toggle("act", k === paso); });
  }

  if (reducido) { club.classList.remove("vivo"); mostrar(3); return; }

  var pendiente = false;
  function medir() {
    pendiente = false;
    if (!escritorio.matches) { return; } // en el celular la tarjeta se queda quieta y se lee el texto
    var r = pista.getBoundingClientRect();
    var recorrido = r.height - window.innerHeight;
    if (recorrido <= 0) return;
    var p = Math.max(0, Math.min(1, -r.top / recorrido));
    mostrar(Math.min(3, Math.floor(p * 4)));
  }
  function alScroll() {
    if (!pendiente) { pendiente = true; window.requestAnimationFrame(medir); }
  }

  club.classList.add("vivo");
  window.addEventListener("scroll", alScroll, { passive: true });
  window.addEventListener("resize", alScroll);
  escritorio.addEventListener && escritorio.addEventListener("change", function () {
    // Al pasar de escritorio a celular dejamos todo visible y a la tarjeta en su estado final.
    if (!escritorio.matches) { club.classList.remove("vivo"); mostrar(3); } else { club.classList.add("vivo"); alScroll(); }
  });
  if (!escritorio.matches) { club.classList.remove("vivo"); mostrar(3); } else { medir(); }
})();
