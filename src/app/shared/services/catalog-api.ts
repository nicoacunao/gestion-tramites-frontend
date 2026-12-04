import { Injectable } from "@angular/core";
import { map, Observable, shareReplay } from "rxjs";
import { ApiBaseService } from "./api-base";
import { CatalogStation, ManagementScope, ManagementTypeNode, StageCatalogItem } from "./api-models";

/** Persona seleccionable como jefatura: el ID se guarda y el nombre se muestra. */
export interface PersonaJefatura {
  id: string;
  nombre: string;
}

/** Personas por rol, obtenidas de las jefaturas asignadas a estaciones. */
export interface JefaturasEstaciones {
  /** Personas con rol `JEFE ZONA`. */
  jefesZona: PersonaJefatura[];
  /** Personas con rol `JEFE COMERCIAL`. */
  jefesComerciales: PersonaJefatura[];
}

type JefaturasDeEstacion = Pick<
  CatalogStation,
  "zoneManagerId" | "zoneManager" | "commercialManagerId" | "commercialManager"
>;

function personasUnicas(
  pares: ReadonlyArray<readonly [id: string | null, nombre: string | null]>,
): PersonaJefatura[] {
  const porId = new Map<string, string>();
  for (const [id, nombre] of pares) {
    if (!id || porId.has(id)) continue;
    porId.set(id, nombre?.trim() || `Persona ${id}`);
  }
  return [...porId]
    .map(([id, nombre]) => ({ id, nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

/**
 * Jefes de zona y jefes comerciales distintos (por ID) de las estaciones,
 * ordenados por nombre. El backend no lista personas, así que esta es la
 * fuente disponible: solo aparecen las personas asignadas a alguna estación.
 * El rol queda garantizado porque el backend lo valida al asignar cada ID.
 */
export function jefaturasDesdeEstaciones(
  estaciones: readonly JefaturasDeEstacion[],
): JefaturasEstaciones {
  return {
    jefesZona: personasUnicas(estaciones.map((e) => [e.zoneManagerId, e.zoneManager] as const)),
    jefesComerciales: personasUnicas(
      estaciones.map((e) => [e.commercialManagerId, e.commercialManager] as const),
    ),
  };
}

/** Filtros de `GET /catalogos/management-types`. */
export interface ManagementTypeFilters {
  /** 1 = tipo de trámite, 2 = gestión específica, 3+ = documentos. */
  level?: number;
  /** `true` = requerido, `false` = complementario. */
  required?: boolean;
}

/**
 * Opciones de una jefatura: las personas de la lista y, si no está en ella,
 * la persona asignada actualmente, para no perderla al editar.
 */
export function opcionesJefatura(
  personas: readonly PersonaJefatura[],
  actualId: string | null | undefined,
  actualNombre: string | null | undefined,
): PersonaJefatura[] {
  if (!actualId || personas.some(({ id }) => id === actualId)) return [...personas];
  return [{ id: actualId, nombre: actualNombre?.trim() || `Persona ${actualId}` }, ...personas];
}

@Injectable({ providedIn: "root" })
export class CatalogApiService extends ApiBaseService {
  catalogStations() {
    return this.get<CatalogStation[]>("/catalogos/items");
  }

  private jefaturasCache?: Observable<JefaturasEstaciones>;

  /**
   * Jefaturas seleccionables, derivadas de `GET /catalogos/items` (todas las
   * estaciones, sin paginar). Se consulta una vez y se comparte entre vistas;
   * si falla, el siguiente llamado vuelve a intentarlo.
   */
  jefaturas(): Observable<JefaturasEstaciones> {
    this.jefaturasCache ??= this.catalogStations().pipe(
      map(jefaturasDesdeEstaciones),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.jefaturasCache;
  }

  /**
   * Descarta las jefaturas guardadas, por ejemplo tras una importación que
   * pudo crear personas o tras reasignar jefaturas de una estación.
   */
  invalidarJefaturas(): void {
    this.jefaturasCache = undefined;
  }

  /** Catálogo de tipos de gestión, opcionalmente filtrado por nivel y obligatoriedad. */
  managementTypes(filtros: ManagementTypeFilters = {}) {
    const params: Record<string, string | number | boolean> = {};
    if (filtros.level !== undefined) params["level"] = filtros.level;
    if (filtros.required !== undefined) params["required"] = filtros.required;

    return this.get<ManagementTypeNode[]>(
      "/catalogos/management-types",
      Object.keys(params).length ? params : undefined,
    ).pipe(
      // Compatibilidad: mientras el backend no aplique `level`/`required`, se
      // aplican aquí. Cuando la respuesta ya venga filtrada no tiene efecto y
      // puede eliminarse.
      map((items) => items.filter((item) =>
        (filtros.level === undefined || item.level === filtros.level)
        && (filtros.required === undefined || item.required === filtros.required))),
    );
  }

  /** Tipos de trámite seleccionables: tipos de gestión de nivel 1 requeridos. */
  tiposTramite() {
    return this.managementTypes({ level: 1, required: true });
  }

  /**
   * Documentos complementarios del catálogo (nivel 3, no requeridos), como los
   * agrupados en "Antecedentes Complementarios".
   */
  documentosComplementarios() {
    return this.managementTypes({ level: 3, required: false });
  }

  /** Ámbitos de gestión; el nombre se muestra en los tipos de nivel 1. */
  scopes() {
    return this.get<ManagementScope[]>("/catalogos/scopes");
  }

  stageCatalog() {
    return this.get<StageCatalogItem[]>("/catalogos/stages");
  }
}
