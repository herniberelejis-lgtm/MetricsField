import TiraMetricas, { type CeldaMetrica } from "@/components/portal/TiraMetricas";
import SerieInicio, { type SerieElegible } from "@/components/portal/graficos/SerieInicio";

// Lo primero de cada sección del portal: un resumen breve y gráfico, y desde ahí se baja al detalle
// (DESIGN.md). Una tira de métricas y, si hay datos, un gráfico de línea de los últimos días. Mismas
// piezas que el Inicio: tarjetas planas, el celeste de la marca y nada de mini-gráficos.
export default function ResumenDeSeccion({
  titulo = "Resumen",
  sub,
  celdas,
  dias,
  series,
}: {
  titulo?: string;
  sub?: string;
  celdas: CeldaMetrica[];
  dias?: string[];
  series?: SerieElegible[];
}) {
  return (
    <section className="space-y-3" aria-label={titulo}>
      <div>
        <h2 className="text-[15px] font-bold text-slate-900">{titulo}</h2>
        {sub && <p className="mt-0.5 text-xs text-slate-600">{sub}</p>}
      </div>
      <TiraMetricas etiqueta={titulo} celdas={celdas} />
      {dias && series && series.length > 0 && series.some((s) => s.valores.some((v) => v > 0)) && <SerieInicio dias={dias} series={series} />}
    </section>
  );
}
