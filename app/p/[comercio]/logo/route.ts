import sharp from "sharp";
import { getLogoComercio } from "@/lib/db";
import { paginaEsPublica } from "@/lib/db/pagina";

// Logo del comercio para su página pública. Solo se sirve si la página está publicada: no es una
// forma de bajar el logo de cualquier cliente.
export async function GET(_req: Request, { params }: { params: Promise<{ comercio: string }> }) {
  const { comercio } = await params;
  if (!(await paginaEsPublica(comercio))) return new Response("No encontrado", { status: 404 });
  const logo = await getLogoComercio(comercio);
  if (!logo) return new Response("No encontrado", { status: 404 });
  try {
    const png = await sharp(logo.datos, { limitInputPixels: 4096 * 4096 })
      .resize(240, 240, { fit: "contain", background: "#ffffff" })
      .flatten({ background: "#ffffff" })
      .png()
      .toBuffer();
    return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600, s-maxage=3600" } });
  } catch {
    return new Response("No encontrado", { status: 404 });
  }
}
