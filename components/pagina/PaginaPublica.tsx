import type { ReactNode } from "react";
import { formatearPrecio, textoSobre, type CategoriaLink, type TemaPagina } from "@/lib/pagina";

// La página pública de un comercio: sus botones y su carta. La usan la página real (/p/<comercio>) y
// la vista previa del editor, así lo que se ve al editar es lo que ve el cliente. Solo presenta: no
// sabe de base de datos ni de sesiones.

export type LinkVista = { id: string; etiqueta: string; subtitulo: string; categoria: CategoriaLink; href: string };
export type ItemVista = { id: string; nombre: string; descripcion: string; precio: number | null; disponible: boolean; fotoSrc?: string | null };
export type SeccionVista = { id: string; nombre: string; items: ItemVista[] };

const TRAZOS: Record<CategoriaLink, ReactNode> = {
  menu: <path d="M4 6h16M4 12h16M4 18h10" />,
  whatsapp: <path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 20l1.2-5.4A8.4 8.4 0 1 1 21 11.5Z" />,
  maps: (
    <>
      <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  reservas: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M3.5 10h17" />
    </>
  ),
  resenas: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />,
  instagram: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4.5" />
      <circle cx="12" cy="12" r="3.6" />
      <circle cx="16.8" cy="7.2" r=".6" fill="currentColor" />
    </>
  ),
  tienda: (
    <>
      <path d="M5 8h14l-1 12H6L5 8Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </>
  ),
  otro: <path d="M7 17 17 7M9 7h8v8" />,
};

export function IconoCategoria({ categoria, size = 20 }: { categoria: CategoriaLink; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {TRAZOS[categoria]}
    </svg>
  );
}

export default function PaginaPublica({
  titulo,
  subtitulo,
  descripcion,
  tema,
  color,
  logoSrc,
  links,
  carta,
}: {
  titulo: string;
  subtitulo: string;
  descripcion: string;
  tema: TemaPagina;
  color: string;
  logoSrc: string | null;
  links: LinkVista[];
  carta: SeccionVista[];
}) {
  const oscuro = tema === "oscuro";
  const inicial = (titulo || "?").trim().charAt(0).toUpperCase();
  // Tarjeta y texto según el tema; el color del comercio va en el logo, los íconos y los precios.
  const t = oscuro
    ? { fondo: "#14171C", tarjeta: "#1D2128", borde: "#2C323B", texto: "#F2F4F7", suave: "#A9B1BC" }
    : { fondo: "#F4F5F7", tarjeta: "#FFFFFF", borde: "#E4E6EA", texto: "#1A1A1A", suave: "#666666" };
  const sobreColor = textoSobre(color);

  return (
    <div style={{ background: t.fondo, color: t.texto }} className="min-h-full px-4 py-8">
      <div className="mx-auto w-full max-w-md space-y-6">
        <header className="flex flex-col items-center text-center">
          {logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoSrc} alt={`Logo de ${titulo}`} width={88} height={88} className="rounded-full object-cover" style={{ height: 88, width: 88, border: `1px solid ${t.borde}` }} />
          ) : (
            <span className="grid place-items-center rounded-full text-3xl font-semibold" style={{ height: 88, width: 88, background: color, color: sobreColor }}>
              {inicial}
            </span>
          )}
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">{titulo || "Tu comercio"}</h1>
          {subtitulo && <p className="mt-1 text-sm font-medium" style={{ color: t.suave }}>{subtitulo}</p>}
          {descripcion && <p className="mt-3 text-sm leading-relaxed" style={{ color: t.suave }}>{descripcion}</p>}
        </header>

        <nav aria-label="Accesos" className="space-y-2.5">
          {links.length === 0 && (
            <p className="rounded-2xl px-4 py-5 text-center text-sm" style={{ background: t.tarjeta, border: `1px solid ${t.borde}`, color: t.suave }}>
              Todavía no hay botones para mostrar.
            </p>
          )}
          {links.map((l) => (
            <a
              key={l.id}
              href={l.href}
              rel="nofollow noopener"
              className="flex min-h-[56px] items-center gap-3 rounded-2xl px-4 py-3 transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ background: t.tarjeta, border: `1px solid ${t.borde}`, outlineColor: color }}
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: color, color: sobreColor }}>
                <IconoCategoria categoria={l.categoria} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{l.etiqueta}</span>
                {l.subtitulo && <span className="block truncate text-xs" style={{ color: t.suave }}>{l.subtitulo}</span>}
              </span>
              <span aria-hidden style={{ color: t.suave }}>↗</span>
            </a>
          ))}
        </nav>

        {carta.length > 0 && (
          <section id="carta" aria-label="Carta" className="scroll-mt-4 space-y-4">
            <h2 className="text-lg font-semibold tracking-tight">Carta</h2>
            {carta.length > 1 && (
              <nav aria-label="Categorías de la carta" className="sticky top-0 z-10 flex gap-2 overflow-x-auto py-2" style={{ background: t.fondo }}>
                {carta.map((s) => (
                  <a
                    key={s.id}
                    href={`#sec-${s.id}`}
                    className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{ background: t.tarjeta, border: `1px solid ${t.borde}`, outlineColor: color }}
                  >
                    {s.nombre}
                  </a>
                ))}
              </nav>
            )}
            {carta.map((s) => (
              <div key={s.id} id={`sec-${s.id}`} className="scroll-mt-16 rounded-2xl px-4 py-4" style={{ background: t.tarjeta, border: `1px solid ${t.borde}` }}>
                <h3 className="text-sm font-semibold uppercase tracking-wide" style={{ color: t.suave }}>{s.nombre}</h3>
                <ul className="mt-2 divide-y" style={{ borderColor: t.borde }}>
                  {s.items.map((i) => (
                    <li key={i.id} className="flex items-start gap-3 py-3" style={{ borderColor: t.borde, opacity: i.disponible ? 1 : 0.6 }}>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold leading-snug">
                          {i.nombre}
                          {!i.disponible && <span className="ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: t.borde, color: t.suave }}>Agotado</span>}
                        </p>
                        {i.descripcion && <p className="mt-0.5 text-xs leading-snug" style={{ color: t.suave }}>{i.descripcion}</p>}
                        {i.fotoSrc && <p className="mt-1.5 text-[15px] font-semibold tabular-nums">{formatearPrecio(i.precio)}</p>}
                      </div>
                      {i.fotoSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={i.fotoSrc}
                          alt={`Foto de ${i.nombre}`}
                          width={104}
                          height={78}
                          loading="lazy"
                          decoding="async"
                          className={`h-[78px] w-[104px] shrink-0 rounded-xl object-cover ${i.disponible ? "" : "grayscale"}`}
                          style={{ border: `1px solid ${t.borde}`, background: t.borde }}
                        />
                      ) : (
                        <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatearPrecio(i.precio)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        <footer className="pt-2 text-center text-xs" style={{ color: t.suave }}>
          Hecho con <span className="font-semibold">MetricsField</span>
        </footer>
      </div>
    </div>
  );
}
