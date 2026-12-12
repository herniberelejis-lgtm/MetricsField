"use client";

import { useState } from "react";
import { PORTAL, niceTicks } from "@/lib/palette";
import Tooltip from "./Tooltip";
import { useAncho } from "./useAncho";

export interface SerieColumnas {
  nombre: string;
  color: string;
  valores: number[];
}

// Columnas apiladas en el tiempo (como "Users" en Google Analytics): una columna por día o mes, cada serie un
// tramo con 2px de superficie entre tramos, grilla recesiva y tooltip al pasar. El color nunca va solo: hay
// leyenda en la tarjeta, tooltip con el valor y vista Tabla.
export default function Columnas({
  labels,
  etiquetasCortas,
  series,
}: {
  /** Texto completo de cada columna (para el tooltip). */
  labels: string[];
  /** Texto corto del eje X (se muestran solo algunas, para que no se pisen). */
  etiquetasCortas: string[];
  series: SerieColumnas[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [W, refAncho] = useAncho(640);
  const H = 240;
  const M = { top: 14, right: 10, bottom: 26, left: 40 };
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;

  const totales = labels.map((_, i) => series.reduce((a, s) => a + (s.valores[i] ?? 0), 0));
  const ticks = niceTicks(Math.max(...totales, 1));
  const maxY = ticks[ticks.length - 1];
  const banda = plotW / Math.max(labels.length, 1);
  const ancho = Math.max(3, Math.min(30, banda * 0.64));
  const xCentro = (i: number) => M.left + banda * i + banda / 2;
  const y = (v: number) => M.top + plotH - (v / maxY) * plotH;
  const cada = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(plotW / 64))));

  return (
    <div className="relative" ref={refAncho}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gráfico de columnas">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? PORTAL.eje : PORTAL.grilla} strokeWidth={1} />
            <text x={M.left - 6} y={y(t) + 3} textAnchor="end" fontSize={11} fill={PORTAL.textoSec} style={{ fontVariantNumeric: "tabular-nums" }}>
              {t}
            </text>
          </g>
        ))}
        {labels.map((_, i) => {
          let base = 0;
          return (
            <g key={i}>
              {hover === i && <rect x={M.left + banda * i} y={M.top} width={banda} height={plotH} fill={PORTAL.grilla} opacity={0.7} />}
              {series.map((s, k) => {
                const v = s.valores[i] ?? 0;
                if (v <= 0) return null;
                const y0 = y(base);
                base += v;
                const y1 = y(base);
                return (
                  <rect
                    key={s.nombre}
                    x={xCentro(i) - ancho / 2}
                    y={y1}
                    width={ancho}
                    height={Math.max(1, y0 - y1 - (k > 0 ? 1 : 0))}
                    rx={2}
                    fill={s.color}
                    stroke="#FFFFFF"
                    strokeWidth={1}
                  />
                );
              })}
              {i % cada === 0 && (
                <text x={xCentro(i)} y={H - 8} textAnchor="middle" fontSize={11} fill={PORTAL.textoSec}>
                  {etiquetasCortas[i]}
                </text>
              )}
              <rect
                x={M.left + banda * i}
                y={M.top}
                width={banda}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={-1}
              />
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <Tooltip
          title={labels[hover]}
          rows={[
            ...series.map((s) => ({ label: s.nombre, value: String(s.valores[hover] ?? 0), color: s.color })),
            ...(series.length > 1 ? [{ label: "Total", value: String(totales[hover]) }] : []),
          ]}
          leftPct={(xCentro(hover) / W) * 100}
          topPct={(y(totales[hover]) / H) * 100}
        />
      )}
    </div>
  );
}
