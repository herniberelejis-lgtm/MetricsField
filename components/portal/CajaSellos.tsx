"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  accionBuscarSociosPortal,
  accionConfirmarMisionPortal,
  accionEntregarPremioPortal,
  accionEscanearSocioPortal,
  accionSumarSellosPortal,
  type PremioCajaVista,
  type ResultadoSumaCajaVista,
  type SocioCajaVista,
} from "@/app/portal/actions";
import { MAX_SELLOS_POR_OPERACION } from "@/lib/loyalty-caja";
import { btnPortal, btnPortalSec } from "@/components/ui";
import CajaEscaner from "./CajaEscaner";
import type { ModoEscaneo } from "./escanear";
import HistorialSocio from "./HistorialSocio";

// Sumar sellos por una compra. Se busca al socio, se elige cuántos sellos (1 o 2)
// y se CONFIRMA. Cada operación lleva un identificador propio: un doble toque o un
// reintento de red no suma dos veces. Los topes los pone el servidor, no esta pantalla.

const campo =
  "w-full rounded-xl border border-[#D6D9DE] bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]";

export default function CajaSellos({ codigo, comercioId, modo = "sellar" }: { codigo: string; comercioId: string; modo?: ModoEscaneo }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [socios, setSocios] = useState<SocioCajaVista[] | null>(null);
  const [meta, setMeta] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<{ socio: SocioCajaVista; sellos: number; operacion: string } | null>(null);
  const [resultado, setResultado] = useState<ResultadoSumaCajaVista | null>(null);
  const [avisoMision, setAvisoMision] = useState<{ ok: boolean; texto: string } | null>(null);
  // Entregar un premio con el QR: se elige, se ve el resumen de canjes del socio y se confirma.
  const [entregando, setEntregando] = useState<{ socio: SocioCajaVista; premio: PremioCajaVista; operacion: string } | null>(null);
  const [entiendo, setEntiendo] = useState(false);
  const [avisoPremio, setAvisoPremio] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, start] = useTransition();

  function buscar() {
    setError(null);
    setResultado(null);
    setAvisoMision(null);
    setAvisoPremio(null);
    setEntregando(null);
    setConfirmando(null);
    start(async () => {
      const r = await accionBuscarSociosPortal(codigo, comercioId, texto);
      if (!r.ok) {
        setSocios(null);
        return setError(r.error);
      }
      setSocios(r.socios);
      setMeta(r.meta);
    });
  }

  // El local escaneó el QR de la tarjeta: el servidor comprueba el código y devuelve al socio
  // para que el empleado confirme quién es antes de sumar.
  function escanear(leido: string) {
    setError(null);
    setResultado(null);
    setAvisoMision(null);
    setAvisoPremio(null);
    setEntregando(null);
    setConfirmando(null);
    setTexto("");
    start(async () => {
      const r = await accionEscanearSocioPortal(codigo, comercioId, leido);
      if (!r.ok) {
        setSocios(null);
        return setError(r.error);
      }
      setSocios(r.socios);
      setMeta(r.meta);
    });
  }

  return (
    <div>
      <div className="mb-4">
        <CajaEscaner onLeido={escanear} modo={modo} deshabilitado={ocupado} />
        <p className="mt-4 text-xs font-medium uppercase tracking-wide text-slate-500">o buscá al socio</p>
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          buscar();
        }}
      >
        <input value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 40))} placeholder="Nombre o últimos números del celular" aria-label="Buscar socio" autoComplete="off" className={`${campo} sm:max-w-sm`} />
        <button type="submit" disabled={texto.trim().length < 3 || ocupado} className={btnPortalSec}>
          {ocupado && !confirmando ? "Buscando…" : "Buscar"}
        </button>
      </form>

      <div aria-live="polite" className="mt-3 space-y-3">
        {error && <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">{error}</p>}

        {resultado?.ok && (
          <p className="rounded-xl bg-[#EAF7F0] px-4 py-3 text-sm text-[#0B5E40]">
            {resultado.repetido ? "Esa operación ya estaba registrada. " : ""}
            {resultado.nombre} tiene {resultado.sellosTotales}{meta > 0 ? ` de ${meta}` : ""} sellos.
          </p>
        )}
        {resultado && !resultado.ok && <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">{resultado.error}</p>}

        {avisoPremio && (
          <p className={`rounded-xl px-4 py-3 text-sm ${avisoPremio.ok ? "bg-[#EAF7F0] text-[#0B5E40]" : "bg-[#FFF4E8] text-[#8A3F00]"}`}>{avisoPremio.texto}</p>
        )}

        {avisoMision && (
          <p className={`rounded-xl px-4 py-3 text-sm ${avisoMision.ok ? "bg-[#EAF7F0] text-[#0B5E40]" : "bg-[#FFF4E8] text-[#8A3F00]"}`}>{avisoMision.texto}</p>
        )}

        {socios && socios.length === 0 && <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">No encontramos a nadie con eso en tu club.</p>}

        {socios && socios.length > 0 && (
          <ul className="divide-y divide-[#EEF0F3] rounded-xl border border-[#E4E6EA] bg-white">
            {socios.map((s) => {
              const abierto = confirmando?.socio.membresiaId === s.membresiaId;
              return (
                <li key={s.membresiaId} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{s.nombre}</p>
                      <p className="text-xs text-slate-600 tabular-nums">
                        Celular {s.telefono}
                        {meta > 0 ? ` · ${s.sellos} de ${meta} sellos` : ""}
                      </p>
                    </div>
                    {modo === "sellar" && !abierto && (
                      <div className="flex gap-2">
                        {Array.from({ length: MAX_SELLOS_POR_OPERACION }, (_, i) => i + 1).map((n) => (
                          <button
                            key={n}
                            type="button"
                            className={btnPortalSec}
                            aria-label={`Sumar ${n} ${n === 1 ? "sello" : "sellos"} a ${s.nombre}`}
                            onClick={() => {
                              setResultado(null);
                              setConfirmando({ socio: s, sellos: n, operacion: crypto.randomUUID() });
                            }}
                          >
                            +{n}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {modo === "sellar" && s.premios.length > 0 && (
                    <p className="mt-3 rounded-lg bg-[#EAF7F0] px-3 py-2 text-xs text-[#0B5E40]">
                      Ya le alcanza para un premio. Para entregárselo usá <b className="font-semibold">Canjear un premio</b>: es otra pantalla, para no confundirlas.
                    </p>
                  )}
                  {modo === "canjear" && s.premios.length === 0 && (
                    <p className="mt-3 rounded-lg bg-[#F4F7FB] px-3 py-2 text-sm text-slate-700">
                      {meta > 0
                        ? `Todavía no le alcanza para un premio: tiene ${s.sellos} de ${meta} ${meta === 1 ? "sello" : "sellos"}.`
                        : "Este local todavía no cargó ningún premio."}
                    </p>
                  )}
                  {modo === "canjear" && s.premios.length > 0 && !abierto && (
                    <div className="mt-3 rounded-lg border border-[#A9C5E6] bg-[#F4F7FB] p-3">
                      <p className="text-xs font-semibold text-slate-800">Tiene un premio para entregar</p>
                      <ul className="mt-2 space-y-1">
                        {s.canjes.avisos.map((a) => (
                          <li key={a.texto} className={`rounded-md px-2.5 py-1.5 text-xs ${a.nivel === "atencion" ? "bg-[#FFF4E8] text-[#8A3F00]" : "text-slate-600"}`}>
                            {a.nivel === "atencion" ? "Mirá bien: " : ""}
                            {a.texto}
                          </li>
                        ))}
                      </ul>
                      {entregando?.socio.membresiaId === s.membresiaId ? (
                        <div className="mt-3 rounded-lg bg-white p-3">
                          <p className="text-sm text-slate-800">
                            ¿Entregar <b className="font-semibold">{entregando.premio.nombre}</b> a {s.nombre}?{" "}
                            {entregando.premio.intermedio
                              ? "Es un premio intermedio: NO descuenta sellos, la tarjeta sigue sumando hacia el premio final. Se entrega una sola vez por vuelta de tarjeta"
                              : `Se descuentan ${entregando.premio.sellos} ${entregando.premio.sellos === 1 ? "sello" : "sellos"} de su tarjeta`}{" "}
                            y queda registrado con tu nombre. No se puede repetir.
                          </p>
                          {s.canjes.pideConfirmacionExtra && (
                            <label className="mt-3 flex items-start gap-2 text-xs text-[#8A3F00]">
                              <input type="checkbox" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} className="mt-0.5" />
                              Verifiqué que es la persona de la tarjeta y que le corresponde este premio.
                            </label>
                          )}
                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              disabled={ocupado || (s.canjes.pideConfirmacionExtra && !entiendo)}
                              className={btnPortal}
                              onClick={() =>
                                start(async () => {
                                  const r = await accionEntregarPremioPortal(codigo, comercioId, s.membresiaId, entregando.premio.id, entregando.operacion);
                                  setEntregando(null);
                                  setEntiendo(false);
                                  if (!r.ok) return setAvisoPremio({ ok: false, texto: r.error });
                                  setAvisoPremio({
                                    ok: true,
                                    texto: `${r.repetido ? "Ese premio ya estaba entregado. " : ""}Premio entregado: ${r.beneficio} a ${r.cliente}. Su tarjeta quedó en ${r.socio.sellos}${meta > 0 ? ` de ${meta}` : ""} sellos.`,
                                  });
                                  setSocios((prev) => prev?.map((x) => (x.membresiaId === s.membresiaId ? r.socio : x)) ?? prev);
                                  router.refresh();
                                })
                              }
                            >
                              {ocupado ? "Entregando…" : "Entregar premio"}
                            </button>
                            <button type="button" disabled={ocupado} className={btnPortalSec} onClick={() => { setEntregando(null); setEntiendo(false); }}>
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <ul className="mt-3 space-y-2">
                          {s.premios.map((pr) => (
                            <li key={pr.id} className="flex items-center justify-between gap-3">
                              <span className="text-sm text-slate-800">
                                {pr.nombre}{" "}
                                <span className="text-slate-500">
                                  · {pr.intermedio ? `intermedio, a los ${pr.sellos} (no descuenta)` : `${pr.sellos} ${pr.sellos === 1 ? "sello" : "sellos"}`}
                                </span>
                              </span>
                              <button
                                type="button"
                                disabled={ocupado}
                                className={btnPortal}
                                aria-label={`Entregar ${pr.nombre} a ${s.nombre}`}
                                onClick={() => {
                                  setAvisoPremio(null);
                                  setEntiendo(false);
                                  setEntregando({ socio: s, premio: pr, operacion: crypto.randomUUID() });
                                }}
                              >
                                Entregar
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {abierto && confirmando && (
                    <div className="mt-3 rounded-lg bg-[#F4F7FB] p-3">
                      <p className="text-sm text-slate-800">
                        ¿Sumar <b className="font-semibold">{confirmando.sellos} {confirmando.sellos === 1 ? "sello" : "sellos"}</b> a {s.nombre} por una compra? Queda registrado con tu nombre.
                      </p>
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          disabled={ocupado}
                          className={btnPortal}
                          onClick={() =>
                            start(async () => {
                              const r = await accionSumarSellosPortal(codigo, comercioId, confirmando.socio.membresiaId, String(confirmando.sellos), confirmando.operacion);
                              setResultado(r);
                              setConfirmando(null);
                              if (r.ok) {
                                setSocios((prev) => prev?.map((x) => (x.membresiaId === s.membresiaId ? { ...x, sellos: r.sellosTotales } : x)) ?? prev);
                                router.refresh();
                              }
                            })
                          }
                        >
                          {ocupado ? "Sumando…" : "Confirmar"}
                        </button>
                        <button type="button" disabled={ocupado} className={btnPortalSec} onClick={() => setConfirmando(null)}>
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                  {modo === "sellar" && s.misiones.length > 0 && !abierto && (
                    <div className="mt-3 rounded-lg border border-[#D6D9DE] p-3">
                      <p className="text-xs font-semibold text-slate-700">Misiones pendientes</p>
                      <p className="text-xs text-slate-500">Confirmá solo si te muestra en su celular que ya lo hizo. Queda registrado con tu nombre.</p>
                      <ul className="mt-2 space-y-2">
                        {s.misiones.map((m) => (
                          <li key={m.id} className="flex items-center justify-between gap-3">
                            <span className="min-w-0 text-sm text-slate-800">
                              {m.etiqueta} <span className="text-slate-500">· +{m.valor}</span>
                              {m.pedido && <span className="mt-0.5 block text-xs text-slate-500">{m.pedido}</span>}
                            </span>
                            <button
                              type="button"
                              disabled={ocupado}
                              className={btnPortalSec}
                              aria-label={`Confirmar misión ${m.etiqueta} de ${s.nombre}`}
                              onClick={() =>
                                start(async () => {
                                  const r = await accionConfirmarMisionPortal(codigo, comercioId, s.membresiaId, m.id);
                                  setAvisoMision(r.ok ? { ok: true, texto: r.mensaje } : { ok: false, texto: r.error });
                                  if (r.ok) {
                                    setSocios((prev) =>
                                      prev?.map((x) => (x.membresiaId === s.membresiaId ? { ...x, saldo: r.saldo, misiones: x.misiones.filter((y) => y.id !== m.id) } : x)) ?? prev,
                                    );
                                    router.refresh();
                                  }
                                })
                              }
                            >
                              Confirmar
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <HistorialSocio codigo={codigo} comercioId={comercioId} membresiaId={s.membresiaId} nombre={s.nombre} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
