// Achica una foto en el navegador antes de subirla. El celular saca fotos de 4 a 10 MB y el servidor
// acepta hasta 900 KB: acá se baja a un lado máximo de 1400 px en JPEG, respetando la orientación.
// El servidor igual la vuelve a procesar entera (esto solo ahorra datos y evita rechazos).

export const FOTO_LIMITE_BYTES = 900 * 1024;

export async function achicarFoto(archivo: File): Promise<Blob> {
  let mapa: ImageBitmap;
  try {
    mapa = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  } catch {
    // Formato que el navegador no sabe abrir (por ejemplo HEIC): si ya es chica, se manda tal cual.
    if (archivo.size <= FOTO_LIMITE_BYTES) return archivo;
    throw new Error("No pudimos leer esa foto. Probá con una JPG o PNG.");
  }
  try {
    for (const [lado, calidad] of [[1400, 0.82], [1100, 0.72], [800, 0.65]] as const) {
      const escala = Math.min(1, lado / Math.max(mapa.width, mapa.height));
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.max(1, Math.round(mapa.width * escala));
      lienzo.height = Math.max(1, Math.round(mapa.height * escala));
      const ctx = lienzo.getContext("2d");
      if (!ctx) break;
      ctx.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
      const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", calidad));
      if (blob && blob.size <= FOTO_LIMITE_BYTES) return blob;
    }
  } finally {
    mapa.close?.();
  }
  throw new Error("La foto es demasiado pesada. Probá con otra.");
}
