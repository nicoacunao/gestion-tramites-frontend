import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, OnInit } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { TreeNode } from "primeng/api";
import { ButtonDirective } from "primeng/button";
import { SkeletonModule } from "primeng/skeleton";
import { TreeTableModule } from "primeng/treetable";
import { combineLatest, Subscription } from "rxjs";
import { ApiClientError, mensajeDeError } from "../../services/api-base";
import { CatalogApiService } from "../../services/catalog-api";
import { arbolTiposGestion, expandirTodo, TipoGestionFila } from "../../services/tipos-gestion-arbol";

/** Nombre de cada nivel de la jerarquía, según el catálogo. */
export function nombreNivel(nivel: number): string {
  if (nivel === 1) return "Tipo de trámite";
  if (nivel === 2) return "Gestión específica";
  return "Documento";
}

/** Filas de relleno mientras carga, con sangrías que anticipan la jerarquía. */
const NIVELES_SKELETON = [1, 2, 3, 3, 2, 1, 2, 1] as const;

/**
 * Mantenedor de tipos de trámite (`tipo_gestion`): lista jerárquica de solo
 * lectura con paginación sobre los tipos de nivel 1 y orden por nombre.
 */
@Component({
  selector: "app-tipos-tramite-panel",
  imports: [TreeTableModule, SkeletonModule, ButtonDirective],
  templateUrl: "./tipos-tramite-panel.html",
  styleUrl: "./tipos-tramite-panel.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TiposTramitePanel implements OnInit {
  private readonly catalogApi = inject(CatalogApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private request?: Subscription;

  readonly rowsPerPageOptions = [10, 25, 50];
  readonly nombreNivel = nombreNivel;
  readonly skeletonNodes: TreeNode[] = NIVELES_SKELETON.map((level, index) => ({
    key: `skeleton-${index}`,
    data: { level },
  }));

  nodes: TreeNode<TipoGestionFila>[] = [];
  loading = true;
  error = "";
  /** Tipos de nivel 1 (las filas que se paginan). */
  rootCount = 0;
  /** Registros de todos los niveles. */
  totalCount = 0;
  allExpanded = false;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.error = "";
    this.request = combineLatest([this.catalogApi.managementTypes(), this.catalogApi.scopes()])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([tipos, ambitos]) => {
          this.nodes = arbolTiposGestion(tipos, ambitos);
          this.rootCount = this.nodes.length;
          this.totalCount = tipos.length;
          this.allExpanded = false;
          this.loading = false;
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          this.nodes = [];
          this.error = error instanceof ApiClientError && error.status === 403
            ? "No tienes permisos para ver el catálogo de tipos de trámite."
            : mensajeDeError(error, "No se pudo cargar el catálogo de tipos de trámite.");
          this.loading = false;
          this.changeDetector.markForCheck();
        },
      });
  }

  toggleAll(): void {
    this.allExpanded = !this.allExpanded;
    expandirTodo(this.nodes, this.allExpanded);
    // PrimeNG vuelve a serializar el árbol solo cuando cambia la referencia.
    this.nodes = [...this.nodes];
  }
}
