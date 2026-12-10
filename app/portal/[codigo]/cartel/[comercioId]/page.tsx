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

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cartel del club", robots: { index: false, follow: false } };

// Cartel para imprimir y poner en el mostrador: la promo en grande ("Juntá 8 sellos y llevate un café"),
// el logo y el QR para sumarse al club. Con ?c=<campaña> lleva el link de esa campaña y el regalo extra.
// Mismas guardas que el resto del portal: código válido, cuenta no dada de baja, rol de dueña/dueño si el
// local exige login, y el local tiene que ser la cuenta o una de sus sucursales. Cualquier falla es un 404.

export default async function CartelClubPage({
  params,
  searchParams,
}: {
  params: Promise<{ codigo: string; comercioId: string }>;
  searchParams: Promise<{ c?: string }>;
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

  return (
    <main className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
      <style>{"@page { size: A4; margin: 0 } @media print { html, body { background: #fff } }"}</style>
      <div className="mx-auto mb-6 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <p className="text-sm text-slate-600">Imprimilo en A4 (o A5) y ponelo en el mostrador, la puerta o la mesa.</p>
        <BotonImprimir />
      </div>

      <article
        className="mx-auto flex min-h-[297mm] w-full max-w-[210mm] flex-col items-center justify-between bg-white px-[14mm] py-[16mm] text-center shadow-sm print:shadow-none"
        aria-label="Cartel del club para imprimir"
      >
        <header className="flex flex-col items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo servido por la app, para imprimir */}
          <img src={`/api/loyalty/logo/${encodeURIComponent(comercio.id)}`} alt="" width={120} height={120} className="h-[30mm] w-[30mm] rounded-full" />
          <p className="text-[16pt] font-semibold uppercase tracking-[0.18em] text-slate-500">Club de clientes</p>
          <h1 className="text-[30pt] font-bold leading-tight text-slate-900">{comercio.nombre}</h1>
        </header>

        <section className="w-full rounded-[10mm] px-[10mm] py-[9mm]" style={{ background: fondo, color: texto }}>
          <p className="text-[34pt] font-bold leading-[1.1]">{titulo}</p>
          {regalo > 0 && (
            <p className="mt-[5mm] text-[18pt] font-semibold">
              {extra > 0 ? "Registrándote con este QR arrancás" : "Arrancás"} con {regalo === 1 ? "1 sello" : `${regalo} sellos`} de regalo
            </p>
          )}
        </section>

        <section className="flex flex-col items-center gap-[5mm]">
          <div className="h-[80mm] w-[80mm] [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="text-[18pt] font-semibold text-slate-900">Escaneá con la cámara del celular</p>
        </section>

        <ol className="grid w-full grid-cols-3 gap-[6mm] text-[12pt] text-slate-700">
          <li>
            <b className="block text-[20pt] text-slate-900">1</b>
            Escaneá el QR y anotate en segundos
          </li>
          <li>
            <b className="block text-[20pt] text-slate-900">2</b>
            Guardá la tarjeta en tu Wallet, sin bajar ninguna app
          </li>
          <li>
            <b className="block text-[20pt] text-slate-900">3</b>
            Mostrala en cada compra y sumá sellos
          </li>
        </ol>
      </article>
    </main>
  );
}
