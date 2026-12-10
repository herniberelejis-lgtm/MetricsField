import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { getCliente, getClientePorCodigo } from "@/lib/db";
import { getBeneficios } from "@/lib/db/loyalty";
import { getAjustesClub } from "@/lib/db/club-ajustes";
import { comercioConLoyalty, origenLoyalty } from "@/lib/loyalty";
import { codigoCampaniaValido, sellosDeCampania } from "@/lib/loyalty-automaticos";
import { colorDeTarjeta, colorSobre } from "@/lib/loyalty-sellos";
import { emailSesionPortal, portalRequiereLoginGoogle, rolSesionPortal } from "@/lib/portal-auth";
import { ipDelRequest, permitir } from "@/lib/ratelimit";
import BotonImprimir from "./BotonImprimir";
import { escalaCartel, tamanoPedido, textoTamano } from "@/lib/cartel-tamano";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cartel del club", robots: { index: false, follow: false } };

// Cartel para imprimir y poner en el mostrador (a la medida que elija cada local, ?ancho=&alto= en cm): la promo en grande ("Juntá 8 sellos y llevate un café"),
// el logo y el QR para sumarse al club. Con ?c=<campaña> lleva el link de esa campaña y el regalo extra.
// Mismas guardas que el resto del portal: código válido, cuenta no dada de baja, rol de dueña/dueño si el
// local exige login, y el local tiene que ser la cuenta o una de sus sucursales. Cualquier falla es un 404.

export default async function CartelClubPage({
  params,
  searchParams,
}: {
  params: Promise<{ codigo: string; comercioId: string }>;
  searchParams: Promise<{ c?: string; ancho?: string; alto?: string }>;
}) {
  const { codigo, comercioId } = await params;
  const sp = await searchParams;

  const email = await emailSesionPortal();
  const clave = email ? `portal-cartel:${email}` : `portal-cartel:${ipDelRequest(await headers())}`;
  if (!(await permitir(clave, 60, 10 * 60_000))) notFound();

  const cuenta = await getClientePorCodigo(codigo);
  if (!cuenta || cuenta.estado === "baja") notFound();
  if ((await portalRequiereLoginGoogle(cuenta.id)) && (await rolSesionPortal(cuenta.id)) !== "dueno") notFound();
  if (comercioId !== cuenta.id) {
    const sucursal = await getCliente(comercioId);
    if (!sucursal || sucursal.comercioPadreId !== cuenta.id || sucursal.estado === "baja") notFound();
  }
  const ctx = await comercioConLoyalty(comercioId);
  if (!ctx) notFound();
  const { comercio, programa } = ctx;

  const pv = Math.max(1, programa.puntosPorVisita);
  const premio = (await getBeneficios(comercio.id, true))[0] ?? null;
  const meta = premio ? Math.ceil(premio.costoPuntos / pv) : 0;
  const bienvenida = Math.floor(programa.puntosBienvenida / pv);

  // La campaña solo si el código es el de la campaña activa: un cartel con un código viejo no promete regalos.
  const pedido = codigoCampaniaValido(sp.c);
  const extra = pedido ? sellosDeCampania({ codigoPedido: pedido, ajustes: await getAjustesClub(comercio.id), meta, sellosBienvenida: bienvenida }) : 0;
  const link = `${await origenLoyalty()}/l/${encodeURIComponent(comercio.id)}${extra > 0 && pedido ? `?c=${encodeURIComponent(pedido)}` : ""}`;
  // SVG: se imprime nítido a cualquier tamaño.
  const qr = await QRCode.toString(link, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#10131a", light: "#ffffff" } });

  const fondo = colorDeTarjeta(programa.colorMarca, false);
  const texto = colorSobre(fondo);
  const regalo = bienvenida + extra;
  const titulo = premio && meta > 0 ? `Juntá ${meta} sellos y llevate ${premio.nombre}` : "Sumá sellos en cada compra";

  // Todo se dibuja en milímetros sobre un A4 (vertical o apaisado) y se escala a la medida pedida.
  const tamano = tamanoPedido(sp.ancho, sp.alto);
  const { escala, apaisado } = escalaCartel(tamano);
  const mm = (n: number) => `${(n * escala).toFixed(2)}mm`;
  const pt = (n: number) => mm(n * 0.3528);

  const qrBloque = (
    <section className="flex flex-col items-center" style={{ gap: mm(4) }}>
      <div className="[&>svg]:h-full [&>svg]:w-full" style={{ width: mm(apaisado ? 95 : 80), height: mm(apaisado ? 95 : 80) }} dangerouslySetInnerHTML={{ __html: qr }} />
      <p className="font-semibold text-slate-900" style={{ fontSize: pt(18) }}>
        Escaneá con la cámara del celular
      </p>
    </section>
  );
  const pasos = (
    <ol className="grid w-full grid-cols-3 text-slate-700" style={{ gap: mm(6), fontSize: pt(12) }}>
      {["Escaneá el QR y anotate en segundos", "Guardá la tarjeta en tu Wallet, sin bajar ninguna app", "Mostrala en cada compra y sumá sellos"].map((t, i) => (
        <li key={t}>
          <b className="block text-slate-900" style={{ fontSize: pt(20) }}>
            {i + 1}
          </b>
          {t}
        </li>
      ))}
    </ol>
  );
  const encabezado = (
    <header className="flex flex-col items-center" style={{ gap: mm(3) }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- logo servido por la app, para imprimir */}
      <img src={`/api/loyalty/logo/${encodeURIComponent(comercio.id)}`} alt="" width={120} height={120} className="rounded-full" style={{ width: mm(28), height: mm(28) }} />
      <p className="font-semibold uppercase text-slate-500" style={{ fontSize: pt(15), letterSpacing: "0.18em" }}>
        Club de clientes
      </p>
      <h1 className="font-bold leading-tight text-slate-900" style={{ fontSize: pt(30) }}>
        {comercio.nombre}
      </h1>
    </header>
  );
  const promo = (
    <section className="w-full" style={{ background: fondo, color: texto, borderRadius: mm(10), padding: `${mm(8)} ${mm(10)}` }}>
      <p className="font-bold" style={{ fontSize: pt(apaisado ? 30 : 34), lineHeight: 1.1 }}>
        {titulo}
      </p>
      {regalo > 0 && (
        <p className="font-semibold" style={{ fontSize: pt(18), marginTop: mm(4) }}>
          {extra > 0 ? "Registrándote con este QR arrancás" : "Arrancás"} con {regalo === 1 ? "1 sello" : `${regalo} sellos`} de regalo
        </p>
      )}
    </section>
  );

  return (
    <main className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
      <style>{`@page { size: ${tamano.ancho}cm ${tamano.alto}cm; margin: 0 } @media print { html, body { background: #fff } }`}</style>
      <div className="mx-auto mb-6 max-w-4xl space-y-2 px-4 print:hidden">
        <BotonImprimir ancho={tamano.ancho} alto={tamano.alto} />
        <p className="text-xs text-slate-500">
          Este cartel mide {textoTamano(tamano)}. Al imprimir, elegí el mismo tamaño de papel y escala 100 % (o &ldquo;tamaño real&rdquo;). Si es más chico que la hoja, recortalo por el borde.
        </p>
      </div>

      <article
        className="mx-auto overflow-hidden bg-white text-center shadow-sm outline outline-1 outline-dashed outline-slate-300 print:shadow-none print:outline-none"
        style={{ width: `${tamano.ancho}cm`, height: `${tamano.alto}cm`, maxWidth: "100%" }}
        aria-label={`Cartel del club para imprimir, ${textoTamano(tamano)}`}
      >
        <div className="flex h-full flex-col items-center justify-center" style={{ padding: `${mm(12)} ${mm(14)}` }}>
          {apaisado ? (
            <div className="flex h-full w-full items-center" style={{ gap: mm(10) }}>
              <div className="flex min-w-0 flex-1 flex-col items-center justify-between self-stretch" style={{ gap: mm(6) }}>
                {encabezado}
                {promo}
                {pasos}
              </div>
              {qrBloque}
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-between" style={{ gap: mm(6) }}>
              {encabezado}
              {promo}
              {qrBloque}
              {pasos}
            </div>
          )}
        </div>
      </article>
    </main>
  );
}
