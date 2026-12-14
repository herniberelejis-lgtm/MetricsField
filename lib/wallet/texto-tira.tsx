import "server-only";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { paletaTarjeta } from "@/lib/loyalty-color";
import { TIRA_ALTO, TIRA_ANCHO } from "@/lib/wallet/tira";

// El texto del pase de Apple (cuál es el premio y cuánto falta) dibujado dentro de la imagen de la
// tira, con Montserrat, la tipografía de la marca. Apple no deja elegir la fuente de los campos del
// pase (usa la del sistema), así que la única forma de que el texto sea de la marca es que sea
// parte de la imagen. satori (el motor de next/og) convierte las letras en dibujos: no depende de que
// la fuente esté instalada donde corre.

/** Resolución a la que se dibuja el texto (la del iPhone más nuevo); las demás salen de achicarla. */
export const ESCALA_TEXTO = 3;

let fuentes: Promise<{ medio: Buffer; seminegrita: Buffer }> | null = null;
function cargarFuentes() {
  fuentes ??= Promise.all([
    readFile(path.join(process.cwd(), "public", "wallet", "montserrat-500.ttf")),
    readFile(path.join(process.cwd(), "public", "wallet", "montserrat-600.ttf")),
  ]).then(([medio, seminegrita]) => ({ medio, seminegrita }));
  return fuentes;
}

/** Solo letras latinas y la puntuación de siempre: lo que Montserrat sabe dibujar. Lo demás (emojis,
 * otros alfabetos) saldría como un cuadradito. */
export function textoDibujable(crudo: string, max: number): string {
  const limpio = String(crudo ?? "")
    .replace(/[^ -~¡-ɏ–—‘’“”…€]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return limpio.length > max ? `${limpio.slice(0, max - 1).trimEnd()}…` : limpio;
}

const cache = new Map<string, Buffer>();
const CACHE_MAX = 60;

/** PNG transparente del tamaño de la tira (a ESCALA_TEXTO) con el premio y la frase de progreso,
 * centrados arriba. El color de las letras sale del fondo del pase, como en el resto de la tarjeta. */
export async function textoTiraPng(args: { premio?: string; frase: string; color: string }): Promise<Buffer> {
  // Las letras salen de la paleta del fondo: el premio con la tinta y la frase con el texto secundario, que es
  // la tinta mezclada con el fondo (no un gris ni una transparencia), así toma el tono de la tarjeta.
  const { tinta, suave } = paletaTarjeta(args.color);
  const premio = args.premio ? textoDibujable(args.premio, 60) : "";
  const frase = textoDibujable(args.frase, 60);
  const clave = `${tinta}|${suave}|${premio}|${frase}`;
  const guardado = cache.get(clave);
  if (guardado) return guardado;

  const k = ESCALA_TEXTO;
  const { medio, seminegrita } = await cargarFuentes();
  const ancho = TIRA_ANCHO * k;
  const alto = TIRA_ALTO * k;
  const imagen = new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: ancho, height: alto, paddingTop: 15 * k, color: tinta }}>
        {premio && (
          <div
            style={{
              display: "block",
              maxWidth: (TIRA_ANCHO - 48) * k,
              fontFamily: "Montserrat",
              fontWeight: 600,
              fontSize: 17 * k,
              lineHeight: 1.25,
              letterSpacing: 0.2 * k,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              textAlign: "center",
            }}
          >
            {premio}
          </div>
        )}
        <div
          style={{
            display: "block",
            marginTop: (premio ? 5 : 0) * k,
            fontFamily: "Montserrat",
            fontWeight: 500,
            fontSize: 12.5 * k,
            lineHeight: 1.3,
            color: suave,
            whiteSpace: "nowrap",
            textAlign: "center",
          }}
        >
          {frase}
        </div>
      </div>
    ),
    {
      width: ancho,
      height: alto,
      fonts: [
        { name: "Montserrat", data: medio.buffer.slice(medio.byteOffset, medio.byteOffset + medio.byteLength) as ArrayBuffer, weight: 500, style: "normal" },
        { name: "Montserrat", data: seminegrita.buffer.slice(seminegrita.byteOffset, seminegrita.byteOffset + seminegrita.byteLength) as ArrayBuffer, weight: 600, style: "normal" },
      ],
    },
  );
  const png = Buffer.from(await imagen.arrayBuffer());
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(clave, png);
  return png;
}

/** Pega el texto (dibujado a ESCALA_TEXTO) sobre los casilleros o la barra, a la escala del archivo
 * que pide el celular (@1x, @2x o @3x). */
export async function componerTira(base: Buffer, texto: Buffer, escala: number): Promise<Buffer> {
  const encima = await sharp(texto).resize(TIRA_ANCHO * escala, TIRA_ALTO * escala).png().toBuffer();
  return sharp(base).composite([{ input: encima }]).png().toBuffer();
}

/** El avatar del local para el pase: su logo (sin cortarlo) o, si no subió ninguno, su inicial en Montserrat con
 * el tono de su color. Así el pase y la tarjeta web muestran lo mismo.
 *  - "cuadrado" (Apple Wallet): el logo ocupa TODO el cuadrado, con las esquinas apenas redondeadas y sin aro
 *    blanco alrededor. Es lo que ve el cliente en el pase.
 *  - "circulo" (Google Wallet, que recorta el logo en círculo por su cuenta): logo con un poco de aire dentro
 *    del círculo. Transparente fuera de la forma. */
export async function avatarPng(args: { logo?: Buffer | null; nombre: string; color: string; px: number; forma?: "circulo" | "cuadrado" }): Promise<Buffer> {
  const { px } = args;
  if (args.forma === "cuadrado") return avatarCuadradoPng({ ...args, px });
  const circulo = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${px / 2}" fill="#ffffff"/></svg>`);
  if (args.logo) {
    // El logo ocupa casi todo el círculo (antes 72 %, y en el celular se veía chico). Las esquinas de un
    // logo cuadrado que sobresalen del círculo se recortan con la máscara, para no dejar un rectángulo.
    const lado = Math.round(px * 0.9);
    const dentro = await sharp(args.logo, { limitInputPixels: 4096 * 4096 })
      .resize(lado, lado, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer();
    const margen = Math.round((px - lado) / 2);
    // Si el logo es un cuadrado lleno (esquina opaca), el círculo se pinta de ese color: sin esto, un logo
    // oscuro dejaba cuatro medialunas blancas en los bordes. Con esquina transparente o blanca queda blanco.
    const { data: esquina } = await sharp(dentro).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    const lleno = esquina.length >= 4 && esquina[3] === 255;
    const fondo = lleno ? `rgb(${esquina[0]},${esquina[1]},${esquina[2]})` : "#ffffff";
    const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${px / 2}" fill="${fondo}"/></svg>`);
    return sharp(base)
      .composite([{ input: dentro, left: margen, top: margen }, { input: circulo, blend: "dest-in" }])
      .png()
      .toBuffer();
  }
  const { seminegrita } = await cargarFuentes();
  const p = paletaTarjeta(args.color);
  // La letra va con el color del local si se lee sobre blanco; si es demasiado claro, con su tinta.
  const letra = p.modo === "oscuro" ? p.fondo : p.tinta;
  const inicial = textoDibujable(args.nombre, 2).charAt(0).toUpperCase() || "?";
  const imagen = new ImageResponse(
    (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: px, height: px, borderRadius: px, background: "#ffffff", color: letra, fontFamily: "Montserrat", fontWeight: 600, fontSize: px * 0.5 }}>
        {inicial}
      </div>
    ),
    { width: px, height: px, fonts: [{ name: "Montserrat", data: seminegrita.buffer.slice(seminegrita.byteOffset, seminegrita.byteOffset + seminegrita.byteLength) as ArrayBuffer, weight: 600, style: "normal" }] },
  );
  return Buffer.from(await imagen.arrayBuffer());
}

/** Radio de las esquinas del avatar cuadrado, como fracción del lado: se nota que es un cuadrado, sin filo. */
const RADIO_CUADRADO = 0.18;

async function avatarCuadradoPng(args: { logo?: Buffer | null; nombre: string; color: string; px: number }): Promise<Buffer> {
  const { px } = args;
  const radio = Math.round(px * RADIO_CUADRADO);
  const mascara = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><rect width="${px}" height="${px}" rx="${radio}" ry="${radio}" fill="#ffffff"/></svg>`);
  if (args.logo) {
    // El logo llena el cuadrado entero. Si no es cuadrado, queda centrado sobre blanco (nunca se corta ni se estira).
    const dentro = await sharp(args.logo, { limitInputPixels: 4096 * 4096 })
      .resize(px, px, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer();
    return sharp({ create: { width: px, height: px, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
      .composite([{ input: dentro }, { input: mascara, blend: "dest-in" }])
      .png()
      .toBuffer();
  }
  const { seminegrita } = await cargarFuentes();
  const p = paletaTarjeta(args.color);
  const letra = p.modo === "oscuro" ? p.fondo : p.tinta;
  const inicial = textoDibujable(args.nombre, 2).charAt(0).toUpperCase() || "?";
  const imagen = new ImageResponse(
    (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: px, height: px, borderRadius: radio, background: "#ffffff", color: letra, fontFamily: "Montserrat", fontWeight: 600, fontSize: Math.round(px * 0.5) }}>
        {inicial}
      </div>
    ),
    { width: px, height: px, fonts: [{ name: "Montserrat", data: seminegrita.buffer.slice(seminegrita.byteOffset, seminegrita.byteOffset + seminegrita.byteLength) as ArrayBuffer, weight: 600, style: "normal" }] },
  );
  return Buffer.from(await imagen.arrayBuffer());
}
