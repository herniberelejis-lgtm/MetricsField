import { colorDeTarjeta, type EstadoSellos } from "@/lib/loyalty-sellos";
import { paletaTarjeta } from "@/lib/loyalty-color";
import SelloIcono, { RegaloIcono } from "./SelloIcono";

// La tarjeta que ve el cliente final: el logo y el color del local, un cuadro
// de sellos que se va llenando y una sola frase que dice cuánto falta. Es
// presentación pura (sin estado): todo viene calculado de lib/loyalty-sellos.
//
// Los colores salen de la paleta del fondo (lib/loyalty-color.ts), la misma que
// usa el pase de Apple: la tinta de los sellos y del texto es del tono del fondo,
// los sellos que faltan son un hueco con borde punteado, y el último casillero
// es siempre el regalo, para que se vea a dónde se llega. Si el local tiene un premio intermedio, su casillero
// también lleva el regalo, para que se vea la parada en el camino.

export default function TarjetaSellos({
  nombreComercio,
  nombreCliente,
  color: colorMarca,
  icono,
  logoSrc,
  sellos,
  saldo,
  nombreBeneficio,
  hito = null,
}: {
  nombreComercio: string;
  nombreCliente: string;
  color: string;
  icono: string;
  /** null si el local no cargó logo: queda la inicial del nombre. */
  logoSrc: string | null;
  sellos: EstadoSellos;
  saldo: number;
  nombreBeneficio: string | null;
  /** Premio intermedio: a cuántos sellos y cuál. No descuenta sellos (ver lib/db/loyalty.ts). */
  hito?: { sellos: number; nombre: string } | null;
}) {
  const conHito = sellos.modo === "sellos" && hito !== null && hito.sellos >= 1 && hito.sellos < sellos.meta ? hito : null;
  // Al completar la tarjeta se pone verde sola, sea cual sea el color del local.
  const color = colorDeTarjeta(colorMarca, sellos.completa);
  const { tinta, suave, hueco, borde } = paletaTarjeta(color);
  const columnas = sellos.meta <= 8 ? 4 : sellos.meta <= 10 ? 5 : 6;

  return (
    <section
      className="rounded-3xl p-5"
      style={{ background: color, color: tinta, transition: "background-color .4s ease", boxShadow: "0 10px 30px -12px rgba(17,24,39,.35)" }}
      data-premio-listo={sellos.completa ? "si" : "no"}
      aria-label={`Tarjeta de ${nombreComercio}`}
    >
      <div className="flex items-center gap-3">
        <span
          className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-base font-semibold"
          style={{ color: paletaTarjeta(colorMarca).modo === "oscuro" ? paletaTarjeta(colorMarca).fondo : paletaTarjeta(colorMarca).tinta }}
        >
          {nombreComercio.trim().charAt(0).toUpperCase()}
          {logoSrc && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoSrc} alt="" className="absolute inset-0 h-full w-full bg-white object-contain p-1.5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{nombreComercio}</p>
          <p className="truncate text-xs" style={{ color: suave }}>
            {nombreCliente}
          </p>
        </div>
        {sellos.modo === "sellos" && (
          <p className="text-2xl font-semibold tabular-nums" aria-label={`${sellos.conseguidos} de ${sellos.meta} sellos`}>
            {sellos.conseguidos}
            <span className="text-base font-medium" style={{ color: suave }}>
              {" "}
              / {sellos.meta}
            </span>
          </p>
        )}
      </div>

      {sellos.modo === "sellos" ? (
        <>
          <ul className="mt-5 grid gap-2.5" style={{ gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` }}>
            {Array.from({ length: sellos.meta }, (_, i) => {
              const lleno = i < sellos.conseguidos;
              const esPremio = i === sellos.meta - 1;
              const esHito = conHito !== null && i === conHito.sellos - 1;
              const estilo = lleno
                ? { background: tinta, color, boxShadow: `inset 0 0 0 3px ${color}55` }
                : esPremio || esHito
                  ? { background: hueco, color: tinta, border: `1.5px solid ${tinta}` }
                  : { background: hueco, border: `1.5px dashed ${borde}` };
              return (
                <li
                  key={i}
                  className="flex aspect-square items-center justify-center rounded-full text-[1.35rem]"
                  style={estilo}
                  aria-label={
                    esPremio ? (lleno ? "Premio conseguido" : "Premio") : esHito ? (lleno ? "Premio intermedio conseguido" : "Premio intermedio") : lleno ? "Sello conseguido" : "Sello pendiente"
                  }
                >
                  {esPremio || (esHito && !lleno) ? (
                    <RegaloIcono />
                  ) : lleno ? (
                    <SelloIcono id={icono} />
                  ) : (
                    <span aria-hidden className="text-sm font-semibold" style={{ color: suave }}>
                      {i + 1}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-sm font-medium">
            {sellos.completa
              ? `¡Completaste la tarjeta! Mostrá tu QR en la caja y canjeá ${nombreBeneficio ?? "tu premio"}.`
              : `${sellos.faltan === 1 ? "Te falta 1 sello" : `Te faltan ${sellos.faltan} sellos`}${nombreBeneficio ? ` para ${nombreBeneficio}` : ""}.`}
          </p>
          {conHito && !sellos.completa && (
            <p className="mt-1 text-xs" style={{ color: suave }}>
              {sellos.conseguidos >= conHito.sellos
                ? `Ya llegaste a ${conHito.nombre}: pedíselo al local con tu QR (no te descuenta sellos).`
                : `A los ${conHito.sellos} sellos: ${conHito.nombre}, sin perder tus sellos.`}
            </p>
          )}
        </>
      ) : (
        <div className="mt-5">
          <p className="text-5xl font-semibold tabular-nums">{saldo}</p>
          <p className="text-sm" style={{ color: suave }}>
            puntos
          </p>
        </div>
      )}
    </section>
  );
}
