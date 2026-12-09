"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  accionAgregarMiembroPortal,
  accionCambiarRolMiembroPortal,
  accionQuitarMiembroPortal,
  type ResultadoPanel,
} from "@/app/portal/actions";
import { btnPortal, btnPortalSec } from "@/components/ui";

// El equipo del portal: la dueña o el dueño carga a su gente con la cuenta de Google de cada una.
// Esta pantalla solo pide los cambios: las reglas (que quede una dueña, que nadie se quite a sí
// mismo, el tope) las aplica el servidor.

export type MiembroVista = { email: string; nombre: string; rol: "dueno" | "empleado" };

const campo =
  "w-full rounded-xl border border-[#D6D9DE] bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]";

const ROTULO = { dueno: "Dueña/o: ve todo", empleado: "Empleado: solo la Caja" } as const;

export default function EquipoPortal({
  codigo,
  comercioId,
  miembros,
  yo,
  linkPortal,
}: {
  codigo: string;
  comercioId: string;
  miembros: MiembroVista[];
  yo: string;
  linkPortal: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [nombre, setNombre] = useState("");
  const [rol, setRol] = useState<"dueno" | "empleado">("empleado");
  const [quitando, setQuitando] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoPanel | null>(null);
  const [ocupado, start] = useTransition();

  function pedir(accion: () => Promise<ResultadoPanel>, alTerminar?: () => void) {
    setResultado(null);
    start(async () => {
      const r = await accion();
      setResultado(r);
      if (r.ok) {
        alTerminar?.();
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      <div aria-live="polite">
        {resultado?.ok && <p className="rounded-xl bg-[#EAF7F0] px-4 py-3 text-sm text-[#0B5E40]">{resultado.mensaje}</p>}
        {resultado && !resultado.ok && <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">{resultado.error}</p>}
      </div>

      <ul className="divide-y divide-[#EEF0F3] rounded-xl border border-[#E4E6EA] bg-white">
        {miembros.map((m) => {
          const soyYo = m.email === yo;
          return (
            <li key={m.email} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-[11rem] flex-1">
                  <p className="break-words text-sm font-semibold text-slate-900">
                    {m.nombre || m.email}
                    {soyYo && <span className="ml-2 rounded-full bg-[#EEF0F3] px-2 py-0.5 text-[11px] font-semibold text-slate-700">Vos</span>}
                  </p>
                  <p className="break-all text-xs text-slate-600">{m.nombre ? `${m.email} · ` : ""}{ROTULO[m.rol]}</p>
                </div>
                {!soyYo && quitando !== m.email && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={ocupado}
                      className={btnPortalSec}
                      onClick={() => pedir(() => accionCambiarRolMiembroPortal(codigo, comercioId, m.email, m.rol === "dueno" ? "empleado" : "dueno"))}
                    >
                      {m.rol === "dueno" ? "Pasar a empleado" : "Pasar a dueña/o"}
                    </button>
                    <button type="button" disabled={ocupado} className={btnPortalSec} onClick={() => setQuitando(m.email)}>
                      Quitar
                    </button>
                  </div>
                )}
              </div>
              {quitando === m.email && (
                <div className="mt-3 rounded-lg bg-[#F4F7FB] p-3">
                  <p className="text-sm text-slate-800">¿Quitar a <b className="font-semibold">{m.nombre || m.email}</b>? Ya no va a poder entrar al portal. Lo que cargó queda en el registro.</p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={ocupado}
                      className={btnPortal}
                      onClick={() => pedir(() => accionQuitarMiembroPortal(codigo, comercioId, m.email), () => setQuitando(null))}
                    >
                      {ocupado ? "Quitando…" : "Sí, quitar"}
                    </button>
                    <button type="button" disabled={ocupado} className={btnPortalSec} onClick={() => setQuitando(null)}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <form
        className="space-y-3 rounded-xl border border-[#E4E6EA] bg-white p-4"
        onSubmit={(e) => {
          e.preventDefault();
          pedir(
            () => accionAgregarMiembroPortal(codigo, comercioId, email, nombre, rol),
            () => {
              setEmail("");
              setNombre("");
              setRol("empleado");
            },
          );
        }}
      >
        <p className="text-sm font-semibold text-slate-900">Sumar a una persona</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={email} onChange={(e) => setEmail(e.target.value.slice(0, 254))} type="email" required placeholder="Su cuenta de Google (nombre@gmail.com)" aria-label="Mail de la persona" autoComplete="off" className={campo} />
          <input value={nombre} onChange={(e) => setNombre(e.target.value.slice(0, 60))} placeholder="Nombre (opcional)" aria-label="Nombre de la persona" autoComplete="off" className={campo} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select value={rol} onChange={(e) => setRol(e.target.value === "dueno" ? "dueno" : "empleado")} aria-label="Rol" className={`${campo} sm:max-w-xs`}>
            <option value="empleado">Empleado: solo la Caja</option>
            <option value="dueno">Dueña/o: ve todo</option>
          </select>
          <button type="submit" disabled={ocupado || email.trim().length < 5} className={btnPortal}>
            {ocupado ? "Sumando…" : "Sumar al equipo"}
          </button>
        </div>
      </form>

      <div className="rounded-xl bg-[#F4F7FB] p-4 text-sm text-slate-700">
        <p className="font-semibold text-slate-900">Cómo entra cada persona</p>
        <p className="mt-1">Pasale este link. Al abrirlo inicia sesión con su cuenta de Google, y ve lo que le corresponde por su rol.</p>
        <p className="mt-2 break-all rounded-lg bg-white px-3 py-2 font-mono text-xs text-slate-800">{linkPortal}</p>
        <p className="mt-2 text-xs text-slate-600">Quien no esté en esta lista no puede entrar, aunque tenga el link. Cada sello y cada canje queda a nombre de quien lo cargó.</p>
      </div>
    </div>
  );
}
