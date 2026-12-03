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
import { mensajeDeError } from "../../shared/services/api-base";
import { BackendStation, CatalogStation } from "../../shared/services/api-models";
import { StationApiService } from "../../shared/services/station-api";

/** Estados que se pueden asignar a una estación desde el detalle. */
export const ESTADOS_ESTACION = ["Activa", "Inactiva"] as const;

/** Máximo de caracteres de jefe de zona y jefe comercial (`Station` en el backend). */
export const MAXIMO_NOMBRE_JEFE = 150;

export function severidadEstadoEstacion(
  estado: string | null | undefined,
): "success" | "warn" | "danger" | "secondary" {
  const normalizado = (estado ?? "").trim().toLowerCase();
  if (normalizado === "activa" || normalizado === "no") return "success";
  if (normalizado === "inactiva") return "danger";
  if (normalizado.includes("pendiente")) return "warn";
  return "secondary";
}

/** Campos que se pueden editar desde el detalle. */
interface EdicionEstacion {
  zoneManager: string;
  commercialManager: string;
  estado: string;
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
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  private _visible = false;
  private _resumen: BackendStation | null = null;
  private solicitudDetalle?: Subscription;

  readonly maximoNombreJefe = MAXIMO_NOMBRE_JEFE;

  estacion: CatalogStation | null = null;
  cargando = false;
  errorCarga = "";
  guardando = false;
  errorGuardado = "";
  edicion: EdicionEstacion = { zoneManager: "", commercialManager: "", estado: "" };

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
      || this.edicion.zoneManager.trim() !== (this.estacion.zoneManager ?? "")
      || this.edicion.commercialManager.trim() !== (this.estacion.commercialManager ?? "")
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

    const cuerpo: CatalogStation = {
      ...this.estacion,
      zoneManager: this.edicion.zoneManager.trim() || null,
      commercialManager: this.edicion.commercialManager.trim() || null,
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

  private reiniciar(): void {
    this.solicitudDetalle?.unsubscribe();
    this.establecerEstacion(this._resumen ? desdeResumen(this._resumen) : null);
    this.cargando = false;
    this.errorCarga = "";
    this.errorGuardado = "";
  }

  /** Muestra una estación y deja los campos editables con sus valores actuales. */
  private establecerEstacion(estacion: CatalogStation | null): void {
    this.estacion = estacion;
    this.edicion = {
      zoneManager: estacion?.zoneManager ?? "",
      commercialManager: estacion?.commercialManager ?? "",
      estado: estacion?.estado ?? "",
    };
  }

  private cargarSiCorresponde(): void {
    const id = this._resumen?.stationId;
    if (!this._visible || !id) return;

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
