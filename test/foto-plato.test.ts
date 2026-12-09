import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { FOTO_ALTO, FOTO_ANCHO, FOTO_ENTRADA_MAXIMA, FOTO_SALIDA_MAXIMA, procesarFotoPlato } from "@/lib/foto-plato";

async function imagen(ancho: number, alto: number, formato: "jpeg" | "png" | "webp" = "jpeg", conGps = false): Promise<Buffer> {
  let base = sharp({ create: { width: ancho, height: alto, channels: 3, background: { r: 200, g: 90, b: 40 } } });
  if (conGps) base = base.withExif({ IFD3: { GPSLatitudeRef: "S", GPSLongitudeRef: "W" } });
  return base.toFormat(formato).toBuffer();
}

describe("foto de un plato: lo que sube el dueño se reprocesa, no se guarda tal cual", () => {
  it("una foto común sale como WebP de 4:3 y liviano", async () => {
    const r = await procesarFotoPlato(await imagen(1600, 900));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const meta = await sharp(r.webp).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(FOTO_ANCHO);
    expect(meta.height).toBe(FOTO_ALTO);
    expect(r.webp.length).toBeLessThanOrEqual(FOTO_SALIDA_MAXIMA);
  });

  it("acepta PNG y WebP además de JPG", async () => {
    for (const f of ["png", "webp"] as const) {
      expect((await procesarFotoPlato(await imagen(640, 480, f))).ok).toBe(true);
    }
  });

  it("una foto vertical también queda en 4:3 (se recorta, no se deforma)", async () => {
    const r = await procesarFotoPlato(await imagen(600, 1200));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const meta = await sharp(r.webp).metadata();
      expect([meta.width, meta.height]).toEqual([FOTO_ANCHO, FOTO_ALTO]);
    }
  });

  it("descarta los metadatos: la ubicación GPS del celular no llega al público", async () => {
    const original = await imagen(800, 600, "jpeg", true);
    expect((await sharp(original).metadata()).exif).toBeTruthy();
    const r = await procesarFotoPlato(original);
    expect(r.ok).toBe(true);
    if (r.ok) expect((await sharp(r.webp).metadata()).exif).toBeUndefined();
  });

  it("un archivo que no es una imagen se rechaza", async () => {
    const texto = Buffer.from("<script>alert(1)</script>".repeat(50));
    const r = await procesarFotoPlato(texto);
    expect(r.ok).toBe(false);
  });

  it("un archivo con cabecera de imagen pero basura adentro se rechaza", async () => {
    const falso = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("esto no es un jpeg ".repeat(40))]);
    const r = await procesarFotoPlato(falso);
    expect(r.ok).toBe(false);
  });

  it("un SVG o un GIF disfrazados no pasan (solo JPG, PNG y WEBP)", async () => {
    expect((await procesarFotoPlato(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'))).ok).toBe(false);
    expect((await procesarFotoPlato(Buffer.from("GIF89a" + "x".repeat(100)))).ok).toBe(false);
  });

  it("vacío o demasiado grande se rechazan antes de procesar", async () => {
    expect((await procesarFotoPlato(Buffer.alloc(0))).ok).toBe(false);
    const enorme = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(FOTO_ENTRADA_MAXIMA)]);
    const r = await procesarFotoPlato(enorme);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/pesa demasiado/);
  });

  it("una imagen con millones de píxeles de más no se decodifica (bomba de descompresión)", async () => {
    const bomba = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "#fff" } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomba.length).toBeLessThan(FOTO_ENTRADA_MAXIMA); // entra por tamaño, pero 81 MP supera el tope
    const r = await procesarFotoPlato(bomba);
    expect(r.ok).toBe(false);
  });
});
