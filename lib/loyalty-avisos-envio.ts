import "server-only";
import { comercioConLoyalty, walletGoogleConfigurado } from "@/lib/loyalty";
import { getBeneficios, getMembresiaPorId, getSeguimientoSocios, registrarEventoLoyalty } from "@/lib/db/loyalty";
import { contarAvisosLocal7d, getHistorialAvisos, getUltimoAvisoPorSegmento, registrarAviso } from "@/lib/db/avisos";
import { getAjustesClub, getComerciosConExtranamos } from "@/lib/db/club-ajustes";
import { SEGMENTO_EXTRANAMOS, elegiblesExtranamos, textoExtranamos } from "@/lib/loyalty-automaticos";
import { dispositivosDeMembresias, marcarPasesAppleDeMembresias } from "@/lib/db/apple";
import { clasificarSocios } from "@/lib/loyalty-seguimiento";
import { avisarADispositivos } from "@/lib/wallet/apple-aviso";
import { credencialesApple } from "@/lib/wallet/apple";
import { enviarAvisoConNotificacion } from "@/lib/wallet/google";
import {
  SEGMENTOS_AVISO,
  armarAudiencia,
  enHorarioDeAvisos,
  puedeEnviarAviso,
  segmentoAvisoValido,
  validarTextoAviso,
  venceElAviso,
  type ResultadoAudiencia,
  type SegmentoAviso,
} from "@/lib/loyalty-avisos";

// Envío de avisos del club por la Wallet. Apagado hasta que se cargue LOYALTY_AVISOS_HABILITADOS=true
// (hace falta la revisión legal del texto de consentimiento y de los avisos antes de mandar el primero).
//
// El orden importa: (1) se validan el texto, el horario y el tope del local; (2) se arma la audiencia
// con quienes aceptaron promociones; (3) se REGISTRA el aviso en la base —ahí se vuelven a aplicar el
// consentimiento y los topes por socio, con candado—; (4) recién con los socios que quedaron adentro se
// avisa a Apple y a Google. Si falla el paso 4 el aviso queda registrado y el pase lo muestra igual la
// próxima vez que se actualice: nunca se manda dos veces ni se manda a alguien que no corresponde.

export function avisosHabilitados(): boolean {
  return process.env.LOYALTY_AVISOS_HABILITADOS === "true";
}

export type OpcionAudiencia = { id: SegmentoAviso; titulo: string; descripcion: string; podrianRecibir: number; enSegmento: number };

/** Cuántos socios podrían recibir un aviso en cada grupo, hoy. Es una vista previa: el envío vuelve a calcular. */
export async function audienciasPosibles(comercioId: string, ahora = Date.now()): Promise<OpcionAudiencia[]> {
  const base = await prepararAudiencia(comercioId, ahora);
  return SEGMENTOS_AVISO.map((s) => {
    const a = armarAudiencia({ ...base, segmento: s.id, ahora });
    return { id: s.id, titulo: s.titulo, descripcion: s.descripcion, podrianRecibir: a.destinatarios.length, enSegmento: a.enSegmento };
  });
}

async function prepararAudiencia(comercioId: string, ahora: number) {
  const ctx = await comercioConLoyalty(comercioId);
  if (!ctx) throw new Error("Este local no tiene el club de beneficios activo.");
  const [socios, beneficios, historial] = await Promise.all([getSeguimientoSocios(comercioId), getBeneficios(comercioId, true), getHistorialAvisos(comercioId)]);
  const pv = Math.max(1, ctx.programa.puntosPorVisita);
  const costo = beneficios[0]?.costoPuntos ?? 0;
  const meta = costo > 0 ? Math.ceil(costo / pv) : 0;
  const segmentos = clasificarSocios(socios, { meta, puntosPorVisita: pv, ahora });
  return { socios, segmentos, historial, nombre: ctx.comercio.nombre };
}

export type ResultadoEnvioAviso =
  | { ok: true; destinatarios: number; apple: number; google: number; afuera: ResultadoAudiencia["afuera"] }
  | { ok: false; error: string };

export async function enviarAvisoDelClub(args: {
  comercioId: string;
  texto: unknown;
  segmento: unknown;
  actor: string;
  ahora?: number;
}): Promise<ResultadoEnvioAviso> {
  const ahora = args.ahora ?? Date.now();
  if (!avisosHabilitados()) return { ok: false, error: "Los avisos todavía no están habilitados." };
  const segmento = segmentoAvisoValido(args.segmento);
  if (!segmento) return { ok: false, error: "Elegí a quiénes mandárselo." };
  const texto = validarTextoAviso(args.texto);
  if (!texto.ok) return texto;
  const puede = puedeEnviarAviso({ ahora, enviadosLocal7d: await contarAvisosLocal7d(args.comercioId) });
  if (!puede.ok) return puede;

  const base = await prepararAudiencia(args.comercioId, ahora);
  const audiencia = armarAudiencia({ socios: base.socios, segmentos: base.segmentos, segmento, historial: base.historial, ahora });
  const registro = await registrarAviso({
    comercioId: args.comercioId,
    texto: texto.texto,
    segmento,
    creadoPor: args.actor,
    membresiaIds: audiencia.destinatarios,
    venceEn: venceElAviso(ahora),
  });
  if (!registro.ok) {
    await registrarEventoLoyalty({ comercioId: args.comercioId, tipo: "aviso_rechazado", detalle: segmento }).catch(() => {});
    return registro;
  }
  await registrarEventoLoyalty({ comercioId: args.comercioId, tipo: "aviso_enviado", detalle: `${registro.avisoId}:${segmento}:${registro.membresiaIds.length}` }).catch(() => {});

  // Después del registro todo es best-effort: ya quedó asentado a quién le corresponde.
  const [apple, google] = await Promise.all([
    avisarAApple(args.comercioId, registro.membresiaIds),
    avisarAGoogle(base.nombre, texto.texto, registro.membresiaIds),
  ]);
  return { ok: true, destinatarios: registro.membresiaIds.length, apple, google, afuera: audiencia.afuera };
}

// ---------- "Te extrañamos" (automático, los lunes) ----------
// Lo dispara el cron de los lunes a las 9 de Córdoba (app/api/cron/resumen-semanal): el plan de Vercel
// limita los crons y el diario corre de madrugada, fuera del horario de avisos. Sigue las mismas reglas
// que un aviso del dueño: flag global, solo a quien aceptó promociones y los topes por socio (los vuelve a
// aplicar la base al registrar). No gasta el cupo semanal del dueño.

export type ResultadoExtranamos = { comercioId: string; destinatarios: number } | { comercioId: string; omitido: string };

export async function enviarExtranamosDelLocal(comercioId: string, ahora = Date.now()): Promise<ResultadoExtranamos> {
  if (!avisosHabilitados()) return { comercioId, omitido: "avisos apagados" };
  if (!enHorarioDeAvisos(ahora)) return { comercioId, omitido: "fuera de horario" };
  const ajustes = await getAjustesClub(comercioId);
  if (!ajustes.avisoExtranamos) return { comercioId, omitido: "apagado en el local" };
  const ctx = await comercioConLoyalty(comercioId);
  if (!ctx) return { comercioId, omitido: "club inactivo" };

  const [socios, ultimos] = await Promise.all([getSeguimientoSocios(comercioId), getUltimoAvisoPorSegmento(comercioId, SEGMENTO_EXTRANAMOS)]);
  const elegidos = elegiblesExtranamos(socios, ultimos, ahora);
  if (elegidos.length === 0) return { comercioId, destinatarios: 0 };
  const texto = textoExtranamos(ctx.comercio.nombre);
  const registro = await registrarAviso({
    comercioId,
    texto,
    segmento: SEGMENTO_EXTRANAMOS,
    creadoPor: "automático",
    membresiaIds: elegidos,
    venceEn: venceElAviso(ahora),
  });
  // Sin nadie que pase los topes por socio no es un error: no se registra nada y listo.
  if (!registro.ok) return { comercioId, destinatarios: 0 };
  await registrarEventoLoyalty({ comercioId, tipo: "aviso_enviado", detalle: `${registro.avisoId}:${SEGMENTO_EXTRANAMOS}:${registro.membresiaIds.length}` }).catch(() => {});
  await Promise.all([avisarAApple(comercioId, registro.membresiaIds), avisarAGoogle(ctx.comercio.nombre, texto, registro.membresiaIds)]);
  return { comercioId, destinatarios: registro.membresiaIds.length };
}

/** Todos los locales que prendieron el "te extrañamos", uno por uno; la falla de uno no frena a los demás. */
export async function enviarExtranamosDeTodos(ahora = Date.now()): Promise<ResultadoExtranamos[]> {
  if (!avisosHabilitados()) return [];
  const out: ResultadoExtranamos[] = [];
  for (const id of await getComerciosConExtranamos()) {
    try {
      out.push(await enviarExtranamosDelLocal(id, ahora));
    } catch (e) {
      console.error("avisos: falló el te extrañamos de un local:", e instanceof Error ? e.message : e);
      out.push({ comercioId: id, omitido: "error" });
    }
  }
  return out;
}

function appleConfigurado(): boolean {
  try {
    credencialesApple();
    return true;
  } catch {
    return false;
  }
}

/** Marca los pases como modificados y avisa a los celulares. Devuelve a cuántos celulares llegó el aviso. */
async function avisarAApple(comercioId: string, membresiaIds: string[]): Promise<number> {
  if (!appleConfigurado()) return 0;
  try {
    const ids = await marcarPasesAppleDeMembresias(comercioId, membresiaIds);
    const dispositivos = await dispositivosDeMembresias(ids);
    const r = await avisarADispositivos(dispositivos);
    return r.enviados;
  } catch (e) {
    console.error("avisos: no se pudo avisar a Apple:", e instanceof Error ? e.message : e);
    return 0;
  }
}

const EN_PARALELO_GOOGLE = 5;

/** Un mensaje con notificación en cada tarjeta de Google. Google permite 3 por tarjeta cada 24 horas; con los
 * topes de acá nunca nos acercamos. Cada falla se cuenta y se sigue con la siguiente. */
async function avisarAGoogle(nombreLocal: string, texto: string, membresiaIds: string[]): Promise<number> {
  if (!walletGoogleConfigurado()) return 0;
  let ok = 0;
  const cola = [...membresiaIds];
  const trabajador = async () => {
    for (let id = cola.shift(); id !== undefined; id = cola.shift()) {
      try {
        const m = await getMembresiaPorId(id);
        if (!m?.googleObjectId) continue;
        await enviarAvisoConNotificacion(m.googleObjectId, { header: nombreLocal, body: texto });
        ok++;
      } catch (e) {
        console.error("avisos: no se pudo avisar en Google:", e instanceof Error ? e.message : e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(EN_PARALELO_GOOGLE, cola.length) }, trabajador));
  return ok;
}
