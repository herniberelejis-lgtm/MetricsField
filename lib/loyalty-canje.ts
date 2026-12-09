// Qué le dice la Caja al cajero antes de entregar un premio: si es el primero del socio, si ya
// canjeó otros, y si hay algo raro que conviene mirar dos veces. Puro y sin base, para poder
// probarlo sin Postgres. Los topes duros (cuántos premios por día) están en lib/loyalty-caja.ts;
// esto es el aviso al humano que tiene adelante a la persona.

export interface ResumenCanjesSocio {
  /** Premios que ya se le entregaron alguna vez en este local. */
  total: number;
  /** Premios entregados hoy (hora de Córdoba). */
  hoy: number;
  /** Cuándo fue el último, o null si nunca. */
  ultimoEn: string | null;
  ultimoPremio: string | null;
  /** Cuándo se registró en el club. */
  socioDesde: string;
}

export interface AvisoCanje {
  /** "info" es contexto; "atencion" pide mirar con cuidado antes de entregar. */
  nivel: "info" | "atencion";
  texto: string;
}

export interface EvaluacionCanje {
  avisos: AvisoCanje[];
  /** Con algo de nivel "atencion", la pantalla pide una confirmación extra explícita. */
  pideConfirmacionExtra: boolean;
}

const HORA = 3_600_000;

/** "hace 3 horas", "hace 2 días": lo bastante preciso para decidir, sin fechas largas. */
export function haceCuanto(iso: string, ahora: number): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "hace un tiempo";
  const horas = Math.max(0, (ahora - t) / HORA);
  if (horas < 1) return "hace menos de una hora";
  if (horas < 24) {
    const h = Math.floor(horas);
    return `hace ${h} ${h === 1 ? "hora" : "horas"}`;
  }
  const d = Math.floor(horas / 24);
  return `hace ${d} ${d === 1 ? "día" : "días"}`;
}

/** Una cuenta que se registró hace poco y ya quiere cobrar un premio es la señal clásica de una
 * cuenta armada para cobrar: se avisa, no se bloquea (puede ser un cliente real que vino a probar). */
export const HORAS_CUENTA_NUEVA = 24;

export function evaluarCanje(resumen: ResumenCanjesSocio, ahora: number): EvaluacionCanje {
  const avisos: AvisoCanje[] = [];

  if (resumen.total === 0) {
    avisos.push({ nivel: "info", texto: "Es el primer premio de este socio." });
  } else {
    const ultimo = resumen.ultimoEn ? ` El último fue ${haceCuanto(resumen.ultimoEn, ahora)}${resumen.ultimoPremio ? ` (${resumen.ultimoPremio})` : ""}.` : "";
    avisos.push({ nivel: "info", texto: `Ya canjeó ${resumen.total} ${resumen.total === 1 ? "premio" : "premios"}.${ultimo}` });
  }

  if (resumen.hoy > 0) {
    avisos.push({ nivel: "atencion", texto: `Ya se le entregó ${resumen.hoy === 1 ? "un premio" : `${resumen.hoy} premios`} hoy. Confirmá que es otra compra.` });
  } else if (resumen.ultimoEn) {
    const t = new Date(resumen.ultimoEn).getTime();
    if (Number.isFinite(t) && ahora - t < 24 * HORA) {
      avisos.push({ nivel: "atencion", texto: `El último premio se entregó ${haceCuanto(resumen.ultimoEn, ahora)}.` });
    }
  }

  const desde = new Date(resumen.socioDesde).getTime();
  if (Number.isFinite(desde) && ahora - desde < HORAS_CUENTA_NUEVA * HORA) {
    avisos.push({ nivel: "atencion", texto: `Cuenta nueva: se registró ${haceCuanto(resumen.socioDesde, ahora)}. Verificá que sea la persona de la tarjeta.` });
  }

  return { avisos, pideConfirmacionExtra: avisos.some((a) => a.nivel === "atencion") };
}
