// Seguimiento del club: cómo vienen los socios, cada cuánto vuelven y a quiénes
// conviene hablarles. Puro y sin base (se testea solo): las consultas traen los
// datos crudos de cada socio y acá se los clasifica.
//
// Los segmentos sirven para saber a quién hablarle y son la base de los avisos del club
// (lib/loyalty-avisos.ts). Quien dijo que no a las promociones aparece marcado
// (`aceptaPromos: false`) y nunca recibe un aviso: la pantalla se lo aclara al dueño.

export type SocioSeguimiento = {
  membresiaId: string;
  nombre: string;
  telefono: string;
  /** ISO. Cuándo se sumó al club. */
  alta: string;
  /** Suma del ledger (puntos). */
  saldo: number;
  /** Cantidad de visitas reales (taps del cartel que sumaron). */
  visitas: number;
  /** ISO de la última visita, o null si nunca visitó. */
  ultimaVisita: string | null;
  aceptaPromos: boolean;
};

export type IdSegmento = "cerca" | "riesgo" | "nuevos" | "mejores";

export type FilaSegmento = SocioSeguimiento & { sellos: number; faltan: number; diasSinVenir: number | null };

export type Segmento = { id: IdSegmento; titulo: string; criterio: string; socios: FilaSegmento[] };

export const DIAS_EN_RIESGO = 30;
export const DIAS_NUEVO = 7;
export const VISITAS_MEJOR_CLIENTE = 8;
/** Cuántos sellos de distancia se considera "cerca del premio". */
export const SELLOS_CERCA = 2;

const DIA_MS = 24 * 60 * 60 * 1000;

function dias(desdeIso: string | null, ahora: number): number | null {
  if (!desdeIso) return null;
  const t = new Date(desdeIso).getTime();
  return Number.isFinite(t) ? Math.floor((ahora - t) / DIA_MS) : null;
}

/** Arma los cuatro segmentos. Un socio puede estar en más de uno. `meta` es la
 * cantidad de sellos del premio (0 = no hay premio cargado: no hay "cerca"). */
export function clasificarSocios(
  socios: SocioSeguimiento[],
  opciones: { meta: number; puntosPorVisita: number; ahora?: number },
): Segmento[] {
  const ahora = opciones.ahora ?? Date.now();
  const pv = Math.max(1, opciones.puntosPorVisita);
  const meta = Math.max(0, opciones.meta);
  const filas: FilaSegmento[] = socios.map((s) => {
    const sellos = meta > 0 ? Math.min(meta, Math.floor(Math.max(0, s.saldo) / pv)) : 0;
    return { ...s, sellos, faltan: meta > 0 ? meta - sellos : 0, diasSinVenir: dias(s.ultimaVisita, ahora) };
  });

  const cerca = filas.filter((f) => meta > 0 && f.faltan >= 1 && f.faltan <= SELLOS_CERCA).sort((a, b) => a.faltan - b.faltan || a.nombre.localeCompare(b.nombre, "es"));
  const riesgo = filas
    .filter((f) => f.visitas >= 2 && f.diasSinVenir !== null && f.diasSinVenir > DIAS_EN_RIESGO)
    .sort((a, b) => (b.diasSinVenir ?? 0) - (a.diasSinVenir ?? 0));
  const nuevos = filas.filter((f) => (dias(f.alta, ahora) ?? Infinity) < DIAS_NUEVO).sort((a, b) => b.alta.localeCompare(a.alta));
  const mejores = filas.filter((f) => f.visitas >= VISITAS_MEJOR_CLIENTE).sort((a, b) => b.visitas - a.visitas);

  return [
    { id: "cerca", titulo: "Cerca del premio", criterio: "Les falta uno o dos sellos", socios: cerca },
    { id: "riesgo", titulo: "En riesgo", criterio: `Venían seguido y no vienen hace más de ${DIAS_EN_RIESGO} días`, socios: riesgo },
    { id: "nuevos", titulo: "Nuevos de la semana", criterio: `Se sumaron hace menos de ${DIAS_NUEVO} días`, socios: nuevos },
    { id: "mejores", titulo: "Mejores clientes", criterio: `${VISITAS_MEJOR_CLIENTE} o más visitas`, socios: mejores },
  ];
}

export type CuboFrecuencia = { etiqueta: string; socios: number };

/** Socios agrupados por cuántas veces visitaron: 1, 2 a 3, 4 a 7, 8 o más.
 * Quien tiene 0 visitas (solo se registró) no entra: todavía no es "frecuencia". */
export function cubosFrecuencia(visitasPorSocio: number[]): CuboFrecuencia[] {
  const c = { uno: 0, dos: 0, cuatro: 0, ocho: 0 };
  for (const v of visitasPorSocio) {
    if (v >= 8) c.ocho++;
    else if (v >= 4) c.cuatro++;
    else if (v >= 2) c.dos++;
    else if (v === 1) c.uno++;
  }
  return [
    { etiqueta: "1 vez", socios: c.uno },
    { etiqueta: "2 a 3", socios: c.dos },
    { etiqueta: "4 a 7", socios: c.cuatro },
    { etiqueta: "8 o más", socios: c.ocho },
  ];
}

/** Ancho de barra (0 a 100) de cada valor respecto del mayor. Con todo en cero, todo en cero. */
export function anchos(valores: number[]): number[] {
  const max = Math.max(0, ...valores);
  return valores.map((v) => (max > 0 ? Math.round((Math.max(0, v) / max) * 100) : 0));
}

/** "37 %" o "—" si no hay base para comparar (nunca "+100 %" desde cero). */
export function porcentaje(parte: number, total: number): string {
  return total > 0 ? `${Math.round((parte / total) * 100)} %` : "—";
}

/** Texto de "hace N días" para la lista de socios. */
export function haceCuanto(diasSinVenir: number | null): string {
  if (diasSinVenir === null) return "nunca";
  if (diasSinVenir <= 0) return "hoy";
  if (diasSinVenir === 1) return "ayer";
  return `hace ${diasSinVenir} días`;
}

/** Los mejores clientes por cantidad de visitas (desempata la visita más reciente). Solo quien vino al menos
 * una vez. Sin teléfono: es para que el dueño los reconozca, no para contactarlos (eso está en los segmentos). */
export function topClientes(socios: SocioSeguimiento[], n = 10): { membresiaId: string; nombre: string; visitas: number; ultimaVisita: string | null }[] {
  const t = (iso: string | null) => (iso ? new Date(iso).getTime() || 0 : 0);
  return socios
    .filter((s) => s.visitas > 0)
    .sort((a, b) => b.visitas - a.visitas || t(b.ultimaVisita) - t(a.ultimaVisita) || a.nombre.localeCompare(b.nombre))
    .slice(0, n)
    .map((s) => ({ membresiaId: s.membresiaId, nombre: s.nombre, visitas: s.visitas, ultimaVisita: s.ultimaVisita }));
}

/** Quiénes vinieron en los últimos 30 días: socios nuevos (se sumaron en esos 30 días) contra recurrentes
 * (ya eran socios antes y volvieron). Es lo que muestra si el club trae gente nueva o hace volver a la de siempre. */
export function nuevosVsRecurrentes(socios: SocioSeguimiento[], ahora = Date.now()): { nuevos: number; recurrentes: number } {
  const desde = ahora - 30 * DIA_MS;
  let nuevos = 0;
  let recurrentes = 0;
  for (const s of socios) {
    const alta = new Date(s.alta).getTime();
    if (Number.isFinite(alta) && alta >= desde) {
      nuevos++;
      continue;
    }
    const ultima = s.ultimaVisita ? new Date(s.ultimaVisita).getTime() : NaN;
    if (s.visitas > 0 && Number.isFinite(ultima) && ultima >= desde) recurrentes++;
  }
  return { nuevos, recurrentes };
}
