import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "../../../environments/environment";
import { CatalogStation, ManagementTypeNode } from "./api-models";
import { CatalogApiService, JefaturasEstaciones, jefaturasDesdeEstaciones } from "./catalog-api";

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

  describe("jefaturas", () => {
    const estacionesUrl = `${environment.apiUrl}/catalogos/items`;

    it("comparte una sola consulta y la repite tras invalidar", () => {
      let primera: JefaturasEstaciones | undefined;
      let segunda: JefaturasEstaciones | undefined;
      api.jefaturas().subscribe((value) => { primera = value; });
      http.expectOne(estacionesUrl).flush({
        exito: true,
        mensaje: [estacion({ zoneManagerId: "7", zoneManager: "Ana Pérez" })],
        meta: { requestId: "req-4" },
      });
      api.jefaturas().subscribe((value) => { segunda = value; });
      http.expectNone(estacionesUrl);

      expect(segunda).toBe(primera);
      expect(primera?.jefesZona).toEqual([{ id: "7", nombre: "Ana Pérez" }]);

      api.invalidarJefaturas();
      api.jefaturas().subscribe();
      http.expectOne(estacionesUrl).flush({ exito: true, mensaje: [], meta: { requestId: "req-5" } });
    });

    it("vuelve a consultar si la consulta anterior falló", () => {
      api.jefaturas().subscribe({ error: () => undefined });
      http.expectOne(estacionesUrl).flush(
        { exito: false, mensaje: "Sin permiso", error: { code: "FORBIDDEN", message: "Sin permiso" }, meta: { requestId: "req-6" } },
        { status: 403, statusText: "Forbidden" },
      );

      api.jefaturas().subscribe();
      http.expectOne(estacionesUrl).flush({ exito: true, mensaje: [], meta: { requestId: "req-7" } });
    });
  });
});

function estacion(jefaturas: Partial<CatalogStation> = {}): CatalogStation {
  return {
    id: "1",
    address: "Av. Uno 1",
    commune: "Santiago",
    legalName: "Comercial Uno",
    zoneManagerId: null,
    commercialManagerId: null,
    zoneManager: null,
    commercialManager: null,
    estado: "Activa",
    ...jefaturas,
  };
}

describe("jefaturasDesdeEstaciones", () => {
  it("separa por rol, elimina repetidos por ID y ordena por nombre", () => {
    const result = jefaturasDesdeEstaciones([
      estacion({ zoneManagerId: "7", zoneManager: "Pedro Soto", commercialManagerId: "20", commercialManager: "Luis Rojas" }),
      estacion({ zoneManagerId: "3", zoneManager: "Ana Pérez", commercialManagerId: "20", commercialManager: "Luis Rojas" }),
      estacion({ zoneManagerId: "7", zoneManager: "Pedro Soto" }),
      estacion(),
    ]);

    expect(result.jefesZona).toEqual([
      { id: "3", nombre: "Ana Pérez" },
      { id: "7", nombre: "Pedro Soto" },
    ]);
    expect(result.jefesComerciales).toEqual([{ id: "20", nombre: "Luis Rojas" }]);
  });

  it("conserva homónimos con distinto ID y rotula a quien no trae nombre", () => {
    const result = jefaturasDesdeEstaciones([
      estacion({ zoneManagerId: "9", zoneManager: "Ana Pérez" }),
      estacion({ zoneManagerId: "4", zoneManager: "Ana Pérez" }),
      estacion({ zoneManagerId: "5", zoneManager: null }),
    ]);

    expect(result.jefesZona).toEqual([
      { id: "4", nombre: "Ana Pérez" },
      { id: "9", nombre: "Ana Pérez" },
      { id: "5", nombre: "Persona 5" },
    ]);
  });
});
