"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionActivarMisionPortal, accionCrearMisionPortal, type ResultadoPanel } from "@/app/portal/actions";
import { AVISO_RESENA_GOOGLE, MAX_MISIONES, MAX_PUNTOS_MISION } from "@/lib/loyalty-misiones";
import type { TipoMisionLoyalty } from "@/lib/types";

// Misiones del club: formas de sumar puntos más allá de comprar, en manos del dueño. Las que no
// se comprueban solas (seguir en redes, opinar en Google) las confirma el cajero en la Caja, con
// su usuario; la de traer a un amigo se acredita sola cuando el amigo se registra.

const campo =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-900/10";

export type MisionVista = { id: string; tipo: TipoMisionLoyalty; etiqueta: string; puntos: number; activa: boolean; cumplidas: number; sola: boolean };

const TIPOS: { id: TipoMisionLoyalty; nombre: string }[] = [
  { id: "seguir_redes", nombre: "Seguir en redes" },
  { id: "referido", nombre: "Traer a un amigo" },
  { id: "resena_google", nombre: "Opinar en Google" },
];

function AvisoGoogle() {
  return (
    <p className="rounded-xl border border-[#F2C9A0] bg-[#FFF4E8] px-3 py-2 text-sm text-[#8A3F00]">
      <b className="font-semibold">Antes de usarla: </b>
      {AVISO_RESENA_GOOGLE}
    </p>
  );
}

function Fila({ m, codigo, comercioId, alTerminar }: { m: MisionVista; codigo: string; comercioId: string; alTerminar: (r: ResultadoPanel) => void }) {
  const [ocupado, start] = useTransition();
  const [leyo, setLeyo] = useState(false);
  const [abierta, setAbierta] = useState(false);
  const esResena = m.tipo === "resena_google";
  return (
    <li className={`py-3 ${m.activa ? "" : "opacity-70"}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{m.etiqueta}</p>
          <p className="text-xs text-slate-600 tabular-nums">
            +{m.puntos} {m.puntos === 1 ? "punto" : "puntos"} · {m.cumplidas} {m.cumplidas === 1 ? "socio la cumplió" : "socios la cumplieron"} ·{" "}
            {m.sola ? "se acredita sola" : "la confirma el cajero"}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${m.activa ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{m.activa ? "Activa" : "Pausada"}</span>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            if (!m.activa && esResena) return setAbierta((v) => !v);
            start(async () => alTerminar(await accionActivarMisionPortal(codigo, comercioId, m.id, !m.activa)));
          }}
          className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
        >
          {m.activa ? "Pausar" : "Activar"}
        </button>
      </div>
      {abierta && !m.activa && esResena && (
        <div className="mt-3 space-y-3">
          <AvisoGoogle />
          <label className="flex items-start gap-2 text-sm text-slate-800">
            <input type="checkbox" checked={leyo} onChange={(e) => setLeyo(e.target.checked)} className="mt-0.5" />
            <span>Leí el aviso y quiero activarla igual.</span>
          </label>
          <button
            type="button"
            disabled={ocupado || !leyo}
            onClick={() =>
              start(async () => {
                const r = await accionActivarMisionPortal(codigo, comercioId, m.id, true, true);
                alTerminar(r);
                if (r.ok) setAbierta(false);
              })
            }
            className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            Activar misión de reseñas
          </button>
        </div>
      )}
    </li>
  );
}

export default function MisionesPanel({ codigo, comercioId, misiones }: { codigo: string; comercioId: string; misiones: MisionVista[] }) {
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoMisionLoyalty>("seguir_redes");
  const [puntos, setPuntos] = useState("");
  const [url, setUrl] = useState("");
  const [aviso, setAviso] = useState<ResultadoPanel | null>(null);
  const [ocupado, start] = useTransition();

  function terminar(r: ResultadoPanel) {
    setAviso(r);
    if (r.ok) router.refresh();
  }

  const lleno = misiones.length >= MAX_MISIONES;
  const faltaLink = tipo === "seguir_redes" && url.trim().length < 8;

  return (
    <div>
      <p className="text-sm text-slate-600">
        Formas de sumar puntos más allá de comprar. Las de seguir en redes y opinar las confirma el cajero en la Caja, a su nombre, una sola vez por socio. La de traer a un amigo se acredita sola cuando el amigo se registra.
      </p>
      {misiones.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Todavía no armaste ninguna misión.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100">
          {misiones.map((m) => (
            <Fila key={m.id} m={m} codigo={codigo} comercioId={comercioId} alTerminar={terminar} />
          ))}
        </ul>
      )}

      <form
        className="mt-4 space-y-3 border-t border-slate-100 pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await accionCrearMisionPortal(codigo, comercioId, tipo, puntos, url);
            terminar(r);
            if (r.ok) {
              setPuntos("");
              setUrl("");
            }
          });
        }}
      >
        <p className="text-sm font-semibold text-slate-900">Nueva misión</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMisionLoyalty)} aria-label="Tipo de misión" className={`${campo} sm:w-56`}>
            {TIPOS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </select>
          <input
            value={puntos}
            onChange={(e) => setPuntos(e.target.value.replace(/\D/g, "").slice(0, 3))}
            inputMode="numeric"
            placeholder={`Puntos (1 a ${MAX_PUNTOS_MISION})`}
            aria-label="Puntos que suma la misión"
            className={`${campo} sm:w-48`}
          />
        </div>
        {tipo === "seguir_redes" && (
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value.slice(0, 200))}
            placeholder="https://www.instagram.com/tulocal"
            aria-label="Link de tu perfil"
            className={campo}
          />
        )}
        {tipo === "resena_google" && <AvisoGoogle />}
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={ocupado || lleno || !puntos || faltaLink}
            className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {ocupado ? "Creando…" : "Crear misión"}
          </button>
          {lleno && <span className="text-xs text-slate-500">Llegaste al máximo de {MAX_MISIONES} misiones.</span>}
          {tipo === "resena_google" && !lleno && <span className="text-xs text-slate-500">Se crea pausada: la activás después.</span>}
        </div>
      </form>
      <div aria-live="polite" className="mt-3">
        {aviso && <p className={`rounded-xl px-3 py-2 text-sm ${aviso.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{aviso.ok ? aviso.mensaje : aviso.error}</p>}
      </div>
    </div>
  );
}
