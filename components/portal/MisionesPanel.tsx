"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionActivarMisionPortal, accionCrearMisionPortal, accionEditarMisionPortal, type ResultadoPanel } from "@/app/portal/actions";
import { AVISO_RESENA_GOOGLE, MAX_MISIONES, MAX_PUNTOS_MISION, descripcionParaCliente, pideLinkDePerfil, valorDeMision } from "@/lib/loyalty-misiones";
import type { TipoMisionLoyalty } from "@/lib/types";
import { btnPortal, btnPortalSec } from "@/components/ui";

// Misiones del club: formas de sumar sellos más allá de comprar, en manos del dueño. Las que no se
// comprueban solas (seguir en redes, subir una historia, opinar en Google) las confirma el cajero en
// la Caja, mirando el celular del socio, con su usuario; la de traer a un amigo se acredita sola cuando
// el amigo se registra.

const campo =
  "w-full rounded-xl border border-[#D6D9DE] bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]";

export type MisionVista = {
  id: string;
  tipo: TipoMisionLoyalty;
  etiqueta: string;
  puntos: number;
  /** Los puntos ya en sellos o puntos, según la tarjeta ("1 sello", "20 puntos"). */
  valor: string;
  url: string;
  /** "@lagranferia", si se pudo leer del link. */
  usuario: string | null;
  activa: boolean;
  cumplidas: number;
  sola: boolean;
};

const TIPOS: { id: TipoMisionLoyalty; nombre: string; quien: string; ejemplo: string }[] = [
  { id: "seguir_redes", nombre: "Seguir en redes", quien: "El socio te sigue y le muestra su celular al cajero, que lo confirma.", ejemplo: "https://www.instagram.com/tulocal" },
  { id: "historia", nombre: "Subir una historia y etiquetarnos", quien: "El socio sube una historia etiquetando a tu local y se la muestra al cajero, que la confirma. Es publicidad gratis.", ejemplo: "https://www.instagram.com/tulocal" },
  { id: "referido", nombre: "Traer a un amigo", quien: "Se acredita sola cuando el amigo se registra con su link. Hasta 20 amigos por socio.", ejemplo: "" },
  { id: "resena_google", nombre: "Opinar en Google", quien: "El socio deja su opinión, la que sea, y el cajero la confirma. Leé el aviso antes de activarla.", ejemplo: "" },
];

function AvisoGoogle() {
  return (
    <p className="rounded-xl border border-[#F2C9A0] bg-[#FFF4E8] px-3 py-2 text-sm text-[#8A3F00]">
      <b className="font-semibold">Antes de usarla: </b>
      {AVISO_RESENA_GOOGLE}
    </p>
  );
}

/** "20 puntos" o "2 sellos" ya escrito: ayuda a no confundir sellos con puntos al elegir el valor. */
function Equivalencia({ puntos, pv, enSellos }: { puntos: string; pv: number; enSellos: boolean }) {
  const n = Number(puntos);
  if (!puntos || !Number.isInteger(n) || n < 1) return null;
  return (
    <p className="mt-1 text-xs text-slate-600">
      Equivale a <b className="font-semibold">{valorDeMision(n, pv, enSellos)}</b> de la tarjeta (1 sello = {pv} {pv === 1 ? "punto" : "puntos"}).
    </p>
  );
}

function Fila({ m, codigo, comercioId, pv, enSellos, alTerminar }: { m: MisionVista; codigo: string; comercioId: string; pv: number; enSellos: boolean; alTerminar: (r: ResultadoPanel) => void }) {
  const [ocupado, start] = useTransition();
  const [leyo, setLeyo] = useState(false);
  const [abierta, setAbierta] = useState(false);
  const [editando, setEditando] = useState(false);
  const [puntos, setPuntos] = useState(String(m.puntos));
  const [url, setUrl] = useState(m.url);
  const esResena = m.tipo === "resena_google";
  const conLink = pideLinkDePerfil(m.tipo);
  return (
    <li className={`py-4 ${m.activa ? "" : "opacity-75"}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{m.etiqueta}</p>
          <p className="text-xs text-slate-600 tabular-nums">
            +{m.valor} · {m.cumplidas} {m.cumplidas === 1 ? "socio la cumplió" : "socios la cumplieron"} · {m.sola ? "se acredita sola" : "la confirma el cajero"}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${m.activa ? "bg-[#EAF7F0] text-[#0B5E40]" : "bg-[#EEF0F3] text-slate-600"}`}>{m.activa ? "Activa" : "Pausada"}</span>
        <button type="button" disabled={ocupado} className={btnPortalSec} onClick={() => setEditando((v) => !v)} aria-expanded={editando}>
          {editando ? "Cerrar" : "Editar"}
        </button>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            if (!m.activa && esResena) return setAbierta((v) => !v);
            start(async () => alTerminar(await accionActivarMisionPortal(codigo, comercioId, m.id, !m.activa)));
          }}
          className={btnPortalSec}
        >
          {m.activa ? "Pausar" : "Activar"}
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-500">Así la ve tu cliente: “{descripcionParaCliente(m)}”</p>

      {editando && (
        <form
          className="mt-3 space-y-3 rounded-xl bg-[#F4F7FB] p-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await accionEditarMisionPortal(codigo, comercioId, m.id, puntos, url);
              alTerminar(r);
              if (r.ok) setEditando(false);
            });
          }}
        >
          <div>
            <label htmlFor={`pts-${m.id}`} className="mb-1 block text-xs font-medium text-slate-700">
              Puntos que suma
            </label>
            <input id={`pts-${m.id}`} value={puntos} onChange={(e) => setPuntos(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={`${campo} sm:w-48`} />
            <Equivalencia puntos={puntos} pv={pv} enSellos={enSellos} />
          </div>
          {conLink && (
            <div>
              <label htmlFor={`url-${m.id}`} className="mb-1 block text-xs font-medium text-slate-700">
                Link de tu perfil
              </label>
              <input id={`url-${m.id}`} value={url} onChange={(e) => setUrl(e.target.value.slice(0, 200))} className={campo} />
            </div>
          )}
          <p className="text-xs text-slate-600">Vale desde ahora: lo que ya se sumó a tus socios no cambia.</p>
          <div className="flex gap-2">
            <button type="submit" disabled={ocupado || !puntos || (conLink && url.trim().length < 8)} className={btnPortal}>
              {ocupado ? "Guardando…" : "Guardar cambios"}
            </button>
            <button type="button" disabled={ocupado} className={btnPortalSec} onClick={() => { setEditando(false); setPuntos(String(m.puntos)); setUrl(m.url); }}>
              Cancelar
            </button>
          </div>
        </form>
      )}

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
            className={btnPortal}
          >
            Activar misión de reseñas
          </button>
        </div>
      )}
    </li>
  );
}

export default function MisionesPanel({
  codigo,
  comercioId,
  misiones,
  puntosPorVisita,
  enSellos,
}: {
  codigo: string;
  comercioId: string;
  misiones: MisionVista[];
  puntosPorVisita: number;
  enSellos: boolean;
}) {
  const router = useRouter();
  const pv = Math.max(1, puntosPorVisita);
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
  const info = TIPOS.find((t) => t.id === tipo)!;
  const conLink = pideLinkDePerfil(tipo);
  const faltaLink = conLink && url.trim().length < 8;
  // Valor sugerido: 1 sello (traer a un amigo vale más: el amigo tiene que registrarse de verdad).
  const sugerido = (t: TipoMisionLoyalty) => String(Math.min(MAX_PUNTOS_MISION, pv * (t === "referido" ? 2 : 1)));
  const yaTiene = (t: TipoMisionLoyalty) => misiones.some((m) => m.tipo === t);

  return (
    <div>
      <p className="text-sm text-slate-600">
        Formas de sumar sellos más allá de comprar. Las de seguir en redes, subir una historia y opinar las confirma el cajero en la Caja, mirando el celular del socio, a su nombre y una sola vez por socio. La de traer a un amigo se acredita sola
        cuando el amigo se registra.
      </p>

      {misiones.length === 0 ? (
        <div className="mt-3 rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Todavía no armaste ninguna misión.</p>
          <p className="mt-0.5">Una buena para empezar: que te sigan en Instagram o suban una historia etiquetándote. Cada una es un cliente que le muestra tu local a sus amigos por el costo de un sello.</p>
        </div>
      ) : (
        <ul className="mt-2 divide-y divide-[#EEF0F3]">
          {misiones.map((m) => (
            <Fila key={m.id} m={m} codigo={codigo} comercioId={comercioId} pv={pv} enSellos={enSellos} alTerminar={terminar} />
          ))}
        </ul>
      )}

      <form
        className="mt-4 space-y-3 border-t border-[#EEF0F3] pt-4"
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
        <div className="flex flex-wrap gap-2" role="group" aria-label="Misiones sugeridas">
          {TIPOS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTipo(t.id);
                setPuntos(sugerido(t.id));
              }}
              aria-pressed={tipo === t.id}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${tipo === t.id ? "border-[#4F7AA8] bg-[#EEF4FB] text-[#1F4E80]" : "border-[#D6D9DE] bg-white text-slate-700"}`}
            >
              {t.nombre}
              {yaTiene(t.id) && t.id !== "seguir_redes" && t.id !== "historia" ? " · ya la tenés" : ""}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-600">{info.quien}</p>
        <div>
          <label htmlFor="mision-puntos" className="mb-1 block text-xs font-medium text-slate-700">
            Puntos que suma (1 a {MAX_PUNTOS_MISION})
          </label>
          <input
            id="mision-puntos"
            value={puntos}
            onChange={(e) => setPuntos(e.target.value.replace(/\D/g, "").slice(0, 3))}
            inputMode="numeric"
            placeholder={sugerido(tipo)}
            className={`${campo} sm:w-48`}
          />
          <Equivalencia puntos={puntos} pv={pv} enSellos={enSellos} />
        </div>
        {conLink && (
          <div>
            <label htmlFor="mision-url" className="mb-1 block text-xs font-medium text-slate-700">
              Link de tu perfil
            </label>
            <input id="mision-url" value={url} onChange={(e) => setUrl(e.target.value.slice(0, 200))} placeholder={info.ejemplo} className={campo} />
          </div>
        )}
        {tipo === "resena_google" && <AvisoGoogle />}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={ocupado || lleno || !puntos || faltaLink} className={btnPortal}>
            {ocupado ? "Creando…" : "Crear misión"}
          </button>
          {lleno && <span className="text-xs text-slate-500">Llegaste al máximo de {MAX_MISIONES} misiones.</span>}
          {tipo === "resena_google" && !lleno && <span className="text-xs text-slate-500">Se crea pausada: la activás después.</span>}
        </div>
      </form>
      <div aria-live="polite" className="mt-3">
        {aviso && <p className={`rounded-xl px-3 py-2 text-sm ${aviso.ok ? "bg-[#EAF7F0] text-[#0B5E40]" : "bg-[#FFF4E8] text-[#8A3F00]"}`}>{aviso.ok ? aviso.mensaje : aviso.error}</p>}
      </div>
    </div>
  );
}
