"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionActivarBeneficioPortal, accionGuardarBeneficioPortal, type ResultadoPanel } from "@/app/portal/actions";
import type { BeneficioLoyalty } from "@/lib/types";

// Catálogo de canje del local, en manos del dueño: qué puede pedir el cliente
// y a cuántos puntos. Los beneficios no se borran (un canje viejo los
// referencia): se pausan.

const campo =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-900/10";

function Fila({ b, codigo, comercioId, alTerminar }: { b: BeneficioLoyalty; codigo: string; comercioId: string; alTerminar: (r: ResultadoPanel) => void }) {
  const [nombre, setNombre] = useState(b.nombre);
  const [costo, setCosto] = useState(String(b.costoPuntos));
  const [ocupado, start] = useTransition();
  const cambio = nombre.trim() !== b.nombre || costo !== String(b.costoPuntos);
  return (
    <li className={`flex flex-col gap-2 py-3 sm:flex-row sm:items-center ${b.activo ? "" : "opacity-60"}`}>
      <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} aria-label="Nombre del beneficio" className={`${campo} sm:flex-1`} />
      <div className="flex items-center gap-2">
        <input
          value={costo}
          onChange={(e) => setCosto(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          aria-label="Costo en puntos"
          className={`${campo} w-24`}
        />
        <span className="text-xs text-slate-500">{b.intermedio ? "puntos · intermedio, no descuenta" : "puntos"}</span>
      </div>
      <div className="flex gap-2">
        {cambio && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => start(async () => alTerminar(await accionGuardarBeneficioPortal(codigo, comercioId, b.id, nombre, costo)))}
            className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            Guardar
          </button>
        )}
        <button
          type="button"
          disabled={ocupado}
          onClick={() => start(async () => alTerminar(await accionActivarBeneficioPortal(codigo, comercioId, b.id, !b.activo)))}
          className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
        >
          {b.activo ? "Pausar" : "Activar"}
        </button>
      </div>
    </li>
  );
}

export default function BeneficiosPanel({ codigo, comercioId, beneficios }: { codigo: string; comercioId: string; beneficios: BeneficioLoyalty[] }) {
  const router = useRouter();
  const [nombre, setNombre] = useState("");
  const [costo, setCosto] = useState("");
  const [aviso, setAviso] = useState<ResultadoPanel | null>(null);
  const [ocupado, start] = useTransition();

  function terminar(r: ResultadoPanel) {
    setAviso(r);
    if (r.ok) router.refresh();
  }

  return (
    <div>
      {beneficios.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">Todavía no cargaste ninguno. Sin beneficios, tus clientes no tienen nada para canjear.</p>
      ) : (
        <ul className="mt-1 divide-y divide-slate-100">
          {beneficios.map((b) => (
            <Fila key={b.id} b={b} codigo={codigo} comercioId={comercioId} alTerminar={terminar} />
          ))}
        </ul>
      )}
      <form
        className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await accionGuardarBeneficioPortal(codigo, comercioId, null, nombre, costo);
            terminar(r);
            if (r.ok) {
              setNombre("");
              setCosto("");
            }
          });
        }}
      >
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} placeholder="Ej: Café gratis" aria-label="Nombre del nuevo beneficio" className={`${campo} sm:flex-1`} />
        <input
          value={costo}
          onChange={(e) => setCosto(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          placeholder="Puntos"
          aria-label="Costo en puntos del nuevo beneficio"
          className={`${campo} sm:w-28`}
        />
        <button type="submit" disabled={ocupado || nombre.trim().length < 2 || !costo} className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
          Agregar
        </button>
      </form>
      <div aria-live="polite" className="mt-2">
        {aviso && <p className={`rounded-xl px-3 py-2 text-sm ${aviso.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{aviso.ok ? aviso.mensaje : aviso.error}</p>}
      </div>
    </div>
  );
}
