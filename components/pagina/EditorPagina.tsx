"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionGuardarPaginaPortal, accionPublicarPaginaPortal } from "@/app/portal/actions";
import { btnPortal, btnPortalSec } from "@/components/ui";
import PaginaPublica from "./PaginaPublica";
import { CATEGORIAS, MAX_LINKS, type CategoriaLink, type TemaPagina } from "@/lib/pagina";

// Editor de la página pública del local: perfil, botones y vista previa en vivo. Todo se valida de
// nuevo en el servidor; esta pantalla solo ayuda a no equivocarse.

type LinkEditable = { key: string; id: string; etiqueta: string; subtitulo: string; categoria: CategoriaLink; url: string; activo: boolean };

const campo =
  "w-full rounded-xl border border-[#D6D9DE] bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]";

const ATAJOS: { categoria: CategoriaLink; etiqueta: string; url: string }[] = [
  { categoria: "whatsapp", etiqueta: "Escribinos por WhatsApp", url: "https://wa.me/549" },
  { categoria: "menu", etiqueta: "Ver la carta", url: "https://" },
  { categoria: "instagram", etiqueta: "Seguinos en Instagram", url: "https://instagram.com/" },
  { categoria: "maps", etiqueta: "Cómo llegar", url: "https://maps.google.com/" },
];

export default function EditorPagina({
  codigo,
  comercioId,
  nombreLocal,
  inicial,
  publicada,
  linkPublico,
  qr,
  logoSrc,
  hayCarta,
}: {
  codigo: string;
  comercioId: string;
  nombreLocal: string;
  inicial: { titulo: string; subtitulo: string; descripcion: string; tema: TemaPagina; color: string; links: Omit<LinkEditable, "key">[] };
  publicada: boolean;
  linkPublico: string;
  qr: string | null;
  logoSrc: string | null;
  hayCarta: boolean;
}) {
  const router = useRouter();
  const [ocupado, start] = useTransition();
  const [titulo, setTitulo] = useState(inicial.titulo);
  const [subtitulo, setSubtitulo] = useState(inicial.subtitulo);
  const [descripcion, setDescripcion] = useState(inicial.descripcion);
  const [tema, setTema] = useState<TemaPagina>(inicial.tema);
  const [color, setColor] = useState(inicial.color);
  const [links, setLinks] = useState<LinkEditable[]>(inicial.links.map((l) => ({ ...l, key: l.id })));
  const [sucio, setSucio] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  const cambiar = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setSucio(true);
  };
  function actualizar(i: number, parche: Partial<LinkEditable>) {
    setLinks((ls) => ls.map((l, j) => (j === i ? { ...l, ...parche } : l)));
    setSucio(true);
  }
  function mover(i: number, d: number) {
    setLinks((ls) => {
      const sig = [...ls];
      const [x] = sig.splice(i, 1);
      sig.splice(i + d, 0, x);
      return sig;
    });
    setSucio(true);
  }
  function agregar(base?: { categoria: CategoriaLink; etiqueta: string; url: string }) {
    if (links.length >= MAX_LINKS) return;
    setLinks((ls) => [...ls, { key: crypto.randomUUID(), id: "", etiqueta: base?.etiqueta ?? "Nuevo botón", subtitulo: "", categoria: base?.categoria ?? "otro", url: base?.url ?? "https://", activo: true }]);
    setSucio(true);
  }

  function guardar() {
    setAviso(null);
    start(async () => {
      const r = await accionGuardarPaginaPortal(
        codigo,
        comercioId,
        { titulo, subtitulo, descripcion, tema, color },
        links.map((l) => ({ id: l.id, etiqueta: l.etiqueta, subtitulo: l.subtitulo, categoria: l.categoria, url: l.url, activo: l.activo })),
      );
      setAviso({ ok: r.ok, texto: r.ok ? r.mensaje : r.error });
      if (r.ok) {
        setSucio(false);
        router.refresh();
      }
    });
  }
  function publicar(valor: boolean) {
    if (sucio) return setAviso({ ok: false, texto: "Guardá los cambios antes de publicar." });
    setAviso(null);
    start(async () => {
      const r = await accionPublicarPaginaPortal(codigo, comercioId, valor);
      setAviso({ ok: r.ok, texto: r.ok ? r.mensaje : r.error });
      if (r.ok) router.refresh();
    });
  }
  async function copiar() {
    try {
      await navigator.clipboard.writeText(linkPublico);
      setAviso({ ok: true, texto: "Link copiado." });
    } catch {
      setAviso({ ok: false, texto: "No se pudo copiar: seleccionalo y copialo a mano." });
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#E4E6EA] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Tu página{" "}
              <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${publicada ? "bg-[#EAF7F0] text-[#0B5E40]" : "bg-[#FFF4E8] text-[#8A3F00]"}`}>
                {publicada ? "Publicada" : "Borrador"}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              {publicada ? "Cualquiera con el link o el QR la ve." : "Todavía no se ve en público. Publicala cuando esté lista."}
            </p>
          </div>
          <button type="button" disabled={ocupado} className={publicada ? btnPortalSec : btnPortal} onClick={() => publicar(!publicada)}>
            {publicada ? "Pasar a borrador" : "Publicar"}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt={`Código QR de la página de ${nombreLocal}`} width={96} height={96} className="rounded-lg border border-[#E4E6EA]" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-600">Link de tu página</p>
            <p className="mt-1 break-all rounded-xl bg-[#F4F7FB] px-3 py-2 font-mono text-xs text-slate-700">{linkPublico}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={btnPortalSec} onClick={copiar}>
                Copiar link
              </button>
              <a className={btnPortalSec} href={`${linkPublico}?src=directo`} target="_blank" rel="noopener noreferrer">
                Abrir
              </a>
            </div>
            <p className="mt-2 text-[11px] text-slate-600">
              Para saber desde dónde llegan, usá <b>?src=instagram</b> en la bio, <b>?src=qr</b> en el QR del local o <b>?src=nfc</b> en el chip.
            </p>
          </div>
        </div>
      </div>

      {aviso && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm ${aviso.ok ? "bg-[#EAF7F0] text-[#0B5E40]" : "bg-[#FFF4E8] text-[#8A3F00]"}`}>
          {aviso.texto}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-[#E4E6EA] bg-white p-4">
            <h3 className="text-sm font-semibold text-slate-900">Cómo se ve</h3>
            <div className="mt-3 grid gap-3">
              <label className="text-xs font-medium text-slate-600">
                Nombre que se ve arriba
                <input className={`${campo} mt-1`} value={titulo} maxLength={45} onChange={(e) => cambiar(setTitulo)(e.target.value)} />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Frase corta (opcional)
                <input className={`${campo} mt-1`} value={subtitulo} maxLength={90} placeholder="Cafetería de especialidad · Nueva Córdoba" onChange={(e) => cambiar(setSubtitulo)(e.target.value)} />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Descripción (opcional)
                <textarea className={`${campo} mt-1`} rows={3} value={descripcion} maxLength={180} onChange={(e) => cambiar(setDescripcion)(e.target.value)} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <fieldset className="text-xs font-medium text-slate-600">
                  <legend>Fondo</legend>
                  <div className="mt-1 flex gap-2">
                    {(["claro", "oscuro"] as TemaPagina[]).map((t) => (
                      <button key={t} type="button" aria-pressed={tema === t} onClick={() => cambiar(setTema)(t)} className={`${tema === t ? "border-[#A9C5E6] bg-[#EEF4FB] text-[#1F4E80]" : "border-[#D6D9DE] bg-white text-slate-700"} min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-medium capitalize`}>
                        {t}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="text-xs font-medium text-slate-600">
                  Color de tu marca
                  <input type="color" value={color} onChange={(e) => cambiar(setColor)(e.target.value)} className="mt-1 h-11 w-full cursor-pointer rounded-xl border border-[#D6D9DE] bg-white p-1" />
                </label>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E4E6EA] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Botones</h3>
              <span className="text-xs text-slate-600">{links.length} de {MAX_LINKS}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">Lo que tu cliente puede hacer al abrir tu página. Los links tienen que empezar con https://</p>
            {hayCarta && <p className="mt-2 rounded-xl bg-[#F4F7FB] px-3 py-2 text-xs text-slate-700">Tu carta se muestra sola debajo de los botones: no hace falta un botón para la carta.</p>}

            <ul className="mt-3 space-y-3">
              {links.map((l, i) => (
                <li key={l.key} className="rounded-xl border border-[#E4E6EA] p-3">
                  <div className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)]">
                    <select aria-label="Tipo de botón" className={campo} value={l.categoria} onChange={(e) => actualizar(i, { categoria: e.target.value as CategoriaLink })}>
                      {CATEGORIAS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </select>
                    <input aria-label="Título del botón" className={campo} value={l.etiqueta} maxLength={60} onChange={(e) => actualizar(i, { etiqueta: e.target.value })} />
                  </div>
                  <input aria-label="Texto chico (opcional)" className={`${campo} mt-2`} value={l.subtitulo} maxLength={90} placeholder="Texto chico debajo (opcional)" onChange={(e) => actualizar(i, { subtitulo: e.target.value })} />
                  <input aria-label="Link" inputMode="url" className={`${campo} mt-2 font-mono`} value={l.url} maxLength={500} onChange={(e) => actualizar(i, { url: e.target.value })} />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <label className="mr-auto flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={l.activo} onChange={(e) => actualizar(i, { activo: e.target.checked })} />
                      Visible
                    </label>
                    <button type="button" className={btnPortalSec} disabled={i === 0} aria-label={`Subir ${l.etiqueta}`} onClick={() => mover(i, -1)}>
                      ↑
                    </button>
                    <button type="button" className={btnPortalSec} disabled={i === links.length - 1} aria-label={`Bajar ${l.etiqueta}`} onClick={() => mover(i, 1)}>
                      ↓
                    </button>
                    <button
                      type="button"
                      className={btnPortalSec}
                      onClick={() => {
                        if (confirm("¿Quitar este botón? Sus clics anteriores quedan en las métricas.")) {
                          setLinks((ls) => ls.filter((_, j) => j !== i));
                          setSucio(true);
                        }
                      }}
                    >
                      Quitar
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {links.length === 0 && <p className="mt-3 rounded-xl bg-[#F4F7FB] px-3 py-2.5 text-sm text-slate-700">Todavía no hay botones. Empezá con uno de estos:</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {links.length === 0 &&
                ATAJOS.map((a) => (
                  <button key={a.categoria} type="button" className={btnPortalSec} onClick={() => agregar(a)}>
                    + {a.etiqueta}
                  </button>
                ))}
              <button type="button" className={btnPortalSec} disabled={links.length >= MAX_LINKS} onClick={() => agregar()}>
                + Otro botón
              </button>
            </div>
          </section>

          <div className="flex items-center gap-3">
            <button type="button" className={btnPortal} disabled={ocupado || !sucio} onClick={guardar}>
              {ocupado ? "Guardando…" : "Guardar cambios"}
            </button>
            {sucio && <span className="text-xs text-[#8A3F00]">Hay cambios sin guardar.</span>}
          </div>
        </div>

        <aside aria-label="Vista previa" className="lg:sticky lg:top-20 lg:self-start">
          <p className="mb-2 text-xs font-medium text-slate-600">Vista previa</p>
          <div className="overflow-hidden rounded-[28px] border-4 border-slate-900 bg-white">
            <div className="max-h-[560px] overflow-y-auto">
              <PaginaPublica
                titulo={titulo || nombreLocal}
                subtitulo={subtitulo}
                descripcion={descripcion}
                tema={tema}
                color={color}
                logoSrc={logoSrc}
                links={links.filter((l) => l.activo).map((l) => ({ id: l.key, etiqueta: l.etiqueta || "Botón", subtitulo: l.subtitulo, categoria: l.categoria, href: "#" }))}
                carta={[]}
              />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
