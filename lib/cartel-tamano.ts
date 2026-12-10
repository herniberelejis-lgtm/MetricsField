// Tamaño del cartel para imprimir del club. Cada local lo imprime distinto (A4 en la puerta, A6 en la mesa,
// un adhesivo de 10 × 10 en la caja): se elige un tamaño común o se escribe en centímetros, y todo el
// cartel se escala a ese tamaño. Puro y sin base: se testea solo.

export type TamanoCartel = { id: string; nombre: string; ancho: number; alto: number };

export const TAMANOS_CARTEL: TamanoCartel[] = [
  { id: "a4", nombre: "A4 (21 × 29,7 cm)", ancho: 21, alto: 29.7 },
  { id: "a5", nombre: "A5 (14,8 × 21 cm)", ancho: 14.8, alto: 21 },
  { id: "a6", nombre: "A6, para la mesa (10,5 × 14,8 cm)", ancho: 10.5, alto: 14.8 },
  { id: "a4h", nombre: "A4 apaisado (29,7 × 21 cm)", ancho: 29.7, alto: 21 },
  { id: "cuadrado", nombre: "Adhesivo cuadrado (10 × 10 cm)", ancho: 10, alto: 10 },
  { id: "carta", nombre: "Carta (21,6 × 27,9 cm)", ancho: 21.6, alto: 27.9 },
];

export const CM_MIN = 7;
export const CM_MAX = 120;

/** Medida en cm con coma o punto, entre CM_MIN y CM_MAX, con un decimal. null si no sirve. */
export function medidaCm(v: unknown): number | null {
  const n = Number(String(v ?? "").trim().replace(",", "."));
  if (!Number.isFinite(n) || n < CM_MIN || n > CM_MAX) return null;
  return Math.round(n * 10) / 10;
}

/** El tamaño pedido (?ancho=&alto= en cm), o A4 si falta o no sirve. */
export function tamanoPedido(ancho: unknown, alto: unknown): { ancho: number; alto: number } {
  const a = medidaCm(ancho);
  const h = medidaCm(alto);
  return a !== null && h !== null ? { ancho: a, alto: h } : { ancho: 21, alto: 29.7 };
}

/** El diseño está pensado para A4 vertical (o apaisado, si el ancho es mayor que el alto): esto dice cuánto
 * se agranda o achica, para que todo entre sin cortarse. */
export function escalaCartel(t: { ancho: number; alto: number }): { escala: number; apaisado: boolean } {
  const apaisado = t.ancho > t.alto * 1.15;
  const base = apaisado ? { ancho: 29.7, alto: 21 } : { ancho: 21, alto: 29.7 };
  return { escala: Math.min(t.ancho / base.ancho, t.alto / base.alto), apaisado };
}

/** "21 × 29,7 cm" */
export function textoTamano(t: { ancho: number; alto: number }): string {
  const f = (n: number) => String(n).replace(".", ",");
  return `${f(t.ancho)} × ${f(t.alto)} cm`;
}
