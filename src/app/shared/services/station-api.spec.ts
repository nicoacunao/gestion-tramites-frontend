import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "../../../environments/environment";
import { BackendStationPage, CatalogStation, ImportStationsResponse } from "./api-models";
import { StationApiService } from "./station-api";

const estacion = {
  stationId: "1001",
  legalName: "Comercial Uno",
  address: "Av. Siempre Viva 123",
  comuna: "Santiago",
  zoneManagerId: null,
  commercialManagerId: null,
  zoneManager: null,
  commercialManager: null,
  companyRut: null,
  legalRepresentative: null,
  legalRepresentativeRut: null,
  estado: "No",
};

describe("StationApiService", () => {
  let api: StationApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [StationApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(StationApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("pide la página al servidor y usa sus metadatos", () => {
    let page: BackendStationPage | undefined;
    api.stations(3, 500).subscribe((value) => { page = value; });

    const request = http.expectOne((item) => item.url === `${environment.apiUrl}/consultas/stations`);
    expect(request.request.params.get("page")).toBe("3");
    expect(request.request.params.get("pageSize")).toBe("100");
    request.flush({
      exito: true,
      mensaje: [estacion],
      meta: { requestId: "req-1", page: 3, pageSize: 100, total: 201, totalPages: 3 },
    });

    expect(page).toEqual({
      data: [estacion],
      meta: { requestId: "req-1", page: 3, pageSize: 100, total: 201, totalPages: 3 },
    });
  });

  it("actualiza la estación enviando las jefaturas solo por ID", () => {
    const guardada: CatalogStation = {
      id: "1001",
      address: "Av. Siempre Viva 123",
      commune: "Santiago",
      legalName: "Comercial Uno",
      zoneManagerId: "7",
      commercialManagerId: null,
      zoneManager: "Ana Pérez Soto",
      commercialManager: null,
      estado: "Activa",
    };
    let result: CatalogStation | undefined;
    api.updateStation(guardada).subscribe((value) => { result = value; });

    const request = http.expectOne(`${environment.apiUrl}/estaciones/items/1001`);
    expect(request.request.method).toBe("PUT");
    expect(request.request.body).toEqual({
      id: "1001",
      address: "Av. Siempre Viva 123",
      commune: "Santiago",
      legalName: "Comercial Uno",
      zoneManagerId: "7",
      commercialManagerId: null,
      companyRut: null,
      legalRepresentative: null,
      legalRepresentativeRut: null,
      estado: "Activa",
    });
    expect(request.request.body).not.toHaveProperty("zoneManager");
    expect(request.request.body).not.toHaveProperty("commercialManager");
    request.flush({ exito: true, mensaje: guardada, meta: { requestId: "req-3" } });

    expect(result).toEqual(guardada);
  });

  it("devuelve el resumen y las filas rechazadas de la importación", () => {
    let result: ImportStationsResponse | undefined;
    api.importStations(new File(["EDS"], "estaciones.csv")).subscribe((value) => { result = value; });

    const request = http.expectOne(`${environment.apiUrl}/consultas/stations/import`);
    expect(request.request.body).toBeInstanceOf(FormData);
    request.flush({
      exito: true,
      mensaje: [estacion],
      meta: { requestId: "req-2", created: 1, updated: 0, rejected: 1, rejectedRows: [{ row: 3, message: "EDS es obligatorio." }] },
    });

    expect(result?.data).toEqual([estacion]);
    expect(result?.meta.rejectedRows).toEqual([{ row: 3, message: "EDS es obligatorio." }]);
  });
});
