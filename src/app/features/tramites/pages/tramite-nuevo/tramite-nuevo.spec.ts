import { HttpClient } from "@angular/common/http";
import { Router } from "@angular/router";
import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { UserSessionService } from "../../../../shared/services/user-session";
import { TramiteDetalle } from "../../../tramite-detalle/tramite-detalle";
import { TramitesMock } from "../../../../shared/services/tramites-mock";
import { TramiteNuevo } from "./tramite-nuevo";

const antecedente = (
  id: string,
  name: string,
  level: "N2" | "N3" | "N4",
  parentBackgroundId: string | null = null,
) => ({ id, name, level, parentBackgroundId });

const ETAPAS_CATALOGO = [
  "Consulta y definición de antecedentes",
  "Recolección de antecedentes y preparación del expediente",
  "Ingreso del expediente",
  "Revisión del expediente y emisión de observaciones",
  "Respuesta a las observaciones",
  "Aprobación del expediente",
  "Emisión o entrega del documento definitivo",
].map((name, index) => ({ id: `e${index + 1}`, name, percentage: [10, 20, 30, 40, 50, 80, 100][index], order: index + 1 }));

describe("TramiteNuevo", () => {
  let componente: TramiteNuevo;
  let tramitesMock: TramitesMock;

  beforeEach(() => {
    tramitesMock = new TramitesMock();

    TestBed.configureTestingModule({
      imports: [TramiteNuevo],
      providers: [
        { provide: HttpClient, useValue: { get: () => of({}) } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: TramitesMock, useValue: tramitesMock },
      ],
    });

    componente = TestBed.createComponent(TramiteNuevo).componentInstance;
    componente.etapasCatalogo = ETAPAS_CATALOGO;
    componente.tiposTramite = [
      {
        id: "tipo-a",
        nombre: "Tipo A",
        segundoNivelLabel: "Gestión específica",
        requiereSeleccionSegundoNivelParaPrincipal: false,
        sinSegundoNivel: false,
        antecedentesDirectos: [],
        complementariosDirectos: [],
        tramitesEspecificos: [
          {
            id: "gestion-a1",
            nombre: "Gestión A1",
            level: "N2",
            antecedentes: [
              antecedente("gestion-a1", "Gestión A1", "N2"),
              antecedente("a1", "Documento A1", "N3", "gestion-a1"),
            ],
          },
          {
            id: "gestion-a2",
            nombre: "Gestión A2",
            level: "N2",
            antecedentes: [
              antecedente("gestion-a2", "Gestión A2", "N2"),
              antecedente("a2", "Documento A2", "N3", "gestion-a2"),
            ],
          },
        ],
      },
      {
        id: "tipo-b",
        nombre: "Tipo B",
        segundoNivelLabel: "Gestión específica",
        requiereSeleccionSegundoNivelParaPrincipal: false,
        sinSegundoNivel: false,
        antecedentesDirectos: [],
        complementariosDirectos: [],
        tramitesEspecificos: [
          {
            id: "gestion-b1",
            nombre: "Gestión B1",
            level: "N2",
            antecedentes: [
              antecedente("gestion-b1", "Gestión B1", "N2"),
              antecedente("b1", "Documento B1", "N3", "gestion-b1"),
            ],
          },
        ],
      },
    ];
  });

  it("mantiene los pasos dependientes ocultos e incompletos sin tipo de trámite", () => {
    expect(componente.tipoSeleccionado).toBeUndefined();
    expect(componente.modalidadCreacion).toBeNull();
    expect(componente.requiereSeleccionSegundoNivel).toBe(false);
    expect(componente.configuracionLista).toBe(false);
    expect(componente.antecedentesDisponibles).toEqual([]);
    expect(componente.antecedentesComplementarios).toEqual([]);
    expect(componente.etapasGestion).toEqual([]);
  });

  it("exige seleccionar la modalidad después de seleccionar el tipo", () => {
    componente.onTipoTramiteChange("tipo-a");

    expect(componente.tipoSeleccionado?.id).toBe("tipo-a");
    expect(componente.modalidadCreacion).toBeNull();
    expect(componente.configuracionLista).toBe(false);
    expect(componente.antecedentesDisponibles).toEqual([]);
  });

  it("exige una gestión válida para configurar sus documentos", () => {
    componente.onTipoTramiteChange("tipo-a");
    componente.onModalidadChange("subtramite");

    expect(componente.requiereSeleccionSegundoNivel).toBe(true);
    expect(componente.configuracionLista).toBe(false);

    componente.onTramiteEspecificoChange("gestion-inexistente");

    expect(componente.form.tramiteEspecifico).toBe("");
    expect(componente.configuracionLista).toBe(false);
    expect(componente.antecedentesDisponibles).toEqual([]);

    componente.onTramiteEspecificoChange("gestion-a1");

    expect(componente.configuracionLista).toBe(true);
    expect(componente.gestionEspecificaSeleccionada).toMatchObject({
      id: "gestion-a1",
      level: "N2",
    });
    expect(componente.antecedentesDisponibles.map(({ name }) => name)).toEqual([
      "Gestión A1",
      "Documento A1",
    ]);
    expect(componente.etapasGestion).toHaveLength(7);
    expect(
      componente.etapasGestion.map(({ porcentaje }) => porcentaje),
    ).toEqual([10, 20, 30, 40, 50, 80, 100]);
    expect(componente.etapasGestion[0]).toMatchObject({
      responsable: "",
      fechaEstimada: "",
      observacion: "",
    });

    expect(componente.antecedentesComplementarios).toEqual([]);
    componente.agregarAntecedenteComplementario();

    componente.antecedentesComplementarios[0].antecedente =
      "Documento complementario anterior";
    componente.onTramiteEspecificoChange("gestion-a2");

    expect(componente.antecedentesDisponibles.map(({ name }) => name)).toEqual([
      "Gestión A2",
      "Documento A2",
    ]);
    expect(componente.antecedentesComplementarios).toEqual([]);
  });

  it("reinicia modalidad, gestión y documentos al cambiar o borrar el tipo", () => {
    componente.onTipoTramiteChange("tipo-a");
    componente.onModalidadChange("subtramite");
    componente.onTramiteEspecificoChange("gestion-a1");
    componente.agregarAntecedenteComplementario();
    componente.antecedentesComplementarios[0].antecedente =
      "Documento complementario anterior";

    componente.onTipoTramiteChange("tipo-b");

    expect(componente.modalidadCreacion).toBeNull();
    expect(componente.form.tramiteEspecifico).toBe("");
    expect(componente.configuracionLista).toBe(false);
    expect(componente.antecedentesDisponibles).toEqual([]);
    expect(componente.antecedentesComplementarios).toEqual([]);

    componente.onTipoTramiteChange(null);

    expect(componente.tipoSeleccionado).toBeUndefined();
    expect(componente.tramitesEspecificos).toEqual([]);
    expect(componente.configuracionLista).toBe(false);
  });

  it("reinicia la gestión específica y sus documentos al cambiar la modalidad", () => {
    componente.onTipoTramiteChange("tipo-a");
    componente.onModalidadChange("subtramite");
    componente.onTramiteEspecificoChange("gestion-a1");

    componente.onModalidadChange("principal");

    expect(componente.form.tramiteEspecifico).toBe("");
    expect(componente.requiereSeleccionSegundoNivel).toBe(false);
    expect(componente.configuracionLista).toBe(true);
    expect(componente.antecedentesDisponibles.map(({ name }) => name)).toEqual([
      "Gestión A1",
      "Documento A1",
      "Gestión A2",
      "Documento A2",
    ]);
    expect(componente.etapasGestion).toHaveLength(7);
  });

  it("agrega antecedentes complementarios y elimina solo el seleccionado", () => {
    componente.onTipoTramiteChange("tipo-a");
    componente.onModalidadChange("principal");

    componente.agregarAntecedenteComplementario();
    componente.agregarAntecedenteComplementario();
    componente.antecedentesComplementarios[0].antecedente = "Primero";
    componente.antecedentesComplementarios[1].antecedente = "Segundo";

    componente.eliminarAntecedenteComplementario(0);

    expect(componente.antecedentesComplementarios).toHaveLength(1);
    expect(componente.antecedentesComplementarios[0].antecedente).toBe(
      "Segundo",
    );
  });

  it("selecciona y deselecciona todos los antecedentes disponibles", () => {
    componente.onTipoTramiteChange("tipo-a");
    componente.onModalidadChange("principal");

    expect(componente.todosAntecedentesSeleccionados).toBe(false);

    componente.seleccionarTodosAntecedentes(true);

    expect(componente.antecedentesSeleccionadosBorrador).toEqual([
      "gestion-a1",
      "a1",
      "gestion-a2",
      "a2",
    ]);
    expect(componente.todosAntecedentesSeleccionados).toBe(true);

    componente.seleccionarTodosAntecedentes(false);

    expect(componente.antecedentesSeleccionadosBorrador).toEqual([]);
    expect(componente.todosAntecedentesSeleccionados).toBe(false);
  });

  it("selecciona la jerarquía desde el padre y conserva selección parcial", () => {
    componente.tiposTramite = [
      {
        id: "tipo-jerarquia",
        nombre: "Tipo jerárquico",
        segundoNivelLabel: "Gestión específica",
        requiereSeleccionSegundoNivelParaPrincipal: false,
        sinSegundoNivel: false,
        antecedentesDirectos: [],
        complementariosDirectos: [],
        tramitesEspecificos: [
          {
            id: "gestion-jerarquia",
            nombre: "Gestión jerárquica",
            level: "N2",
            antecedentes: [
              antecedente("gestion-jerarquia", "Gestión jerárquica", "N2"),
              antecedente("padre", "Antecedente padre", "N3", "gestion-jerarquia"),
              antecedente("hijo", "Antecedente hijo", "N3", "padre"),
              antecedente("nieto", "Antecedente nieto", "N4", "hijo"),
            ],
          },
        ],
      },
    ];

    componente.onTipoTramiteChange("tipo-jerarquia");
    componente.onModalidadChange("principal");

    const gestion = componente.antecedentesDisponibles.find(({ id }) => id === "gestion-jerarquia")!;
    const padre = componente.antecedentesDisponibles.find(({ id }) => id === "padre")!;
    const hijo = componente.antecedentesDisponibles.find(({ id }) => id === "hijo")!;
    componente.cambiarSeleccionAntecedente(gestion, true);

    expect(componente.antecedentesSeleccionadosBorrador).toEqual([
      "gestion-jerarquia",
      "padre",
      "hijo",
      "nieto",
    ]);

    componente.cambiarSeleccionAntecedente(hijo, false);

    expect(componente.antecedentesSeleccionadosBorrador).toEqual([
      "gestion-jerarquia",
      "padre",
    ]);
    expect(componente.estaParcialmenteSeleccionado(gestion)).toBe(true);

    componente.cambiarSeleccionAntecedente(hijo, true);
    expect(componente.antecedentesSeleccionadosBorrador).toEqual([
      "gestion-jerarquia",
      "padre",
      "hijo",
    ]);
    expect(componente.estaParcialmenteSeleccionado(gestion)).toBe(true);

    componente.guardarSeleccionAntecedentes();
    expect(componente.antecedentesRequeridos).toMatchObject([
      { backgroundId: "gestion-jerarquia", level: "N2" },
      { backgroundId: "padre", level: "N3", parentBackgroundId: "gestion-jerarquia" },
      { backgroundId: "hijo", level: "N3", parentBackgroundId: "padre" },
    ]);
  });

  it("mantiene la estructura común de etapas para todos los tipos de trámite", () => {
    const etapasEsperadas = [
      "Consulta y definición de antecedentes",
      "Recolección de antecedentes y preparación del expediente",
      "Ingreso del expediente",
      "Revisión del expediente y emisión de observaciones",
      "Respuesta a las observaciones",
      "Aprobación del expediente",
      "Emisión o entrega del documento definitivo",
    ];

    for (const tipo of ["tipo-a", "tipo-b"]) {
      componente.onTipoTramiteChange(tipo);
      componente.onModalidadChange("principal");

      expect(componente.etapasGestion.map(({ etapa }) => etapa)).toEqual(
        etapasEsperadas,
      );
    }
  });

  it("impide crear el trámite con una selección incompleta", () => {
    const guardar = vi.spyOn(tramitesMock, "guardar");
    componente.onTipoTramiteChange("tipo-a");
    componente.onModalidadChange("subtramite");

    componente.crearTramite();

    expect(guardar).not.toHaveBeenCalled();
    expect(componente.mensajeCreacionVisible).toBe(false);
  });

  it("valida los datos obligatorios antes de enviar", () => {
    componente.onTipoTramiteChange("tipo-a");
    componente.onModalidadChange("principal");
    componente.form.fechaApertura = "15/10/2026";
    componente.form.fechaEstimadaTermino = "01/10/2026";

    componente.crearTramite();

    expect(componente.creando).toBe(false);
    expect(componente.erroresValidacion).toEqual(expect.arrayContaining([
      "Selecciona la estación de servicio.",
      "Selecciona la prioridad.",
      "Selecciona el responsable principal.",
      "Selecciona el solicitante (jefe de zona).",
      "La fecha estimada de término no puede ser anterior a la de apertura.",
    ]));
  });
});
