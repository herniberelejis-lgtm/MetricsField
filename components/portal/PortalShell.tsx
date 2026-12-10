"use client";

import { pedirEscaneo, TRAZO_ESCANEAR, type ModoEscaneo } from "./escanear";
import { useEffect, useState, type ReactNode } from "react";
import { IconChat } from "@/components/ui";
import BrandMark from "@/components/BrandMark";
import FloatingBottomNav from "@/components/FloatingBottomNav";
import CampanaAlertas, { type Prioridad } from "./CampanaAlertas";

// Cascarón de navegación del portal del cliente: sidebar oscuro con
// paneles (en vez del scroll único de antes), forma tomada de la maqueta
// aprobada. Todo el fetching de datos sigue pasando en el Server Component
// (page.tsx) — acá solo vive el swap client-side entre paneles, con el
// panel activo reflejado en el hash de la URL para que se pueda compartir
// un link directo a una sección (ej. "#rating").

function IconBase({ children, size = 18, className = "" }: { children: ReactNode; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function IconGrid(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </IconBase>
  );
}
export function IconStarNav(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <path d="M12 2l2.8 5.9 6.2.6-4.6 4.3 1.3 6.2L12 16l-5.7 3 1.3-6.2L3 8.5l6.2-.6z" />
    </IconBase>
  );
}
export function IconBuilding(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
    </IconBase>
  );
}
export function IconDevice(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M11 18h2" />
    </IconBase>
  );
}
export function IconActivity(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-5 3 3 5-7" />
    </IconBase>
  );
}
export function IconBulb(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0 0 12 3z" />
    </IconBase>
  );
}
export function IconSearch(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </IconBase>
  );
}
export function IconHelp(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 0 1 4.9.7c0 1.6-2.2 1.8-2.4 3.3M12 17.2v.1" />
    </IconBase>
  );
}
export function IconUsers(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M2.5 20c.7-3.6 3.3-5.5 6.5-5.5s5.8 1.9 6.5 5.5" />
      <path d="M16 8.2a3.2 3.2 0 1 1 2.4 5.3" />
      <path d="M15.5 14.6c2.6.3 4.5 2.1 5 5.4" />
    </IconBase>
  );
}
function IconChevron(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <path d="M9 6l6 6-6 6" />
    </IconBase>
  );
}
function IconMenuBars(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </IconBase>
  );
}
function IconClose(p: { size?: number; className?: string }) {
  return (
    <IconBase {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </IconBase>
  );
}
function IconGoogleG({ size = 14, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.57-5.17 3.57-8.82Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3c-1.08.72-2.46 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.28A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.28V6.61H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.39l4.01-3.11Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.26 6.61l4.01 3.11C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  );
}

// Ítem elegido: fondo apenas tintado y una línea de 2px a la izquierda, sin
// sombra ni color de fondo fuerte (DESIGN.md §2).
const ACTIVO = "bg-[#F1F4F8] font-semibold text-slate-900 shadow-[inset_2px_0_0_#6F9BCF]";
const INACTIVO = "font-medium text-slate-600 hover:bg-[#F7F9FC] hover:text-slate-900";

export type PortalNavLeaf = {
  type: "leaf";
  id: string;
  label: string;
  icon: ReactNode;
  badge?: ReactNode;
  /** Pestañas de la sección: paneles que se muestran bajo la misma entrada del menú. */
  tabs?: { id: string; label: string }[];
  /** Ids viejos que ya no tienen panel propio y ahora viven dentro de otro (para links y favoritos). */
  alias?: Record<string, string>;
};
export type PortalNavGroup = {
  type: "group";
  id: string;
  label: string;
  icon: ReactNode;
  items: PortalNavLeaf[];
};
export type PortalNavEntry = PortalNavLeaf | PortalNavGroup;

export type PortalGoogleEstado = {
  conectado: boolean;
  conectarHref: string;
  /** Panel al que lleva el badge "Google conectado" — el perfil vive ahí. */
  perfilPanelId: string;
};

export default function PortalShell({
  clienteNombre,
  clienteSub,
  planBadge,
  logo,
  google,
  whatsappHref,
  prioridades,
  mostrarCampana = true,
  nav,
  panels,
  defaultPanel = "resumen",
}: {
  clienteNombre: string;
  clienteSub: string;
  planBadge: ReactNode;
  logo?: ReactNode;
  google?: PortalGoogleEstado;
  whatsappHref?: string | null;
  /** Lo que requiere una acción del dueño: vive en la campana de la barra de arriba,
   * visible en cualquier pestaña. */
  prioridades: Prioridad[];
  /** Falso para quien no administra el local (el empleado): una campana vacía solo distrae. */
  mostrarCampana?: boolean;
  nav: PortalNavEntry[];
  panels: Record<string, ReactNode>;
  defaultPanel?: string;
}) {
  const availableIds = new Set(Object.keys(panels));
  const allLeaves: PortalNavLeaf[] = nav.flatMap((e) => (e.type === "group" ? e.items : [e]));
  const leaves = allLeaves.filter((l) => availableIds.has(l.id));

  // Un id viejo (ej. "#mes") lleva al panel donde hoy vive ese contenido.
  const resolver = (id: string): string | null => {
    if (availableIds.has(id)) return id;
    for (const l of allLeaves) {
      const destino = l.alias?.[id];
      if (destino && availableIds.has(destino)) return destino;
    }
    return null;
  };
  const esDe = (l: PortalNavLeaf, id: string) => l.id === id || Boolean(l.tabs?.some((t) => t.id === id));

  const [active, setActive] = useState(defaultPanel);
  const [navOpen, setNavOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>({});

  // Sincroniza con el hash de la URL al montar (deep link / recarga) y con
  // atrás/adelante del navegador — no en el render inicial del servidor,
  // para no generar mismatch de hidratación.
  useEffect(() => {
    function syncFromHash() {
      const id = resolver(window.location.hash.replace("#", ""));
      if (id) setActive(id);
    }
    syncFromHash();
    window.addEventListener("popstate", syncFromHash);
    return () => window.removeEventListener("popstate", syncFromHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aviso del panel visible para las estadísticas de uso
  // (components/portal/AnaliticaPortal.tsx). Sin Analytics, nadie lo escucha.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("portal:panel", { detail: active }));
  }, [active]);

  useEffect(() => {
    const grupo = nav.find((e) => e.type === "group" && e.items.some((i) => i.id === active));
    if (grupo) setGroupOpen((g) => ({ ...g, [grupo.id]: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  function goTo(pedido: string) {
    const id = resolver(pedido) ?? pedido;
    setActive(id);
    if (typeof window !== "undefined" && window.location.hash !== `#${id}`) {
      window.history.pushState(null, "", `#${id}`);
    }
    setNavOpen(false);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "auto" });
  }

  // Con la Caja disponible, escanear la tarjeta de un socio está siempre a un toque.
  const puedeEscanear = availableIds.has("caja");
  function escanear(modo: ModoEscaneo = "sellar") {
    pedirEscaneo(modo);
    goTo("caja");
  }

  const activeLeaf = leaves.find((l) => esDe(l, active)) ?? leaves[0];
  const pestanas = (activeLeaf?.tabs ?? []).filter((t) => availableIds.has(t.id));
  const currentPanel = panels[active] ?? panels[defaultPanel];

  // Barra flotante inferior: un ítem por entrada de primer nivel del nav del
  // portal (un grupo lleva al primero de sus hijos disponibles) — nunca
  // ítems de otra superficie.
  const floatingItems = nav
    .map((entry) => {
      if (entry.type === "leaf") {
        if (!availableIds.has(entry.id)) return null;
        return { key: entry.id, label: entry.label, target: entry.id, isActive: esDe(entry, active) };
      }
      const visible = entry.items.filter((i) => availableIds.has(i.id));
      if (visible.length === 0) return null;
      return {
        key: entry.id,
        label: entry.label,
        target: visible[0].id,
        isActive: visible.some((i) => i.id === active),
      };
    })
    .filter((x): x is { key: string; label: string; target: string; isActive: boolean } => x !== null)
    .slice(0, 5)
    .map((x) => ({ key: x.key, label: x.label, active: x.isActive, onClick: () => goTo(x.target) }));

  return (
    // Plano y tranquilo (DESIGN.md): fondo gris claro liso, superficies
    // blancas con borde de 1px, sin vidrio ni sombras en lo que está quieto.
    // La clase "portal" da el foco visible y la selección (globals.css).
    <div className="portal relative isolate min-h-screen bg-[#F4F5F7] lg:grid lg:grid-cols-[264px_1fr]">

      <button
        type="button"
        onClick={() => setNavOpen((v) => !v)}
        aria-label={navOpen ? "Cerrar menú" : "Abrir menú"}
        aria-expanded={navOpen}
        className="fixed left-3.5 top-3.5 z-50 grid h-11 w-11 place-items-center rounded-xl border border-[#E4E6EA] bg-white text-slate-700 lg:hidden"
      >
        {navOpen ? <IconClose size={20} /> : <IconMenuBars size={20} />}
      </button>
      {navOpen && (
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={() => setNavOpen(false)}
          className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[264px] shrink-0 flex-col overflow-y-auto border-r border-[#E4E6EA] bg-white text-slate-600 shadow-xl transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shadow-none ${
          navOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-2.5 px-5 py-5">
          {logo ?? (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-900 text-white">
              <BrandMark size={18} />
            </span>
          )}
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-slate-900">METRICSFIELD</div>
            <div className="text-[11px] text-slate-600">Portal de cliente</div>
          </div>
        </div>

        <nav aria-label="Navegación del portal" className="flex flex-1 flex-col gap-0.5 px-3 py-2">
          {nav.map((entry) => {
            if (entry.type === "leaf") {
              if (!availableIds.has(entry.id)) return null;
              const isActive = esDe(entry, active);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => goTo(entry.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13.5px] transition-colors ${
                    isActive ? ACTIVO : INACTIVO
                  }`}
                >
                  {entry.icon}
                  <span className="flex-1 truncate">{entry.label}</span>
                  {entry.badge}
                </button>
              );
            }

            const visibleItems = entry.items.filter((i) => availableIds.has(i.id));
            if (visibleItems.length === 0) return null;
            const open = groupOpen[entry.id] ?? false;
            return (
              <div key={entry.id}>
                <button
                  type="button"
                  onClick={() => setGroupOpen((g) => ({ ...g, [entry.id]: !open }))}
                  aria-expanded={open}
                  className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13.5px] transition-colors ${INACTIVO}`}
                >
                  {entry.icon}
                  <span className="flex-1 truncate">{entry.label}</span>
                  <IconChevron size={16} className={`transition-transform ${open ? "rotate-90" : ""}`} />
                </button>
                <div className={`grid overflow-hidden transition-[grid-template-rows] duration-200 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                  <div className="ml-[18px] flex min-h-0 flex-col gap-0.5 border-l border-[#EEF0F3] py-0.5 pl-2">
                    {visibleItems.map((item) => {
                      const isActive = active === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => goTo(item.id)}
                          aria-current={isActive ? "page" : undefined}
                          className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                            isActive ? ACTIVO : INACTIVO
                          }`}
                        >
                          {item.icon}
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.badge}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-[#EEF0F3] px-5 py-4 text-[11px] leading-snug text-slate-600">
          Portal privado de <b className="text-slate-700">{clienteNombre}</b>. No compartas este link.
          <div className="mt-2 flex gap-3">
            <a href="/privacy" className="underline underline-offset-2 hover:text-slate-900">
              Privacidad
            </a>
            <a href="/terms" className="underline underline-offset-2 hover:text-slate-900">
              Términos
            </a>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {/* Blanco opaco: lo que pasa por debajo al scrollear desaparece limpio
            detrás del encabezado. */}
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E6EA] bg-white px-5 py-3.5 lg:px-8 lg:pl-8">
          <h1 className="truncate pl-11 text-lg font-semibold tracking-tight text-slate-900 lg:pl-0">
            {activeLeaf?.label ?? "Resumen"}
          </h1>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {puedeEscanear && (
              <>
                <button
                  type="button"
                  onClick={() => escanear("sellar")}
                  className="hidden min-h-[40px] items-center gap-2 rounded-full bg-[#1F4E80] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#183F68] md:inline-flex"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d={TRAZO_ESCANEAR} />
                  </svg>
                  Sellar
                </button>
                <button
                  type="button"
                  onClick={() => escanear("canjear")}
                  className="hidden min-h-[40px] items-center gap-2 rounded-full bg-[#15803d] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#126a32] md:inline-flex"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d={TRAZO_ESCANEAR} />
                  </svg>
                  Canjear premio
                </button>
              </>
            )}
            {mostrarCampana && <CampanaAlertas alertas={prioridades} onIr={goTo} />}
            {google &&
              (google.conectado ? (
                <button
                  type="button"
                  onClick={() => goTo(google.perfilPanelId)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#E4E6EA] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-[#F7F9FC]"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#8FD1AE]" aria-hidden />
                  Google conectado
                  <IconChevron size={13} className="text-slate-600" />
                </button>
              ) : (
                <a
                  href={google.conectarHref}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#E4E6EA] bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-[#C9D3DF] hover:bg-[#F7F9FC]"
                >
                  <IconGoogleG size={13} />
                  Conectar con Google
                </a>
              ))}
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noreferrer"
                aria-label="Hablar con tu agencia por WhatsApp"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366] lg:px-3.5"
              >
                <IconChat size={14} />
                <span className="hidden lg:inline">Hablar con tu agencia</span>
              </a>
            )}
            <div className="flex items-center gap-2.5 border-l border-[#E4E6EA] pl-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#EEF4FB] text-xs font-bold text-[#1F4E80]">
                {clienteNombre.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <div className="hidden min-w-0 leading-tight lg:block">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[13px] font-semibold text-slate-800">{clienteNombre}</span>
                  {planBadge}
                </div>
                <span className="truncate text-[11px] text-slate-600">{clienteSub}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-5 py-7 pb-24 lg:px-8">
          {pestanas.length > 1 && (
            <nav aria-label={`Secciones de ${activeLeaf?.label ?? ""}`} className="-mx-1 mb-7 flex gap-1 overflow-x-auto border-b border-[#E4E6EA]">
              {pestanas.map((t) => {
                const actual = t.id === active;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => goTo(t.id)}
                    aria-current={actual ? "page" : undefined}
                    className={`-mb-px min-h-[44px] shrink-0 border-b-2 px-3.5 text-[13.5px] transition-colors ${actual ? "border-[#1F4E80] font-semibold text-slate-900" : "border-transparent font-medium text-slate-600 hover:text-slate-900"}`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </nav>
          )}
          {currentPanel}
        </main>
      </div>

      <FloatingBottomNav items={floatingItems} tono="portal" />
      {puedeEscanear && active !== "caja" && (
        <div className="fixed bottom-[4.75rem] right-4 z-30 flex flex-col items-end gap-2 md:hidden">
          <button
            type="button"
            onClick={() => escanear("canjear")}
            aria-label="Escanear la tarjeta de un socio para canjear un premio"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#15803d] px-5 text-sm font-semibold text-white shadow-lg transition hover:bg-[#126a32]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={TRAZO_ESCANEAR} />
            </svg>
            Canjear premio
          </button>
          <button
            type="button"
            onClick={() => escanear("sellar")}
            aria-label="Escanear la tarjeta de un socio para sellar una compra"
            className="inline-flex min-h-[56px] items-center gap-2 rounded-full bg-[#1F4E80] px-5 text-base font-semibold text-white shadow-lg transition hover:bg-[#183F68]"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={TRAZO_ESCANEAR} />
            </svg>
            Sellar
          </button>
        </div>
      )}
    </div>
  );
}
