"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CM_MAX, CM_MIN, TAMANOS_CARTEL, medidaCm } from "@/lib/cartel-tamano";

// Arriba del cartel (no se imprime): elegir el tamaño y mandarlo a imprimir. El tamaño viaja en la URL
// (?ancho=&alto=), así el servidor arma el cartel a esa medida y el link se puede guardar.

const campo = "w-20 rounded-lg border border-[#D6D9DE] bg-white px-2 py-1.5 text-sm text-slate-900";

export default function BotonImprimir({ ancho, alto }: { ancho: number; alto: number }) {
  const router = useRouter();
  const ruta = usePathname();
  const params = useSearchParams();
  const elegido = TAMANOS_CARTEL.find((t) => t.ancho === ancho && t.alto === alto)?.id ?? "otro";
  const [a, setA] = useState(String(ancho).replace(".", ","));
  const [h, setH] = useState(String(alto).replace(".", ","));
  const valido = medidaCm(a) !== null && medidaCm(h) !== null;

  function ir(nuevoAncho: number, nuevoAlto: number) {
    const q = new URLSearchParams(params.toString());
    q.set("ancho", String(nuevoAncho));
    q.set("alto", String(nuevoAlto));
    router.replace(`${ruta}?${q.toString()}`);
    setA(String(nuevoAncho).replace(".", ","));
    setH(String(nuevoAlto).replace(".", ","));
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-sm">
        <span className="mb-1 block font-medium text-slate-700">Tamaño</span>
        <select
          value={elegido}
          onChange={(e) => {
            const t = TAMANOS_CARTEL.find((x) => x.id === e.target.value);
            if (t) ir(t.ancho, t.alto);
          }}
          className="rounded-lg border border-[#D6D9DE] bg-white px-2 py-1.5 text-sm text-slate-900"
        >
          {TAMANOS_CARTEL.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
          <option value="otro">A medida (en cm)</option>
        </select>
      </label>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const na = medidaCm(a);
          const nh = medidaCm(h);
          if (na !== null && nh !== null) ir(na, nh);
        }}
      >
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Ancho (cm)</span>
          <input value={a} onChange={(e) => setA(e.target.value)} inputMode="decimal" className={campo} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Alto (cm)</span>
          <input value={h} onChange={(e) => setH(e.target.value)} inputMode="decimal" className={campo} />
        </label>
        <button type="submit" disabled={!valido} className="rounded-full border border-[#D6D9DE] bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 disabled:opacity-50">
          Aplicar
        </button>
      </form>
      <button type="button" onClick={() => window.print()} className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white">
        Imprimir o guardar como PDF
      </button>
      {!valido && <p className="w-full text-xs text-[#8A3F00]">Cada medida va de {CM_MIN} a {CM_MAX} cm.</p>}
    </div>
  );
}
