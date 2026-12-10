import sharp from "sharp";
import { trazoDeIcono, TRAZO_PREMIO } from "@/lib/loyalty-sellos";
import { paletaTarjeta } from "@/lib/loyalty-color";

// La tira de sellos que va dentro del pase de Apple Wallet: los casilleros de
// la tarjeta web, llenos y vacíos, dibujados en una imagen. El dibujo sale de
// valores que ya validamos (el color se normaliza a #rrggbb y el ícono es de
// una lista cerrada), así que no entra texto libre al SVG.

/** Tamaño de la tira de un storeCard en puntos de Apple (se pide @1x, @2x y @3x). Apple la muestra
 * con esta proporción: si se dibuja más baja, el iPhone la agranda y recorta los costados. */
export const TIRA_ANCHO = 375;
export const TIRA_ALTO = 144;
/** Aire alrededor de los casilleros: así un recorte chico de los costados no corta ninguno. */
const MARGEN = 20;
/** Diámetro máximo de un casillero (en puntos): con pocos sellos no se ponen enormes. */
const DIAMETRO_MAX = 62;

export interface DatosTira {
  conseguidos: number;
  meta: number;
  color: string;
  icono: string;
  /** Si el pase lleva texto arriba (el premio y cuánto falta), la imagen se reparte: texto arriba,
   * casilleros abajo. Sin texto, los casilleros usan toda la altura. */
  premio?: string;
  frase?: string;
}

/** La franja (en puntos) donde van los casilleros o la barra. */
export interface Zona {
  arriba: number;
  alto: number;
}
export const ZONA_COMPLETA: Zona = { arriba: 0, alto: TIRA_ALTO };
/** Con texto arriba: queda la franja de abajo. */
export const ZONA_BAJO_TEXTO: Zona = { arriba: 66, alto: 70 };

/** SVG de la tira, a la escala pedida. Separado del PNG para poder probarlo sin imágenes. Cada casillero es
 * un círculo: los conseguidos van llenos con la tinta del tono del fondo y un aro interior (como un sello de
 * goma); los que faltan son un hueco del mismo tono con borde punteado; y el último es siempre el regalo,
 * para que se vea a dónde se llega. */
export function svgTira({ conseguidos, meta, color, icono }: DatosTira, escala = 1, zona: Zona = ZONA_COMPLETA): string {
  const w = TIRA_ANCHO * escala;
  const h = TIRA_ALTO * escala;
  const paleta = paletaTarjeta(color);
  const { fondo, tinta, hueco, borde } = paleta;
  const n = Math.max(1, Math.min(12, Math.floor(meta)));
  const llenos = Math.max(0, Math.min(n, Math.floor(conseguidos)));
  const conTexto = zona.alto < TIRA_ALTO;
  // Con texto arriba la franja es baja y ancha: hasta 8 casilleros caben en una sola fila.
  const filas = n <= (conTexto ? 8 : 6) ? 1 : 2;
  const columnas = Math.ceil(n / filas);
  const margen = MARGEN * escala;
  const zy = zona.arriba * escala;
  const margenV = (conTexto ? 4 : MARGEN) * escala;
  const celdaW = (w - margen * 2) / columnas;
  const celdaH = (zona.alto * escala - margenV * 2) / filas;
  const diametro = Math.min(Math.min(celdaW, celdaH) * 0.84, (conTexto ? 40 : DIAMETRO_MAX) * escala);
  const r = diametro / 2;
  const trazo = trazoDeIcono(icono);
  const k = (diametro * 0.56) / 24;
  const partes: string[] = [];
  for (let i = 0; i < n; i++) {
    const fila = Math.floor(i / columnas);
    // La última fila se centra si tiene menos casilleros.
    const enFila = fila === filas - 1 ? n - fila * columnas : columnas;
    const desplazo = ((columnas - enFila) * celdaW) / 2;
    const cx = margen + desplazo + (i % columnas) * celdaW + celdaW / 2;
    const cy = zy + margenV + fila * celdaH + celdaH / 2;
    const lleno = i < llenos;
    const esPremio = i === n - 1;
    const dibujo = esPremio ? TRAZO_PREMIO : trazo;
    const x = cx.toFixed(1);
    const y = cy.toFixed(1);
    const icon = (trazoColor: string) =>
      `<path d="${dibujo}" transform="translate(${(cx - 12 * k).toFixed(1)} ${(cy - 12 * k).toFixed(1)}) scale(${k.toFixed(3)})" fill="none" stroke="${trazoColor}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (lleno) {
      const rr = r * 0.8;
      partes.push(
        `<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${tinta}" data-sello="${esPremio ? "premio-logrado" : "lleno"}"/>` +
          `<path d="M${(cx + rr).toFixed(1)} ${y}a${rr.toFixed(1)} ${rr.toFixed(1)} 0 1 1 ${(-2 * rr).toFixed(1)} 0a${rr.toFixed(1)} ${rr.toFixed(1)} 0 1 1 ${(2 * rr).toFixed(1)} 0" fill="none" stroke="${fondo}" stroke-opacity="0.32" stroke-width="${(1.1 * escala).toFixed(1)}"/>` +
          icon(fondo),
      );
    } else if (esPremio) {
      partes.push(
        `<circle cx="${x}" cy="${y}" r="${(r - escala).toFixed(1)}" fill="${hueco}" stroke="${tinta}" stroke-width="${(1.6 * escala).toFixed(1)}" data-sello="premio"/>` + icon(tinta),
      );
    } else {
      partes.push(
        `<circle cx="${x}" cy="${y}" r="${(r - escala).toFixed(1)}" fill="${hueco}" stroke="${borde}" stroke-width="${(1.4 * escala).toFixed(1)}" stroke-dasharray="${(3.2 * escala).toFixed(1)} ${(3 * escala).toFixed(1)}" data-sello="vacio"/>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${partes.join("")}</svg>`;
}

/** PNG transparente de la tira: se apoya sobre el color de fondo del pase. */
export async function tiraPng(datos: DatosTira, escala = 1, zona: Zona = ZONA_COMPLETA): Promise<Buffer> {
  return sharp(Buffer.from(svgTira(datos, escala, zona))).png().toBuffer();
}

/** SVG de una barra de progreso (para tarjetas por puntos, donde no hay casilleros). `progreso` va de 0 a 1. */
export function svgBarra(progreso: number, color: string, escala = 1, zona: Zona = ZONA_COMPLETA): string {
  const w = TIRA_ANCHO * escala;
  const h = TIRA_ALTO * escala;
  const { tinta, borde } = paletaTarjeta(color);
  const p = Number.isFinite(progreso) ? Math.max(0, Math.min(1, progreso)) : 0;
  const margen = 40 * escala;
  const largo = w - margen * 2;
  const alto = 22 * escala;
  const y = zona.arriba * escala + (zona.alto * escala - alto) / 2;
  const radio = alto / 2;
  const lleno = Math.max(p > 0 ? alto : 0, largo * p);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect x="${margen}" y="${y.toFixed(1)}" width="${largo.toFixed(1)}" height="${alto}" rx="${radio}" fill="${borde}" fill-opacity="0.55"/>` +
    (lleno > 0 ? `<rect x="${margen}" y="${y.toFixed(1)}" width="${lleno.toFixed(1)}" height="${alto}" rx="${radio}" fill="${tinta}"/>` : "") +
    `</svg>`
  );
}

export async function barraPng(progreso: number, color: string, escala = 1, zona: Zona = ZONA_COMPLETA): Promise<Buffer> {
  return sharp(Buffer.from(svgBarra(progreso, color, escala, zona))).png().toBuffer();
}
