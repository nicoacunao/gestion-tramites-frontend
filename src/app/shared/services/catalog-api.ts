import { Injectable } from "@angular/core";
import { map } from "rxjs";
import { ApiBaseService } from "./api-base";
import { CatalogStation, ManagementTypeNode, StageCatalogItem } from "./api-models";

/** Filtros de `GET /catalogos/management-types`. */
export interface ManagementTypeFilters {
  /** 1 = tipo de trámite, 2 = gestión específica, 3+ = documentos. */
  level?: number;
  /** `true` = requerido, `false` = complementario. */
  required?: boolean;
}

@Injectable({ providedIn: "root" })
export class CatalogApiService extends ApiBaseService {
  catalogStations() {
    return this.get<CatalogStation[]>("/catalogos/items");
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

  stageCatalog() {
    return this.get<StageCatalogItem[]>("/catalogos/stages");
  }
}
