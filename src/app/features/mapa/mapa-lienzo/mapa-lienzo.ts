import type { FeatureCollection, Point } from "geojson";
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewEncapsulation,
  effect,
  input,
  output,
  viewChild,
} from "@angular/core";
import {
  type ExpressionSpecification,
  type FilterSpecification,
  type GeoJSONSource,
  type LngLatBoundsLike,
  Map as MapaMapLibre,
  type MapGeoJSONFeature,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
} from "maplibre-gl";
import { CATEGORIAS_MAPA, Limites, SEVERIDAD } from "../mapa-datos";

/** Estilo base minimalista, sin API key (OpenFreeMap, datos de OpenStreetMap). */
const ESTILO_BASE = "https://tiles.openfreemap.org/styles/positron";

/** Chile continental, de Visviri a Cabo de Hornos. */
const LIMITES_CHILE: LngLatBoundsLike = [
  [-76.2, -56.2],
  [-66.0, -17.4],
];

const FUENTE = "comunas";
const FUENTE_VACIA: FeatureCollection = { type: "FeatureCollection", features: [] };
const COLOR_SELECCION = "#0f5f6e";
const FUENTE_TEXTO = ["Noto Sans Bold"];

/** Pedido de mover la cámara; `id` cambia en cada pedido para repetir el mismo destino. */
export interface EnfoqueMapa {
  id: number;
  lng: number;
  lat: number;
  zoom: number;
}

/**
 * Agrega una sola vez la hoja de estilos de MapLibre. Angular la publica como
 * `maplibre.css` sin inyectarla, para no sumarla a la carga inicial de la app.
 */
function cargarEstilosMapLibre(): void {
  if (document.getElementById("maplibre-css")) return;
  const enlace = document.createElement("link");
  enlace.id = "maplibre-css";
  enlace.rel = "stylesheet";
  enlace.href = "maplibre.css";
  document.head.appendChild(enlace);
}

/**
 * MapLibre busca su worker junto a su propio módulo, y el empaquetado de
 * Angular lo mueve. Angular copia el worker a `maplibre/` (ver angular.json).
 */
function configurarWorkerMapLibre(): void {
  setWorkerUrl(new URL("maplibre/maplibre-gl-worker.mjs", document.baseURI).href);
}

/** Medidas del pin en píxeles CSS; se dibuja al doble para pantallas retina. */
const PIN_ANCHO = 28;
const PIN_ALTO = 36;
const PIN_ESCALA = 2;

/**
 * Dibuja un pin (gota) de un color, con un círculo interior donde va el
 * número de estaciones. El de "sin gestiones" es blanco con borde gris.
 */
function dibujarPin(relleno: string, borde: string): ImageData | null {
  const canvas = document.createElement("canvas");
  canvas.width = PIN_ANCHO * PIN_ESCALA;
  canvas.height = PIN_ALTO * PIN_ESCALA;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(PIN_ESCALA, PIN_ESCALA);

  const cx = PIN_ANCHO / 2;
  const r = PIN_ANCHO / 2 - 2;
  const cy = r + 2;
  const punta = PIN_ALTO - 1.5;

  const gota = new Path2D();
  gota.moveTo(cx, punta);
  gota.bezierCurveTo(cx - 4, punta - 7, cx - r, cy + r * 0.55, cx - r, cy);
  gota.arc(cx, cy, r, Math.PI, 0);
  gota.bezierCurveTo(cx + r, cy + r * 0.55, cx + 4, punta - 7, cx, punta);
  gota.closePath();

  ctx.shadowColor = "rgb(28 36 51 / 30%)";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = relleno;
  ctx.fill(gota);
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = borde;
  ctx.stroke(gota);

  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Lienzo del mapa: el único lugar que conoce MapLibre. Recibe las comunas
 * como GeoJSON y avisa clics y movimientos; no decide qué se muestra.
 */
@Component({
  selector: "app-mapa-lienzo",
  standalone: true,
  template: `<div #contenedor class="mapa-lienzo" role="region" aria-label="Mapa de estaciones por comuna"></div>`,
  styleUrl: "./mapa-lienzo.scss",
  encapsulation: ViewEncapsulation.None,
})
export class MapaLienzo implements AfterViewInit, OnDestroy {
  readonly datos = input<FeatureCollection>(FUENTE_VACIA);
  readonly seleccion = input<string | null>(null);
  readonly resaltado = input<string | null>(null);
  readonly enfoque = input<EnfoqueMapa | null>(null);
  /** Evita animaciones de cámara si la persona prefiere menos movimiento. */
  readonly reducirMovimiento = input(false);

  readonly seleccionar = output<string | null>();
  readonly limitesCambio = output<Limites>();
  readonly error = output<string>();

  private readonly contenedor = viewChild.required<ElementRef<HTMLDivElement>>("contenedor");
  private mapa?: MapaMapLibre;
  private listo = false;
  private llegadaHecha = false;

  constructor() {
    effect(() => {
      const datos = this.datos();
      if (!this.listo) return;
      (this.mapa?.getSource(FUENTE) as GeoJSONSource | undefined)?.setData(datos);
      this.llegada(datos);
    });

    effect(() => {
      const marcados = [this.seleccion(), this.resaltado()].filter((c): c is string => !!c);
      const seleccion = this.seleccion() ?? "";
      if (!this.listo || !this.mapa) return;
      this.mapa.setFilter("comunas-halo", ["in", ["get", "codigo"], ["literal", marcados]]);
      this.mapa.setFilter("comunas-pin", [
        "all",
        ["!", ["has", "point_count"]],
        ["!=", ["get", "codigo"], seleccion],
      ]);
      this.mapa.setFilter("comunas-pin-seleccionado", ["==", ["get", "codigo"], seleccion]);
    });

    effect(() => {
      const enfoque = this.enfoque();
      if (!enfoque || !this.mapa) return;
      const destino = { center: [enfoque.lng, enfoque.lat] as [number, number], zoom: enfoque.zoom };
      if (this.reducirMovimiento()) this.mapa.jumpTo(destino);
      else this.mapa.flyTo({ ...destino, speed: 1.4, essential: false });
    });
  }

  ngAfterViewInit(): void {
    cargarEstilosMapLibre();
    configurarWorkerMapLibre();
    const mapa = new MapaMapLibre({
      container: this.contenedor().nativeElement,
      style: ESTILO_BASE,
      // Parte un poco más lejos: al llegar los datos, la cámara se posa sobre Chile.
      center: [-71, -36],
      zoom: 2.6,
      minZoom: 2.5,
      maxZoom: 14,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    this.mapa = mapa;
    mapa.touchZoomRotate.disableRotation();
    mapa.addControl(new NavigationControl({ showCompass: false }), "top-right");
    mapa.addControl(new ScaleControl({ unit: "metric" }), "bottom-right");

    mapa.on("load", () => this.alCargar(mapa));
    mapa.on("error", (evento) => {
      if (!this.listo) this.error.emit(evento.error?.message || "No fue posible cargar el mapa base.");
    });
  }

  ngOnDestroy(): void {
    this.mapa?.remove();
  }

  private alCargar(mapa: MapaMapLibre): void {
    this.simplificarBase(mapa);

    for (const { id, color } of CATEGORIAS_MAPA) {
      const sinGestiones = id === "sin-gestiones";
      const pin = dibujarPin(sinGestiones ? "#ffffff" : color, sinGestiones ? color : "#ffffff");
      if (pin) mapa.addImage(`pin-${id}`, pin, { pixelRatio: PIN_ESCALA });
    }

    mapa.addSource(FUENTE, {
      type: "geojson",
      data: this.datos(),
      cluster: true,
      clusterRadius: 44,
      clusterMaxZoom: 8,
      clusterProperties: {
        severidad: ["max", ["get", "severidad"]],
        estaciones: ["+", ["get", "estaciones"]],
      },
    });

    const colorPorSeveridad = [
      "match",
      ["get", "severidad"],
      ...CATEGORIAS_MAPA.flatMap(({ id, color }) => [SEVERIDAD[id], color]),
      "#9aa5b1",
    ] as unknown as ExpressionSpecification;

    // Grupos de comunas al alejarse: el color es el de la más urgente.
    mapa.addLayer({
      id: "comunas-grupo",
      type: "circle",
      source: FUENTE,
      filter: ["has", "point_count"],
      paint: {
        "circle-color": colorPorSeveridad,
        "circle-opacity": 0.92,
        "circle-radius": ["step", ["get", "estaciones"], 15, 10, 19, 40, 24, 100, 30],
        "circle-stroke-width": 3,
        "circle-stroke-color": "#ffffff",
      },
    });
    mapa.addLayer({
      id: "comunas-grupo-numero",
      type: "symbol",
      source: FUENTE,
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["to-string", ["get", "estaciones"]],
        "text-font": FUENTE_TEXTO,
        "text-size": 13,
        "text-allow-overlap": true,
      },
      paint: { "text-color": "#ffffff" },
    });

    // Anillo en el suelo para la comuna seleccionada o la que se señala en el listado.
    mapa.addLayer({
      id: "comunas-halo",
      type: "circle",
      source: FUENTE,
      filter: ["in", ["get", "codigo"], ["literal", []]],
      paint: {
        "circle-radius": 9,
        "circle-color": "rgb(15 95 110 / 18%)",
        "circle-stroke-width": 2,
        "circle-stroke-color": COLOR_SELECCION,
      },
    });

    const capaPin = (id: string, escala: number, filtro: FilterSpecification) =>
      mapa.addLayer({
        id,
        type: "symbol",
        source: FUENTE,
        filter: filtro,
        layout: {
          "icon-image": ["concat", "pin-", ["get", "categoria"]],
          "icon-anchor": "bottom",
          "icon-size": escala,
          "icon-allow-overlap": true,
          "text-field": ["to-string", ["get", "estaciones"]],
          "text-font": FUENTE_TEXTO,
          "text-size": 11 * escala,
          "text-anchor": "center",
          // El número va en la cabeza del pin (a 14 px de la base, en ems de 11 px).
          "text-offset": [0, -1.95],
          "text-allow-overlap": true,
          "symbol-sort-key": ["-", 0, ["get", "severidad"]],
        },
        paint: {
          "text-color": [
            "match",
            ["get", "categoria"],
            "sin-gestiones",
            "#5a6675",
            "#ffffff",
          ],
        },
      });
    capaPin("comunas-pin", 1, ["!", ["has", "point_count"]]);
    capaPin("comunas-pin-seleccionado", 1.3, ["==", ["get", "codigo"], ""]);

    for (const capa of ["comunas-pin", "comunas-pin-seleccionado", "comunas-grupo"]) {
      mapa.on("mouseenter", capa, () => (mapa.getCanvas().style.cursor = "pointer"));
      mapa.on("mouseleave", capa, () => (mapa.getCanvas().style.cursor = ""));
    }

    mapa.on("click", (evento) => {
      const [elemento] = mapa.queryRenderedFeatures(evento.point, {
        layers: ["comunas-pin-seleccionado", "comunas-pin", "comunas-grupo"],
      });
      if (!elemento) {
        this.seleccionar.emit(null);
        return;
      }
      if (elemento.properties["cluster"]) this.abrirGrupo(mapa, elemento);
      else this.seleccionar.emit(String(elemento.properties["codigo"]));
    });

    mapa.on("moveend", () => this.emitirLimites(mapa));

    this.listo = true;
    this.llegada(this.datos());
    this.emitirLimites(mapa);
  }

  /** Acerca hasta que el grupo se separa en comunas. */
  private async abrirGrupo(mapa: MapaMapLibre, grupo: MapGeoJSONFeature): Promise<void> {
    const fuente = mapa.getSource(FUENTE) as GeoJSONSource;
    const zoom = await fuente.getClusterExpansionZoom(Number(grupo.properties["cluster_id"]));
    const centro = (grupo.geometry as Point).coordinates as [number, number];
    if (this.reducirMovimiento()) mapa.jumpTo({ center: centro, zoom });
    else mapa.easeTo({ center: centro, zoom });
  }

  /** El único movimiento que no pide la persona: al llegar los datos, la cámara se posa sobre Chile. */
  private llegada(datos: FeatureCollection): void {
    if (this.llegadaHecha || !this.mapa || !datos.features.length) return;
    this.llegadaHecha = true;
    this.mapa.fitBounds(LIMITES_CHILE, {
      // A la izquierda queda la leyenda: Chile se centra en el espacio libre.
      padding: { top: 32, bottom: 32, left: 280, right: 64 },
      duration: this.reducirMovimiento() ? 0 : 1600,
    });
  }

  private emitirLimites(mapa: MapaMapLibre): void {
    const limites = mapa.getBounds();
    this.limitesCambio.emit([
      limites.getWest(),
      limites.getSouth(),
      limites.getEast(),
      limites.getNorth(),
    ]);
  }

  /** Apaga lugares de interés y transporte del mapa base para que destaquen los pins. */
  private simplificarBase(mapa: MapaMapLibre): void {
    for (const capa of mapa.getStyle().layers ?? []) {
      const fuenteCapa = "source-layer" in capa ? capa["source-layer"] : "";
      if (fuenteCapa === "poi" || fuenteCapa === "aerodrome_label" || fuenteCapa === "transportation_name") {
        mapa.setLayoutProperty(capa.id, "visibility", "none");
      }
    }
  }
}
