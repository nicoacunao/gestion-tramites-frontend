/** Metadatos comunes de toda respuesta del API (`ApiMeta` en OpenAPI). */
export interface ApiMeta {
  requestId: string;
}

/** Metadatos de colecciones paginadas por el servidor. */
export interface ApiPageMeta extends ApiMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Respuesta exitosa: los datos viajan en `mensaje`. */
export interface ApiEnvelope<T, M extends ApiMeta = ApiMeta> {
  exito: true;
  mensaje: T;
  meta: M;
}

/** Respuesta de error (`ApiError` en OpenAPI). */
export interface ApiErrorBody {
  exito?: false;
  mensaje?: string;
  error?: { code?: string; message?: string; details?: unknown };
  meta?: { requestId?: string };
}

export interface LoginResponse {
  accessToken: string;
  expiresAt: string;
  user: BackendUser;
}

export interface BackendUser {
  id: string;
  rut: string;
  names: string;
  firstSurname: string;
  secondSurname: string | null;
  email: string;
  phone?: string | null;
  description?: string | null;
  role: string;
  organization?: string | null;
}

/** Nodo del catálogo jerárquico de tipos de gestión (`ManagementType`). */
export interface ManagementTypeNode {
  id: string;
  /** `null` solo para el nivel 1. */
  parentId: string | null;
  /** Ámbito; solo en el nivel 1. */
  scopeId: string | null;
  name: string;
  /** 1 = tipo de trámite, 2 = gestión específica, 3+ = documentos. */
  level: number;
  /** Antecedente requerido (`true`) o complementario (`false`). */
  required: boolean;
}

/** Ámbito de gestión (`ManagementScope`), de `GET /catalogos/scopes`. */
export interface ManagementScope {
  id: string;
  code: string;
  name: string;
}

/**
 * Estación del catálogo (`Station`). Es la respuesta de `GET /catalogos/items`
 * y de `GET/PUT /estaciones/items/{id}`. Las jefaturas se guardan por ID de
 * persona; los nombres solo sirven para mostrarlas.
 */
export interface CatalogStation {
  id: string;
  address: string;
  commune: string;
  legalName: string;
  /** ID de la persona con rol `JEFE ZONA`; `null` si no tiene. */
  zoneManagerId: string | null;
  /** ID de la persona con rol `JEFE COMERCIAL`; `null` si no tiene. */
  commercialManagerId: string | null;
  /** Nombre del jefe de zona, solo para mostrar. */
  zoneManager: string | null;
  /** Nombre del jefe comercial, solo para mostrar. */
  commercialManager: string | null;
  companyRut?: string | null;
  legalRepresentative?: string | null;
  legalRepresentativeRut?: string | null;
  estado: string;
}

/**
 * Cuerpo de `POST /estaciones/items` y `PUT /estaciones/items/{id}`
 * (`StationWrite` / `StationUpdate`): las jefaturas viajan solo como ID.
 */
export type StationWrite = Omit<CatalogStation, "zoneManager" | "commercialManager">;

export const MANAGEMENT_STATUSES = [
  "Borrador",
  "Pendiente",
  "Ingresado",
  "En tramitación",
  "Observado",
  "Reingresado",
  "Rechazado",
  "Terminado aprobado",
  "Terminado desfavorable",
] as const;

export type ManagementStatus = (typeof MANAGEMENT_STATUSES)[number];
export type ManagementPriority = "Alta" | "Media" | "Baja";
export type TrafficLight = "al-dia" | "proximo-vencer" | "atrasado";

/** Gestión según el contrato vigente (`Management` en OpenAPI). */
export interface ManagementContract {
  id: string;
  stationId: string;
  responsibleUserId: string;
  createdAt?: string;
  openedOn: string;
  estimatedCompletionOn: string | null;
  lastReviewedOn: string | null;
  priority: ManagementPriority;
  status: ManagementStatus;
  /**
   * ID de la persona solicitante (rol `JEFE ZONA`). Puede ser `null` en
   * gestiones antiguas registradas antes de guardar el solicitante por ID.
   */
  requesterPersonId: string | null;
  /** Nombre del solicitante, solo para mostrar. */
  requesterName: string;
  stationName?: string | null;
  legalName?: string | null;
  responsibleName?: string | null;
  /** Comuna de la estación según el OpenAPI. */
  commune?: string | null;
  /**
   * Comuna de la estación tal como la envía hoy el backend (`e.comuna`), aunque
   * el OpenAPI declare `commune`. Se leen ambas.
   */
  comuna?: string | null;
  address?: string | null;
  legalRut?: string | null;
  legalRepresentative?: string | null;
  legalRepresentativeRut?: string | null;
  /** Tipos de gestión asociados; si hay varios, vienen separados por coma. */
  managementTypeName?: string | null;
  level?: string | null;
  scopeCode?: string | null;
  scopeName?: string | null;
  sequence?: number | null;
  /** Código de presentación, por ejemplo `N1-MUN-001`; `null` si no hay ámbito único. */
  code?: string | null;
  trafficLight?: TrafficLight;
  trafficLightLabel?: string;
  /** Alias en español de los campos de presentación. */
  codigo?: string | null;
  nivel?: string | null;
  ambito?: string | null;
  codigoAmbito?: string | null;
  correlativo?: number | null;
  semaforo?: TrafficLight;
  semaforoEtiqueta?: string;
}

export type BackendManagement = ManagementContract;

/**
 * Antecedente de una gestión (`ManagementBackground` en OpenAPI). Cada uno es
 * una gestión específica (`gestion_especifica`) con, a lo sumo, un archivo.
 */
export interface BackendBackground {
  id: string;
  managementId: string;
  parentManagementBackgroundId: string | null;
  managementTypeId: string;
  backgroundId: string;
  managementTypeName: string;
  /** `N1`, `N2`… (N1 es el tipo principal de la gestión). */
  level: string;
  required: boolean;
  responsibleUserId: string;
  status: string;
  /** Referencia de almacenamiento del archivo; `null` si no tiene. */
  fileReference: string | null;
  uploadedAt: string;
}

/** Cuerpo de `PUT /gestiones/backgrounds/{id}`. */
export interface BackgroundUpdate {
  responsibleUserId: string | null;
  /** 1 a 30 caracteres. */
  status: string;
  /** Obligatorio para antecedentes de nivel mayor que 1. */
  fileReference: string | null;
}

/** Cuerpo de `POST /gestiones/items/{id}/backgrounds`. */
export interface BackgroundCreate {
  managementTypeId: string;
  responsibleUserId?: string | null;
  status?: string;
  fileReference?: string | null;
}

export const STAGE_STATUSES = ["Pendiente", "En curso", "Completado"] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

/** Etapa de una gestión (`ManagementStage` en OpenAPI). */
export interface BackendStage {
  id: string;
  managementId: string;
  stageId: string;
  stageName: string;
  percentage: number;
  status: string;
  /** `YYYY-MM-DD` */
  estimatedOn: string | null;
  /** `YYYY-MM-DD` */
  completedOn: string | null;
  responsible: string | null;
  responsibleUserId: string | null;
  notes: string | null;
}

/** Cuerpo de `PUT /gestiones/stages/{id}`. `completedOn` no puede ser anterior a `estimatedOn`. */
export interface StageUpdate {
  status: StageStatus;
  estimatedOn: string | null;
  completedOn: string | null;
  responsibleUserId: string | null;
  /** Hasta 300 caracteres. */
  notes: string | null;
}

/** Cuerpo de `POST /gestiones/items/{id}/stages`. */
export interface StageCreate extends Partial<StageUpdate> {
  stageId: string;
}

/** Etapa del catálogo (`StageCatalogItem`). */
export interface StageCatalogItem {
  id: string;
  name: string;
  percentage: number;
  order: number;
}

/** Cuerpo de `POST/PUT /gestiones/items` (`ManagementWrite`). */
export interface ManagementWrite {
  stationId: string;
  responsibleUserId: string;
  openedOn: string;
  estimatedCompletionOn: string | null;
  lastReviewedOn: string | null;
  priority: ManagementPriority;
  status: ManagementStatus;
  /**
   * ID de la persona solicitante, obligatorio. Debe tener rol `JEFE ZONA`; no
   * tiene que ser el jefe de zona asignado a la estación. El nombre no se envía:
   * el backend lo obtiene de la persona.
   */
  requesterPersonId: string;
}

export type LogEntryType = "inicio" | "novedad" | "seguimiento" | "contacto";

/** Entrada de bitácora (`LogEntry` en OpenAPI). Fecha y hora en America/Santiago. */
export interface BackendLogEntry {
  id: string;
  managementId: string;
  userId: string | null;
  /** `YYYY-MM-DD` */
  registeredOn: string;
  /** `HH:mm:ss` */
  registeredAt: string;
  title: string;
  comment: string;
  type: LogEntryType | null;
}

/** Cuerpo de `POST /bitacora/items` (`LogEntryWrite`). */
export interface LogEntryWrite {
  managementId: string;
  /** 1 a 80 caracteres. */
  title: string;
  /** 1 a 1000 caracteres. */
  comment: string;
  type?: LogEntryType | null;
  /** Si se omite, el backend usa el usuario autenticado. */
  userId?: string | null;
  registeredOn?: string;
  registeredAt?: string;
}

export interface BackendStationSummary {
  stationId: string;
  activeCount: number;
  pendingCount: number;
  daysWithoutProgress: number;
  overallStatus: string;
}

/** Estación en `GET /consultas/stations` y en la importación. */
export interface BackendStation {
  stationId: string;
  legalName: string;
  address: string;
  comuna: string;
  zoneManagerId: string | null;
  commercialManagerId: string | null;
  /** Nombre del jefe de zona, solo para mostrar. */
  zoneManager: string | null;
  /** Nombre del jefe comercial, solo para mostrar. */
  commercialManager: string | null;
  companyRut: string | null;
  legalRepresentative: string | null;
  legalRepresentativeRut: string | null;
  estado: string;
}

export interface BackendStationPage {
  data: BackendStation[];
  meta: ApiPageMeta;
}

/** Fila rechazada en una importación de estaciones. */
export interface StationImportRowError {
  row: number;
  message: string;
}

export interface ImportStationsMeta extends ApiMeta {
  created: number;
  updated: number;
  rejected: number;
  rejectedRows?: StationImportRowError[];
}

export interface ImportStationsResponse {
  data: BackendStation[];
  meta: ImportStationsMeta;
}
