"use client";

import { useId, useRef, useState } from "react";
import { fechaCorta, techoLindo, TEMA, type TemaGrafico } from "./colores";

// Gráfico de líneas de los últimos 30 días: una escala única (nunca dos ejes), líneas de 2 px, rejilla
// que casi no se nota, cruz y tooltip al pasar el mouse o el dedo, y una tabla como vista alternativa.
// El color de cada serie identifica a la serie; los textos van siempre en el color de texto del tema.

export type SeriePulso = { id: string; nombre: string; color: string; valores: number[] };

const W = 760;
const H = 250;
const M = { l: 38, r: 14, t: 14, b: 28 };

export default function PulsoChart({ dias, series, tema = "claro", relleno = true }: { dias: string[]; series: SeriePulso[]; tema?: TemaGrafico; relleno?: boolean }) {
  const t = TEMA[tema];
  const uid = useId().replace(/:/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const [idx, setIdx] = useState<number | null>(null);
  const n = dias.length;
  const max = Math.max(0, ...series.flatMap((s) => s.valores));
  const techo = techoLindo(max);
  const hayDatos = max > 0;
  const pw = W - M.l - M.r;
  const ph = H - M.t - M.b;
  const x = (i: number) => M.l + (i * pw) / Math.max(1, n - 1);
  const y = (v: number) => M.t + ph - (v / techo) * ph;
  const trazo = (v: number[]) => v.map((val, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(val).toFixed(1)}`).join(" ");

  function mover(e: React.PointerEvent<SVGRectElement>) {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !hayDatos) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    setIdx(Math.max(0, Math.min(n - 1, Math.round(((px - M.l) / pw) * (n - 1)))));
  }

  const marcas = [0, Math.floor((n - 1) / 2), n - 1];
  const lados = [techo, techo / 2, 0];
  const total = (s: SeriePulso) => s.valores.reduce((a, b) => a + b, 0);
  const lado = idx !== null && idx > n * 0.6 ? "right" : "left";

  return (
    <div>
      <style>{`
        @keyframes pulso-${uid}{to{stroke-dashoffset:0}}
        .pulso-${uid}{stroke-dasharray:1;stroke-dashoffset:1;animation:pulso-${uid} 1.1s cubic-bezier(.22,.8,.3,1) .1s forwards}
        @media (prefers-reduced-motion: reduce){.pulso-${uid}{animation:none;stroke-dashoffset:0}}
      `}</style>

      <ul className="mb-3 flex flex-wrap gap-x-6 gap-y-2">
        {series.map((s) => (
          <li key={s.id} className="flex items-center gap-2 text-[13px]" style={{ color: t.suave }}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} aria-hidden />
            <span>{s.nombre}</span>
            <b className="font-semibold tabular-nums" style={{ color: t.texto }}>{total(s).toLocaleString("es-AR")}</b>
          </li>
        ))}
      </ul>

      <div className="relative">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Evolución de los últimos ${n} días: ${series.map((s) => `${s.nombre} ${total(s)}`).join(", ")}`} className="block overflow-visible touch-pan-y">
          {lados.map((v) => (
            <g key={v}>
              <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} stroke={t.rejilla} strokeWidth={1} />
              <text x={M.l - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill={t.ejes}>{Math.round(v)}</text>
            </g>
          ))}
          {marcas.map((i, k) => (
            <text key={i} x={x(i)} y={H - 7} textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"} fontSize={11} fill={t.ejes}>{fechaCorta(dias[i])}</text>
          ))}

          {hayDatos ? (
            <>
              {relleno && series[0] && <path d={`${trazo(series[0].valores)} L${x(n - 1)} ${y(0)} L${x(0)} ${y(0)} Z`} fill={series[0].color} opacity={0.13} />}
              {series.map((s) => (
                <path key={s.id} d={trazo(s.valores)} pathLength={1} className={`pulso-${uid}`} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
              ))}
              {idx !== null && (
                <g pointerEvents="none">
                  <line x1={x(idx)} x2={x(idx)} y1={M.t} y2={y(0)} stroke={t.ejes} strokeWidth={1} strokeDasharray="3 3" />
                  {series.map((s) => (
                    <circle key={s.id} cx={x(idx)} cy={y(s.valores[idx])} r={4.5} fill={s.color} stroke={t.superficie} strokeWidth={2} />
                  ))}
                </g>
              )}
              <rect x={M.l} y={M.t} width={pw} height={ph} fill="transparent" onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setIdx(null)} />
            </>
          ) : (
            <text x={W / 2} y={M.t + ph / 2} textAnchor="middle" fontSize={13} fill={t.suave}>Todavía no hay movimiento en estos días</text>
          )}
        </svg>

        {idx !== null && hayDatos && (
          <div
            role="status"
            className="pointer-events-none absolute top-1 z-10 min-w-[150px] rounded-xl border px-3 py-2 text-xs shadow-lg"
            style={{ [lado]: lado === "left" ? `calc(${(x(idx) / W) * 100}% + 12px)` : `calc(${100 - (x(idx) / W) * 100}% + 12px)`, background: tema === "oscuro" ? "#1D2430" : "#FFFFFF", borderColor: t.rejilla, color: t.texto }}
          >
            <div className="mb-1 font-semibold">{fechaCorta(dias[idx])}</div>
            {series.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5" style={{ color: t.suave }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden />
                  {s.nombre}
                </span>
                <b className="tabular-nums">{s.valores[idx]}</b>
              </div>
            ))}
          </div>
        )}
      </div>

      <details className="mt-3 text-xs" style={{ color: t.suave }}>
        <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline-offset-2 hover:underline">Ver como tabla</summary>
        <div className="max-h-56 overflow-auto rounded-lg border" style={{ borderColor: t.rejilla }}>
          <table className="w-full text-left tabular-nums">
            <thead style={{ color: t.texto }}>
              <tr>
                <th className="px-3 py-1.5 font-semibold">Día</th>
                {series.map((s) => (
                  <th key={s.id} className="px-3 py-1.5 font-semibold">{s.nombre}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dias.map((d, i) => (
                <tr key={d} className="border-t" style={{ borderColor: t.rejilla }}>
                  <td className="px-3 py-1">{fechaCorta(d)}</td>
                  {series.map((s) => (
                    <td key={s.id} className="px-3 py-1">{s.valores[i]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
