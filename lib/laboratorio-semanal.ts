import "server-only";
import { unstable_cache } from "next/cache";
import { cargarEntradasLaboratorio } from "@/lib/db";
import { cruceGlobal, laboratorioComercio, type Cruce, type LabComercio } from "@/lib/laboratorio";

// El laboratorio lee TODOS los toques al cartel de TODOS los comercios (unos 57 bytes por toque: con 100.000
// toques son ~5,7 MB de la base en cada visita). Es una herramienta del equipo y no necesita estar al segundo,
// así que el resultado ya calculado se guarda una semana y se recalcula solo si alguien aprieta "Actualizar ahora".
// Lo que se guarda es el RESULTADO (unos pocos KB), no los toques: la caché de Next no guarda valores de más de 2 MB.

export const ETIQUETA_LABORATORIO = "laboratorio";
export const SEMANA_EN_SEGUNDOS = 7 * 24 * 3600;

export interface LaboratorioCalculado {
  /** Cuándo se calculó (ISO). */
  generadoEn: string;
  global: Cruce;
  labs: LabComercio[];
}

/** Carga, calcula y ordena. Sin caché: lo usa la versión semanal y los tests. */
export async function calcularLaboratorio(ahora = new Date()): Promise<LaboratorioCalculado> {
  const entradas = await cargarEntradasLaboratorio();
  const labs = entradas
    .filter((e) => e.diarias.length > 0 || e.toques.length > 0)
    .map(laboratorioComercio)
    .sort((a, b) => b.diasConDatos - a.diasConDatos || a.nombre.localeCompare(b.nombre));
  return { generadoEn: ahora.toISOString(), global: cruceGlobal(entradas), labs };
}

/** El laboratorio de la semana: lee la base una vez por semana o cuando se pide actualizarlo. */
export const laboratorioDeLaSemana = unstable_cache(() => calcularLaboratorio(), ["laboratorio-v1"], {
  revalidate: SEMANA_EN_SEGUNDOS,
  tags: [ETIQUETA_LABORATORIO],
});
