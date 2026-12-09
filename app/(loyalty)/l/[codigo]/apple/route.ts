import { NextResponse, type NextRequest } from "next/server";
import path from "node:path";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { ipDelRequest, limpiarVencidos, permitir } from "@/lib/ratelimit";
import { COOKIE_CLIENTE_FINAL, leerCookieClienteFinal } from "@/lib/loyalty-firma";
import { hashearIp } from "@/lib/loyalty-antifraude";
import { comercioConLoyalty, linkTarjeta, origenLoyalty, walletAppleConfigurado } from "@/lib/loyalty";
import { crearCodigoSocio } from "@/lib/loyalty-firma";
import { calcularSaldo, getClienteFinal, getMembresia, registrarEventoLoyalty } from "@/lib/db/loyalty";
import { getLogoComercio } from "@/lib/db";
import { generarPkpass } from "@/lib/wallet/apple";

// Botón "Agregar a Apple Wallet": arma el .pkpass en el momento, solo para el
// dueño de la tarjeta (cookie firmada del cliente final) y deja el mismo
// evento "wallet_guardada" que Google. Pase estático: el saldo es el del
// momento de agregarlo; el que siempre está al día es el de la página.

async function assets(comercioId: string): Promise<Record<string, Buffer>> {
  const base = await readFile(path.join(process.cwd(), "public", "wallet", "logo-metricsfield.png"));
  const logoComercio = await getLogoComercio(comercioId).catch(() => null);
  const fuenteLogo = logoComercio ? Buffer.from(logoComercio.datos) : base;
  const cuadrado = (px: number) => sharp(base).resize(px, px, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
  const logo = (w: number, h: number) =>
    sharp(fuenteLogo, { limitInputPixels: 4096 * 4096 }).resize(w, h, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return {
    "icon.png": await cuadrado(29),
    "icon@2x.png": await cuadrado(58),
    "icon@3x.png": await cuadrado(87),
    "logo.png": await logo(160, 50),
    "logo@2x.png": await logo(320, 100),
  };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const volver = NextResponse.redirect(new URL(`/l/${encodeURIComponent(codigo)}?wallet=error`, req.nextUrl.origin), 303);

  limpiarVencidos();
  const ip = ipDelRequest(req.headers);
  if (!(await permitir(`loyalty-wallet:${ip}`, 20, 10 * 60_000))) return volver;
  const ctx = await comercioConLoyalty(codigo);
  if (!ctx || !walletAppleConfigurado()) return volver;

  const clienteFinalId = leerCookieClienteFinal(req.cookies.get(COOKIE_CLIENTE_FINAL)?.value);
  const membresia = clienteFinalId ? await getMembresia(clienteFinalId, codigo) : null;
  const persona = clienteFinalId ? await getClienteFinal(clienteFinalId) : null;
  if (!membresia || !persona) return NextResponse.redirect(new URL(`/l/${encodeURIComponent(codigo)}`, req.nextUrl.origin), 303);

  try {
    const saldo = await calcularSaldo(membresia.id);
    const origen = await origenLoyalty();
    const pkpass = await generarPkpass(
      {
        serialNumber: membresia.id,
        nombreComercio: ctx.comercio.nombre,
        nombreCliente: persona.nombre,
        saldo,
        colorMarca: ctx.programa.colorMarca,
        linkTarjeta: linkTarjeta(origen, codigo, membresia.id),
        codigoSocio: crearCodigoSocio(membresia.id),
      },
      await assets(codigo),
    );
    await registrarEventoLoyalty({ comercioId: codigo, clienteFinalId: persona.id, tipo: "wallet_guardada", ipHash: hashearIp(ip) });
    return new NextResponse(new Uint8Array(pkpass), {
      headers: {
        "Content-Type": "application/vnd.apple.pkpass",
        "Content-Disposition": `attachment; filename="tarjeta.pkpass"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("apple wallet: no se pudo generar el pase:", e);
    return volver;
  }
}
