"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionGuardarCampaniaPortal } from "@/app/portal/actions";
import { btnPortal, btnPortalSec } from "@/components/ui";
import { codigoCampaniaValido } from "@/lib/loyalty-automaticos";

// Link de campaña: el link del club con un código (?c=instagram) que regala sellos extra a quien se
// registra desde ahí. Sirve para anuncios en Instagram o Meta, un volante o una historia: el dueño ve
// cuántos se sumaron por esa campaña. Las reglas (que no nazca completa) las vuelve a aplicar el servidor.

const campo =
  "w-full rounded-xl border border-[#D6D9DE] bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]";

export default function CampaniaClub({
  codigo,
  comercioId,
  linkClub,
  linkCartel,
  inicial,
  registros30d,
}: {
  codigo: string;
  comercioId: string;
  linkClub: string;
  /** Cartel para imprimir del club (sin ?c=). */
  linkCartel: string;
  inicial: { codigo: string | null; sellos: number };
  registros30d: number;
}) {
  const router = useRouter();
  const [nombre, setNombre] = useState(inicial.codigo ?? "instagram");
  const [sellos, setSellos] = useState(String(inicial.sellos || 1));
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pendiente, empezar] = useTransition();
  const activa = Boolean(inicial.codigo);
  const linkCampania = activa ? `${linkClub}?c=${encodeURIComponent(inicial.codigo ?? "")}` : null;

  function guardar(prender: boolean) {
    setMsg(null);
    empezar(async () => {
      const r = await accionGuardarCampaniaPortal(codigo, comercioId, { codigo: nombre, sellos, activa: prender });
      setMsg(r.ok ? { ok: true, texto: r.mensaje } : { ok: false, texto: r.error });
      if (r.ok) router.refresh();
    });
  }

  async function copiar() {
    if (!linkCampania) return;
    try {
      await navigator.clipboard.writeText(linkCampania);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 3000);
    } catch {
      setMsg({ ok: false, texto: "No se pudo copiar: seleccioná el link y copialo a mano." });
    }
  }

  return (
    <section className="rounded-2xl border border-[#E4E6EA] bg-white p-6" aria-label="Link de campaña">
      <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">Link de campaña</h2>
      <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-slate-600">
        Para tus anuncios, historias o volantes: quien se registra desde este link arranca con sellos de regalo extra. Así ves cuántos clientes te trajo
        cada campaña.
      </p>

      {linkCampania && (
        <div className="mt-4 space-y-2 rounded-xl bg-[#F4F7FB] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Campaña activa · {inicial.sellos === 1 ? "1 sello" : `${inicial.sellos} sellos`} de regalo</p>
          <input readOnly value={linkCampania} className={campo} onFocus={(e) => e.currentTarget.select()} aria-label="Link de la campaña" />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={copiar} className={btnPortalSec}>
              {copiado ? "Link copiado" : "Copiar link"}
            </button>
            <a href={`${linkCartel}?c=${encodeURIComponent(inicial.codigo ?? "")}`} target="_blank" rel="noopener noreferrer" className={btnPortalSec}>
              Cartel de la campaña para imprimir
            </a>
          </div>
          <p className="text-sm text-slate-700">
            <b className="tabular-nums">{registros30d}</b> {registros30d === 1 ? "cliente se sumó" : "clientes se sumaron"} por esta campaña en los últimos 30 días.
          </p>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-800">Nombre de la campaña</span>
          <input value={nombre} onChange={(e) => setNombre(e.target.value.toLowerCase())} maxLength={30} className={campo} placeholder="instagram" />
          {!codigoCampaniaValido(nombre) && <span className="mt-1 block text-xs text-[#8A3F00]">De 2 a 30 letras minúsculas, números o guiones.</span>}
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-800">Sellos de regalo</span>
          <input value={sellos} onChange={(e) => setSellos(e.target.value)} inputMode="numeric" className={campo} />
        </label>
      </div>
      <p className="mt-2 text-xs text-slate-500">Una campaña a la vez. Si cambiás el nombre, el link anterior deja de regalar sellos (la tarjeta se crea igual).</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => guardar(true)} disabled={pendiente || !codigoCampaniaValido(nombre)} className={btnPortal}>
          {pendiente ? "Guardando…" : activa ? "Guardar cambios" : "Crear campaña"}
        </button>
        {activa && (
          <button type="button" onClick={() => guardar(false)} disabled={pendiente} className={btnPortalSec}>
            Apagar campaña
          </button>
        )}
        {msg && (
          <p role="status" className={`text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>
            {msg.texto}
          </p>
        )}
      </div>
    </section>
  );
}
