import { NextResponse, type NextRequest } from "next/server";
import { ipDelRequest, limpiarVencidos, permitir } from "@/lib/ratelimit";
import { COOKIE_CLIENTE_FINAL, leerCookieClienteFinal } from "@/lib/loyalty-firma";
import { hashearIp } from "@/lib/loyalty-antifraude";
import { comercioConLoyalty, walletAppleConfigurado } from "@/lib/loyalty";
import { clubDeLocal, getClienteFinal, getMembresia, registrarEventoLoyalty } from "@/lib/db/loyalty";
import { armarPaseApple } from "@/lib/wallet/pase-apple";

// Botón "Agregar a Apple Wallet": arma el .pkpass en el momento, solo para el
// dueño de la tarjeta (cookie firmada del cliente final) y deja el mismo
// evento "wallet_guardada" que Google. El pase lleva la dirección del servicio
// de actualización, así que una vez agregado se mantiene al día solo (los
// sellos, el color y el premio); ver lib/wallet/pase-apple.ts.

export async function GET(req: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo: codigoUrl } = await params;
  const volver = NextResponse.redirect(new URL(`/l/${encodeURIComponent(codigoUrl)}?wallet=error`, req.nextUrl.origin), 303);

  limpiarVencidos();
  const ip = ipDelRequest(req.headers);
  if (!(await permitir(`loyalty-wallet:${ip}`, 20, 10 * 60_000))) return volver;
  // El club es de la cuenta: pedido desde un local, la tarjeta es la del club de su cuenta.
  const codigo = await clubDeLocal(codigoUrl);
  const ctx = await comercioConLoyalty(codigo);
  if (!ctx || !walletAppleConfigurado()) return volver;

  const clienteFinalId = leerCookieClienteFinal(req.cookies.get(COOKIE_CLIENTE_FINAL)?.value);
  const membresia = clienteFinalId ? await getMembresia(clienteFinalId, codigo) : null;
  const persona = clienteFinalId ? await getClienteFinal(clienteFinalId) : null;
  if (!membresia || !persona) return NextResponse.redirect(new URL(`/l/${encodeURIComponent(codigo)}`, req.nextUrl.origin), 303);

  try {
    const pase = await armarPaseApple(membresia.id);
    if (!pase) return volver;
    await registrarEventoLoyalty({ comercioId: codigo, clienteFinalId: persona.id, tipo: "wallet_guardada", ipHash: hashearIp(ip) });
    return new NextResponse(new Uint8Array(pase.pkpass), {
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
