import { TestBed } from "@angular/core/testing";
import { of, Subject, throwError } from "rxjs";
import { ApiClientError } from "../../shared/services/api-base";
import { BackendStation, CatalogStation } from "../../shared/services/api-models";
import { CatalogApiService, JefaturasEstaciones, opcionesJefatura } from "../../shared/services/catalog-api";
import { StationApiService } from "../../shared/services/station-api";
import { EstacionDetalle, etiquetaEstadoEstacion, severidadEstadoEstacion } from "./estacion-detalle";

const resumen: BackendStation = {
  stationId: "1001",
  legalName: "Comercial Uno",
  address: "Av. Siempre Viva 123",
  comuna: "Santiago",
  zoneManagerId: "9",
  commercialManagerId: null,
  zoneManager: "Rosa Díaz",
  commercialManager: null,
  companyRut: null,
  legalRepresentative: null,
  legalRepresentativeRut: null,
  estado: "Activa",
};

const detalle: CatalogStation = {
  id: "1001",
  address: "Av. Siempre Viva 123",
  commune: "Santiago",
  legalName: "Comercial Uno",
  zoneManagerId: "9",
  commercialManagerId: null,
  zoneManager: "Rosa Díaz",
  commercialManager: null,
  companyRut: null,
  legalRepresentative: null,
  legalRepresentativeRut: null,
  estado: "Activa",
};

const jefaturas: JefaturasEstaciones = {
  jefesZona: [{ id: "3", nombre: "Ana Pérez" }],
  jefesComerciales: [{ id: "20", nombre: "Luis Rojas" }],
};

describe("opcionesJefatura", () => {
  it("agrega la persona actual si no está en la lista", () => {
    expect(opcionesJefatura([{ id: "3", nombre: "Ana Pérez" }], "9", "Rosa Díaz")).toEqual([
      { id: "9", nombre: "Rosa Díaz" },
      { id: "3", nombre: "Ana Pérez" },
    ]);
  });

  it("no repite la persona actual ni agrega opciones si no hay asignación", () => {
    const personas = [{ id: "3", nombre: "Ana Pérez" }];
    expect(opcionesJefatura(personas, "3", "Ana Pérez")).toEqual(personas);
    expect(opcionesJefatura(personas, null, null)).toEqual(personas);
  });
});

describe("estado de la estación", () => {
  it("muestra solo Activa (verde) o Inactiva (rojo)", () => {
    expect([etiquetaEstadoEstacion("Activa"), severidadEstadoEstacion("Activa")]).toEqual(["Activa", "success"]);
    for (const valor of ["Inactiva", "No activa", "No", " no "]) {
      expect([etiquetaEstadoEstacion(valor), severidadEstadoEstacion(valor)]).toEqual(["Inactiva", "danger"]);
    }
    expect([etiquetaEstadoEstacion(null), severidadEstadoEstacion(null)]).toEqual(["Sin estado", "secondary"]);
  });
});

describe("EstacionDetalle", () => {
  function crear(jefaturasApi: ReturnType<typeof vi.fn> = vi.fn(() => of(jefaturas))) {
    const guardado = new Subject<CatalogStation>();
    const stationApi = {
      station: vi.fn(() => of(detalle)),
      updateStation: vi.fn(() => guardado.asObservable()),
    };
    const catalogApi = { jefaturas: jefaturasApi, invalidarJefaturas: vi.fn() };
    TestBed.configureTestingModule({
      imports: [EstacionDetalle],
      providers: [
        { provide: StationApiService, useValue: stationApi },
        { provide: CatalogApiService, useValue: catalogApi },
      ],
    });
    const componente = TestBed.createComponent(EstacionDetalle).componentInstance;
    componente.resumen = resumen;
    componente.visible = true;
    return { componente, stationApi, catalogApi, guardado };
  }

  it("ofrece personas por rol y conserva la jefatura actual aunque no esté en la lista", () => {
    const { componente } = crear();

    expect(componente.edicion.zoneManagerId).toBe("9");
    expect(componente.opcionesJefeZona).toEqual([
      { id: "9", nombre: "Rosa Díaz" },
      { id: "3", nombre: "Ana Pérez" },
    ]);
    expect(componente.opcionesJefeComercial).toEqual([{ id: "20", nombre: "Luis Rojas" }]);
    expect(componente.hayCambios).toBe(false);
  });

  it("guarda las jefaturas elegidas por ID e invalida la lista compartida", () => {
    const { componente, stationApi, catalogApi, guardado } = crear();

    componente.edicion.zoneManagerId = null;
    componente.edicion.commercialManagerId = "20";
    expect(componente.hayCambios).toBe(true);
    componente.guardarCambios();

    expect(stationApi.updateStation).toHaveBeenCalledWith(
      expect.objectContaining({ zoneManagerId: null, commercialManagerId: "20", estado: "Activa" }),
    );
    const respuesta = { ...detalle, zoneManagerId: null, zoneManager: null, commercialManagerId: "20", commercialManager: "Luis Rojas" };
    guardado.next(respuesta);
    guardado.complete();

    expect(catalogApi.invalidarJefaturas).toHaveBeenCalledTimes(1);
    expect(componente.estacion).toEqual(respuesta);
    expect(componente.hayCambios).toBe(false);
  });

  it("un estado \"No activa\" se edita como Inactiva sin marcar cambios", () => {
    const { componente } = crear();
    componente.estacion = null;
    componente.resumen = { ...resumen, estado: "No activa" };
    (componente as unknown as { establecerEstacion(e: CatalogStation): void })
      .establecerEstacion({ ...detalle, estado: "No activa" });

    expect(componente.edicion.estado).toBe("Inactiva");
    expect(componente.opcionesEstado).toEqual(["Activa", "Inactiva"]);
    expect(componente.hayCambios).toBe(false);
  });

  it("si cambia solo el estado no invalida la lista de jefaturas", () => {
    const { componente, catalogApi, guardado } = crear();

    componente.edicion.estado = "Inactiva";
    componente.guardarCambios();
    guardado.next({ ...detalle, estado: "Inactiva" });

    expect(catalogApi.invalidarJefaturas).not.toHaveBeenCalled();
  });

  it("sin permiso para la lista deja solo la jefatura actual y explica el motivo", () => {
    const { componente } = crear(vi.fn(() => throwError(() => new ApiClientError("Sin permiso", 403, "FORBIDDEN"))));

    expect(componente.errorJefaturas).toContain("No tienes permisos");
    expect(componente.opcionesJefeZona).toEqual([{ id: "9", nombre: "Rosa Díaz" }]);
    expect(componente.opcionesJefeComercial).toEqual([]);
  });
});
