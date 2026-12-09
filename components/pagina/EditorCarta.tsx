"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionGuardarCartaPortal, accionQuitarFotoPlatoPortal, accionSubirFotoPlatoPortal } from "@/app/portal/actions";
import { achicarFoto } from "./achicarFoto";
import { btnPortal, btnPortalSec } from "@/components/ui";
import { MAX_ITEMS_POR_SECCION, MAX_ITEMS_TOTAL, MAX_SECCIONES } from "@/lib/pagina";

// Editor de la carta: secciones y platos. El dueño cambia un precio o marca un plato como agotado
// sin reimprimir nada: la página y el QR siguen siendo los mismos.

type Item = { key: string; id: string; nombre: string; descripcion: string; precio: string; disponible: boolean; fotoVersion: number | null };
type Seccion = { key: string; id: string; nombre: string; activa: boolean; items: Item[] };

const campo =
  "w-full rounded-xl border border-[#D6D9DE] bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]";

function desdeServidor(inicial: Parameters<typeof EditorCarta>[0]["inicial"]): Seccion[] {
  return inicial.map((s) => ({
    key: s.id,
    id: s.id,
    nombre: s.nombre,
    activa: s.activa,
    items: s.items.map((i) => ({ key: i.id, id: i.id, nombre: i.nombre, descripcion: i.descripcion, precio: i.precio === null ? "" : String(i.precio), disponible: i.disponible, fotoVersion: i.fotoVersion })),
  }));
}

// Foto del plato: se achica en el navegador, se sube, y el servidor la vuelve a procesar. Un plato
// nuevo necesita estar guardado antes (la foto se asocia a su id).
function FotoPlato({
  codigo,
  comercioId,
  item,
  onFoto,
  onAviso,
}: {
  codigo: string;
  comercioId: string;
  item: Item;
  onFoto: (version: number | null) => void;
  onAviso: (ok: boolean, texto: string) => void;
}) {
  const router = useRouter();
  const [subiendo, setSubiendo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  async function subir(archivo: File | undefined) {
    if (!archivo) return;
    setSubiendo(true);
    try {
      const blob = await achicarFoto(archivo);
      const fd = new FormData();
      fd.set("codigo", codigo);
      fd.set("comercioId", comercioId);
      fd.set("itemId", item.id);
      fd.set("foto", blob, "plato.jpg");
      const r = await accionSubirFotoPlatoPortal(fd);
      onAviso(r.ok, r.ok ? r.mensaje : r.error);
      if (r.ok) {
        onFoto(Date.now());
        router.refresh();
      }
    } catch (e) {
      onAviso(false, e instanceof Error ? e.message : "No pudimos subir la foto. Probá de nuevo.");
    } finally {
      setSubiendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function quitar() {
    setSubiendo(true);
    const r = await accionQuitarFotoPlatoPortal(codigo, comercioId, item.id);
    setSubiendo(false);
    onAviso(r.ok, r.ok ? r.mensaje : r.error);
    if (r.ok) {
      onFoto(null);
      router.refresh();
    }
  }

  if (!item.id) {
    return <p className="mt-2 text-xs text-slate-600">Guardá la carta para poder sumarle una foto a este plato.</p>;
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      {item.fotoVersion ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/portal/${encodeURIComponent(codigo)}/foto/${encodeURIComponent(comercioId)}/${item.id}?v=${item.fotoVersion}`} alt={`Foto de ${item.nombre || "el plato"}`} width={80} height={60} className="h-[60px] w-[80px] rounded-lg border border-[#E4E6EA] object-cover" />
      ) : (
        <span className="grid h-[60px] w-[80px] place-items-center rounded-lg border border-dashed border-[#C9CDD3] text-[11px] text-slate-500">Sin foto</span>
      )}
      <input ref={entrada} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`Elegir foto de ${item.nombre || "el plato"}`} onChange={(e) => subir(e.target.files?.[0])} />
      <button type="button" className={btnPortalSec} disabled={subiendo} onClick={() => entrada.current?.click()}>
        {subiendo ? "Subiendo…" : item.fotoVersion ? "Cambiar foto" : "Subir foto"}
      </button>
      {item.fotoVersion && !subiendo && (
        <button type="button" className={btnPortalSec} onClick={quitar}>
          Quitar foto
        </button>
      )}
    </div>
  );
}

export default function EditorCarta({
  codigo,
  comercioId,
  inicial,
}: {
  codigo: string;
  comercioId: string;
  inicial: { id: string; nombre: string; activa: boolean; items: { id: string; nombre: string; descripcion: string; precio: number | null; disponible: boolean; fotoVersion: number | null }[] }[];
}) {
  const router = useRouter();
  const [ocupado, start] = useTransition();
  const [secciones, setSecciones] = useState<Seccion[]>(() => desdeServidor(inicial));
  const [sucio, setSucio] = useState(false);
  // Cuando el servidor manda la carta de nuevo (después de guardar o de subir una foto), se toma esa
  // versión, que trae los ids de los platos recién creados. Si hay cambios sin guardar, no se pisan.
  const sucioRef = useRef(false);
  useEffect(() => {
    sucioRef.current = sucio;
  }, [sucio]);
  useEffect(() => {
    if (!sucioRef.current) setSecciones(desdeServidor(inicial));
  }, [inicial]);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const total = secciones.reduce((n, s) => n + s.items.length, 0);

  function cambiarSeccion(i: number, parche: Partial<Seccion>) {
    setSecciones((ss) => ss.map((s, j) => (j === i ? { ...s, ...parche } : s)));
    setSucio(true);
  }
  function cambiarItem(i: number, k: number, parche: Partial<Item>) {
    setSecciones((ss) => ss.map((s, j) => (j === i ? { ...s, items: s.items.map((it, m) => (m === k ? { ...it, ...parche } : it)) } : s)));
    setSucio(true);
  }
  function moverItem(i: number, k: number, d: number) {
    setSecciones((ss) =>
      ss.map((s, j) => {
        if (j !== i) return s;
        const sig = [...s.items];
        const [x] = sig.splice(k, 1);
        sig.splice(k + d, 0, x);
        return { ...s, items: sig };
      }),
    );
    setSucio(true);
  }
  function moverSeccion(i: number, d: number) {
    setSecciones((ss) => {
      const sig = [...ss];
      const [x] = sig.splice(i, 1);
      sig.splice(i + d, 0, x);
      return sig;
    });
    setSucio(true);
  }

  function guardar() {
    setAviso(null);
    start(async () => {
      const r = await accionGuardarCartaPortal(
        codigo,
        comercioId,
        secciones.map((s) => ({ id: s.id, nombre: s.nombre, activa: s.activa, items: s.items.map((i) => ({ id: i.id, nombre: i.nombre, descripcion: i.descripcion, precio: i.precio, disponible: i.disponible })) })),
      );
      setAviso({ ok: r.ok, texto: r.ok ? r.mensaje : r.error });
      if (r.ok) {
        setSucio(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Carta</h2>
        <p className="mt-1 text-sm text-slate-600">
          Armala una vez y cambiala cuando quieras: un plato nuevo, un precio que subió, algo que se agotó. Se actualiza en tu página sin reimprimir nada.
        </p>
      </div>

      {aviso && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm ${aviso.ok ? "bg-[#EAF7F0] text-[#0B5E40]" : "bg-[#FFF4E8] text-[#8A3F00]"}`}>
          {aviso.texto}
        </p>
      )}

      {secciones.length === 0 && <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía no hay secciones. Empezá por una, por ejemplo &ldquo;Cafés&rdquo; o &ldquo;Minutas&rdquo;.</p>}

      {secciones.map((s, i) => (
        <section key={s.key} className="rounded-2xl border border-[#E4E6EA] bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Nombre de la sección" className={`${campo} min-w-[10rem] flex-1 font-semibold`} value={s.nombre} maxLength={45} onChange={(e) => cambiarSeccion(i, { nombre: e.target.value })} />
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={s.activa} onChange={(e) => cambiarSeccion(i, { activa: e.target.checked })} />
              Visible
            </label>
            <button type="button" className={btnPortalSec} disabled={i === 0} aria-label={`Subir la sección ${s.nombre}`} onClick={() => moverSeccion(i, -1)}>
              ↑
            </button>
            <button type="button" className={btnPortalSec} disabled={i === secciones.length - 1} aria-label={`Bajar la sección ${s.nombre}`} onClick={() => moverSeccion(i, 1)}>
              ↓
            </button>
            <button
              type="button"
              className={btnPortalSec}
              onClick={() => {
                if (confirm(`¿Quitar la sección «${s.nombre}» con sus ${s.items.length} platos?`)) {
                  setSecciones((ss) => ss.filter((_, j) => j !== i));
                  setSucio(true);
                }
              }}
            >
              Quitar
            </button>
          </div>

          <ul className="mt-3 space-y-3">
            {s.items.map((it, k) => (
              <li key={it.key} className="rounded-xl border border-[#EEF0F3] p-3">
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_130px]">
                  <input aria-label="Nombre del plato" className={campo} value={it.nombre} maxLength={60} placeholder="Nombre del plato" onChange={(e) => cambiarItem(i, k, { nombre: e.target.value })} />
                  <input aria-label="Precio en pesos" inputMode="numeric" className={`${campo} tabular-nums`} value={it.precio} placeholder="Precio $" onChange={(e) => cambiarItem(i, k, { precio: e.target.value })} />
                </div>
                <input aria-label="Descripción" className={`${campo} mt-2`} value={it.descripcion} maxLength={180} placeholder="Qué lleva (opcional)" onChange={(e) => cambiarItem(i, k, { descripcion: e.target.value })} />
                <FotoPlato codigo={codigo} comercioId={comercioId} item={it} onFoto={(v) => setSecciones((ss) => ss.map((x, j) => (j === i ? { ...x, items: x.items.map((y, m) => (m === k ? { ...y, fotoVersion: v } : y)) } : x)))} onAviso={(ok, texto) => setAviso({ ok, texto })} />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="mr-auto flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={it.disponible} onChange={(e) => cambiarItem(i, k, { disponible: e.target.checked })} />
                    Disponible
                  </label>
                  <button type="button" className={btnPortalSec} disabled={k === 0} aria-label={`Subir ${it.nombre}`} onClick={() => moverItem(i, k, -1)}>
                    ↑
                  </button>
                  <button type="button" className={btnPortalSec} disabled={k === s.items.length - 1} aria-label={`Bajar ${it.nombre}`} onClick={() => moverItem(i, k, 1)}>
                    ↓
                  </button>
                  <button
                    type="button"
                    className={btnPortalSec}
                    onClick={() => {
                      setSecciones((ss) => ss.map((x, j) => (j === i ? { ...x, items: x.items.filter((_, m) => m !== k) } : x)));
                      setSucio(true);
                    }}
                  >
                    Quitar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={`${btnPortalSec} mt-3`}
            disabled={s.items.length >= MAX_ITEMS_POR_SECCION || total >= MAX_ITEMS_TOTAL}
            onClick={() => {
              cambiarSeccion(i, { items: [...s.items, { key: crypto.randomUUID(), id: "", nombre: "", descripcion: "", precio: "", disponible: true, fotoVersion: null }] });
            }}
          >
            + Agregar un plato
          </button>
        </section>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={btnPortalSec}
          disabled={secciones.length >= MAX_SECCIONES}
          onClick={() => {
            setSecciones((ss) => [...ss, { key: crypto.randomUUID(), id: "", nombre: "Nueva sección", activa: true, items: [] }]);
            setSucio(true);
          }}
        >
          + Agregar una sección
        </button>
        <button type="button" className={btnPortal} disabled={ocupado || !sucio} onClick={guardar}>
          {ocupado ? "Guardando…" : "Guardar la carta"}
        </button>
        {sucio && <span className="text-xs text-[#8A3F00]">Hay cambios sin guardar.</span>}
        <span className="ml-auto text-xs text-slate-600">{total} platos</span>
      </div>
    </div>
  );
}
