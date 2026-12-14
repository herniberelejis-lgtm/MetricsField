import Link from "next/link";
import { Card } from "@/components/ui";

// Con más de un local, algunas pantallas (la Caja) necesitan saber en cuál se está: cada sello y cada canje
// queda registrado con el local donde se hizo. En la vista de todos los locales se pide elegir uno.

export default function ElegirLocal({
  codigo,
  locales,
  destino,
  titulo,
  bajada,
}: {
  codigo: string;
  locales: { id: string; nombre: string }[];
  /** Id de la pestaña a la que se vuelve ya con el local elegido. */
  destino: string;
  titulo: string;
  bajada: string;
}) {
  return (
    <Card variant="glass">
      <h2 className="text-[15px] font-bold text-slate-900">{titulo}</h2>
      <p className="mt-0.5 text-[13px] text-slate-600">{bajada}</p>
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {locales.map((l) => (
          <Link
            key={l.id}
            href={`/portal/${encodeURIComponent(codigo)}?sucursal=${encodeURIComponent(l.id)}#${destino}`}
            className="flex min-h-[48px] items-center justify-between rounded-xl border border-[#E3E7EE] bg-white px-4 py-3 text-sm font-semibold text-slate-900 hover:border-[#7FA7D3] hover:bg-[#F4F7FB]"
          >
            <span className="truncate">{l.nombre}</span>
            <span aria-hidden className="ml-3 text-slate-500">→</span>
          </Link>
        ))}
      </div>
    </Card>
  );
}
