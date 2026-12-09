import { TEMA, type TemaGrafico } from "./colores";

// Mini gráfico de línea para meter dentro de una cifra. Decorativo: el valor siempre está escrito al
// lado, por eso va oculto para lectores de pantalla. Sin datos, una línea punteada plana.
export default function Sparkline({
  valores,
  color,
  tema = "claro",
  ancho = 112,
  alto = 34,
}: {
  valores: number[];
  color: string;
  tema?: TemaGrafico;
  ancho?: number;
  alto?: number;
}) {
  const t = TEMA[tema];
  const max = Math.max(1, ...valores);
  const px = 3;
  const py = 4;
  const x = (i: number) => px + (i * (ancho - px * 2)) / Math.max(1, valores.length - 1);
  const y = (v: number) => alto - py - (v / max) * (alto - py * 2);
  const hay = valores.some((v) => v > 0);
  const linea = valores.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const area = `${linea} L${x(valores.length - 1).toFixed(1)} ${alto - py} L${x(0).toFixed(1)} ${alto - py} Z`;
  const ultimo = valores.length - 1;
  return (
    <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} aria-hidden className="shrink-0 overflow-visible">
      {hay ? (
        <>
          <path d={area} fill={color} opacity={0.16} />
          <path d={linea} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={x(ultimo)} cy={y(valores[ultimo])} r={3} fill={color} stroke={t.superficie} strokeWidth={2} />
        </>
      ) : (
        <line x1={px} x2={ancho - px} y1={alto - py} y2={alto - py} stroke={t.ejes} strokeWidth={1.25} strokeDasharray="2 4" strokeLinecap="round" />
      )}
    </svg>
  );
}
