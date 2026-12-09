import { colorDeTarjeta, colorSobre, type EstadoSellos } from "@/lib/loyalty-sellos";
import SelloIcono from "./SelloIcono";

// La tarjeta que ve el cliente final: el logo y el color del local, un cuadro
// de sellos que se va llenando y una sola frase que dice cuánto falta. Es
// presentación pura (sin estado): todo viene calculado de lib/loyalty-sellos.

export default function TarjetaSellos({
  nombreComercio,
  nombreCliente,
  color: colorMarca,
  icono,
  logoSrc,
  sellos,
  saldo,
  nombreBeneficio,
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
}) {
  // Al completar la tarjeta se pone verde sola, sea cual sea el color del local.
  const color = colorDeTarjeta(colorMarca, sellos.completa);
  const texto = colorSobre(color);
  const suave = texto === "#ffffff" ? "rgba(255,255,255,.7)" : "rgba(17,24,39,.65)";
  const hueco = texto === "#ffffff" ? "rgba(255,255,255,.14)" : "rgba(17,24,39,.09)";
  const borde = texto === "#ffffff" ? "rgba(255,255,255,.35)" : "rgba(17,24,39,.28)";
  const columnas = sellos.meta <= 8 ? 4 : sellos.meta <= 10 ? 5 : 6;

  return (
    <section className="rounded-3xl p-5 shadow-lg" style={{ background: color, color: texto, transition: "background-color .4s ease" }} data-premio-listo={sellos.completa ? "si" : "no"} aria-label={`Tarjeta de ${nombreComercio}`}>
      <div className="flex items-center gap-3">
        <span
          className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-base font-bold"
          style={{ color: "#111827" }}
        >
          {nombreComercio.trim().charAt(0).toUpperCase()}
          {logoSrc && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoSrc} alt="" className="absolute inset-0 h-full w-full bg-white object-contain" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{nombreComercio}</p>
          <p className="truncate text-xs" style={{ color: suave }}>
            {nombreCliente}
          </p>
        </div>
        {sellos.modo === "sellos" && (
          <p className="text-2xl font-bold tabular-nums" aria-label={`${sellos.conseguidos} de ${sellos.meta} sellos`}>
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
              return (
                <li
                  key={i}
                  className="flex aspect-square items-center justify-center rounded-full text-[1.35rem]"
                  style={
                    lleno
                      ? { background: texto, color }
                      : { background: hueco, border: `1.5px dashed ${borde}` }
                  }
                  aria-label={lleno ? "Sello conseguido" : "Sello pendiente"}
                >
                  {lleno ? <SelloIcono id={icono} /> : <span aria-hidden className="text-sm font-semibold" style={{ color: suave }}>{i + 1}</span>}
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-sm font-medium">
            {sellos.completa
              ? `¡Completaste la tarjeta! Mostrá tu QR en la caja y canjeá ${nombreBeneficio ?? "tu premio"}.`
              : `${sellos.faltan === 1 ? "Te falta 1 sello" : `Te faltan ${sellos.faltan} sellos`}${nombreBeneficio ? ` para ${nombreBeneficio}` : ""}.`}
          </p>
        </>
      ) : (
        <div className="mt-5">
          <p className="text-5xl font-bold tabular-nums">{saldo}</p>
          <p className="text-sm" style={{ color: suave }}>
            puntos
          </p>
        </div>
      )}
    </section>
  );
}
