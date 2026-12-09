"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionConsultarCanjePortal, accionValidarCanjePortal, type ConsultaCanjeVista, type ResultadoCanjePortal } from "@/app/portal/actions";
import { btnPortal, btnPortalSec } from "@/components/ui";

// Entregar un premio en dos pasos. 1) Se CONSULTA el código: se ve de quién es y
// qué premio es, sin consumirlo. 2) Se confirma la entrega. Una captura de pantalla
// de la tarjeta del cliente no vale nada: solo vale lo que dice el sistema acá.

export default function CajaCanje({ codigo, comercioId }: { codigo: string; comercioId: string }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [consulta, setConsulta] = useState<ConsultaCanjeVista | null>(null);
  const [resultado, setResultado] = useState<ResultadoCanjePortal | null>(null);
  const [ocupado, start] = useTransition();

  function reiniciar() {
    setTexto("");
    setConsulta(null);
  }

  return (
    <div>
      {!consulta?.ok && !resultado?.ok && (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            setResultado(null);
            start(async () => setConsulta(await accionConsultarCanjePortal(codigo, comercioId, texto)));
          }}
        >
          <input
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
              setConsulta(null);
            }}
            placeholder="Código del cliente"
            aria-label="Código de canje del cliente"
            autoCapitalize="characters"
            autoComplete="off"
            className="w-full rounded-xl border border-[#D6D9DE] bg-white px-4 py-3 font-mono text-lg tracking-[0.3em] text-slate-900 outline-none placeholder:font-sans placeholder:text-sm placeholder:tracking-normal focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6] sm:max-w-xs"
          />
          <button type="submit" disabled={texto.length !== 6 || ocupado} className={btnPortal}>
            {ocupado ? "Consultando…" : "Consultar código"}
          </button>
        </form>
      )}

      <div aria-live="polite" className="mt-3">
        {consulta && !consulta.ok && <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">{consulta.error}</p>}

        {consulta?.ok && !resultado?.ok && (
          <div className="rounded-xl border border-[#D6D9DE] bg-white p-4">
            <p className="text-xs font-medium text-slate-600">Código {consulta.codigo} · vence en {Math.max(1, Math.ceil(consulta.segundosRestantes / 60))} min</p>
            <p className="mt-2 text-xl font-semibold text-slate-900">{consulta.beneficio}</p>
            <p className="text-sm text-slate-700">
              Para <b className="font-semibold">{consulta.cliente}</b> · cuesta {consulta.costoPuntos} {consulta.costoPuntos === 1 ? "sello" : "sellos"} · le quedan {consulta.saldo - consulta.costoPuntos} después
            </p>
            <p className="mt-3 rounded-lg bg-[#F4F7FB] px-3 py-2 text-xs text-slate-700">
              Preguntale el nombre a quien lo pide y fijate que coincida. No entregues nada por una captura de la tarjeta: solo vale lo que dice esta pantalla.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={ocupado}
                className={btnPortal}
                onClick={() =>
                  start(async () => {
                    const r = await accionValidarCanjePortal(codigo, comercioId, consulta.codigo);
                    setResultado(r);
                    if (r.ok) router.refresh();
                    else setConsulta(null);
                  })
                }
              >
                {ocupado ? "Confirmando…" : "Confirmar y entregar"}
              </button>
              <button type="button" disabled={ocupado} className={btnPortalSec} onClick={reiniciar}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {resultado?.ok && (
          <div className="rounded-xl bg-[#EAF7F0] px-4 py-3 text-sm text-[#0B5E40]">
            <p>
              Entregá <b className="font-semibold">{resultado.beneficio}</b> a {resultado.cliente}. Se descontaron {resultado.costoPuntos} {resultado.costoPuntos === 1 ? "sello" : "sellos"}.
            </p>
            <button
              type="button"
              className="mt-2 text-sm font-medium underline underline-offset-2"
              onClick={() => {
                setResultado(null);
                reiniciar();
              }}
            >
              Validar otro código
            </button>
          </div>
        )}
        {resultado && !resultado.ok && <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">{resultado.error}</p>}
      </div>
    </div>
  );
}
