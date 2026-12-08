import { Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { forkJoin } from "rxjs";
import { Breadcrumbs } from "../../shared/components/breadcrumbs/breadcrumbs";
import { mensajeDeError } from "../../shared/services/api-base";
import { CatalogStation, MANAGEMENT_STATUSES } from "../../shared/services/api-models";
import { CatalogApiService } from "../../shared/services/catalog-api";
import { TramitesMock } from "../../shared/services/tramites-mock";
import { Tramite } from "../tramites/models/tramite";
import {
  CATEGORIAS_MAPA,
  CategoriaMapa,
  CategoriaMapaInfo,
  Limites,
  PuntoComuna,
  aGeoJson,
  buscarPuntos,
  construirMapa,
  dentroDeLimites,
  resumenPunto,
} from "./mapa-datos";
import { EnfoqueMapa, MapaLienzo } from "./mapa-lienzo/mapa-lienzo";

const TODAS_LAS_CATEGORIAS = new Set<CategoriaMapa>(CATEGORIAS_MAPA.map(({ id }) => id));
/** Gestiones que se muestran por estación en la ficha antes de "y N más". */
const GESTIONES_POR_ESTACION = 4;
const ZOOM_COMUNA = 11;

/** Lee `?ver=atrasado,al-dia` (categorías visibles). Sin parámetro, todas. */
function visiblesDesdeUrl(valor: string | null): Set<CategoriaMapa> {
  if (!valor) return new Set(TODAS_LAS_CATEGORIAS);
  const elegidas = valor.split(",").filter((id): id is CategoriaMapa =>
    TODAS_LAS_CATEGORIAS.has(id as CategoriaMapa),
  );
  return new Set(elegidas.length ? elegidas : TODAS_LAS_CATEGORIAS);
}

@Component({
  selector: "app-mapa",
  standalone: true,
  imports: [Breadcrumbs, MapaLienzo, RouterLink],
  templateUrl: "./mapa.html",
  styleUrl: "./mapa.scss",
})
export class Mapa {
  private readonly catalogApi = inject(CatalogApiService);
  private readonly tramitesApi = inject(TramitesMock);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly breadcrumbs = [{ label: "Inicio", route: "/home" }, { label: "Mapa" }];
  readonly categorias = CATEGORIAS_MAPA;
  readonly estados = MANAGEMENT_STATUSES;
  readonly gestionesPorEstacion = GESTIONES_POR_ESTACION;
  readonly resumenPunto = resumenPunto;
  readonly reducirMovimiento =
    typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  readonly cargando = signal(true);
  readonly error = signal("");
  readonly errorMapa = signal("");
  private readonly estaciones = signal<CatalogStation[]>([]);
  private readonly tramites = signal<Tramite[]>([]);

  readonly estado = signal<string | null>(null);
  readonly visibles = signal<ReadonlySet<CategoriaMapa>>(new Set(TODAS_LAS_CATEGORIAS));
  readonly consulta = signal("");
  readonly seleccion = signal<string | null>(null);
  readonly resaltado = signal<string | null>(null);
  readonly enfoque = signal<EnfoqueMapa | null>(null);
  private readonly limites = signal<Limites | null>(null);

  readonly resultado = computed(() =>
    construirMapa(this.estaciones(), this.tramites(), {
      estado: this.estado(),
      visibles: this.visibles(),
    }),
  );
  readonly datosMapa = computed(() => aGeoJson(this.resultado().puntos));

  /** Comunas del listado: las que están en la vista del mapa y coinciden con la búsqueda. */
  readonly listado = computed(() => {
    const encontrados = buscarPuntos(this.resultado().puntos, this.consulta());
    // Al buscar se listan todas las coincidencias, aunque estén fuera de la vista.
    return this.consulta().trim()
      ? encontrados
      : encontrados.filter((punto) => dentroDeLimites(punto, this.limites()));
  });
  readonly estacionesEnListado = computed(() =>
    this.listado().reduce((total, punto) => total + punto.estaciones.length, 0),
  );

  readonly puntoSeleccionado = computed(
    () => this.resultado().puntos.find(({ codigo }) => codigo === this.seleccion()) ?? null,
  );

  constructor() {
    const parametros = this.route.snapshot.queryParamMap;
    const estado = parametros.get("estado");
    this.estado.set(estado && (MANAGEMENT_STATUSES as readonly string[]).includes(estado) ? estado : null);
    this.visibles.set(visiblesDesdeUrl(parametros.get("ver")));
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set("");
    forkJoin({
      estaciones: this.catalogApi.catalogStations(),
      tramites: this.tramitesApi.cargarTodos(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ estaciones, tramites }) => {
          this.estaciones.set(estaciones);
          this.tramites.set(tramites);
          this.cargando.set(false);
        },
        error: (error: unknown) => {
          this.error.set(
            mensajeDeError(error, "No fue posible cargar las estaciones y gestiones. Inténtalo nuevamente."),
          );
          this.cargando.set(false);
        },
      });
  }

  estaVisible(categoria: CategoriaMapa): boolean {
    return this.visibles().has(categoria);
  }

  alternarCategoria(categoria: CategoriaMapa): void {
    const visibles = new Set(this.visibles());
    if (visibles.has(categoria)) visibles.delete(categoria);
    else visibles.add(categoria);
    this.visibles.set(visibles);
    this.soltarSeleccionOculta();
    this.guardarEnUrl();
  }

  /** Muestra solo esa categoría; si ya era la única, vuelve a mostrar todas. */
  aislarCategoria(categoria: CategoriaMapa): void {
    const visibles = this.visibles();
    const yaAislada = visibles.size === 1 && visibles.has(categoria);
    this.visibles.set(yaAislada ? new Set(TODAS_LAS_CATEGORIAS) : new Set([categoria]));
    this.soltarSeleccionOculta();
    this.guardarEnUrl();
  }

  cambiarEstado(valor: string): void {
    this.estado.set(valor || null);
    this.soltarSeleccionOculta();
    this.guardarEnUrl();
  }

  limpiarFiltros(): void {
    this.estado.set(null);
    this.visibles.set(new Set(TODAS_LAS_CATEGORIAS));
    this.consulta.set("");
    this.guardarEnUrl();
  }

  readonly hayFiltros = computed(
    () => !!this.estado() || this.visibles().size !== TODAS_LAS_CATEGORIAS.size,
  );

  seleccionarDesdeMapa(codigo: string | null): void {
    this.seleccion.set(codigo);
  }

  seleccionarDesdeListado(punto: PuntoComuna): void {
    this.seleccion.set(punto.codigo);
    this.enfoque.set({ id: Date.now(), lng: punto.lng, lat: punto.lat, zoom: ZOOM_COMUNA });
  }

  cerrarFicha(): void {
    this.seleccion.set(null);
  }

  actualizarLimites(limites: Limites): void {
    this.limites.set(limites);
  }

  etiquetaCategoria(id: CategoriaMapa): CategoriaMapaInfo {
    return CATEGORIAS_MAPA.find((categoria) => categoria.id === id) ?? CATEGORIAS_MAPA[0];
  }

  private soltarSeleccionOculta(): void {
    if (this.seleccion() && !this.puntoSeleccionado()) this.seleccion.set(null);
  }

  /** Deja los filtros en la URL para poder compartir la vista. */
  private guardarEnUrl(): void {
    const visibles = this.visibles();
    void this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: {
        estado: this.estado() ?? null,
        ver:
          visibles.size === TODAS_LAS_CATEGORIAS.size
            ? null
            : CATEGORIAS_MAPA.filter(({ id }) => visibles.has(id)).map(({ id }) => id).join(","),
      },
    });
  }
}
