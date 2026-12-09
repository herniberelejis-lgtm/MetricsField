import { getFotoPlato, paginaEsPublica } from "@/lib/db/pagina";

// Foto de un plato en la página pública. Solo se sirve si la página está publicada y el plato es de
// ESE local (la consulta filtra por los dos). Lo guardado ya es un WebP reprocesado por el servidor.
export async function GET(_req: Request, { params }: { params: Promise<{ comercio: string; itemId: string }> }) {
  const { comercio, itemId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(itemId)) return new Response("No encontrado", { status: 404 });
  if (!(await paginaEsPublica(comercio))) return new Response("No encontrado", { status: 404 });
  const foto = await getFotoPlato(comercio, itemId);
  if (!foto) return new Response("No encontrado", { status: 404 });
  return new Response(new Uint8Array(foto), {
    headers: {
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      // La URL lleva la versión (?v=): cuando se cambia la foto, cambia la URL.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
