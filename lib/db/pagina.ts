import "server-only";
import { sql } from "../sql";
import {
  MAX_ITEMS_POR_SECCION,
  MAX_FOTOS_POR_LOCAL,
  MAX_ITEMS_TOTAL,
  MAX_LINKS,
  MAX_SECCIONES,
  COLOR_PAGINA_DEFAULT,
  limpiarTexto,
  nombreSeccionValido,
  origenBase,
  temaValido,
  validarItem,
  validarLink,
  type CategoriaLink,
  type ItemValido,
  type LinkValido,
  type TemaPagina,
} from "../pagina";
import { colorMarcaValido } from "../loyalty-sellos";

// Connect (migración 023). Todo lo que se lee o se escribe va filtrado por comercio_id: el
// aislamiento entre comercios lo hace el código, no la base.

export const MSG_FALTA_023 = "Para usar Connect primero hay que correr la migración 023 en la base.";

function faltaTabla(e: unknown): boolean {
  const code = typeof e === "object" && e !== null ? (e as { code?: string }).code : undefined;
  return code === "42P01" || code === "42703";
}

export interface PaginaComercio {
  titulo: string;
  subtitulo: string;
  descripcion: string;
  tema: TemaPagina;
  color: string;
  publicadaEn: string | null;
}
export interface LinkPagina {
  id: string;
  etiqueta: string;
  subtitulo: string;
  categoria: CategoriaLink;
  url: string;
  activo: boolean;
}
export interface ItemCarta {
  id: string;
  nombre: string;
  descripcion: string;
  precio: number | null;
  disponible: boolean;
  /** Versión de la foto (para la URL y el caché); null si el plato no tiene foto. */
  fotoVersion: number | null;
}
export interface SeccionCarta {
  id: string;
  nombre: string;
  activa: boolean;
  items: ItemCarta[];
}
export interface ContenidoPagina {
  pagina: PaginaComercio;
  links: LinkPagina[];
  carta: SeccionCarta[];
}

const PAGINA_VACIA = (titulo: string): PaginaComercio => ({
  titulo,
  subtitulo: "",
  descripcion: "",
  tema: "claro",
  color: COLOR_PAGINA_DEFAULT,
  publicadaEn: null,
});

/** Todo el contenido de la página de un comercio (para el editor). null si falta la migración. */
export async function getContenidoPagina(comercioId: string, tituloPorDefecto: string): Promise<ContenidoPagina | null> {
  try {
    const [paginas, links, secciones, items] = await Promise.all([
      sql`SELECT titulo, subtitulo, descripcion, tema, color, publicada_en FROM paginas WHERE comercio_id = ${comercioId}`,
      sql`SELECT id, etiqueta, subtitulo, categoria, url, activo FROM pagina_links WHERE comercio_id = ${comercioId} ORDER BY posicion, creado_en`,
      sql`SELECT id, nombre, activa FROM carta_secciones WHERE comercio_id = ${comercioId} ORDER BY posicion`,
      sql`SELECT id, seccion_id, nombre, descripcion, precio, disponible FROM carta_items WHERE comercio_id = ${comercioId} ORDER BY posicion`,
    ]);
    const fotos = await getVersionesFotos(comercioId);
    const p = paginas[0];
    return {
      pagina: p
        ? {
            titulo: (p.titulo as string) || tituloPorDefecto,
            subtitulo: p.subtitulo as string,
            descripcion: p.descripcion as string,
            tema: temaValido(p.tema),
            color: colorMarcaValido(p.color as string) ?? COLOR_PAGINA_DEFAULT,
            publicadaEn: p.publicada_en ? new Date(p.publicada_en as string).toISOString() : null,
          }
        : PAGINA_VACIA(tituloPorDefecto),
      links: links.map((r) => ({
        id: r.id as string,
        etiqueta: r.etiqueta as string,
        subtitulo: r.subtitulo as string,
        categoria: r.categoria as CategoriaLink,
        url: r.url as string,
        activo: Boolean(r.activo),
      })),
      carta: secciones.map((s) => ({
        id: s.id as string,
        nombre: s.nombre as string,
        activa: Boolean(s.activa),
        items: items
          .filter((i) => i.seccion_id === s.id)
          .map((i) => ({
            id: i.id as string,
            nombre: i.nombre as string,
            descripcion: i.descripcion as string,
            precio: i.precio === null ? null : Number(i.precio),
            disponible: Boolean(i.disponible),
            fotoVersion: fotos.get(i.id as string) ?? null,
          })),
      })),
    };
  } catch (e) {
    if (faltaTabla(e)) return null;
    throw e;
  }
}

/** Versión de la foto de cada plato del local. Si falta la migración 024 devuelve vacío: la carta se ve igual, sin fotos. */
async function getVersionesFotos(comercioId: string): Promise<Map<string, number>> {
  try {
    const filas = await sql`SELECT item_id, (extract(epoch from actualizado_en) * 1000)::bigint AS v FROM carta_fotos WHERE comercio_id = ${comercioId}`;
    return new Map(filas.map((r) => [r.item_id as string, Number(r.v)]));
  } catch (e) {
    if (faltaTabla(e)) return new Map();
    throw e;
  }
}

export const MSG_FALTA_024 = "Para subir fotos de platos primero hay que correr la migración 024 en la base.";

/** Guarda la foto (ya procesada) de un plato del local. Devuelve un error legible, nunca una excepción de la base. */
export async function guardarFotoPlato(comercioId: string, itemId: string, webp: Buffer): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    return await sql.begin(async (tx) => {
      // El plato tiene que ser de ESTE local: el id solo no alcanza.
      const dueno = await tx`SELECT 1 FROM carta_items WHERE id = ${itemId} AND comercio_id = ${comercioId}`;
      if (dueno.length === 0) return { ok: false as const, error: "Ese plato no existe. Guardá la carta primero." };
      const [{ n }] = await tx`SELECT count(*)::int AS n FROM carta_fotos WHERE comercio_id = ${comercioId} AND item_id <> ${itemId}`;
      if (Number(n) >= MAX_FOTOS_POR_LOCAL) return { ok: false as const, error: `Llegaste al máximo de ${MAX_FOTOS_POR_LOCAL} fotos. Quitá alguna para sumar otra.` };
      await tx`
        INSERT INTO carta_fotos (item_id, comercio_id, datos) VALUES (${itemId}, ${comercioId}, ${webp})
        ON CONFLICT (item_id) DO UPDATE SET datos = EXCLUDED.datos, actualizado_en = now()
        WHERE carta_fotos.comercio_id = ${comercioId}
      `;
      await tx`UPDATE paginas SET actualizado_en = now() WHERE comercio_id = ${comercioId}`;
      return { ok: true as const };
    });
  } catch (e) {
    if (faltaTabla(e)) return { ok: false, error: MSG_FALTA_024 };
    throw e;
  }
}

export async function quitarFotoPlato(comercioId: string, itemId: string): Promise<void> {
  try {
    await sql`DELETE FROM carta_fotos WHERE item_id = ${itemId} AND comercio_id = ${comercioId}`;
  } catch (e) {
    if (faltaTabla(e)) throw new Error(MSG_FALTA_024);
    throw e;
  }
}

/** La foto de un plato, solo si es de ese local. */
export async function getFotoPlato(comercioId: string, itemId: string): Promise<Buffer | null> {
  try {
    const filas = await sql`SELECT datos FROM carta_fotos WHERE item_id = ${itemId} AND comercio_id = ${comercioId}`;
    return filas[0] ? Buffer.from(filas[0].datos as Uint8Array) : null;
  } catch (e) {
    if (faltaTabla(e)) return null;
    throw e;
  }
}

/** Lo que ve el público: solo si la página está publicada, el comercio la tiene contratada y su cuenta está activa. */
export async function getPaginaPublica(comercioId: string): Promise<{ nombre: string; contenido: ContenidoPagina } | null> {
  try {
    const filas = await sql`
      SELECT co.nombre, co.estado, COALESCE(padre.estado, co.estado) AS estado_raiz, COALESCE(padre.tiene_pagina, co.tiene_pagina) AS tiene_pagina, pg.publicada_en
      FROM comercios co
      LEFT JOIN comercios padre ON padre.id = co.comercio_padre_id
      LEFT JOIN paginas pg ON pg.comercio_id = co.id
      WHERE co.id = ${comercioId}
    `;
    const c = filas[0];
    if (!c || !c.tiene_pagina || !c.publicada_en || c.estado === "baja" || c.estado_raiz === "baja") return null;
    const contenido = await getContenidoPagina(comercioId, c.nombre as string);
    if (!contenido) return null;
    return {
      nombre: c.nombre as string,
      contenido: {
        ...contenido,
        links: contenido.links.filter((l) => l.activo),
        carta: contenido.carta
          .filter((s) => s.activa)
          .map((s) => ({ ...s, items: s.items }))
          .filter((s) => s.items.length > 0),
      },
    };
  } catch (e) {
    if (faltaTabla(e)) return null;
    throw e;
  }
}

export type DatosPagina = { titulo: string; subtitulo: string; descripcion: string; tema: unknown; color: unknown };
export type LinkEntrada = { id?: unknown; etiqueta?: unknown; subtitulo?: unknown; categoria?: unknown; url?: unknown; activo?: unknown };

/** Guarda el perfil y los botones juntos, en una sola transacción: o queda todo o no cambia nada. */
export async function guardarPaginaYLinks(
  comercioId: string,
  datos: DatosPagina,
  linksEntrada: LinkEntrada[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const titulo = limpiarTexto(datos.titulo, 45);
  if (!titulo) return { ok: false, error: "El nombre que se ve arriba es obligatorio." };
  if (!Array.isArray(linksEntrada) || linksEntrada.length > MAX_LINKS) return { ok: false, error: `Máximo ${MAX_LINKS} botones.` };
  const validos: (LinkValido & { id: string })[] = [];
  for (const l of linksEntrada) {
    const r = validarLink(l);
    if (!r.ok) return { ok: false, error: r.error };
    validos.push({ id: String(l.id ?? ""), ...r.link });
  }
  try {
    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO paginas (comercio_id, titulo, subtitulo, descripcion, tema, color, actualizado_en)
        VALUES (${comercioId}, ${titulo}, ${limpiarTexto(datos.subtitulo, 90)}, ${limpiarTexto(datos.descripcion, 180)},
                ${temaValido(datos.tema)}, ${colorMarcaValido(String(datos.color ?? "")) ?? COLOR_PAGINA_DEFAULT}, now())
        ON CONFLICT (comercio_id) DO UPDATE SET titulo = EXCLUDED.titulo, subtitulo = EXCLUDED.subtitulo,
          descripcion = EXCLUDED.descripcion, tema = EXCLUDED.tema, color = EXCLUDED.color, actualizado_en = now()
      `;
      const existentes = new Set((await tx`SELECT id FROM pagina_links WHERE comercio_id = ${comercioId}`).map((r) => r.id as string));
      // Un id que no es de este comercio se trata como un botón nuevo: nunca pisa el de otro.
      const filas = validos.map((l, i) => ({ ...l, id: existentes.has(l.id) ? l.id : crypto.randomUUID(), posicion: i }));
      const quedan = new Set(filas.map((f) => f.id));
      for (const id of existentes) if (!quedan.has(id)) await tx`DELETE FROM pagina_links WHERE id = ${id} AND comercio_id = ${comercioId}`;
      for (const f of filas) {
        await tx`
          INSERT INTO pagina_links (id, comercio_id, etiqueta, subtitulo, categoria, url, posicion, activo)
          VALUES (${f.id}, ${comercioId}, ${f.etiqueta}, ${f.subtitulo}, ${f.categoria}, ${f.url}, ${f.posicion}, ${f.activo})
          ON CONFLICT (id) DO UPDATE SET etiqueta = EXCLUDED.etiqueta, subtitulo = EXCLUDED.subtitulo, categoria = EXCLUDED.categoria,
            url = EXCLUDED.url, posicion = EXCLUDED.posicion, activo = EXCLUDED.activo
          WHERE pagina_links.comercio_id = ${comercioId}
        `;
      }
    });
    return { ok: true };
  } catch (e) {
    if (faltaTabla(e)) return { ok: false, error: MSG_FALTA_023 };
    throw e;
  }
}

export type SeccionEntrada = { id?: unknown; nombre?: unknown; activa?: unknown; items?: unknown };

/** Guarda la carta entera (secciones y platos) en una transacción. */
export async function guardarCarta(comercioId: string, secciones: SeccionEntrada[]): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!Array.isArray(secciones) || secciones.length > MAX_SECCIONES) return { ok: false, error: `Máximo ${MAX_SECCIONES} secciones.` };
  const validas: { id: string; nombre: string; activa: boolean; items: (ItemValido & { id: string })[] }[] = [];
  let total = 0;
  for (const s of secciones) {
    const nombre = nombreSeccionValido(s.nombre);
    if (!nombre) return { ok: false, error: "Cada sección necesita un nombre." };
    const itemsEntrada = Array.isArray(s.items) ? (s.items as Record<string, unknown>[]) : [];
    if (itemsEntrada.length > MAX_ITEMS_POR_SECCION) return { ok: false, error: `«${nombre}»: máximo ${MAX_ITEMS_POR_SECCION} platos por sección.` };
    total += itemsEntrada.length;
    const items: (ItemValido & { id: string })[] = [];
    for (const it of itemsEntrada) {
      const r = validarItem(it);
      if (!r.ok) return { ok: false, error: r.error };
      items.push({ id: String(it.id ?? ""), ...r.item });
    }
    validas.push({ id: String(s.id ?? ""), nombre, activa: s.activa !== false, items });
  }
  if (total > MAX_ITEMS_TOTAL) return { ok: false, error: `Máximo ${MAX_ITEMS_TOTAL} platos en total.` };
  try {
    await sql.begin(async (tx) => {
      const secExistentes = new Set((await tx`SELECT id FROM carta_secciones WHERE comercio_id = ${comercioId}`).map((r) => r.id as string));
      const itemExistentes = new Set((await tx`SELECT id FROM carta_items WHERE comercio_id = ${comercioId}`).map((r) => r.id as string));
      const secFinal = validas.map((s, i) => ({ ...s, id: secExistentes.has(s.id) ? s.id : crypto.randomUUID(), posicion: i }));
      const itemsQuedan = new Set<string>();
      const itemsFinal = secFinal.flatMap((s) =>
        s.items.map((it, j) => {
          const id = itemExistentes.has(it.id) && !itemsQuedan.has(it.id) ? it.id : crypto.randomUUID();
          itemsQuedan.add(id);
          return { ...it, id, seccionId: s.id, posicion: j };
        }),
      );
      const secQuedan = new Set(secFinal.map((s) => s.id));
      for (const id of itemExistentes) if (!itemsQuedan.has(id)) await tx`DELETE FROM carta_items WHERE id = ${id} AND comercio_id = ${comercioId}`;
      for (const id of secExistentes) if (!secQuedan.has(id)) await tx`DELETE FROM carta_secciones WHERE id = ${id} AND comercio_id = ${comercioId}`;
      for (const s of secFinal) {
        await tx`
          INSERT INTO carta_secciones (id, comercio_id, nombre, posicion, activa) VALUES (${s.id}, ${comercioId}, ${s.nombre}, ${s.posicion}, ${s.activa})
          ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, posicion = EXCLUDED.posicion, activa = EXCLUDED.activa
          WHERE carta_secciones.comercio_id = ${comercioId}
        `;
      }
      for (const it of itemsFinal) {
        await tx`
          INSERT INTO carta_items (id, seccion_id, comercio_id, nombre, descripcion, precio, disponible, posicion)
          VALUES (${it.id}, ${it.seccionId}, ${comercioId}, ${it.nombre}, ${it.descripcion}, ${it.precio}, ${it.disponible}, ${it.posicion})
          ON CONFLICT (id) DO UPDATE SET seccion_id = EXCLUDED.seccion_id, nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion,
            precio = EXCLUDED.precio, disponible = EXCLUDED.disponible, posicion = EXCLUDED.posicion
          WHERE carta_items.comercio_id = ${comercioId}
        `;
      }
      await tx`UPDATE paginas SET actualizado_en = now() WHERE comercio_id = ${comercioId}`;
    });
    return { ok: true };
  } catch (e) {
    if (faltaTabla(e)) return { ok: false, error: MSG_FALTA_023 };
    throw e;
  }
}

export async function setPaginaPublicada(comercioId: string, publicar: boolean, tituloPorDefecto: string): Promise<void> {
  try {
    await sql`
      INSERT INTO paginas (comercio_id, titulo, publicada_en) VALUES (${comercioId}, ${limpiarTexto(tituloPorDefecto, 45)}, ${publicar ? sql`now()` : null})
      ON CONFLICT (comercio_id) DO UPDATE SET publicada_en = ${publicar ? sql`now()` : null}, actualizado_en = now()
    `;
  } catch (e) {
    if (faltaTabla(e)) throw new Error(MSG_FALTA_023);
    throw e;
  }
}

export async function setTienePagina(comercioId: string, valor: boolean): Promise<void> {
  try {
    await sql`UPDATE comercios SET tiene_pagina = ${valor} WHERE id = ${comercioId}`;
  } catch (e) {
    if (faltaTabla(e)) throw new Error(MSG_FALTA_023);
    throw e;
  }
}

export async function getTienePagina(comercioId: string): Promise<boolean> {
  try {
    const r = await sql`SELECT tiene_pagina FROM comercios WHERE id = ${comercioId}`;
    return r.length > 0 && Boolean(r[0].tiene_pagina);
  } catch (e) {
    if (faltaTabla(e)) return false;
    throw e;
  }
}

// ---------- Visitas y clics ----------

/** Una visita por sesión y comercio cada 30 minutos: recargar la página no suma. */
export async function registrarVista(comercioId: string, origen: string, sesion: string): Promise<void> {
  try {
    const rep = await sql`
      SELECT 1 FROM eventos_pagina WHERE comercio_id = ${comercioId} AND tipo = 'vista' AND sesion = ${sesion}
        AND creado_en > now() - interval '30 minutes' LIMIT 1
    `;
    if (rep.length > 0) return;
    await sql`INSERT INTO eventos_pagina (comercio_id, tipo, origen, sesion) VALUES (${comercioId}, 'vista', ${origen}, ${sesion})`;
  } catch (e) {
    if (!faltaTabla(e)) throw e;
  }
}

/** ¿La página de este comercio está publicada y es visible? Consulta liviana para contar visitas. */
export async function paginaEsPublica(comercioId: string): Promise<boolean> {
  try {
    const f = await sql`
      SELECT 1 FROM comercios co
      JOIN paginas pg ON pg.comercio_id = co.id
      LEFT JOIN comercios padre ON padre.id = co.comercio_padre_id
      WHERE co.id = ${comercioId} AND COALESCE(padre.tiene_pagina, co.tiene_pagina) AND pg.publicada_en IS NOT NULL
        AND co.estado <> 'baja' AND COALESCE(padre.estado, co.estado) <> 'baja'
    `;
    return f.length > 0;
  } catch (e) {
    if (faltaTabla(e)) return false;
    throw e;
  }
}

/** El destino de un botón, solo si está activo y su página es pública. Nunca se redirige a una URL que venga de afuera. */
export async function getDestinoDeLink(linkId: string): Promise<{ comercioId: string; url: string } | null> {
  try {
    const f = await sql`
      SELECT l.comercio_id, l.url
      FROM pagina_links l
      JOIN comercios co ON co.id = l.comercio_id
      JOIN paginas pg ON pg.comercio_id = l.comercio_id
      LEFT JOIN comercios padre ON padre.id = co.comercio_padre_id
      WHERE l.id = ${linkId} AND l.activo AND pg.publicada_en IS NOT NULL AND COALESCE(padre.tiene_pagina, co.tiene_pagina)
        AND co.estado <> 'baja' AND COALESCE(padre.estado, co.estado) <> 'baja'
    `;
    return f.length > 0 ? { comercioId: f[0].comercio_id as string, url: f[0].url as string } : null;
  } catch (e) {
    if (faltaTabla(e)) return null;
    throw e;
  }
}

export async function registrarClic(comercioId: string, linkId: string, origen: string, sesion: string): Promise<void> {
  try {
    await sql`INSERT INTO eventos_pagina (comercio_id, tipo, link_id, origen, sesion) VALUES (${comercioId}, 'clic', ${linkId}, ${origen}, ${sesion})`;
  } catch (e) {
    if (!faltaTabla(e)) throw e;
  }
}

export interface EstadisticasPagina {
  hoy: { vistas: number; clics: number };
  vistas: { actual: number; anterior: number };
  clics: { actual: number; anterior: number };
  /** Visitas de los últimos 30 días que hicieron al menos un clic. */
  vistasConClic30d: number;
  porLink: { linkId: string | null; etiqueta: string | null; categoria: string | null; n: number }[];
  porOrigen: { origen: string; n: number }[];
}

const TZ = "America/Argentina/Cordoba";

export async function getEstadisticasPagina(comercioId: string): Promise<EstadisticasPagina | null> {
  const inicioHoy = sql`(date_trunc('day', now() AT TIME ZONE ${TZ}) AT TIME ZONE ${TZ})`;
  try {
    const [conteos, conClic, porLink, porOrigen] = await Promise.all([
      sql`
        SELECT tipo,
               COUNT(*) FILTER (WHERE creado_en >= ${inicioHoy})::int AS hoy,
               COUNT(*) FILTER (WHERE creado_en > now() - interval '30 days')::int AS actual,
               COUNT(*) FILTER (WHERE creado_en <= now() - interval '30 days')::int AS anterior
        FROM eventos_pagina WHERE comercio_id = ${comercioId} AND creado_en > now() - interval '60 days' GROUP BY tipo
      `,
      sql`
        SELECT COUNT(*)::int AS n FROM eventos_pagina v
        WHERE v.comercio_id = ${comercioId} AND v.tipo = 'vista' AND v.creado_en > now() - interval '30 days' AND v.sesion IS NOT NULL
          AND EXISTS (SELECT 1 FROM eventos_pagina c WHERE c.comercio_id = v.comercio_id AND c.tipo = 'clic' AND c.sesion = v.sesion
                      AND c.creado_en >= v.creado_en AND c.creado_en < v.creado_en + interval '30 minutes')
      `,
      sql`
        SELECT e.link_id, l.etiqueta, l.categoria, COUNT(*)::int AS n
        FROM eventos_pagina e LEFT JOIN pagina_links l ON l.id = e.link_id AND l.comercio_id = e.comercio_id
        WHERE e.comercio_id = ${comercioId} AND e.tipo = 'clic' AND e.creado_en > now() - interval '30 days'
        GROUP BY e.link_id, l.etiqueta, l.categoria ORDER BY n DESC LIMIT 10
      `,
      sql`
        SELECT origen, COUNT(*)::int AS n FROM eventos_pagina
        WHERE comercio_id = ${comercioId} AND tipo = 'vista' AND creado_en > now() - interval '30 days' GROUP BY origen
      `,
    ]);
    const tipo = (t: string) => conteos.find((c) => c.tipo === t);
    const num = (t: string, campo: "hoy" | "actual" | "anterior") => Number(tipo(t)?.[campo] ?? 0);
    const base = new Map<string, number>();
    for (const o of porOrigen) base.set(origenBase(o.origen as string), (base.get(origenBase(o.origen as string)) ?? 0) + Number(o.n));
    return {
      hoy: { vistas: num("vista", "hoy"), clics: num("clic", "hoy") },
      vistas: { actual: num("vista", "actual"), anterior: num("vista", "anterior") },
      clics: { actual: num("clic", "actual"), anterior: num("clic", "anterior") },
      vistasConClic30d: Number(conClic[0]?.n ?? 0),
      porLink: porLink.map((r) => ({ linkId: (r.link_id as string) ?? null, etiqueta: (r.etiqueta as string) ?? null, categoria: (r.categoria as string) ?? null, n: Number(r.n) })),
      porOrigen: [...base.entries()].map(([origen, n]) => ({ origen, n })).sort((a, b) => b.n - a.n),
    };
  } catch (e) {
    if (faltaTabla(e)) return null;
    throw e;
  }
}
