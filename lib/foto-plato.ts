import "server-only";
import sharp from "sharp";
import { tipoImagenReal } from "@/lib/loyalty-panel";

// Foto de un plato. Lo que sube el dueño NO se guarda tal cual: se decodifica, se recorta a 4:3, se
// achica y se vuelve a codificar como WebP. Así un archivo disfrazado de imagen (o con datos extra
// pegados, o con metadatos como la ubicación GPS del celular) no llega nunca a la base ni al público.

export const FOTO_ANCHO = 800;
export const FOTO_ALTO = 600;
/** Lo que acepta la acción: el navegador ya la achica antes de mandarla, así que 900 KB sobra. */
export const FOTO_ENTRADA_MAXIMA = 900 * 1024;
/** Tope de lo que se guarda (la base también lo exige). */
export const FOTO_SALIDA_MAXIMA = 400_000;
const MAX_PIXELES = 40_000_000; // un celular actual saca ~12 a 50 MP

export type ResultadoFoto = { ok: true; webp: Buffer } | { ok: false; error: string };

export async function procesarFotoPlato(entrada: Buffer): Promise<ResultadoFoto> {
  if (entrada.length === 0) return { ok: false, error: "Elegí una foto antes de subir." };
  if (entrada.length > FOTO_ENTRADA_MAXIMA) return { ok: false, error: "La foto pesa demasiado. Probá con otra o sacala con menos calidad." };
  if (!tipoImagenReal(entrada)) return { ok: false, error: "Formato no soportado: usá una foto JPG, PNG o WEBP." };
  try {
    const webp = await sharp(entrada, { limitInputPixels: MAX_PIXELES, failOn: "error", animated: false })
      .rotate() // respeta la orientación del celular y descarta el dato EXIF
      .resize(FOTO_ANCHO, FOTO_ALTO, { fit: "cover", position: sharp.strategy.attention, withoutEnlargement: false })
      .flatten({ background: "#ffffff" })
      .webp({ quality: 78, effort: 4 })
      .toBuffer();
    if (webp.length > FOTO_SALIDA_MAXIMA) return { ok: false, error: "La foto es demasiado compleja. Probá con otra." };
    return { ok: true, webp };
  } catch {
    return { ok: false, error: "No pudimos leer esa foto. Probá con otra." };
  }
}
