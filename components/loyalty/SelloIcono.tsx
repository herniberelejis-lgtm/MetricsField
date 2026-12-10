import { trazoDeIcono, TRAZO_PREMIO } from "@/lib/loyalty-sellos";

/** Ícono de sello de línea (sin emojis). Toma el color del texto que lo rodea. */
export default function SelloIcono({ id, className }: { id: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={trazoDeIcono(id)} />
    </svg>
  );
}

/** El regalo del último casillero: el premio al que se llega. */
export function RegaloIcono({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={TRAZO_PREMIO} />
    </svg>
  );
}
