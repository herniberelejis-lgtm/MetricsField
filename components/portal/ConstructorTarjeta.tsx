"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionGuardarTarjetaPortal, accionQuitarLogoPortal, accionSubirLogoPortal, type ResultadoPanel, type ResultadoTarjeta } from "@/app/portal/actions";
import TarjetaSellos from "@/components/loyalty/TarjetaSellos";
import SelloIcono from "@/components/loyalty/SelloIcono";
import { ICONOS_SELLO, colorMarcaValido, type EstadoSellos } from "@/lib/loyalty-sellos";
import { MAX_SELLOS_META, MIN_SELLOS_META } from "@/lib/loyalty-panel";
import { Card, btnPortal, btnPortalSec } from "@/components/ui";
import { PRESETS_COLOR } from "@/lib/loyalty-color";

// El dueño arma su tarjeta: cómo se ve (logo, color, sello) y qué regala (premio,
// meta, sellos de bienvenida). A la derecha, la tarjeta tal como la ve su cliente,
// que cambia mientras escribe. Nada se guarda hasta tocar "Guardar".

const COLORES = PRESETS_COLOR;

const campo =
  "w-full rounded-xl border border-[#D6D9DE] bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]";

function Etiqueta({ children, nota }: { children: React.ReactNode; nota?: string }) {
  return (
    <div className="mb-1.5">
      <p className="text-xs font-medium text-slate-700">{children}</p>
      {nota && <p className="text-xs text-slate-600">{nota}</p>}
    </div>
  );
}

export default function ConstructorTarjeta({
  codigo,
  comercioId,
  nombreLocal,
  inicial,
  tieneLogo,
  logoSrc,
  puntosPorVisitaActual,
}: {
  codigo: string;
  comercioId: string;
  nombreLocal: string;
  inicial: { color: string; icono: string; premio: string; sellosMeta: number; sellosBienvenida: number; intermedio: string; sellosIntermedio: number };
  tieneLogo: boolean;
  /** Ruta del logo ya con versión para saltear la caché; null si no hay. */
  logoSrc: string | null;
  puntosPorVisitaActual: number;
}) {
  const router = useRouter();
  const [color, setColor] = useState(inicial.color);
  const [icono, setIcono] = useState(inicial.icono);
  const [premio, setPremio] = useState(inicial.premio);
  const [meta, setMeta] = useState(String(inicial.sellosMeta));
  const [bienvenida, setBienvenida] = useState(String(inicial.sellosBienvenida));
  const [intermedio, setIntermedio] = useState(inicial.intermedio);
  const [sellosIntermedio, setSellosIntermedio] = useState(inicial.sellosIntermedio > 0 ? String(inicial.sellosIntermedio) : "");
  const [vista, setVista] = useState(Math.min(3, inicial.sellosMeta));
  const [aviso, setAviso] = useState<{ tono: "ok" | "info" | "error"; texto: string } | null>(null);
  const [avisoLogo, setAvisoLogo] = useState<ResultadoPanel | null>(null);
  const [ocupado, start] = useTransition();
  const [subiendo, startLogo] = useTransition();
  const archivo = useRef<HTMLInputElement>(null);

  const metaN = Math.min(MAX_SELLOS_META, Math.max(MIN_SELLOS_META, Number(meta) || MIN_SELLOS_META));
  const vistaN = Math.min(vista, metaN);
  const sellos: EstadoSellos = { modo: "sellos", meta: metaN, conseguidos: vistaN, faltan: metaN - vistaN, completa: vistaN >= metaN };
  const colorOk = colorMarcaValido(color);
  const cambio =
    color !== inicial.color ||
    icono !== inicial.icono ||
    premio.trim() !== inicial.premio ||
    metaN !== inicial.sellosMeta ||
    Number(bienvenida) !== inicial.sellosBienvenida ||
    intermedio.trim() !== inicial.intermedio ||
    (intermedio.trim() !== "" && Number(sellosIntermedio) !== inicial.sellosIntermedio);
  const sellosIntermedioN = Number(sellosIntermedio);
  const hito = intermedio.trim().length >= 2 && Number.isInteger(sellosIntermedioN) && sellosIntermedioN >= 1 && sellosIntermedioN < metaN ? { sellos: sellosIntermedioN, nombre: intermedio.trim() } : null;

  function guardar() {
    setAviso(null);
    start(async () => {
      const r: ResultadoTarjeta = await accionGuardarTarjetaPortal(codigo, comercioId, {
        color,
        icono,
        premio,
        sellosMeta: String(metaN),
        sellosBienvenida: bienvenida || "0",
        intermedio,
        sellosIntermedio,
      });
      if (!r.ok) return setAviso({ tono: "error", texto: r.error });
      setAviso(
        r.google === "error"
          ? { tono: "info", texto: "Tarjeta guardada. Google Wallet no respondió y todavía muestra la versión anterior: probá guardar de nuevo en unos minutos." }
          : { tono: "ok", texto: r.google === "ok" ? "Tarjeta guardada y actualizada en Google Wallet." : "Tarjeta guardada." },
      );
      router.refresh();
    });
  }

  function subirLogo(f: File | undefined) {
    if (!f) return;
    setAvisoLogo(null);
    const fd = new FormData();
    fd.set("codigo", codigo);
    fd.set("comercioId", comercioId);
    fd.set("logo", f);
    startLogo(async () => {
      const r = await accionSubirLogoPortal(fd);
      setAvisoLogo(r);
      if (r.ok) router.refresh();
      if (archivo.current) archivo.current.value = "";
    });
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      <div className="min-w-0 space-y-5">
        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Imagen de tu tarjeta</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">Logo, color y sello: lo que tu cliente reconoce de un vistazo.</p>

          <Etiqueta nota="PNG, JPG o WEBP de hasta 2 MB. Mejor si es cuadrado y con fondo claro.">Logo</Etiqueta>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <input ref={archivo} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="logo-tarjeta" onChange={(e) => subirLogo(e.target.files?.[0])} />
            <label htmlFor="logo-tarjeta" className={`${btnPortalSec} cursor-pointer`}>
              {subiendo ? "Subiendo…" : tieneLogo ? "Cambiar logo" : "Subir logo"}
            </label>
            {tieneLogo && (
              <button
                type="button"
                disabled={subiendo}
                onClick={() =>
                  startLogo(async () => {
                    const r = await accionQuitarLogoPortal(codigo, comercioId);
                    setAvisoLogo(r);
                    if (r.ok) router.refresh();
                  })
                }
                className="text-sm font-medium text-slate-700 underline underline-offset-2 disabled:opacity-50"
              >
                Quitar
              </button>
            )}
            {avisoLogo && <span className={`text-xs ${avisoLogo.ok ? "text-[#0B5E40]" : "text-[#8A3F00]"}`}>{avisoLogo.ok ? avisoLogo.mensaje : avisoLogo.error}</span>}
          </div>

          <Etiqueta>Color de la tarjeta</Etiqueta>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            {COLORES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setColor(c.hex)}
                aria-label={`Color ${c.nombre}`}
                title={c.nombre}
                aria-pressed={c.hex.toLowerCase() === (color ?? "").toLowerCase()}
                className="h-9 w-9 rounded-full border border-white"
                style={{ background: c.hex, boxShadow: c.hex.toLowerCase() === (color ?? "").toLowerCase() ? "0 0 0 2px #1F4E80" : "0 0 0 1px #D6D9DE" }}
              />
            ))}
            <label className="ml-1 flex items-center gap-2 text-xs text-slate-700">
              Otro
              <input type="color" value={colorOk ?? "#1F4E80"} onChange={(e) => setColor(e.target.value)} className="h-9 w-11 cursor-pointer rounded-lg border border-[#D6D9DE] bg-white p-0.5" aria-label="Elegir otro color" />
            </label>
          </div>

          <Etiqueta>Sello</Etiqueta>
          <div className="flex flex-wrap gap-2">
            {ICONOS_SELLO.map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => setIcono(i.id)}
                aria-label={i.nombre}
                aria-pressed={i.id === icono}
                title={i.nombre}
                className={`flex h-11 w-11 items-center justify-center rounded-xl border text-xl text-slate-900 ${i.id === icono ? "border-[#1F4E80] bg-[#EEF4FB]" : "border-[#D6D9DE] bg-white hover:bg-[#F7F9FC]"}`}
              >
                <SelloIcono id={i.id} />
              </button>
            ))}
          </div>
        </Card>

        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Premio y meta</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">Cada visita suma un sello. Al completar la tarjeta, el cliente canjea el premio en tu caja.</p>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_150px]">
            <div>
              <Etiqueta>Premio</Etiqueta>
              <input value={premio} onChange={(e) => setPremio(e.target.value)} maxLength={80} placeholder="Ej: Café gratis" className={campo} />
            </div>
            <div>
              <Etiqueta>Sellos para ganarlo</Etiqueta>
              <input
                value={meta}
                onChange={(e) => setMeta(e.target.value.replace(/\D/g, "").slice(0, 2))}
                inputMode="numeric"
                className={campo}
                aria-describedby="ayuda-meta"
              />
            </div>
          </div>
          <p id="ayuda-meta" className="mt-1.5 text-xs text-slate-600">
            Entre {MIN_SELLOS_META} y {MAX_SELLOS_META}. Más sellos entran mal en el celular.
          </p>
          <div className="mt-4 max-w-[260px]">
            <Etiqueta nota="Un regalo al registrarse. 0 para no regalar.">Sellos de bienvenida</Etiqueta>
            <input value={bienvenida} onChange={(e) => setBienvenida(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" className={campo} />
          </div>
          <div className="mt-5 border-t border-[#EEF0F3] pt-4">
            <Etiqueta nota="Opcional. Ej: a los 5 sellos, 20 % off.">Premio intermedio</Etiqueta>
            <p className="mb-2 text-xs text-slate-600">
              Una parada en el camino: al llegar, el cliente lo cobra en la caja <b className="font-semibold">sin perder sus sellos</b> y sigue juntando hacia el
              premio final. Se entrega una vez por tarjeta. Dejalo vacío si no querés.
            </p>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_150px]">
              <input value={intermedio} onChange={(e) => setIntermedio(e.target.value)} maxLength={80} placeholder="Ej: 20 % off en tu compra" className={campo} aria-label="Premio intermedio" />
              <input
                value={sellosIntermedio}
                onChange={(e) => setSellosIntermedio(e.target.value.replace(/\D/g, "").slice(0, 2))}
                inputMode="numeric"
                placeholder={`1 a ${Math.max(1, metaN - 1)}`}
                className={campo}
                aria-label="Sellos para el premio intermedio"
              />
            </div>
          </div>
          {puntosPorVisitaActual !== 1 && (
            <p className="mt-4 rounded-xl bg-[#FFF4E8] px-3 py-2 text-xs text-[#8A3F00]">
              Tu club hoy suma {puntosPorVisitaActual} puntos por visita. Al guardar pasa a 1 sello por visita.
            </p>
          )}
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={guardar} disabled={ocupado || !cambio || !colorOk || premio.trim().length < 2} className={btnPortal}>
            {ocupado ? "Guardando…" : "Guardar tarjeta"}
          </button>
          {!cambio && !aviso && <span className="text-xs text-slate-600">Sin cambios por guardar.</span>}
          <div aria-live="polite" className="min-w-0 flex-1">
            {aviso && (
              <p className={`rounded-xl px-3 py-2 text-sm ${aviso.tono === "ok" ? "bg-[#EAF7F0] text-[#0B5E40]" : aviso.tono === "info" ? "bg-[#F4F7FB] text-slate-700" : "bg-[#FFF4E8] text-[#8A3F00]"}`}>{aviso.texto}</p>
            )}
          </div>
        </div>
      </div>

      <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
        <p className="mb-2 text-sm font-semibold text-slate-900">Así la ve tu cliente</p>
        <TarjetaSellos
          nombreComercio={nombreLocal}
          nombreCliente="Tu cliente"
          color={colorOk ?? inicial.color}
          icono={icono}
          logoSrc={logoSrc}
          sellos={sellos}
          saldo={vistaN}
          nombreBeneficio={premio.trim() || null}
          hito={hito}
        />
        <div className="mt-4">
          <label htmlFor="vista-sellos" className="mb-1 flex justify-between text-xs text-slate-700">
            <span>Probar con</span>
            <span className="tabular-nums font-medium">
              {vistaN} de {metaN} sellos
            </span>
          </label>
          <input id="vista-sellos" type="range" min={0} max={metaN} value={vistaN} onChange={(e) => setVista(Number(e.target.value))} className="w-full accent-[#1F4E80]" />
        </div>
        <p className="mt-3 text-xs text-slate-600">La vista previa es la tarjeta web. Cuando el cliente completa la tarjeta se pone verde sola, sea cual sea tu color: probalo llevando el control hasta el final. En Wallet se parece, pero cada sistema la dibuja a su manera.</p>
      </aside>
    </div>
  );
}
