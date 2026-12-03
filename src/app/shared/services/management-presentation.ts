import { Tramite } from "../../features/tramites/models/tramite";
import { BackendBackground, ManagementContract, ManagementTypeNode, TrafficLight } from "./api-models";

/** Texto para datos que la gestión no tiene registrados. */
export const SIN_REGISTRAR = "Sin registrar";
/** Texto para fechas opcionales vacías. */
export const SIN_ESPECIFICAR = "Sin especificar";
/** Trámite específico cuando la gestión incluye todas las gestiones (N2) de su tipo. */
export const TRAMITE_COMPLETO = "Trámite completo";

/**
 * Tipo de trámite (nivel 1) dentro de `managementTypeName`, que el backend
 * entrega como los nombres de todos los niveles separados por «, ». Se
 * reconocen los nombres que el catálogo define con `level: 1`, comparando
 * nombres completos. Devuelve `null` si no encuentra ninguno o no hay catálogo.
 */
export function tipoNivel1(
  managementTypeName: string | null | undefined,
  catalogo: readonly ManagementTypeNode[] | null,
): string | null {
  const combinado = managementTypeName?.trim();
  if (!combinado || !catalogo) return null;
  const normalizar = (valor: string) => valor.trim().toLocaleLowerCase("es");
  const texto = `, ${normalizar(combinado)}, `;
  const nombres = catalogo
    .filter(({ level }) => level === 1)
    .map(({ name }) => name.trim())
    .filter((nombre) => nombre && texto.includes(`, ${normalizar(nombre)}, `));
  return nombres.length ? [...new Set(nombres)].join(", ") : null;
}

/** Tipo de trámite (N1) y trámite específico (N2) de una gestión. */
export interface ResumenTipoGestion {
  tipoTramite: string;
  tramiteEspecifico: string;
}

/**
 * Separa el tipo de trámite y el trámite específico a partir de los
 * antecedentes de la gestión (`GET /gestiones/items/{id}/backgrounds`).
 * `managementTypeName` no sirve para esto: junta todos los niveles en un texto.
 *
 * - Tipo: el antecedente de nivel `N1`.
 * - Específico: «Trámite completo» si están todas las gestiones `N2`
 *   obligatorias que el catálogo define para ese tipo; si no, sus nombres.
 *   Sin catálogo (`null`) no se puede confirmar que estén todas, así que se
 *   listan los nombres.
 *
 * Devuelve `null` si la gestión no tiene antecedente `N1`.
 */
export function resumenTipoGestion(
  antecedentes: readonly BackendBackground[],
  catalogo: readonly ManagementTypeNode[] | null,
): ResumenTipoGestion | null {
  const tipo = antecedentes.find(({ level }) => level === "N1");
  if (!tipo) return null;

  const gestiones = antecedentes.filter(({ level, required }) => level === "N2" && required);
  const seleccionadas = new Set(gestiones.map(({ managementTypeId }) => managementTypeId));
  const delCatalogo = (catalogo ?? []).filter(
    (nodo) => nodo.parentId === tipo.managementTypeId && nodo.level === 2 && nodo.required,
  );
  const completo = delCatalogo.length > 0 && delCatalogo.every(({ id }) => seleccionadas.has(id));
  const nombres = [...new Set(gestiones.map(({ managementTypeName }) => managementTypeName.trim()))]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));

  return {
    tipoTramite: texto(tipo.managementTypeName),
    tramiteEspecifico: completo ? TRAMITE_COMPLETO : nombres.join(", ") || SIN_REGISTRAR,
  };
}

const ETIQUETAS_SEMAFORO: Record<TrafficLight, string> = {
  "al-dia": "Al día",
  "proximo-vencer": "Próximo a vencer",
  atrasado: "Atrasado",
};

/** `YYYY-MM-DD` (o ISO con hora) → `DD-MM-YYYY`. Devuelve `null` si no hay fecha válida. */
export function fechaIsoAVista(fecha: string | null | undefined): string | null {
  if (!fecha) return null;
  const [anio, mes, dia] = fecha.slice(0, 10).split("-");
  return anio?.length === 4 && mes && dia ? `${dia}-${mes}-${anio}` : null;
}

/**
 * `DD-MM-YYYY` o `DD/MM/YYYY` (también acepta `YYYY-MM-DD`) → `YYYY-MM-DD`.
 * Devuelve `null` si está vacía o no es una fecha real.
 */
export function fechaVistaAIso(fecha: string | null | undefined): string | null {
  if (!fecha) return null;
  const limpia = fecha.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpia)) return esFechaReal(limpia) ? limpia : null;
  const [dia, mes, anio] = limpia.split(/[/-]/);
  if (!/^\d{1,2}$/.test(dia ?? "") || !/^\d{1,2}$/.test(mes ?? "") || !/^\d{4}$/.test(anio ?? "")) return null;
  const iso = `${anio}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
  return esFechaReal(iso) ? iso : null;
}

function esFechaReal(iso: string): boolean {
  const fecha = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === iso;
}

function texto(valor: string | null | undefined, respaldo = SIN_REGISTRAR): string {
  const limpio = valor?.trim();
  return limpio ? limpio : respaldo;
}

/** Nombre corto de la razón social para mostrar como concesionario. */
function nombreConcesionario(razonSocial: string | null | undefined): string {
  return texto(razonSocial).replace(/\s+(SpA|Ltda\.?)$/i, "");
}

function semaforoDe(item: ManagementContract): TrafficLight {
  const valor = item.trafficLight ?? item.semaforo;
  return valor && valor in ETIQUETAS_SEMAFORO ? valor : "al-dia";
}

/**
 * Convierte una gestión del contrato vigente (`Management`) al modelo de vista
 * `Tramite`. Los datos de presentación (código, nivel, ámbito, semáforo) los
 * calcula el backend; aquí solo se formatean fechas y se completan vacíos.
 */
export function gestionATramite(item: ManagementContract): Tramite {
  const semaforo = semaforoDe(item);
  const fechaApertura = fechaIsoAVista(item.openedOn) ?? SIN_ESPECIFICAR;
  const tipo = item.managementTypeName?.trim() ?? "";

  return {
    id: item.id,
    apiId: item.id,
    codigo: texto(item.code ?? item.codigo, `Gestión ${item.id}`),
    nivel: texto(item.level ?? item.nivel, ""),
    ambito: texto(item.scopeName ?? item.ambito, ""),
    codigoAmbito: texto(item.scopeCode ?? item.codigoAmbito, ""),
    correlativo: item.sequence ?? item.correlativo ?? null,
    semaforo,
    semaforoEtiqueta: texto(item.trafficLightLabel ?? item.semaforoEtiqueta, ETIQUETAS_SEMAFORO[semaforo]),
    idEstacion: item.stationId,
    tipoTramite: tipo || "Sin tipo asignado",
    tramiteEspecifico: tipo,
    descripcion: tipo,
    estacionServicio: texto(item.stationName ?? item.legalName, item.stationId),
    razonSocial: texto(item.legalName),
    // La comuna es la de la estación; el backend la envía como `comuna` aunque el contrato diga `commune`.
    comuna: texto(item.commune ?? item.comuna),
    direccion: texto(item.address),
    rutRazonSocial: texto(item.legalRut),
    representanteLegal: texto(item.legalRepresentative),
    rutRepresentanteLegal: texto(item.legalRepresentativeRut),
    concesionario: nombreConcesionario(item.legalName),
    estado: item.status,
    prioridad: item.priority,
    responsableInterno: texto(item.responsibleName, `Usuario ${item.responsibleUserId}`),
    responsableUserId: item.responsibleUserId,
    solicitanteCopec: item.requesterName,
    solicitantePersonaId: item.requesterPersonId ?? null,
    fechaApertura,
    fechaInicio: fechaApertura,
    fechaIngreso: fechaApertura,
    fechaIngresoOrden: item.openedOn.slice(0, 10),
    fechaEstimadaTermino: fechaIsoAVista(item.estimatedCompletionOn) ?? SIN_ESPECIFICAR,
    fechaUltimaRevision: fechaIsoAVista(item.lastReviewedOn),
  };
}
