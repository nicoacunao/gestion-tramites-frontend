import { GestionListado, GestionListadoItem } from "./gestion-listado";

const GESTION_BASE: GestionListadoItem = {
  id: 1,
  codigo: "N1-MUN-001",
  nivel: "N1",
  idEstacion: "50001",
  estacionServicio: "Copec Centro",
  direccion: "Av. Principal 123",
  comuna: "Santiago",
  rutRazonSocial: "76.543.210-3",
  razonSocial: "Servicios Centro SpA",
  representanteLegal: "Representante",
  descripcion: "Patente comercial",
  fechaInicio: "01-09-2026",
  fechaIngreso: "01-09-2026",
  fechaIngresoOrden: "2026-09-01",
  fechaEstimadaTermino: "30-09-2026",
  concesionario: "Servicios Centro",
  responsableInterno: "José Luis Rosa",
  semaforo: "al-dia",
  semaforoEtiqueta: "Al día",
};

describe("GestionListado", () => {
  let componente: GestionListado;

  beforeEach(() => {
    componente = new GestionListado();
    componente.gestiones = [GESTION_BASE];
  });

  it("configura tamaños de página adecuados para listados extensos", () => {
    expect(componente.opcionesFilasPorPagina).toEqual([10, 25, 50, 100]);

    componente.pageChange({ first: 100, rows: 25 });

    expect(componente.first).toBe(100);
    expect(componente.rows).toBe(25);
  });

  it("combina los filtros acumulativos", () => {
    componente.filtrosPendientes.responsableInterno = ["José Luis Rosa"];
    componente.filtrosPendientes.semaforoEtiqueta = ["Al día"];

    componente.buscarGestiones();

    expect(componente.filtrosTabla["responsableInterno"]).toEqual([
      { value: ["José Luis Rosa"], matchMode: "in", operator: "and" },
    ]);
    expect(componente.filtrosTabla["semaforoEtiqueta"]).toEqual([
      { value: ["Al día"], matchMode: "in", operator: "and" },
    ]);
  });

  it("filtra mientras se escribe en la búsqueda general", () => {
    componente.first = 20;

    componente.actualizarBusqueda("  Santiago ");

    expect(componente.filtrosTabla["global"]).toEqual({ value: "santiago", matchMode: "contains" });
    expect(componente.first).toBe(0);

    componente.actualizarBusqueda("");

    expect(componente.filtrosTabla["global"]).toBeUndefined();
  });

  it("aplica un filtro de columna apenas cambia la selección", () => {
    componente.actualizarFiltroColumna("comuna", ["Providencia"]);

    expect(componente.filtrosTabla["comuna"]).toEqual([
      { value: ["Providencia"], matchMode: "in", operator: "and" },
    ]);

    componente.actualizarFiltroColumna("comuna", null);

    expect(componente.filtrosPendientes.comuna).toEqual([]);
  });

  it("limpia todos los filtros aplicados", () => {
    componente.busquedaGeneral = "Santiago";
    componente.filtrosPendientes.responsableInterno = ["José Luis Rosa"];
    componente.filtrosPendientes.semaforoEtiqueta = ["Al día"];

    componente.limpiarFiltros();

    expect(componente.busquedaGeneral).toBe("");
    expect(componente.filtrosPendientes.responsableInterno).toEqual([]);
    expect(componente.filtrosPendientes.semaforoEtiqueta).toEqual([]);
  });

  it("inicia el ordenamiento simple por la fecha más reciente", () => {
    expect(componente.campoOrdenInicial).toBe("fechaIngresoOrden");
    expect(componente.direccionOrdenInicial).toBe(-1);
  });

  it("abre la bitácora con la gestión seleccionada", () => {
    componente.abrirBitacora(GESTION_BASE);

    expect(componente.bitacoraVisible).toBe(true);
    expect(componente.gestionBitacoraSeleccionada?.codigo).toBe(
      GESTION_BASE.codigo,
    );
  });

  it("abre el detalle del trámite como modal", () => {
    componente.abrirDetalle(GESTION_BASE);

    expect(componente.detalleTramiteVisible).toBe(true);
    expect(componente.tramiteDetalleId).toBe(GESTION_BASE.id);
  });

  it("aplica el detalle y la estación recibidos desde un enlace directo", () => {
    componente.idEstacionInicial = GESTION_BASE.idEstacion;
    componente.detalleInicialId = GESTION_BASE.id;

    expect(componente.filtrosPendientes.idEstacion).toEqual([
      GESTION_BASE.idEstacion,
    ]);
    expect(componente.detalleTramiteVisible).toBe(true);
    expect(componente.tramiteDetalleId).toBe(GESTION_BASE.id);
  });

  it("abre el detalle cuando el id llega como texto desde la URL y el de la gestión es string", () => {
    componente.gestiones = [{ ...GESTION_BASE, id: "15" }];
    componente.detalleInicialId = "15";

    expect(componente.detalleTramiteVisible).toBe(true);
    expect(componente.tramiteDetalleId).toBe("15");
  });

  it("aplica el detalle aunque las gestiones lleguen después del parámetro", () => {
    const listado = new GestionListado();
    listado.detalleInicialId = "15";
    expect(listado.detalleTramiteVisible).toBe(false);

    listado.gestiones = [{ ...GESTION_BASE, id: "15" }];

    expect(listado.detalleTramiteVisible).toBe(true);
  });

  it("refleja en la tabla la gestión guardada desde el detalle", () => {
    componente.actualizarGestion({ ...GESTION_BASE, responsableInterno: "Ana Pérez", semaforoEtiqueta: "Atrasado" });

    expect(componente.gestiones[0]).toMatchObject({ responsableInterno: "Ana Pérez", semaforoEtiqueta: "Atrasado" });
    expect(componente.opcionesResponsables.map(({ label }) => label)).toContain("Ana Pérez");
  });
});
