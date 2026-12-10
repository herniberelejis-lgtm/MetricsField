import type { TipoMisionLoyalty } from "@/lib/types";
import { etiquetaMision } from "@/lib/loyalty-misiones";

// El historial de un socio: a qué se debe cada sello (o punto). Puro y sin base, para poder
// probarlo sin Postgres. La consulta vive en lib/db/loyalty.ts y entrega filas crudas; acá se
// convierten en frases que entiende el dueño, el cajero y el propio cliente.

export type TipoMovimiento = "compra" | "mision" | "referido" | "canje" | "bienvenida" | "visita" | "deshecho" | "premio_deshecho" | "ajuste";

/** Una fila del libro de puntos con lo que hace falta para explicarla. */
export interface MovimientoCrudo {
  id: number;
  motivo: string;
  delta: number;
  idemClave: string;
  creadoEn: string;
  /** Quién lo cargó (mail del cajero). Solo se llena para el personal del local. */
  actor: string;
  misionTipo: TipoMisionLoyalty | null;
  misionUrl: string | null;
  /** Nombre del premio, si el movimiento es un canje. */
  premio: string | null;
}

export interface MovimientoVista {
  id: number;
  fecha: string;
  tipo: TipoMovimiento;
  titulo: string;
  detalle: string;
  /** "+2 sellos", "−8 sellos", "+20 puntos". */
  cantidad: string;
  suma: boolean;
  /** Mail de quien lo cargó, solo para el personal. Vacío para el cliente. */
  actor: string;
}

export function tipoDeMovimiento(m: Pick<MovimientoCrudo, "motivo" | "idemClave">): TipoMovimiento {
  switch (m.motivo) {
    case "compra":
      return "compra";
    case "mision":
      return "mision";
    case "referido":
      return "referido";
    case "canje":
      return "canje";
    case "bienvenida":
      return "bienvenida";
    case "visita":
      return "visita";
    case "ajuste_manual":
      if (m.idemClave.startsWith("deshacer-premio:")) return "premio_deshecho";
      return m.idemClave.startsWith("deshacer:") ? "deshecho" : "ajuste";
    default:
      return "ajuste";
  }
}

/** "+2 sellos" cuando la tarjeta es de sellos y el movimiento es de sellos enteros; si no, en puntos. */
export function cantidadDelMovimiento(delta: number, puntosPorVisita: number, enSellos: boolean): string {
  const signo = delta < 0 ? "−" : "+";
  const abs = Math.abs(delta);
  const pv = Math.max(1, Math.floor(puntosPorVisita) || 1);
  if (enSellos && abs % pv === 0) {
    const n = abs / pv;
    return `${signo}${n} ${n === 1 ? "sello" : "sellos"}`;
  }
  return `${signo}${abs} ${abs === 1 ? "punto" : "puntos"}`;
}

export function describirMovimiento(m: MovimientoCrudo, opciones: { puntosPorVisita: number; enSellos: boolean }): MovimientoVista {
  const tipo = tipoDeMovimiento(m);
  let titulo: string;
  let detalle = "";
  switch (tipo) {
    case "compra":
      titulo = "Compra en el local";
      detalle = "El local te sumó el sello al escanear tu tarjeta.";
      break;
    case "mision":
      titulo = m.misionTipo ? `Misión: ${etiquetaMision({ tipo: m.misionTipo, url: m.misionUrl ?? "" })}` : "Misión cumplida";
      detalle = "El local confirmó que la hiciste.";
      break;
    case "referido":
      titulo = "Invitaste a un amigo";
      detalle = "Tu amigo se sumó al club con tu link.";
      break;
    case "canje":
      titulo = m.premio ? `Premio entregado: ${m.premio}` : "Premio entregado";
      detalle = "Se descontaron de tu tarjeta al entregártelo.";
      break;
    case "bienvenida":
      titulo = "Bienvenida al club";
      break;
    case "visita":
      titulo = "Visita";
      break;
    case "deshecho":
      titulo = "Operación corregida";
      detalle = "El local deshizo una compra que se había cargado por error.";
      break;
    case "premio_deshecho":
      titulo = "Premio corregido";
      detalle = "El local deshizo un premio que se había entregado por error y te devolvió los sellos.";
      break;
    default:
      titulo = "Ajuste del local";
  }
  return {
    id: m.id,
    fecha: m.creadoEn,
    tipo,
    titulo,
    detalle,
    cantidad: cantidadDelMovimiento(m.delta, opciones.puntosPorVisita, opciones.enSellos),
    suma: m.delta >= 0,
    actor: m.actor,
  };
}
