import { comercioConLoyalty } from "@/lib/loyalty";
import { getLogoComercio } from "@/lib/db";
import { avatarPng } from "@/lib/wallet/texto-tira";

// Logo del comercio para su tarjeta de Google Wallet: Google lo baja desde
// sus servidores (por eso es público) y pide un cuadrado de 660×660. Se
// sirve solo para comercios con Loyalty activo — no es una forma de bajar el logo
// de cualquier cliente. Sin logo propio se dibuja la inicial del local en un círculo
// (la misma que usa el pase de Apple), con el color que eligió para su tarjeta.

export async function GET(_req: Request, { params }: { params: Promise<{ comercioId: string }> }) {
  const { comercioId: idPedido } = await params;
  const ctx = await comercioConLoyalty(idPedido);
  if (!ctx) return new Response("No encontrado", { status: 404 });
  // `ctx.comercio.id` es el del club (la cuenta): una sucursal muestra el logo de su marca.
  const logo = await getLogoComercio(ctx.comercio.id);

  try {
    // Tope de píxeles explícito: un logo enorme no tiene que trabar la función.
    const png = await avatarPng({ logo: logo?.datos ?? null, nombre: ctx.comercio.nombre, color: ctx.programa.colorMarca, px: 660 });
    return new Response(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400, s-maxage=86400" },
    });
  } catch {
    return new Response("No encontrado", { status: 404 });
  }
}
