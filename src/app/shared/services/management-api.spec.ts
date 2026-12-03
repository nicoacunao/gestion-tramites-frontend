import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { ApiClientError } from "./api-base";
import { ManagementContract } from "./api-models";
import { aManagementWrite, ManagementApiService, REQUESTER_REQUIRED_CODE } from "./management-api";

const gestion: ManagementContract = {
  id: "15",
  stationId: "60123",
  responsibleUserId: "3",
  openedOn: "2026-07-02",
  estimatedCompletionOn: null,
  lastReviewedOn: null,
  priority: "Alta",
  status: "Ingresado",
  requesterPersonId: "12",
  requesterName: "Ana Pérez",
  stationName: "Comercial Los Pinos SpA",
};

describe("aManagementWrite", () => {
  it("envía el solicitante por ID y no su nombre", () => {
    expect(aManagementWrite(gestion)).toEqual({
      stationId: "60123",
      responsibleUserId: "3",
      openedOn: "2026-07-02",
      estimatedCompletionOn: null,
      lastReviewedOn: null,
      priority: "Alta",
      status: "Ingresado",
      requesterPersonId: "12",
    });
  });

  it("no arma el cuerpo si la gestión no tiene solicitante por ID", () => {
    let error: unknown;
    try {
      aManagementWrite({ ...gestion, requesterPersonId: null });
    } catch (value) {
      error = value;
    }
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ code: REQUESTER_REQUIRED_CODE, message: expect.stringContaining("solicitante") });
  });
});

describe("ManagementApiService", () => {
  let api: ManagementApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ManagementApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ManagementApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("consulta solo las gestiones asignadas al usuario actual", () => {
    let result: unknown;
    api.managements(true).subscribe((items) => { result = items; });

    const request = http.expectOne((request) => request.urlWithParams.endsWith("/api/v1/gestiones/items?assignedToMe=true"));
    expect(request.request.urlWithParams).not.toContain("userId=");
    request.flush({ exito: true, mensaje: [], meta: { requestId: "req-1" } });
    expect(result).toEqual([]);
  });

  it("mantiene el listado completo sin parámetros de alcance", () => {
    api.managements().subscribe();

    const request = http.expectOne((item) => item.urlWithParams.endsWith("/api/v1/gestiones/items"));
    expect(request.request.urlWithParams).not.toContain("assignedToMe");
    expect(request.request.urlWithParams).not.toContain("userId=");
    request.flush({ exito: true, mensaje: [], meta: { requestId: "req-2" } });
  });

  it("propaga un 403 estructurado", () => {
    let error: unknown;
    api.managements(true).subscribe({ error: (value) => { error = value; } });

    const request = http.expectOne((item) => item.urlWithParams.includes("assignedToMe=true"));
    request.flush({ exito: false, mensaje: "Sin permiso", error: { code: "FORBIDDEN", message: "Sin permiso" }, meta: { requestId: "req-3" } }, { status: 403, statusText: "Forbidden" });
    expect(error).toMatchObject({ status: 403, code: "FORBIDDEN", requestId: "req-3", message: "Sin permiso" });
  });
});
