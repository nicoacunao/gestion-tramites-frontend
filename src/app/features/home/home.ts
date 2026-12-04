import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  QueryList,
  ViewChildren,
} from "@angular/core";
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from "@angular/forms";
import { RouterLink } from "@angular/router";
import { MessageService } from "primeng/api";
import { AvatarModule } from "primeng/avatar";
import { ButtonDirective } from "primeng/button";
import { CardModule } from "primeng/card";
import { DataViewModule } from "primeng/dataview";
import { DialogModule } from "primeng/dialog";
import { FileUploadModule } from "primeng/fileupload";
import { InputTextModule } from "primeng/inputtext";
import { TableModule } from "primeng/table";
import { TablePageEvent } from "primeng/table";
import { TagModule } from "primeng/tag";
import { SkeletonModule } from "primeng/skeleton";
import { TextareaModule } from "primeng/textarea";
import { ToastModule } from "primeng/toast";
import { catchError, combineLatest, of, Subscription } from "rxjs";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ConnectedUser, EditableUserProfile, UserSessionService } from "../../shared/services/user-session";
import { ApiClientError } from "../../shared/services/api-base";
import { CatalogApiService } from "../../shared/services/catalog-api";
import { ManagementContract, ManagementTypeNode, TrafficLight, BackendStation, BackendStationPage, CatalogStation, ImportStationsResponse, StationImportRowError } from "../../shared/services/api-models";
import { ManagementApiService } from "../../shared/services/management-api";
import { StationApiService } from "../../shared/services/station-api";
import { EstacionDetalle, etiquetaEstadoEstacion, severidadEstadoEstacion } from "../estacion-detalle/estacion-detalle";
import { tipoNivel1 } from "../../shared/services/management-presentation";
import { TiposTramitePanel } from "../../shared/components/tipos-tramite-panel/tipos-tramite-panel";
import { GestionAlcanceInfo } from "../../shared/components/gestion-alcance-info/gestion-alcance-info";

type QuickAccessId = "datos" | "estaciones" | "tareas" | "tipos" | "reporte";
type TaskSeverity = "success" | "warn" | "danger";
type TrafficLightStatus = TrafficLight;

interface QuickAccess {
  id: QuickAccessId;
  title: string;
  status?: string;
}

interface HomeTask {
  id: string;
  code: string;
  stationId: string;
  stationName: string;
  title: string;
  detail: string;
  /** Fecha `YYYY-MM-DD` para el atributo `datetime`. */
  updatedOn: string;
  /** Fecha `DD-MM-YYYY` para mostrar. */
  updatedAt: string;
  trafficStatus: TrafficLightStatus;
  trafficLabel: string;
  severity: TaskSeverity;
  route: string;
  queryParams: { detalle: string };
}

/** Cantidad de gestiones que se resumen en la pestaña; el resto está en Escritorio. */
const TASKS_PREVIEW = 3;

const TRAFFIC_SEVERITY: Record<TrafficLightStatus, TaskSeverity> = {
  "al-dia": "success",
  "proximo-vencer": "warn",
  atrasado: "danger",
};

const TRAFFIC_LABEL: Record<TrafficLightStatus, string> = {
  "al-dia": "Al día",
  "proximo-vencer": "Próximo a vencer",
  atrasado: "Atrasado",
};

/** Orden de urgencia para elegir qué gestiones resumir. */
const TRAFFIC_PRIORITY: Record<TrafficLightStatus, number> = {
  atrasado: 0,
  "proximo-vencer": 1,
  "al-dia": 2,
};

type ImportState = "idle" | "selected" | "verified" | "importing" | "completed";

/** Tamaño máximo aceptado por `POST /consultas/stations/import`. */
const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
const IMPORT_ROWS_PREVIEW = 10;

interface ImportResult {
  detail: string;
  rejectedRows: StationImportRowError[];
}

/** Jefatura de la importación que el backend no pudo asociar a una persona (422). */
export interface ImportPersonError {
  /** EDS de la estación (`details.stationId`). */
  stationId: string;
  /** Columna del archivo: «JEFE DE ZONA» o «JEFE COMERCIAL». */
  column: string;
  /** Texto de la celda (`details.name`). */
  value: string;
  /** Mensaje del backend. */
  message: string;
  /** Cómo corregir la celda sin cambiar el formato del archivo. */
  hint: string;
}

const IMPORT_PERSON_COLUMNS: Record<string, string> = {
  "JEFE ZONA": "JEFE DE ZONA",
  "JEFE COMERCIAL": "JEFE COMERCIAL",
};

const IMPORT_PERSON_HINTS: Record<string, string> = {
  AMBIGUOUS_IMPORT_PERSON:
    "Hay más de una persona con ese nombre para el rol. Escribe el nombre completo, con ambos apellidos, tal como está registrado.",
  INVALID_IMPORT_PERSON:
    "Escribe al menos un nombre y un apellido. Si la estación no tiene esta jefatura, deja la celda vacía o con un punto (.).",
};

/**
 * Interpreta `AMBIGUOUS_IMPORT_PERSON` e `INVALID_IMPORT_PERSON`
 * (`details: { stationId, role, name }`); `null` para cualquier otro error.
 */
export function importPersonError(error: ApiClientError | undefined): ImportPersonError | null {
  const hint = error?.code ? IMPORT_PERSON_HINTS[error.code] : undefined;
  if (!error || !hint) return null;
  const details = typeof error.details === "object" && error.details !== null
    ? error.details as { stationId?: unknown; role?: unknown; name?: unknown }
    : {};
  const text = (value: unknown) => typeof value === "string" ? value : "";
  const role = text(details.role);
  return {
    stationId: text(details.stationId),
    column: IMPORT_PERSON_COLUMNS[role] ?? role,
    value: text(details.name),
    message: error.message,
    hint,
  };
}

/** Estación del catálogo (`/catalogos/items`) con la forma del listado paginado. */
function aBackendStation(station: CatalogStation): BackendStation {
  return {
    stationId: station.id,
    legalName: station.legalName,
    address: station.address,
    comuna: station.commune,
    zoneManagerId: station.zoneManagerId,
    commercialManagerId: station.commercialManagerId,
    zoneManager: station.zoneManager ?? null,
    commercialManager: station.commercialManager ?? null,
    companyRut: station.companyRut ?? null,
    legalRepresentative: station.legalRepresentative ?? null,
    legalRepresentativeRut: station.legalRepresentativeRut ?? null,
    estado: station.estado,
  };
}

/** Minúsculas y sin tildes, para que "vina" encuentre "Viña". */
function normalizarBusqueda(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

@Component({
  selector: "app-home",
  standalone: true,
  imports: [
    AvatarModule,
    ButtonDirective,
    CardModule,
    DataViewModule,
    DialogModule,
    EstacionDetalle,
    GestionAlcanceInfo,
    FileUploadModule,
    InputTextModule,
    ReactiveFormsModule,
    RouterLink,
    SkeletonModule,
    TableModule,
    TagModule,
    TextareaModule,
    TiposTramitePanel,
    ToastModule,
  ],
  providers: [MessageService],
  templateUrl: "./home.html",
  styleUrl: "./home.scss",
})
export class Home {
  private readonly userSession = inject(UserSessionService);
  private readonly messageService = inject(MessageService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  @ViewChildren("quickAccessTab", { read: ElementRef })
  private quickAccessTabs?: QueryList<ElementRef<HTMLButtonElement>>;

  activeAccessId: QuickAccessId = "tareas";
  /** Hay accesos rápidos ocultos bajo el borde de la columna con scroll. */

  readonly user = this.userSession.currentUser;

  /** Límites tomados de `PUT /identidad/profile`. */
  readonly profileLimits = {
    names: 100,
    firstSurname: 80,
    secondSurname: 80,
    email: 254,
    phone: 30,
    description: 500,
  } as const;

  readonly userForm = new FormGroup({
    names: new FormControl("", {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(this.profileLimits.names)],
    }),
    firstSurname: new FormControl("", {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(this.profileLimits.firstSurname)],
    }),
    secondSurname: new FormControl("", {
      nonNullable: true,
      validators: [Validators.maxLength(this.profileLimits.secondSurname)],
    }),
    email: new FormControl("", {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(this.profileLimits.email)],
    }),
    phone: new FormControl("", {
      nonNullable: true,
      validators: [
        Validators.maxLength(this.profileLimits.phone),
        Validators.pattern(/^\+?[0-9][0-9\s-]{7,17}$/),
      ],
    }),
    description: new FormControl("", {
      nonNullable: true,
      validators: [Validators.maxLength(this.profileLimits.description)],
    }),
  });

  savingProfile = false;
  private readonly destroyRef = inject(DestroyRef);

  /** Pestañas de Inicio, ordenadas por uso. */
  readonly quickAccesses: QuickAccess[] = [
    { id: "tareas", title: "Mis tareas" },
    { id: "estaciones", title: "Estaciones" },
    { id: "tipos", title: "Tipos de trámite" },
    { id: "datos", title: "Mis datos" },
    { id: "reporte", title: "Reporte", status: "Próximamente" },
  ];

  tasks: HomeTask[] = [];
  /** Total de gestiones asignadas (la lista solo resume las más urgentes). */
  tasksTotal = 0;
  loadingTasks = true;
  tasksError = "";
  private tasksRequest?: Subscription;
  stations: BackendStation[] = [];
  stationPageSize = 10;
  readonly stationPageSizeOptions = [10, 25, 50];
  stationsTotal = 0;
  stationsPage = 1;
  private readonly stationPageCache = new Map<number, BackendStation[]>();
  private stationRequestPage: number | null = null;
  private stationRequest?: Subscription;
  /** Página que falló, para reintentarla. */
  private stationsFailedPage = 1;
  stationsLoading = true;
  stationsError = "";

  /** Búsqueda en Estaciones: filtra en el navegador sobre el catálogo completo. */
  stationSearch = "";
  private stationCatalog: BackendStation[] | null = null;
  private stationCatalogRequest?: Subscription;
  stationSearchLoading = false;
  stationSearchError = "";
  stationSearchResults: BackendStation[] = [];
  stationSearchPage = 1;
  /** Estación abierta en el modal de detalle. */
  stationDetail: BackendStation | null = null;
  stationDetailVisible = false;
  importDialogVisible = false;
  importState: ImportState = "idle";
  selectedImportFile: File | null = null;
  importError = "";
  importSummary = "";
  importRequestId = "";
  importErrorRows: StationImportRowError[] = [];
  /** Jefatura que impidió la importación; en ese caso no se guardó ninguna fila. */
  importPersonError: ImportPersonError | null = null;
  importResult: ImportResult | null = null;
  private readonly catalogApi = inject(CatalogApiService);

  constructor(private readonly managementApi: ManagementApiService, private readonly stationApi: StationApiService) {
    // El perfil completo puede llegar después de construir la vista: se refleja
    // en el formulario mientras la persona no haya empezado a editarlo.
    effect(() => {
      const user = this.user();
      if (!this.userForm.dirty && !this.savingProfile) {
        this.userForm.reset(this.profileFormValue(user));
      }
    });
    this.loadTasks();
    this.loadStations();
  }

  /** `true` mientras no se ha cargado ninguna página (se muestra el skeleton). */
  get stationsInitialLoading(): boolean {
    return this.stationsLoading && this.stations.length === 0;
  }

  /** `true` cuando hay un texto de búsqueda activo. */
  get searchingStations(): boolean {
    return this.stationSearch.trim().length > 0;
  }

  /** Filas que muestra la tabla: la página del backend o la del resultado de búsqueda. */
  get stationRows(): BackendStation[] {
    if (!this.searchingStations) return this.stations;
    const start = (this.stationSearchPage - 1) * this.stationPageSize;
    return this.stationSearchResults.slice(start, start + this.stationPageSize);
  }

  get stationRowsTotal(): number {
    return this.searchingStations ? this.stationSearchResults.length : this.stationsTotal;
  }

  get stationRowsPage(): number {
    return this.searchingStations ? this.stationSearchPage : this.stationsPage;
  }

  onStationSearch(value: string): void {
    this.stationSearch = value;
    this.stationSearchPage = 1;
    if (!this.searchingStations) return;
    if (this.stationCatalog) {
      this.filterStations();
      return;
    }
    this.loadStationCatalog();
  }

  /** Adelanta la carga del catálogo al enfocar el buscador, para que el primer resultado llegue antes. */
  prefetchStationCatalog(): void {
    if (!this.stationCatalog) this.loadStationCatalog();
  }

  clearStationSearch(): void {
    this.onStationSearch("");
  }

  retryStationSearch(): void {
    this.loadStationCatalog();
  }

  private loadStationCatalog(): void {
    if (this.stationCatalogRequest) return;
    this.stationSearchLoading = true;
    this.stationSearchError = "";
    this.stationCatalogRequest = this.catalogApi.catalogStations().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (catalog) => {
        this.stationCatalogRequest = undefined;
        this.stationCatalog = catalog.map(aBackendStation);
        this.stationSearchLoading = false;
        this.filterStations();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.stationCatalogRequest = undefined;
        this.stationSearchLoading = false;
        this.stationSearchError = error instanceof ApiClientError
          ? error.message
          : "No pudimos cargar las estaciones para buscar. Intenta de nuevo.";
        this.changeDetector.markForCheck();
      },
    });
  }

  private filterStations(): void {
    const terms = normalizarBusqueda(this.stationSearch).split(/\s+/).filter(Boolean);
    this.stationSearchResults = (this.stationCatalog ?? []).filter((station) => {
      const haystack = normalizarBusqueda(
        [station.stationId, station.legalName, station.address, station.comuna, station.zoneManager]
          .filter(Boolean)
          .join(" "),
      );
      return terms.every((term) => haystack.includes(term));
    });
  }

  loadStations(page = 1, force = false): void {
    if (!force && this.stationRequestPage === page) return;
    if (!force && this.stationsPage === page && this.stations.length > 0 && !this.stationsError) return;
    const cachedPage = this.stationPageCache.get(page);
    if (!force && cachedPage) {
      this.stations = cachedPage;
      this.stationsPage = page;
      this.stationsError = "";
      this.stationsLoading = false;
      this.changeDetector.markForCheck();
      return;
    }
    // Se conservan las filas actuales mientras carga otra página; la tabla
    // muestra su propio indicador de carga y el paginador no desaparece.
    this.stationsLoading = true;
    this.stationsError = "";
    this.changeDetector.markForCheck();
    this.stationRequest?.unsubscribe();
    this.stationRequestPage = page;
    this.stationRequest = this.stationApi.stations(page, this.stationPageSize).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (response: BackendStationPage) => {
        this.stationRequestPage = null;
        this.stationRequest = undefined;
        this.stationPageCache.set(response.meta.page, response.data);
        this.stations = response.data;
        this.stationsPage = response.meta.page;
        this.stationsTotal = response.meta.total;
        this.stationsLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: Error) => {
        this.stationRequestPage = null;
        this.stationRequest = undefined;
        this.stationsFailedPage = page;
        this.stationsError = error instanceof ApiClientError
          ? error.message
          : "No fue posible cargar las estaciones. Inténtalo nuevamente.";
        this.stationsLoading = false;
        this.changeDetector.markForCheck();
      },
    });
  }

  retryStations(): void {
    this.loadStations(this.stationsFailedPage, true);
  }

  onStationsPage(event: TablePageEvent): void {
    const pageSize = event.rows || this.stationPageSize;
    if (this.searchingStations) {
      if (pageSize !== this.stationPageSize) {
        this.stationPageSize = pageSize;
        this.stationPageCache.clear();
        this.stationsPage = 1;
        this.loadStations(1, true);
      }
      this.stationSearchPage = Math.floor(event.first / pageSize) + 1;
      return;
    }
    const page = Math.floor(event.first / pageSize) + 1;
    if (pageSize !== this.stationPageSize) {
      // Las páginas guardadas tienen el tamaño anterior: se descartan y se vuelve al inicio.
      this.stationPageSize = pageSize;
      this.stationPageCache.clear();
      this.stationsPage = 1;
      this.loadStations(1, true);
      return;
    }
    this.loadStations(page);
  }

  /**
   * `assignedToMe=true` hace que el backend devuelva solo las gestiones del
   * usuario autenticado; no se vuelve a filtrar en el cliente.
   */
  loadTasks(): void {
    this.tasksRequest?.unsubscribe();
    this.loadingTasks = true;
    this.tasksError = "";
    this.changeDetector.markForCheck();
    // El catálogo solo sirve para mostrar el tipo de trámite (nivel 1); si falla, se usa el texto del backend.
    const tipos = this.catalogApi.managementTypes().pipe(catchError(() => of(null)));
    this.tasksRequest = combineLatest({ items: this.managementApi.managements(true), tipos }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ items, tipos: catalogo }) => {
        this.tasksTotal = items.length;
        this.tasks = [...items]
          .sort((a, b) => this.compareUrgency(a, b))
          .slice(0, TASKS_PREVIEW)
          .map((item) => this.toTask(item, catalogo));
        this.loadingTasks = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.tasks = [];
        this.tasksTotal = 0;
        this.tasksError = error instanceof ApiClientError
          ? error.message
          : "No fue posible cargar tus gestiones. Inténtalo nuevamente.";
        this.loadingTasks = false;
        this.changeDetector.markForCheck();
      },
    });
  }

  private compareUrgency(a: ManagementContract, b: ManagementContract): number {
    const byTraffic = TRAFFIC_PRIORITY[this.trafficOf(a)] - TRAFFIC_PRIORITY[this.trafficOf(b)];
    if (byTraffic !== 0) return byTraffic;
    // Sin fecha estimada va al final.
    return (a.estimatedCompletionOn ?? "9999-12-31").localeCompare(b.estimatedCompletionOn ?? "9999-12-31");
  }

  private trafficOf(item: ManagementContract): TrafficLightStatus {
    const value = item.trafficLight ?? item.semaforo;
    return value && value in TRAFFIC_SEVERITY ? value : "al-dia";
  }

  private toTask(item: ManagementContract, catalogo: ManagementTypeNode[] | null): HomeTask {
    const trafficStatus = this.trafficOf(item);
    const updatedOn = (item.lastReviewedOn ?? item.openedOn).slice(0, 10);
    return {
      id: item.id,
      code: item.code ?? item.codigo ?? `Gestión ${item.id}`,
      stationId: item.stationId,
      stationName: item.stationName ?? item.legalName ?? "",
      // `managementTypeName` junta todos los niveles; se muestra solo el tipo de trámite (nivel 1).
      title: tipoNivel1(item.managementTypeName, catalogo)
        ?? (item.managementTypeName?.trim() || "Gestión sin tipo asignado"),
      detail: item.status,
      updatedOn,
      updatedAt: this.formatDate(updatedOn),
      trafficStatus,
      trafficLabel: item.trafficLightLabel ?? item.semaforoEtiqueta ?? TRAFFIC_LABEL[trafficStatus],
      severity: TRAFFIC_SEVERITY[trafficStatus],
      route: "/todas-las-gestiones",
      queryParams: { detalle: item.id },
    };
  }

  private formatDate(isoDate: string): string {
    const [year, month, day] = isoDate.split("-");
    return year && month && day ? `${day}-${month}-${year}` : isoDate;
  }



  selectQuickAccess(id: QuickAccessId): void {
    this.activeAccessId = id;
  }

  handleTabKey(event: KeyboardEvent, currentId: QuickAccessId): void {
    const currentIndex = this.quickAccesses.findIndex(
      (access) => access.id === currentId,
    );
    let nextIndex = currentIndex;

    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % this.quickAccesses.length;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + this.quickAccesses.length) %
        this.quickAccesses.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = this.quickAccesses.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    this.selectQuickAccess(this.quickAccesses[nextIndex].id);
    this.quickAccessTabs?.get(nextIndex)?.nativeElement.focus();
  }

  resetUserData(): void {
    this.userForm.reset(this.profileFormValue(this.user()));
  }

  saveUserData(): void {
    if (this.savingProfile) {
      return;
    }

    if (this.userForm.invalid) {
      this.userForm.markAllAsTouched();
      return;
    }

    this.savingProfile = true;
    this.userForm.disable({ emitEvent: false });
    this.userSession.updateProfile(this.userForm.getRawValue()).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (user) => {
        this.endProfileSave();
        this.userForm.reset(this.profileFormValue(user));
        this.messageService.add({
          severity: "success",
          summary: "Datos actualizados",
          detail: "Los cambios de tu perfil se guardaron correctamente.",
          life: 4500,
        });
      },
      error: (error: unknown) => {
        // Se rehabilita antes de marcar errores: `enable()` recalcula la validez
        // y borraría un error asignado con anterioridad.
        this.endProfileSave();
        this.handleProfileError(error);
      },
    });
  }

  private endProfileSave(): void {
    this.savingProfile = false;
    this.userForm.enable({ emitEvent: false });
    this.changeDetector.markForCheck();
  }

  private handleProfileError(error: unknown): void {
    const apiError = error instanceof ApiClientError ? error : undefined;

    // 401 lo resuelve el interceptor redirigiendo al login.
    if (apiError?.status === 401) {
      return;
    }

    if (apiError?.status === 409) {
      const email = this.userForm.controls.email;
      email.setErrors({ ...email.errors, conflict: true });
      email.markAsTouched();
      return;
    }

    this.messageService.add({
      severity: "error",
      summary: "No se guardaron los cambios",
      detail: apiError?.message ?? "No fue posible guardar tu perfil. Inténtalo nuevamente.",
      life: 6000,
    });
  }

  private profileFormValue(user: ConnectedUser): EditableUserProfile {
    return {
      names: user.names,
      firstSurname: user.firstSurname,
      secondSurname: user.secondSurname,
      email: user.email,
      phone: user.phone,
      description: user.description,
    };
  }

  openImportDialog(): void {
    this.importDialogVisible = true;
    this.resetImport();
  }

  closeImportDialog(): void {
    if (this.importState !== "importing") this.importDialogVisible = false;
  }

  onImportFileSelect(event: { files?: File[] }): void {
    const file = event.files?.[0] ?? null;
    this.selectedImportFile = file;
    this.importError = "";
    this.importErrorRows = [];
    this.importPersonError = null;
    this.importSummary = "";
    this.importResult = null;
    this.importState = file ? "selected" : "idle";
  }

  verifyImportFile(): void {
    if (!this.selectedImportFile) return;
    const extension = this.selectedImportFile.name.split(".").pop()?.toLowerCase();
    if (!extension || !["xlsx", "csv"].includes(extension)) {
      this.importError = "El archivo debe estar en formato Excel (.xlsx) o CSV (.csv).";
      return;
    }
    if (this.selectedImportFile.size === 0) {
      this.importError = "El archivo está vacío. Selecciona un archivo con registros.";
      return;
    }
    if (this.selectedImportFile.size > IMPORT_MAX_BYTES) {
      this.importError = "El archivo supera el máximo permitido de 10 MB.";
      return;
    }
    this.importError = "";
    this.importSummary = extension === "csv"
      ? "Formato CSV reconocido. Se validarán las columnas y los IDs antes de guardar."
      : "Formato Excel reconocido. Se validarán las columnas y los IDs antes de guardar.";
    this.importState = "verified";
  }

  confirmImport(): void {
    if (!this.selectedImportFile || this.importState !== "verified") return;
    this.importState = "importing";
    this.importError = "";
    this.importErrorRows = [];
    this.importPersonError = null;
    this.stationApi.importStations(this.selectedImportFile).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ data, meta }: ImportStationsResponse) => {
        this.importRequestId = meta.requestId;
        const rejectedRows = meta.rejectedRows ?? [];
        const detail = `${data.length} estaciones procesadas: ${meta.created} nuevas, ${meta.updated} actualizadas${meta.rejected ? ` y ${meta.rejected} rechazadas` : ""}.`;
        this.stationPageCache.clear();
        this.stationCatalog = null;
        if (this.searchingStations) this.loadStationCatalog();
        // La importación puede crear personas y reasignar jefaturas.
        this.catalogApi.invalidarJefaturas();
        this.loadStations(1, true);

        if (meta.rejected > 0) {
          // Se mantiene el diálogo abierto para que la persona vea qué filas corregir.
          this.importState = "completed";
          this.importSummary = "";
          this.importResult = { detail, rejectedRows };
          this.changeDetector.markForCheck();
          return;
        }

        this.importState = "verified";
        this.importDialogVisible = false;
        this.messageService.add({ severity: "success", summary: "Importación completada", detail, life: 6000 });
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.importState = "verified";
        // El aviso «Formato reconocido…» ya no aplica cuando el backend rechazó el archivo.
        this.importSummary = "";
        const apiError = error instanceof ApiClientError ? error : undefined;
        this.importRequestId = apiError?.requestId ?? "";
        this.importErrorRows = this.extractImportRowErrors(apiError?.details);
        this.importPersonError = importPersonError(apiError);
        this.importError = apiError?.code === "INVALID_MULTIPART"
          ? `El servidor indicó: ${apiError.message} Vuelve a seleccionar el archivo e inténtalo nuevamente.`
          : apiError?.message ?? "No fue posible importar el archivo. Inténtalo nuevamente.";
        this.changeDetector.markForCheck();
      },
    });
  }

  resetImport(): void {
    this.selectedImportFile = null;
    this.importState = "idle";
    this.importError = "";
    this.importErrorRows = [];
    this.importPersonError = null;
    this.importSummary = "";
    this.importRequestId = "";
    this.importResult = null;
  }

  /** Filas mostradas en el diálogo; el resto se resume con un contador. */
  visibleImportRows(rows: StationImportRowError[]): StationImportRowError[] {
    return rows.slice(0, IMPORT_ROWS_PREVIEW);
  }

  hiddenImportRowsCount(rows: StationImportRowError[]): number {
    return Math.max(0, rows.length - IMPORT_ROWS_PREVIEW);
  }

  stationStatusLabel(status: string | null | undefined): string {
    return etiquetaEstadoEstacion(status);
  }

  stationStatusSeverity(status: string | null | undefined) {
    return severidadEstadoEstacion(status);
  }

  openStationDetail(station: BackendStation): void {
    this.stationDetail = station;
    this.stationDetailVisible = true;
  }

  /** Refleja en el listado (y en las páginas guardadas) la estación editada en el detalle. */
  onStationUpdated(updated: CatalogStation): void {
    const replace = (station: BackendStation): BackendStation =>
      station.stationId !== updated.id
        ? station
        : {
            ...station,
            legalName: updated.legalName,
            address: updated.address,
            comuna: updated.commune,
            zoneManagerId: updated.zoneManagerId,
            commercialManagerId: updated.commercialManagerId,
            zoneManager: updated.zoneManager ?? null,
            commercialManager: updated.commercialManager ?? null,
            companyRut: updated.companyRut ?? null,
            legalRepresentative: updated.legalRepresentative ?? null,
            legalRepresentativeRut: updated.legalRepresentativeRut ?? null,
            estado: updated.estado,
          };

    this.stations = this.stations.map(replace);
    this.stationCatalog = this.stationCatalog?.map(replace) ?? null;
    this.stationSearchResults = this.stationSearchResults.map(replace);
    this.stationPageCache.forEach((rows, page) => this.stationPageCache.set(page, rows.map(replace)));
    this.stationDetail =
      [...this.stations, ...this.stationSearchResults].find((station) => station.stationId === updated.id)
      ?? this.stationDetail;
    this.changeDetector.markForCheck();
  }

  /** `details.errors` de `INVALID_IMPORT_ROWS` (422): fila y motivo de cada rechazo. */
  private extractImportRowErrors(details: unknown): StationImportRowError[] {
    const errors = typeof details === "object" && details !== null
      ? (details as { errors?: unknown }).errors
      : undefined;
    if (!Array.isArray(errors)) return [];
    return errors.filter((item): item is StationImportRowError =>
      typeof item === "object"
      && item !== null
      && typeof (item as StationImportRowError).row === "number"
      && typeof (item as StationImportRowError).message === "string");
  }

}
