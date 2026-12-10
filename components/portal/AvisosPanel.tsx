"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionEnviarAvisoPortal } from "@/app/portal/actions";
import {
  DIAS_ENTRE_AVISOS_SOCIO,
  HORA_DESDE,
  HORA_HASTA,
  MAX_AVISOS_LOCAL_7D,
  MAX_AVISOS_SOCIO_30D,
  TEXTO_AVISO_MAX,
  VIGENCIA_AVISO_DIAS,
  validarTextoAviso,
  type SegmentoAviso,
} from "@/lib/loyalty-avisos";
import { btnPortal, btnPortalSec } from "@/components/ui";

// Avisos del club: una promo o una novedad que le llega a los socios en la pantalla bloqueada del celular
// (Apple Wallet) y como mensaje de su tarjeta (Google Wallet). Solo a quienes aceptaron recibir promociones.
// Los topes, el horario y el consentimiento los vuelve a verificar el servidor: acá solo se muestran.

const campo =
  "w-full rounded-xl border border-[#D6D9DE] bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]";

export type AudienciaVista = { id: SegmentoAviso; titulo: string; descripcion: string; podrianRecibir: number; enSegmento: number };
export type AvisoVista = { id: string; texto: string; segmento: string; destinatarios: number; fecha: string };

function Reglas() {
  return (
    <ul className="space-y-1.5 text-sm text-slate-700">
      <li>Solo les llega a los socios que marcaron “Quiero recibir promociones” al registrarse.</li>
      <li>
        Cada socio recibe como máximo {MAX_AVISOS_SOCIO_30D} avisos por mes, con {DIAS_ENTRE_AVISOS_SOCIO} días de separación.
      </li>
      <li>
        Tu local puede mandar {MAX_AVISOS_LOCAL_7D} avisos por semana. Salen de {HORA_DESDE}:00 a {HORA_HASTA - 1}:59, hora de Córdoba.
      </li>
      <li>Sin links y sin pedir reseñas: Google no lo permite y en la pantalla bloqueada no se pueden revisar.</li>
    </ul>
  );
}

export default function AvisosPanel({
  codigo,
  comercioId,
  nombreLocal,
  habilitado,
  enHorario,
  restantesSemana,
  audiencias,
  recientes,
}: {
  codigo: string;
  comercioId: string;
  nombreLocal: string;
  habilitado: boolean;
  enHorario: boolean;
  restantesSemana: number;
  audiencias: AudienciaVista[];
  recientes: AvisoVista[];
}) {
  const router = useRouter();
  const [segmento, setSegmento] = useState<SegmentoAviso>("todos");
  const [texto, setTexto] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendiente, empezar] = useTransition();

  const validacion = validarTextoAviso(texto);
  const elegida = audiencias.find((a) => a.id === segmento);
  const destinatarios = elegida?.podrianRecibir ?? 0;
  const puedeRevisar = habilitado && enHorario && restantesSemana > 0 && validacion.ok && destinatarios > 0;

  function enviar() {
    setMsg(null);
    empezar(async () => {
      const r = await accionEnviarAvisoPortal(codigo, comercioId, segmento, texto);
      setConfirmando(false);
      if (r.ok) {
        setTexto("");
        setMsg({ ok: true, texto: r.mensaje });
        router.refresh();
      } else {
        setMsg({ ok: false, texto: r.error });
      }
    });
  }

  if (!habilitado) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#D6D9DE] bg-white/70 p-5">
          <p className="text-sm font-semibold text-slate-900">Avisos a tus socios: muy pronto</p>
          <p className="mt-1 text-sm text-slate-700">
            Vas a poder mandarle una promo o una novedad a tu club y que le llegue a la pantalla bloqueada del celular, sin que tengan que abrir nada.
            Lo estamos terminando de revisar para que cumpla con la ley de protección de datos y no moleste a tus clientes.
          </p>
        </div>
        <div className="rounded-2xl bg-white/70 p-5">
          <p className="mb-2 text-sm font-semibold text-slate-900">Cómo va a funcionar</p>
          <Reglas />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-700">
        Una promo o una novedad que le llega a tus socios en la pantalla bloqueada del celular. Elegí a quiénes, escribilo corto y listo.
      </p>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold text-slate-900">¿A quiénes?</legend>
        {audiencias.map((a) => (
          <label
            key={a.id}
            className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm ${
              segmento === a.id ? "border-[#4F7AA8] bg-[#F4F7FB]" : "border-[#D6D9DE] bg-white"
            }`}
          >
            <input type="radio" name="segmento" value={a.id} checked={segmento === a.id} onChange={() => { setSegmento(a.id); setConfirmando(false); }} className="mt-1 h-4 w-4 accent-[#1F4E80]" />
            <span className="flex-1">
              <b className="font-semibold text-slate-900">{a.titulo}</b>
              <span className="block text-xs text-slate-600">{a.descripcion}</span>
            </span>
            <span className="shrink-0 text-right text-xs text-slate-600">
              <b className="block text-base font-bold tabular-nums text-slate-900">{a.podrianRecibir}</b>
              {a.podrianRecibir === 1 ? "lo recibiría" : "lo recibirían"}
            </span>
          </label>
        ))}
      </fieldset>

      <div>
        <label htmlFor="aviso-texto" className="mb-1 block text-sm font-semibold text-slate-900">
          El mensaje
        </label>
        <textarea
          id="aviso-texto"
          value={texto}
          onChange={(e) => { setTexto(e.target.value); setConfirmando(false); setMsg(null); }}
          rows={3}
          maxLength={TEXTO_AVISO_MAX + 40}
          placeholder="Hoy y mañana, 2x1 en cafés con leche. Te esperamos."
          className={campo}
        />
        <div className="mt-1 flex items-start justify-between gap-3 text-xs">
          <span className={texto.length > 0 && !validacion.ok ? "text-[#8A3F00]" : "text-slate-600"}>
            {texto.length === 0 ? "Corto y concreto: qué ofrecés y hasta cuándo." : validacion.ok ? "Listo para enviar." : validacion.error}
          </span>
          <span className={`shrink-0 tabular-nums ${texto.length > TEXTO_AVISO_MAX ? "font-semibold text-[#8A3F00]" : "text-slate-600"}`}>
            {texto.length} / {TEXTO_AVISO_MAX}
          </span>
        </div>
      </div>

      {texto.trim().length > 0 && (
        <div aria-label="Así lo van a ver" className="rounded-2xl bg-slate-100 p-4">
          <p className="mb-2 text-xs font-medium text-slate-600">Así lo ve el socio en la pantalla bloqueada</p>
          <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">{nombreLocal.toUpperCase()}</p>
            <p className="mt-0.5 break-words text-sm text-slate-900">{texto.trim()}</p>
          </div>
        </div>
      )}

      {!enHorario && (
        <p className="rounded-xl border border-[#F2C9A0] bg-[#FFF4E8] px-3 py-2 text-sm text-[#8A3F00]">
          Ahora no se pueden mandar avisos. Salen de {HORA_DESDE}:00 a {HORA_HASTA - 1}:59, hora de Córdoba, para no molestar de noche.
        </p>
      )}
      {restantesSemana <= 0 && (
        <p className="rounded-xl border border-[#F2C9A0] bg-[#FFF4E8] px-3 py-2 text-sm text-[#8A3F00]">
          Ya mandaste {MAX_AVISOS_LOCAL_7D} avisos esta semana. Esperá unos días: pocos avisos se abren más.
        </p>
      )}

      {confirmando ? (
        <div className="rounded-2xl border border-[#4F7AA8] bg-[#F4F7FB] p-4">
          <p className="text-sm font-semibold text-slate-900">
            Se lo vas a mandar a {destinatarios} {destinatarios === 1 ? "socio" : "socios"}. No se puede deshacer.
          </p>
          <p className="mt-1 text-xs text-slate-600">Quedan {restantesSemana - 1} avisos para esta semana después de este. Se queda a la vista en el pase {VIGENCIA_AVISO_DIAS} días.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={pendiente} onClick={enviar} className={btnPortal}>
              {pendiente ? "Enviando…" : "Sí, enviar ahora"}
            </button>
            <button type="button" disabled={pendiente} onClick={() => setConfirmando(false)} className={btnPortalSec}>
              Volver
            </button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={!puedeRevisar} onClick={() => setConfirmando(true)} className={`${btnPortal} disabled:cursor-not-allowed disabled:opacity-50`}>
          Revisar y enviar
        </button>
      )}

      <p role="status" aria-live="polite" className={msg ? `text-sm ${msg.ok ? "text-[#0B5E40]" : "text-[#8A3F00]"}` : "sr-only"}>
        {msg?.texto}
      </p>

      <details className="rounded-2xl bg-white/70 p-4 text-sm">
        <summary className="cursor-pointer font-semibold text-slate-900">Reglas de los avisos</summary>
        <div className="mt-2">
          <Reglas />
        </div>
      </details>

      <div>
        <p className="mb-2 text-sm font-semibold text-slate-900">Avisos enviados</p>
        {recientes.length === 0 ? (
          <p className="text-sm text-slate-600">Todavía no mandaste ninguno.</p>
        ) : (
          <ul className="divide-y divide-[#E6E8EC] rounded-2xl bg-white/70">
            {recientes.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-slate-900">{a.texto}</span>
                  <span className="text-xs text-slate-500">
                    {a.fecha}
                    {a.segmento.startsWith("auto-") && " · automático"}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs text-slate-600">
                  <b className="block text-base font-bold tabular-nums text-slate-900">{a.destinatarios}</b>
                  {a.destinatarios === 1 ? "socio" : "socios"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
