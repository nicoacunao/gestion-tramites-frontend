import { of } from "rxjs";
import { BackendBackground, ManagementContract, ManagementTypeNode } from "./api-models";
import { ManagementApiService } from "./management-api";
import { fechaIsoAVista, gestionATramite, resumenTipoGestion, tipoNivel1, TRAMITE_COMPLETO } from "./management-presentation";
import { TramitesMock } from "./tramites-mock";

const completa: ManagementContract = {
  id: "15",
  stationId: "60123",
  responsibleUserId: "3",
  openedOn: "2026-07-02",
  estimatedCompletionOn: "2026-08-15",
  lastReviewedOn: "2026-07-20",
  priority: "Alta",
  status: "En tramitación",
  requesterPersonId: "12",
  requesterName: "Jefatura de zona",
  stationName: "Comercial Los Pinos SpA",
  legalName: "Comercial Los Pinos SpA",
  responsibleName: "Claudio Doñas",
  commune: "Concón",
  address: "Av. Borgoño 21.350",
  legalRut: "76.000.001-0",
  legalRepresentative: "María José Soto",
  legalRepresentativeRut: "11.111.111-1",
  managementTypeName: "Patente comercial",
  level: "N1",
  scopeCode: "MUN",
  scopeName: "Municipal",
  sequence: 4,
  code: "N1-MUN-004",
  trafficLight: "proximo-vencer",
  trafficLightLabel: "Próximo a vencer",
};

const minima: ManagementContract = {
  id: "16",
  stationId: "60124",
  responsibleUserId: "8",
  openedOn: "2026-07-03",
  estimatedCompletionOn: null,
  lastReviewedOn: null,
  priority: "Baja",
  status: "Borrador",
  requesterPersonId: null,
  requesterName: "Solicitante",
  code: null,
  level: null,
  sequence: null,
};

describe("gestionATramite", () => {
  it("usa los datos de presentación del backend y formatea fechas", () => {
    expect(gestionATramite(completa)).toMatchObject({
      id: "15",
      apiId: "15",
      codigo: "N1-MUN-004",
      nivel: "N1",
      ambito: "Municipal",
      codigoAmbito: "MUN",
      correlativo: 4,
      semaforo: "proximo-vencer",
      semaforoEtiqueta: "Próximo a vencer",
      idEstacion: "60123",
      tipoTramite: "Patente comercial",
      razonSocial: "Comercial Los Pinos SpA",
      concesionario: "Comercial Los Pinos",
      responsableInterno: "Claudio Doñas",
      responsableUserId: "3",
      estado: "En tramitación",
      prioridad: "Alta",
      solicitanteCopec: "Jefatura de zona",
      solicitantePersonaId: "12",
      fechaApertura: "02-07-2026",
      fechaIngreso: "02-07-2026",
      fechaIngresoOrden: "2026-07-02",
      fechaEstimadaTermino: "15-08-2026",
      fechaUltimaRevision: "20-07-2026",
    });
  });

  it("completa con textos de respaldo cuando faltan datos opcionales o nulos", () => {
    expect(gestionATramite(minima)).toMatchObject({
      codigo: "Gestión 16",
      nivel: "",
      correlativo: null,
      semaforo: "al-dia",
      semaforoEtiqueta: "Al día",
      tipoTramite: "Sin tipo asignado",
      estacionServicio: "60124",
      razonSocial: "Sin registrar",
      comuna: "Sin registrar",
      direccion: "Sin registrar",
      rutRazonSocial: "Sin registrar",
      responsableInterno: "Usuario 8",
      fechaEstimadaTermino: "Sin especificar",
      fechaUltimaRevision: null,
    });
  });

  it("toma la comuna de la estación desde `comuna`, como la envía hoy el backend", () => {
    const { commune: _omitida, ...sinCommune } = completa;
    expect(gestionATramite({ ...sinCommune, comuna: "La Calera" }).comuna).toBe("La Calera");
    expect(gestionATramite({ ...completa, comuna: "Otra" }).comuna).toBe("Concón");
  });

  it("acepta los alias en español cuando faltan los campos en inglés", () => {
    const tramite = gestionATramite({ ...minima, codigo: "N2-SAN-001", nivel: "N2", semaforo: "atrasado", semaforoEtiqueta: "Atrasado" });

    expect(tramite).toMatchObject({ codigo: "N2-SAN-001", nivel: "N2", semaforo: "atrasado", semaforoEtiqueta: "Atrasado" });
  });

  it("formatea fechas ISO y descarta valores inválidos", () => {
    expect(fechaIsoAVista("2026-11-26T10:00:00Z")).toBe("26-11-2026");
    expect(fechaIsoAVista(null)).toBeNull();
    expect(fechaIsoAVista("26/11/2026")).toBeNull();
  });
});

describe("TramitesMock", () => {
  it("adapta el listado y conserva cada gestión para consultarla por id", () => {
    const api = { managements: vi.fn(() => of([completa, minima])) } as unknown as ManagementApiService;
    const servicio = new TramitesMock(api);
    let codigos: string[] = [];

    servicio.cargarTodos(true).subscribe((items) => { codigos = items.map(({ codigo }) => codigo); });

    expect(api.managements).toHaveBeenCalledWith(true);
    expect(codigos).toEqual(["N1-MUN-004", "Gestión 16"]);
    expect(servicio.obtenerPorId(16)?.codigo).toBe("Gestión 16");
  });
});

describe("resumenTipoGestion", () => {
  function antecedente(id: string, managementTypeId: string, level: string, managementTypeName: string, required = true): BackendBackground {
    return {
      id, managementId: "15", parentManagementBackgroundId: level === "N1" ? null : "a1", managementTypeId,
      backgroundId: managementTypeId, managementTypeName, level, required, responsibleUserId: "3",
      status: "Pendiente", fileReference: null, uploadedAt: "2026-07-02T10:00:00Z",
    };
  }
  const catalogo: ManagementTypeNode[] = [
    { id: "1", parentId: null, scopeId: "10", name: "PATENTE COMERCIAL", level: 1, required: true },
    { id: "2", parentId: "1", scopeId: null, name: "Solicitud de patente EDS", level: 2, required: true },
    { id: "3", parentId: "1", scopeId: null, name: "Documentación extraordinaria", level: 2, required: true },
    { id: "9", parentId: "1", scopeId: null, name: "Plano", level: 3, required: true },
    { id: "20", parentId: null, scopeId: "11", name: "OTRO TIPO", level: 1, required: true },
    { id: "21", parentId: "20", scopeId: null, name: "Otra gestión", level: 2, required: true },
  ];
  const n1 = antecedente("a1", "1", "N1", "PATENTE COMERCIAL");
  const eds = antecedente("a2", "2", "N2", "Solicitud de patente EDS");
  const doc = antecedente("a3", "3", "N2", "Documentación extraordinaria");

  it("indica trámite completo si están todas las gestiones N2 del tipo", () => {
    expect(resumenTipoGestion([n1, eds, doc, antecedente("a9", "9", "N3", "Plano")], catalogo)).toEqual({
      tipoTramite: "PATENTE COMERCIAL",
      tramiteEspecifico: TRAMITE_COMPLETO,
    });
  });

  it("lista solo las gestiones N2 elegidas, sin repetir el tipo ni incluir complementarios", () => {
    expect(resumenTipoGestion([n1, eds, antecedente("a4", "40", "N2", "Informe complementario", false)], catalogo)).toEqual({
      tipoTramite: "PATENTE COMERCIAL",
      tramiteEspecifico: "Solicitud de patente EDS",
    });
  });

  it("sin catálogo lista las gestiones porque no puede confirmar que estén todas", () => {
    expect(resumenTipoGestion([n1, doc, eds], null)).toEqual({
      tipoTramite: "PATENTE COMERCIAL",
      tramiteEspecifico: "Documentación extraordinaria, Solicitud de patente EDS",
    });
  });

  it("devuelve null si la gestión no tiene antecedente N1", () => {
    expect(resumenTipoGestion([eds], catalogo)).toBeNull();
  });
});

describe("tipoNivel1", () => {
  const catalogo: ManagementTypeNode[] = [
    { id: "1", parentId: null, scopeId: "10", name: "PATENTE COMERCIAL", level: 1, required: true },
    { id: "2", parentId: "1", scopeId: null, name: "Solicitud de patente EDS", level: 2, required: true },
    { id: "5", parentId: null, scopeId: "12", name: "PATENTE", level: 1, required: true },
  ];

  it("extrae el nombre de nivel 1 comparando nombres completos", () => {
    expect(tipoNivel1("Documentacion Extraordinaria, patente comercial, Solicitud de patente EDS", catalogo)).toBe("PATENTE COMERCIAL");
  });

  it("devuelve null sin catálogo, sin texto o sin coincidencias", () => {
    expect(tipoNivel1("PATENTE COMERCIAL", null)).toBeNull();
    expect(tipoNivel1(null, catalogo)).toBeNull();
    expect(tipoNivel1("Solicitud de patente EDS", catalogo)).toBeNull();
  });
});
