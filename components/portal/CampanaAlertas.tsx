"use client";

import { useEffect, useId, useRef, useState } from "react";

// Campana de avisos de la barra de arriba: todo lo que pide una acción del dueño, en un desplegable
// y no en medio de la pantalla. El número es la cantidad de avisos; sin avisos, un tilde discreto.

export type Prioridad = { texto: string; href: string; tono: "urgente" | "atencion" | "info" };

const PUNTO: Record<Prioridad["tono"], string> = {
  urgente: "bg-[#F4B886]",
  atencion: "bg-[#7FA7D3]",
  info: "bg-[#C9D0DA]",
};

export default function CampanaAlertas({ alertas, onIr }: { alertas: Prioridad[]; onIr: (panelId: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  // En pantallas angostas el desplegable ocupa el ancho de la pantalla, justo debajo del botón.
  const [arriba, setArriba] = useState(64);
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!abierto) return;
    function fuera(e: PointerEvent) {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setAbierto(false);
        boton.current?.focus();
      }
    }
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  const hay = alertas.length > 0;
  const urgente = alertas.some((a) => a.tono === "urgente");

  return (
    <div ref={raiz} className="relative">
      <button
        ref={boton}
        type="button"
        onClick={() => {
          setArriba(Math.round((boton.current?.getBoundingClientRect().bottom ?? 54) + 10));
          setAbierto((v) => !v);
        }}
        aria-expanded={abierto}
        aria-controls={id}
        aria-label={hay ? `Avisos: ${alertas.length} pendiente${alertas.length === 1 ? "" : "s"}` : "Avisos: todo al día"}
        className={`relative grid h-10 w-10 place-items-center rounded-full border text-slate-700 transition hover:bg-[#F7F9FC] ${abierto ? "border-[#9DB9D8] bg-[#F1F4F8]" : "border-[#E4E6EA] bg-white"}`}
      >
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" />
          <path d="M10 20a2.2 2.2 0 0 0 4 0" />
        </svg>
        {hay && (
          <span
            className={`absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10.5px] font-bold tabular-nums ring-2 ring-white ${urgente ? "bg-[#E8741F] text-white" : "bg-[#1F4E80] text-white"}`}
            aria-hidden
          >
            {alertas.length}
          </span>
        )}
      </button>

      {abierto && (
        <div id={id} role="region" aria-label="Avisos" style={{ ["--arriba" as string]: `${arriba}px` }}
          className="fixed inset-x-4 top-[var(--arriba)] z-40 overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+10px)] sm:w-[380px] rounded-2xl border border-[#E4E6EA] bg-white shadow-[0_18px_48px_-12px_rgba(20,30,50,0.28)]">
          <div className="flex items-center justify-between border-b border-[#EEF0F3] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-slate-900">Avisos</h2>
            <span className="text-xs text-slate-500">{hay ? `${alertas.length} pendiente${alertas.length === 1 ? "" : "s"}` : "Todo al día"}</span>
          </div>
          {hay ? (
            <ul className="max-h-[60vh] divide-y divide-[#F0F2F5] overflow-y-auto">
              {alertas.map((a) => (
                <li key={a.texto}>
                  <a
                    href={a.href}
                    onClick={(e) => {
                      e.preventDefault();
                      onIr(a.href.replace(/^#/, ""));
                      setAbierto(false);
                    }}
                    className="flex min-h-[52px] items-center gap-3 px-4 py-3 text-[13px] leading-snug text-slate-800 transition hover:bg-[#F7F9FC]"
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${PUNTO[a.tono]}`} aria-hidden />
                    <span className="flex-1">{a.texto}</span>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-slate-400" aria-hidden>
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 px-4 py-5 text-[13px] text-[#0B5E40]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
              No hay nada urgente. Todo al día.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
