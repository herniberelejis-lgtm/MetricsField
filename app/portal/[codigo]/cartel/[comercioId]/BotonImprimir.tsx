"use client";

/** Abre el diálogo de impresión del navegador (ahí también se puede guardar como PDF). */
export default function BotonImprimir() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white">
      Imprimir o guardar como PDF
    </button>
  );
}
