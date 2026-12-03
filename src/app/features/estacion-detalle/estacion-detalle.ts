import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  Output,
  inject,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormsModule } from "@angular/forms";
import { ButtonDirective } from "primeng/button";
import { DialogModule } from "primeng/dialog";
import { InfoCircleIcon } from "primeng/icons/infocircle";
import { InputTextModule } from "primeng/inputtext";
import { PopoverModule } from "primeng/popover";
import { ProgressSpinnerModule } from "primeng/progressspinner";
import { SelectModule } from "primeng/select";
import { Subscription, finalize } from "rxjs";
import { ApiClientError, mensajeDeError } from "../../shared/services/api-base";
import { BackendStation, CatalogStation } from "../../shared/services/api-models";
import {
  CatalogApiService,
  JefaturasEstaciones,
  PersonaJefatura,
} from "../../shared/services/catalog-api";
import { StationApiService } from "../../shared/services/station-api";

/** Estados que se pueden asignar a una estación desde el detalle. */
export const ESTADOS_ESTACION = ["Activa", "Inactiva"] as const;

export function severidadEstadoEstacion(
  estado: string | null | undefined,
): "success" | "warn" | "danger" | "secondary" {
  const normalizado = (estado ?? "").trim().toLowerCase();
  if (normalizado === "activa" || normalizado === "no") return "success";
  if (normalizado === "inactiva") return "danger";
  if (normalizado.includes("pendiente")) return "warn";
  return "secondary";
}

/** Campos que se pueden editar desde el detalle. Las jefaturas se editan por ID de persona. */
interface EdicionEstacion {
  zoneManagerId: string | null;
  commercialManagerId: string | null;
  estado: string;
}

/**
 * Opciones de una jefatura: las personas de la lista y, si no está en ella,
 * la persona asignada actualmente, para no perderla al editar.
 */
export function opcionesJefatura(
  personas: readonly PersonaJefatura[],
  actualId: string | null | undefined,
  actualNombre: string | null | undefined,
): PersonaJefatura[] {
  if (!actualId || personas.some(({ id }) => id === actualId)) return [...personas];
  return [{ id: actualId, nombre: actualNombre?.trim() || `Persona ${actualId}` }, ...personas];
}

/** Convierte una fila del listado al formato del detalle, para mostrarla mientras carga. */
function desdeResumen(resumen: BackendStation): CatalogStation {
  return {
    id: resumen.stationId,
    address: resumen.address,
    commune: resumen.comuna,
    legalName: resumen.legalName,
    zoneManagerId: resumen.zoneManagerId,
    commercialManagerId: resumen.commercialManagerId,
    zoneManager: resumen.zoneManager,
    commercialManager: resumen.commercialManager,
    companyRut: resumen.companyRut,
    legalRepresentative: resumen.legalRepresentative,
    legalRepresentativeRut: resumen.legalRepresentativeRut,
    estado: resumen.estado,
  };
}

@Component({
  selector: "app-estacion-detalle",
  standalone: true,
  imports: [
    ButtonDirective,
    DialogModule,
    FormsModule,
    InfoCircleIcon,
    InputTextModule,
    PopoverModule,
    ProgressSpinnerModule,
    SelectModule,
  ],
  templateUrl: "./estacion-detalle.html",
  styleUrl: "./estacion-detalle.scss",
})
export class EstacionDetalle {
  private readonly stationApi = inject(StationApiService);
  private readonly catalogApi = inject(CatalogApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  private _visible = false;
  private _resumen: BackendStation | null = null;
  private solicitudDetalle?: Subscription;
  private solicitudJefaturas?: Subscription;
  private jefaturas: JefaturasEstaciones | null = null;

  estacion: CatalogStation | null = null;
  cargando = false;
  errorCarga = "";
  guardando = false;
  errorGuardado = "";
  edicion: EdicionEstacion = { zoneManagerId: null, commercialManagerId: null, estado: "" };

  /** Personas seleccionables como jefe de zona (rol `JEFE ZONA`). */
  opcionesJefeZona: PersonaJefatura[] = [];
  /** Personas seleccionables como jefe comercial (rol `JEFE COMERCIAL`). */
  opcionesJefeComercial: PersonaJefatura[] = [];
  cargandoJefaturas = false;
  errorJefaturas = "";

  /** Fila del listado: se muestra de inmediato y se reemplaza por el detalle del backend. */
  @Input()
  set resumen(resumen: BackendStation | null) {
    const cambiaEstacion = resumen?.stationId !== this._resumen?.stationId;
    this._resumen = resumen;

    if (cambiaEstacion) {
      this.reiniciar();
      this.cargarSiCorresponde();
    }
  }

  get resumen(): BackendStation | null {
    return this._resumen;
  }

  @Input()
  set visible(visible: boolean) {
    const seAbre = visible && !this._visible;
    this._visible = visible;

    if (seAbre) {
      this.reiniciar();
      this.cargarSiCorresponde();
    }
  }

  get visible(): boolean {
    return this._visible;
  }

  @Output() readonly visibleChange = new EventEmitter<boolean>();
  /** Emite la estación guardada, para actualizar la fila del listado. */
  @Output() readonly estacionActualizada = new EventEmitter<CatalogStation>();

  /** Opciones de estado; incluye el valor actual si viene de la importación con otro texto. */
  get opcionesEstado(): string[] {
    const actual = this.estacion?.estado?.trim();
    const opciones: string[] = [...ESTADOS_ESTACION];
    return actual && !opciones.includes(actual) ? [...opciones, actual] : opciones;
  }

  /** `true` si los campos editables difieren de la estación cargada. */
  get hayCambios(): boolean {
    if (!this.estacion) return false;

    return (
      this.edicion.estado.trim() !== this.estacion.estado
      || (this.edicion.zoneManagerId ?? null) !== this.estacion.zoneManagerId
      || (this.edicion.commercialManagerId ?? null) !== this.estacion.commercialManagerId
    );
  }

  get puedeGuardar(): boolean {
    return this.hayCambios && !this.cargando && !this.errorCarga && !this.guardando;
  }

  actualizarVisibilidad(visible: boolean): void {
    if (!visible && this.guardando) return;

    this._visible = visible;
    if (!visible) {
      this.solicitudDetalle?.unsubscribe();
      this.solicitudJefaturas?.unsubscribe();
    }
    this.visibleChange.emit(visible);
  }

  guardarCambios(): void {
    if (!this.estacion || !this.puedeGuardar) return;

    const estado = this.edicion.estado.trim();
    if (!estado) {
      this.errorGuardado = "Selecciona el estado de la estación.";
      return;
    }

    const cambianJefaturas =
      (this.edicion.zoneManagerId ?? null) !== this.estacion.zoneManagerId
      || (this.edicion.commercialManagerId ?? null) !== this.estacion.commercialManagerId;
    // `updateStation` envía solo los IDs; los nombres los devuelve el backend.
    const cuerpo: CatalogStation = {
      ...this.estacion,
      zoneManagerId: this.edicion.zoneManagerId ?? null,
      commercialManagerId: this.edicion.commercialManagerId ?? null,
      estado,
    };

    this.guardando = true;
    this.errorGuardado = "";
    this.stationApi.updateStation(cuerpo).pipe(
      finalize(() => {
        this.guardando = false;
        this.changeDetector.markForCheck();
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (guardada) => {
        // Una reasignación puede sumar o quitar personas de las listas derivadas de estaciones.
        if (cambianJefaturas) this.catalogApi.invalidarJefaturas();
        this.establecerEstacion(guardada);
        this.estacionActualizada.emit(guardada);
      },
      error: (error: unknown) => {
        this.errorGuardado = mensajeDeError(
          error,
          "No fue posible guardar los cambios de la estación. Inténtalo nuevamente.",
        );
      },
    });
  }

  reintentarCarga(): void {
    this.cargarSiCorresponde();
  }

  reintentarJefaturas(): void {
    this.cargarJefaturas();
  }

  private reiniciar(): void {
    this.solicitudDetalle?.unsubscribe();
    this.solicitudJefaturas?.unsubscribe();
    this.cargandoJefaturas = false;
    this.establecerEstacion(this._resumen ? desdeResumen(this._resumen) : null);
    this.cargando = false;
    this.errorCarga = "";
    this.errorGuardado = "";
  }

  /** Muestra una estación y deja los campos editables con sus valores actuales. */
  private establecerEstacion(estacion: CatalogStation | null): void {
    this.estacion = estacion;
    this.edicion = {
      zoneManagerId: estacion?.zoneManagerId ?? null,
      commercialManagerId: estacion?.commercialManagerId ?? null,
      estado: estacion?.estado ?? "",
    };
    this.actualizarOpcionesJefaturas();
  }

  /** Recalcula las opciones solo cuando cambia la estación o la lista, no en cada revisión. */
  private actualizarOpcionesJefaturas(): void {
    this.opcionesJefeZona = opcionesJefatura(
      this.jefaturas?.jefesZona ?? [],
      this.estacion?.zoneManagerId,
      this.estacion?.zoneManager,
    );
    this.opcionesJefeComercial = opcionesJefatura(
      this.jefaturas?.jefesComerciales ?? [],
      this.estacion?.commercialManagerId,
      this.estacion?.commercialManager,
    );
  }

  private cargarJefaturas(): void {
    this.solicitudJefaturas?.unsubscribe();
    this.cargandoJefaturas = true;
    this.errorJefaturas = "";
    this.solicitudJefaturas = this.catalogApi.jefaturas().pipe(
      finalize(() => {
        this.cargandoJefaturas = false;
        this.changeDetector.markForCheck();
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (jefaturas) => {
        this.jefaturas = jefaturas;
        this.actualizarOpcionesJefaturas();
      },
      error: (error: unknown) => {
        this.errorJefaturas = error instanceof ApiClientError && error.status === 403
          ? "No tienes permisos para consultar la lista de jefaturas. Puedes mantener o quitar la asignación actual."
          : mensajeDeError(error, "No fue posible cargar la lista de jefaturas.");
      },
    });
  }

  private cargarSiCorresponde(): void {
    const id = this._resumen?.stationId;
    if (!this._visible || !id) return;

    this.cargarJefaturas();

    this.solicitudDetalle?.unsubscribe();
    this.cargando = true;
    this.errorCarga = "";
    this.solicitudDetalle = this.stationApi.station(id).pipe(
      finalize(() => {
        this.cargando = false;
        this.changeDetector.markForCheck();
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (estacion) => {
        this.establecerEstacion(estacion);
      },
      error: (error: unknown) => {
        this.errorCarga = mensajeDeError(
          error,
          "No fue posible cargar el detalle de la estación.",
        );
      },
    });
  }
}
