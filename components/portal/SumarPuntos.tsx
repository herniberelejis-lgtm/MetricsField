"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionSumarPuntosPortal, type ResultadoSumar } from "@/app/portal/actions";

// "Sumar": el socio compró algo y el dueño le carga los puntos desde acá. La
// operación lleva un identificador propio (nonce) que se genera al abrir el
// formulario: un doble toque o un reintento no suma dos veces.
export default function SumarPuntos({
  codigo,
  comercioId,
  membresiaId,
  sugerido,
}: {
  codigo: string;
  comercioId: string;
  membresiaId: string;
  sugerido: number;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [puntos, setPuntos] = useState(String(Math.min(Math.max(sugerido, 1), 500)));
  const [nonce, setNonce] = useState("");
  const [resultado, setResultado] = useState<ResultadoSumar | null>(null);
  const [ocupado, start] = useTransition();

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => {
          setNonce(crypto.randomUUID());
          setResultado(null);
          setAbierto(true);
        }}
        className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700"
      >
        Sumar
      </button>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await accionSumarPuntosPortal(codigo, comercioId, membresiaId, puntos, nonce);
          setResultado(r);
          if (r.ok) {
            router.refresh();
            setAbierto(false);
          }
        });
      }}
    >
      <input
        value={puntos}
        onChange={(e) => setPuntos(e.target.value.replace(/\D/g, "").slice(0, 3))}
        inputMode="numeric"
        aria-label="Puntos a sumar"
        className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm"
      />
      <button type="submit" disabled={ocupado || !puntos} className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">
        {ocupado ? "…" : "OK"}
      </button>
      <button type="button" onClick={() => setAbierto(false)} className="text-xs text-slate-500 underline">
        Cancelar
      </button>
      {resultado && !resultado.ok && <span className="basis-full text-xs text-rose-700">{resultado.error}</span>}
    </form>
  );
}
