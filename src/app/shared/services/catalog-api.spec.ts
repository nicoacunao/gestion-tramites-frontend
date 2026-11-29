import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "../../../environments/environment";
import { ManagementTypeNode } from "./api-models";
import { CatalogApiService } from "./catalog-api";

const catalogo: ManagementTypeNode[] = [
  { id: "1", parentId: null, scopeId: "10", name: "PATENTE COMERCIAL", level: 1, required: true },
  { id: "2", parentId: "1", scopeId: null, name: "Solicitud de patente", level: 2, required: true },
  { id: "59", parentId: null, scopeId: "11", name: "Antecedentes Complementarios", level: 1, required: false },
  { id: "61", parentId: "59", scopeId: null, name: "Informe de Bomberos", level: 3, required: false },
];

describe("CatalogApiService", () => {
  let api: CatalogApiService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/catalogos/management-types`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [CatalogApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(CatalogApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("pide los tipos de trámite con level=1 y required=true", () => {
    let result: ManagementTypeNode[] = [];
    api.tiposTramite().subscribe((items) => { result = items; });

    const request = http.expectOne((item) => item.url === url);
    expect(request.request.params.get("level")).toBe("1");
    expect(request.request.params.get("required")).toBe("true");
    // Aunque el backend aún devuelva todo, el servicio respeta los filtros pedidos.
    request.flush({ exito: true, mensaje: catalogo, meta: { requestId: "req-1" } });

    expect(result.map(({ name }) => name)).toEqual(["PATENTE COMERCIAL"]);
  });

  it("pide los documentos complementarios con level=3 y required=false", () => {
    let result: ManagementTypeNode[] = [];
    api.documentosComplementarios().subscribe((items) => { result = items; });

    const request = http.expectOne((item) => item.url === url);
    expect(request.request.params.get("level")).toBe("3");
    expect(request.request.params.get("required")).toBe("false");
    request.flush({ exito: true, mensaje: [catalogo[3]], meta: { requestId: "req-2" } });

    expect(result.map(({ name }) => name)).toEqual(["Informe de Bomberos"]);
  });

  it("sin filtros pide el catálogo completo sin parámetros", () => {
    let result: ManagementTypeNode[] = [];
    api.managementTypes().subscribe((items) => { result = items; });

    const request = http.expectOne((item) => item.url === url);
    expect(request.request.params.keys()).toEqual([]);
    request.flush({ exito: true, mensaje: catalogo, meta: { requestId: "req-3" } });

    expect(result).toHaveLength(4);
  });
});
