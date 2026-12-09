import "server-only";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { colorMarcaValido, colorSobre, COLOR_MARCA_DEFAULT } from "@/lib/loyalty-sellos";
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
  const fondo = colorMarcaValido(args.color) ?? COLOR_MARCA_DEFAULT;
  const tinta = colorSobre(fondo);
  const premio = args.premio ? textoDibujable(args.premio, 60) : "";
  const frase = textoDibujable(args.frase, 60);
  const clave = `${tinta}|${premio}|${frase}`;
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
            opacity: 0.82,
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
