import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PaginaPublica from "@/components/pagina/PaginaPublica";
import VistaBeacon from "@/components/pagina/VistaBeacon";
import { getPaginaPublica } from "@/lib/db/pagina";
import { getLogoActualizadoEn } from "@/lib/db";
import { normalizarOrigen } from "@/lib/pagina";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ comercio: string }>; searchParams: Promise<{ src?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { comercio } = await params;
  const data = await getPaginaPublica(comercio);
  if (!data) return { title: "Página no encontrada", robots: { index: false } };
  const p = data.contenido.pagina;
  return { title: p.titulo || data.nombre, description: p.subtitulo || p.descripcion || undefined };
}

export default async function PaginaDelComercio({ params, searchParams }: Props) {
  const { comercio } = await params;
  const data = await getPaginaPublica(comercio);
  if (!data) notFound();
  const origen = normalizarOrigen((await searchParams).src);
  const { pagina, links, carta } = data.contenido;
  const version = await getLogoActualizadoEn(comercio).catch(() => null);
  return (
    <main className="min-h-screen" style={{ background: pagina.tema === "oscuro" ? "#14171C" : "#F4F5F7" }}>
      <PaginaPublica
        titulo={pagina.titulo || data.nombre}
        subtitulo={pagina.subtitulo}
        descripcion={pagina.descripcion}
        tema={pagina.tema}
        color={pagina.color}
        logoSrc={version ? `/p/${encodeURIComponent(comercio)}/logo?v=${version}` : null}
        links={links.map((l) => ({
          id: l.id,
          etiqueta: l.etiqueta,
          subtitulo: l.subtitulo,
          categoria: l.categoria,
          href: `/p/${encodeURIComponent(comercio)}/r/${l.id}?src=${encodeURIComponent(origen)}`,
        }))}
        carta={carta.map((s) => ({
          id: s.id,
          nombre: s.nombre,
          items: s.items.map((i) => ({ ...i, fotoSrc: i.fotoVersion ? `/p/${encodeURIComponent(comercio)}/foto/${i.id}?v=${i.fotoVersion}` : null })),
        }))}
      />
      <VistaBeacon comercioId={comercio} origen={origen} />
    </main>
  );
}
