import { PORTAL } from "@/lib/palette";

// Colores de los gráficos del portal: salen de la paleta de marca (DESIGN.md §2, `PORTAL` en
// lib/palette.ts). El dato va en celeste; lo secundario, en grises. Nada de colores propios acá.
export const SERIE = { dato: PORTAL.dato, barra: PORTAL.barra, medio: PORTAL.medio, suave: PORTAL.suave } as const;

export const TEMA = { superficie: "#FFFFFF", texto: PORTAL.texto, suave: PORTAL.textoSec, rejilla: PORTAL.grilla, ejes: PORTAL.eje } as const;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** "2026-12-09" → "9 dic". */
export function fechaCorta(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MESES[(m || 1) - 1]}`;
}
