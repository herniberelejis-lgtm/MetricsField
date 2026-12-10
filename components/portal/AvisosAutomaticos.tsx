"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionGuardarAvisosAutoPortal } from "@/app/portal/actions";
import { btnPortal } from "@/components/ui";
import { DIAS_ENTRE_EXTRANAMOS, HORAS_ENTRE_AVISOS_SELLO } from "@/lib/loyalty-automaticos";
import { DIAS_EN_RIESGO } from "@/lib/loyalty-seguimiento";

// Avisos que salen solos, sin que la dueña escriba nada. Los prende o apaga ella; las reglas (a quién, cada
// cuánto) las aplica el servidor (lib/loyalty-automaticos.ts). Acá solo se eligen y se explican.

function Opcion({
  activa,
  onCambio,
  titulo,
  detalle,
  nota,
}: {
  activa: boolean;
  onCambio: (v: boolean) => void;
  titulo: string;
  detalle: string;
  nota?: string | null;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#E4E6EA] bg-white p-4">
      <input type="checkbox" checked={activa} onChange={(e) => onCambio(e.target.checked)} className="mt-1 h-4 w-4 accent-[#1F4E80]" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{titulo}</span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-slate-600">{detalle}</span>
        {nota && <span className="mt-1.5 block text-xs text-[#8A3F00]">{nota}</span>}
      </span>
    </label>
  );
}

export default function AvisosAutomaticos({
  codigo,
  comercioId,
  inicial,
  promosHabilitadas,
  googleConfigurado,
}: {
  codigo: string;
  comercioId: string;
  inicial: { avisoSello: boolean; avisoExtranamos: boolean };
  /** LOYALTY_AVISOS_HABILITADOS: sin esto el "te extrañamos" queda guardado pero no sale. */
  promosHabilitadas: boolean;
  googleConfigurado: boolean;
}) {
  const router = useRouter();
  const [avisoSello, setAvisoSello] = useState(inicial.avisoSello);
  const [avisoExtranamos, setAvisoExtranamos] = useState(inicial.avisoExtranamos);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendiente, empezar] = useTransition();
  const cambio = avisoSello !== inicial.avisoSello || avisoExtranamos !== inicial.avisoExtranamos;

  function guardar() {
    setMsg(null);
    empezar(async () => {
      const r = await accionGuardarAvisosAutoPortal(codigo, comercioId, { avisoSello, avisoExtranamos });
      setMsg(r.ok ? { ok: true, texto: r.mensaje } : { ok: false, texto: r.error });
      if (r.ok) router.refresh();
    });
  }

  return (
    <section className="space-y-3" aria-label="Avisos automáticos">
      <div>
        <p className="text-sm font-semibold text-slate-900">Avisos automáticos</p>
        <p className="mt-0.5 text-[13px] text-slate-600">Salen solos, sin que tengas que escribir nada.</p>
      </div>
      <Opcion
        activa={avisoSello}
        onCambio={setAvisoSello}
        titulo="Después de cada sello"
        detalle={`"¡Sumaste un sello! Te faltan 3 para tu premio", o "¡Completaste tu tarjeta!" cuando gana. Como mucho uno por cliente cada ${HORAS_ENTRE_AVISOS_SELLO} horas (completar la tarjeta avisa siempre). En iPhone el aviso sale siempre, con esto prendido o no.`}
        nota={googleConfigurado ? null : "Google Wallet no está conectado en este momento: por ahora solo avisa el iPhone."}
      />
      <Opcion
        activa={avisoExtranamos}
        onCambio={setAvisoExtranamos}
        titulo="Te extrañamos"
        detalle={`Los lunes a las 9, a quienes no vienen hace más de ${DIAS_EN_RIESGO} días: "Te extrañamos. Tu tarjeta te espera". Solo a quien aceptó promociones, uno cada ${DIAS_ENTRE_EXTRANAMOS} días como mucho, y cuenta para el tope de avisos de cada socio. No gasta tus avisos de la semana.`}
        nota={promosHabilitadas ? null : "Los avisos de promociones todavía no están habilitados: lo podés dejar prendido y empieza a salir cuando se habiliten."}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={guardar} disabled={!cambio || pendiente} className={btnPortal}>
          {pendiente ? "Guardando…" : "Guardar"}
        </button>
        {msg && (
          <p role="status" className={`text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>
            {msg.texto}
          </p>
        )}
      </div>
    </section>
  );
}
