// Modelo de dominio del dashboard de la agencia (NFC + GEO) — Córdoba.
// Refleja las entidades del documento de proyecto: clientes, reseñas,
// métricas de la ficha de Google, citaciones en IA (GEO) y reportes mensuales.

export type Plan = "Base" | "Premium";

export type EstadoCliente = "activo" | "pausado" | "prospecto" | "baja";

export type Zona =
  | "Güemes"
  | "Nueva Córdoba"
  | "Alberdi"
  | "General Paz"
  | "Cerro de las Rosas"
  | "Otra";

export type Rubro =
  | "Peluquería / Barbería"
  | "Restaurante / Bar"
  | "Clínica / Consultorio"
  | "Taller mecánico"
  | "Veterinaria"
  | "Gimnasio"
  | "Estética"
  | "Otro";

/** Formatos de producto físico NFC (sección 3 del proyecto). */
export type FormatoNFC = "Sticker" | "Tarjeta PVC" | "Standee" | "Pack completo";

/** Una venta de producto físico NFC asociada a un cliente. */
export interface VentaNFC {
  formato: FormatoNFC;
  cantidad: number;
  precioUnitario: number; // ARS
  fecha: string; // ISO
}

/** Snapshot mensual de métricas de un cliente. */
export interface MetricaMensual {
  mes: string; // "2026-06"
  resenasNuevas: number;
  resenasTotal: number;
  ratingPromedio: number; // 1..5
  /** No se sabe cuántas reseñas nuevas hubo ese mes (ver lib/historico.ts).
   * No es columna de la base: lo marca el saneado del portal. */
  nuevasSinDato?: boolean;
  visitasPerfil: number;
  llamadas: number;
  clicsComoLlegar: number;
  // Solo Premium — citaciones en motores de IA (GEO)
  citasChatGPT?: number;
  citasCopilot?: number;
  citasPerplexity?: number;
}

export interface Cliente {
  id: string;
  /** Código privado con el que el cliente accede a su portal (/portal/[codigo]). */
  codigoAcceso: string;
  nombre: string;
  rubro: Rubro;
  zona: Zona;
  plan: Plan;
  estado: EstadoCliente;
  contacto: string; // WhatsApp / teléfono
  fechaAlta: string; // ISO
  googleReviewUrl: string;
  busquedaClave: string; // p.ej. "peluquería en Nueva Córdoba"
  fee: number; // abono mensual ARS
  tonoMarca: TonoMarca;
  ventasNFC: VentaNFC[];
  historico: MetricaMensual[]; // ordenado ascendente por mes
  googlePlaceId: string;
  /** Resource name de la ficha en Business Profile ("locations/…") — se
   * vincula solo en la primera sincronización de rendimiento. */
  googleLocation: string;
  /** Rating y reseñas traídos automático por Places API — null si nunca sincronizó. */
  ratingGoogle: number | null;
  resenasGoogle: number | null;
  googleSyncEn: string | null;
  /** Cuándo el CLIENTE conectó su propia cuenta de Google (Business Profile),
   * desde su portal — null si todavía no conectó. Mientras la app de Taply
   * no esté verificada por Google, esa autorización expira ~7 días después
   * y hay que reconectar. No incluye el refresh token (eso vive solo en la
   * base, nunca se manda al cliente). */
  googleConectadoEn: string | null;
  /** Responder solas las reseñas positivas (sin que nadie las apruebe a
   * mano) apenas Google apruebe el acceso a la Reviews API — ver
   * lib/google-reviews.ts. El cliente elige esto desde su portal. */
  autoResponderPositivas: boolean;
  /** A partir de cuántas estrellas se considera "positiva" para responder sola. */
  autoResponderUmbral: 4 | 5;
  /** Última vez que se trajeron reseñas nuevas desde la Reviews API — null
   * si nunca sincronizó (hoy siempre, hasta que Google apruebe el acceso). */
  resenasSyncEn: string | null;
  /** A dónde mandar la alerta de reseña/queja mala y el resumen mensual.
   * Vacío = no se manda nada — nunca se asume un email por default. */
  emailNotificaciones: string;
  /** Multi-sucursal: null = esta fila es una cuenta (un solo local, el caso
   * de siempre). No-null = esta fila es una sucursal que cuelga de la
   * cuenta con ese id. Los campos de cuenta (codigoAcceso, plan, fee,
   * contacto, tonoMarca, emailNotificaciones, autoResponder*) de una
   * sucursal se ignoran — siempre se leen de la raíz vía resolverCuenta()
   * en lib/db.ts. */
  comercioPadreId: string | null;
}

/** Tono usado por el generador de respuestas sugeridas (lib/respuestas.ts). */
export type TonoMarca = "cercano" | "formal";

/** Utilidades derivadas. */
export function metricaActual(c: Cliente): MetricaMensual | undefined {
  return c.historico[c.historico.length - 1];
}

export function metricaAnterior(c: Cliente): MetricaMensual | undefined {
  return c.historico[c.historico.length - 2];
}

export function citasIA(m?: MetricaMensual): number {
  if (!m) return 0;
  return (m.citasChatGPT ?? 0) + (m.citasCopilot ?? 0) + (m.citasPerplexity ?? 0);
}

export function ingresoNFC(c: Cliente): number {
  return c.ventasNFC.reduce((acc, v) => acc + v.cantidad * v.precioUnitario, 0);
}

// ---------- Fase 1+: captación, CRM, SEO/GEO ----------
// "comercio" en la base de datos es el mismo concepto que "Cliente" acá.

export type DestinoLink = "resena" | "menu" | "instagram" | "promo" | "url_custom" | "loyalty" | "pagina";

/** Qué soporte físico usa este link: chip NFC, sticker/impreso con QR, o un
 * standee que trae los dos apuntando al mismo lugar. Sirve para saber, sin
 * abrir cada uno, cuántos QR y cuántos NFC tiene un local instalados. */
export type TipoSoporte = "nfc" | "qr" | "ambos";

export interface LinkNFC {
  id: string; // slug corto: taply.app/t/<id> — FIJO desde que se imprime, nunca cambia
  /** null = pieza libre en el inventario de hardware, todavía sin asignar
   * a ningún cliente (se generó en lote antes de saber a quién le toca). */
  comercioId: string | null;
  etiqueta: string; // dónde/quién lo usa: "Mesa 4", "Mozo Juan", "Caja"... vacío mientras está libre
  tipo: TipoSoporte;
  /** Tanda de fabricación/pedido a la que pertenece — útil para saber qué
   * pedido a China corresponde a cada pieza. */
  lote: string;
  /** Etiqueta descriptiva de para qué se usa la pieza — no condiciona el
   * redirect (ver urlDestino). */
  destino: DestinoLink;
  /** Si tiene valor, el cartel manda SIEMPRE ahí, sin importar `destino`
   * (incluido 'resena'). null/vacío = manda a `Cliente.googleReviewUrl`. */
  urlDestino: string | null;
  activo: boolean;
  /** true = el propio comprador la activó desde /t/<id> (canal Mercado
   * Libre: hardware suelto, sin agencia ni portal) — comercioId sigue NULL
   * para siempre en estas piezas. false para todo lo demás: inventario
   * libre sin activar, o piezas del modelo de agencia con comercioId. */
  autogestionado: boolean;
  /** Solo con autogestionado=true: nombre elegido por el comprador al
   * activar su pieza. Vacío en cualquier otro caso. */
  nombreNegocio: string;
  /** Tarjeta NFC personal de un empleado (ej. "Juan Pérez") — vacío si es
   * una tarjeta de mostrador/mesa, no personal. Se usa para buscar
   * menciones de ese nombre en el texto de las reseñas (lib/empleados.ts);
   * Google no permite atribuir una reseña puntual a un tap puntual, así
   * que esto es una señal de menciones, no una atribución exacta. */
  nombreEmpleado: string;
  /** Solo autogestionadas (migración 019): el lugar de Google que eligió el
   * comprador al activarla; null si pegó el link a mano. */
  googlePlaceId: string | null;
  /** Contacto que el comprador dejó al activar, solo si quiso (ver
   * novedadesAceptadasEn). Datos personales: no van nunca a un componente
   * de cliente ni a una página pública. */
  contactoEmail: string;
  contactoWhatsapp: string;
  /** Cuándo aceptó recibir el aviso semanal; null = no aceptó. */
  novedadesAceptadasEn: string | null;
  /** Cuándo se dio de baja del aviso semanal. */
  novedadesBajaEn: string | null;
  /** Cuándo el comprador activó la pieza (autogestionadas). */
  activadoEn: string | null;
  /** Cuenta de Google que maneja la pieza autogestionada (migración 020), o "". */
  duenioEmail: string;
  creadoEn: string;
  taps: number; // total histórico, calculado
}

export type EstadoResena = "nueva" | "respondida" | "escalada" | "resuelta";

export interface ResenaCRM {
  id: number;
  comercioId: string;
  autor: string;
  estrellas: 1 | 2 | 3 | 4 | 5;
  texto: string;
  plataforma: "google" | "otra";
  estado: EstadoResena;
  respuestaSugerida: string | null;
  respuestaPublicada: boolean;
  responsable: string | null;
  notas: string;
  fecha: string;
  /** Resource name de la reseña en Google ("accounts/…/locations/…/reviews/…")
   * — null si se cargó a mano en el CRM en vez de venir del sync. */
  origenGoogleId: string | null;
  /** true si la respondió el sync automático (positiva + automatización
   * activa), sin que nadie la haya aprobado a mano. */
  publicadaAutomaticamente: boolean;
  /** Hora exacta si se conoce (ISO) — null en reseñas cargadas antes de
   * que existiera esta columna, que solo tenían la fecha (sin hora). */
  creadoEn: string | null;
}

export type PlataformaIA = "ChatGPT" | "Claude" | "Perplexity" | "Gemini" | "Otra";

export interface AuditGEOResultado {
  id: number;
  comercioId: string;
  fecha: string;
  pregunta: string;
  plataforma: PlataformaIA;
  aparece: boolean;
  competidoresMencionados: string;
}

export interface ChecklistItemSEO {
  key: string;
  label: string;
  hecho: boolean;
}

export interface Competidor {
  id: number;
  comercioId: string;
  nombre: string;
  rating: number | null;
  totalResenas: number | null;
  googlePlaceId: string | null;
  actualizadoEn: string;
}

/** Foto de un competidor en un mes dado (benchmarking histórico). */
export interface SnapshotCompetidor {
  /** Para emparejar el mismo competidor entre meses aunque cambie el nombre. */
  id: number;
  nombre: string;
  rating: number | null;
  totalResenas: number | null;
}

/** Una fila del benchmarking mensual: nuestras métricas de ese mes (del
 * histórico del propio cliente) enfrentadas a la foto de cada competidor. */
export interface BenchmarkMes {
  mes: string; // 'YYYY-MM'
  propioResenas: number | null;
  propioRating: number | null;
  competidores: SnapshotCompetidor[];
}

/** Checklist SEO estandarizado (mismo para todos los rubros por ahora). */
export const CHECKLIST_SEO_ITEMS: { key: string; label: string }[] = [
  { key: "categoria", label: "Categoría principal correcta en Google Business" },
  { key: "fotos", label: "Al menos 10 fotos recientes cargadas" },
  { key: "horarios", label: "Horarios y feriados al día" },
  { key: "atributos", label: "Atributos de servicio completos" },
  { key: "descripcion", label: "Descripción con palabras clave del rubro y zona" },
  { key: "qa", label: "Preguntas y respuestas frecuentes cargadas" },
  { key: "schema", label: "Schema LocalBusiness instalado en el sitio (si tiene web)" },
];

// ---------- Loyalty (módulo aditivo detrás de LOYALTY_ENABLED) ----------
// Tipos del módulo de fidelización vía Google/Apple Wallet. Viven acá en vez
// de en lib/types/loyalty.ts (como proponía el brief original) porque
// lib/types.ts todavía es un archivo único, no una carpeta partida por
// dominio — el mismo criterio que ya usa el resto del proyecto: Loyalty se
// adapta a las convenciones reales del repo, no a las que tenía el brief.

/** Programa de fidelización de un comercio — uno solo por comercio en el
 * wedge (sin multi-programa todavía). */
export interface ProgramaLoyalty {
  comercioId: string;
  googleClassId: string;
  applePassTypeId: string;
  puntosBienvenida: number;
  /** Lo que suma cada visita (tap en el cartel), máx. una cada 20 h. */
  puntosPorVisita: number;
  activo: boolean;
  /** Personalización de la tarjeta (migración 017): color #rrggbb y emoji del sello. */
  colorMarca: string;
  iconoSello: string;
}

/** Premio del catálogo de un comercio ("Café gratis" por 100 puntos). */
export interface BeneficioLoyalty {
  id: string;
  comercioId: string;
  nombre: string;
  costoPuntos: number;
  activo: boolean;
  /** Premio intermedio (migración 028): se entrega al llegar a `costoPuntos` SIN descontar sellos, una sola
   * vez por vuelta de tarjeta (hasta el próximo canje de un premio final). Nunca es la meta de la tarjeta. */
  intermedio: boolean;
}

/** Solo las misiones que hoy se pueden ofrecer sin OAuth de terceros (ver
 * docs/LOYALTY-PRODUCTO-COMPLETO.md §6). La de reseña premia el acto de
 * opinar, nunca la calificación. */
export type TipoMisionLoyalty = "resena_google" | "seguir_redes" | "historia" | "referido";

export interface MisionLoyalty {
  id: string;
  comercioId: string;
  tipo: TipoMisionLoyalty;
  puntos: number;
  verificacion: "automatica" | "autodeclarada";
  /** "seguir_redes" e "historia": el perfil del local (Instagram, TikTok...). */
  url: string;
  activa: boolean;
}

