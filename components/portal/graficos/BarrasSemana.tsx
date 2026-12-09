import { SERIE, TEMA } from "./colores";

// Visitas por día de la semana. El día más fuerte va en el color pleno y los demás tintados: se ve de
// un vistazo cuál es, sin leer números. Cada barra tiene su valor como tooltip y como texto accesible.
const DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const DIAS_LARGO = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export default function BarrasSemana({ valores }: { valores: number[] }) {
  const t = TEMA.claro;
  const max = Math.max(0, ...valores);
  const mejor = max > 0 ? valores.indexOf(max) : -1;
  const W = 300;
  const H = 150;
  const base = H - 20;
  const ancho = 26;
  const paso = (W - 8) / 7;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={mejor >= 0 ? `Visitas por día de la semana. Tu día más fuerte es el ${DIAS_LARGO[mejor]}.` : "Visitas por día de la semana, todavía sin datos"} className="max-w-[420px]">
        <line x1={4} x2={W - 4} y1={base} y2={base} stroke={t.rejilla} strokeWidth={1} />
        {valores.map((v, i) => {
          const alto = max > 0 ? Math.max(v > 0 ? 3 : 0, (v / max) * (base - 14)) : 0;
          const x = 4 + i * paso + (paso - ancho) / 2;
          return (
            <g key={DIAS[i]}>
              <title>{`${DIAS_LARGO[i]}: ${v} visita${v === 1 ? "" : "s"}`}</title>
              {/* Zona de toque más grande que la barra. */}
              <rect x={4 + i * paso} y={0} width={paso} height={H} fill="transparent" />
              <path d={`M${x} ${base} V${base - alto + 4} a4 4 0 0 1 4 -4 h${ancho - 8} a4 4 0 0 1 4 4 V${base} Z`} fill={SERIE.claro[0]} opacity={i === mejor ? 1 : 0.28} />
              <text x={x + ancho / 2} y={H - 5} textAnchor="middle" fontSize={11} fill={i === mejor ? "#1A1A1A" : t.suave} fontWeight={i === mejor ? 700 : 500}>
                {DIAS[i]}
              </text>
              {i === mejor && (
                <text x={x + ancho / 2} y={base - alto - 5} textAnchor="middle" fontSize={11} fontWeight={700} fill="#1A1A1A">
                  {v}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 text-xs text-slate-600">{mejor >= 0 ? <>Tu día más fuerte: <b className="text-slate-900">{DIAS_LARGO[mejor]}</b></> : "Todavía no hay visitas con sello para comparar días."}</figcaption>
    </figure>
  );
}
