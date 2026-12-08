import type { FeatureCollection, Point } from "geojson";
import { CatalogStation, TrafficLight } from "../../shared/services/api-models";
import { Tramite } from "../tramites/models/tramite";
import { COMUNAS_CHILE } from "./comunas-chile";

/**
 * Situación de una estación (o comuna) en el mapa, de más a menos urgente.
 * Las tres primeras salen del semáforo de sus gestiones activas.
 */
export type CategoriaMapa = "atrasado" | "proximo-vencer" | "al-dia" | "cerradas" | "sin-gestiones";

export interface CategoriaMapaInfo {
  id: CategoriaMapa;
  etiqueta: string;
  /** Color del pin; los mismos valores que los tokens `--app-*-fill` de `styles.scss`. */
  color: string;
}

/** Orden de la leyenda y de la urgencia: la primera es la más urgente. */
export const CATEGORIAS_MAPA: readonly CategoriaMapaInfo[] = [
  { id: "atrasado", etiqueta: "Atrasado", color: "#c8372d" },
  { id: "proximo-vencer", etiqueta: "Próximo a vencer", color: "#d99a1e" },
  { id: "al-dia", etiqueta: "Al día", color: "#2e9460" },
  { id: "cerradas", etiqueta: "Solo gestiones cerradas", color: "#62738a" },
  { id: "sin-gestiones", etiqueta: "Sin gestiones", color: "#9aa5b1" },
];

/** Urgencia de cada categoría: mayor número, más urgente. */
export const SEVERIDAD: Record<CategoriaMapa, number> = {
  atrasado: 4,
  "proximo-vencer": 3,
  "al-dia": 2,
  cerradas: 1,
  "sin-gestiones": 0,
};

/** Estados con los que una gestión se considera cerrada. */
export const ESTADOS_CERRADOS: ReadonlySet<string> = new Set([
  "Rechazado",
  "Terminado aprobado",
  "Terminado desfavorable",
]);

export const REGIONES: Record<number, string> = {
  1: "Tarapacá",
  2: "Antofagasta",
  3: "Atacama",
  4: "Coquimbo",
  5: "Valparaíso",
  6: "O'Higgins",
  7: "Maule",
  8: "Biobío",
  9: "La Araucanía",
  10: "Los Lagos",
  11: "Aysén",
  12: "Magallanes",
  13: "Metropolitana",
  14: "Los Ríos",
  15: "Arica y Parinacota",
  16: "Ñuble",
};

export interface ComunaGeo {
  codigo: string;
  nombre: string;
  region: number;
  lat: number;
  lng: number;
}

/** Minúsculas, sin tildes ni signos ni espacios: "Til Til" y "Tiltil" dan lo mismo. */
export function claveComuna(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Otras formas de escribir algunas comunas → la forma de la fuente geográfica. */
const ALIAS_COMUNAS: Record<string, string> = {
  coyhaique: "coihaique",
  aysen: "aisen",
  lacalera: "calera",
  llayllay: "llaillay",
  marchigue: "marchihue",
  trehuaco: "treguaco",
  paihuano: "paiguano",
  santiagocentro: "santiago",
  puertonatales: "natales",
  antarticachilena: "antartica",
};

const INDICE_COMUNAS: ReadonlyMap<string, ComunaGeo> = new Map(
  COMUNAS_CHILE.map(([codigo, nombre, region, lat, lng]) => [
    claveComuna(nombre),
    { codigo, nombre, region, lat, lng },
  ]),
);

/** Ubica una comuna por su nombre. Devuelve `null` si no la reconoce. */
export function ubicarComuna(nombre: string | null | undefined): ComunaGeo | null {
  if (!nombre?.trim()) return null;
  const clave = claveComuna(nombre);
  return INDICE_COMUNAS.get(ALIAS_COMUNAS[clave] ?? clave) ?? null;
}

export interface GestionMapa {
  id: string;
  codigo: string;
  tipo: string;
  estado: string;
  semaforo: TrafficLight;
  semaforoEtiqueta: string;
  cerrada: boolean;
}

export interface EstacionMapa {
  id: string;
  nombre: string;
  direccion: string;
  comuna: string;
  jefeZona: string | null;
  /** Gestiones de la estación que pasan el filtro de estado. */
  gestiones: GestionMapa[];
  categoria: CategoriaMapa;
}

export interface PuntoComuna {
  codigo: string;
  /** Nombre como lo escriben las estaciones (con tildes). */
  nombre: string;
  region: string;
  lat: number;
  lng: number;
  estaciones: EstacionMapa[];
  /** La categoría más urgente entre sus estaciones. */
  categoria: CategoriaMapa;
  gestionesActivas: number;
  atrasadas: number;
}

export interface FiltrosMapa {
  /** Estado de gestión; `null` para todos. */
  estado: string | null;
  /** Categorías que se muestran. */
  visibles: ReadonlySet<CategoriaMapa>;
}

export interface ResultadoMapa {
  puntos: PuntoComuna[];
  /** Estaciones por categoría, antes de ocultar categorías en la leyenda. */
  conteos: Record<CategoriaMapa, number>;
  /** Estaciones cuya comuna no se reconoce. */
  sinUbicar: EstacionMapa[];
}

function conteosVacios(): Record<CategoriaMapa, number> {
  return { atrasado: 0, "proximo-vencer": 0, "al-dia": 0, cerradas: 0, "sin-gestiones": 0 };
}

/** La categoría más urgente de la lista, o `sin-gestiones` si está vacía. */
export function masUrgente(categorias: Iterable<CategoriaMapa>): CategoriaMapa {
  let peor: CategoriaMapa = "sin-gestiones";
  for (const categoria of categorias) {
    if (SEVERIDAD[categoria] > SEVERIDAD[peor]) peor = categoria;
  }
  return peor;
}

/**
 * Situación de una estación según sus gestiones: el peor semáforo de las
 * activas; si todas están cerradas, `cerradas`; si no tiene, `sin-gestiones`.
 */
export function categoriaEstacion(gestiones: readonly GestionMapa[]): CategoriaMapa {
  if (!gestiones.length) return "sin-gestiones";
  const activas = gestiones.filter(({ cerrada }) => !cerrada);
  return activas.length ? masUrgente(activas.map(({ semaforo }) => semaforo)) : "cerradas";
}

function aGestionMapa(tramite: Tramite): GestionMapa {
  return {
    id: String(tramite.id),
    codigo: tramite.codigo,
    tipo: tramite.tipoTramite,
    estado: tramite.estado,
    semaforo: tramite.semaforo,
    semaforoEtiqueta: tramite.semaforoEtiqueta,
    cerrada: ESTADOS_CERRADOS.has(tramite.estado),
  };
}

/**
 * Agrupa las estaciones por comuna y calcula la situación de cada una.
 *
 * Con un estado elegido, solo cuentan las gestiones en ese estado y se omiten
 * las estaciones que no tienen ninguna. Las categorías ocultas en la leyenda
 * no aparecen en el mapa, pero sí en los conteos.
 */
export function construirMapa(
  estaciones: readonly CatalogStation[],
  tramites: readonly Tramite[],
  filtros: FiltrosMapa,
): ResultadoMapa {
  const porEstacion = new Map<string, GestionMapa[]>();
  for (const tramite of tramites) {
    if (filtros.estado && tramite.estado !== filtros.estado) continue;
    const lista = porEstacion.get(tramite.idEstacion) ?? [];
    lista.push(aGestionMapa(tramite));
    porEstacion.set(tramite.idEstacion, lista);
  }

  const conteos = conteosVacios();
  const sinUbicar: EstacionMapa[] = [];
  const porComuna = new Map<string, { geo: ComunaGeo; nombre: string; estaciones: EstacionMapa[] }>();

  for (const estacion of estaciones) {
    const gestiones = porEstacion.get(estacion.id) ?? [];
    if (filtros.estado && !gestiones.length) continue;

    const item: EstacionMapa = {
      id: estacion.id,
      nombre: estacion.legalName?.trim() || `Estación ${estacion.id}`,
      direccion: estacion.address?.trim() ?? "",
      comuna: estacion.commune?.trim() ?? "",
      jefeZona: estacion.zoneManager?.trim() || null,
      gestiones,
      categoria: categoriaEstacion(gestiones),
    };
    conteos[item.categoria]++;

    const geo = ubicarComuna(item.comuna);
    if (!geo) {
      sinUbicar.push(item);
      continue;
    }
    if (!filtros.visibles.has(item.categoria)) continue;

    const grupo = porComuna.get(geo.codigo) ?? { geo, nombre: item.comuna, estaciones: [] };
    grupo.estaciones.push(item);
    porComuna.set(geo.codigo, grupo);
  }

  const puntos = [...porComuna.values()].map(({ geo, nombre, estaciones: lista }): PuntoComuna => {
    lista.sort(
      (a, b) =>
        SEVERIDAD[b.categoria] - SEVERIDAD[a.categoria] || a.nombre.localeCompare(b.nombre, "es"),
    );
    const activas = lista.flatMap(({ gestiones }) => gestiones.filter(({ cerrada }) => !cerrada));
    return {
      codigo: geo.codigo,
      nombre,
      region: REGIONES[geo.region] ?? "",
      lat: geo.lat,
      lng: geo.lng,
      estaciones: lista,
      categoria: masUrgente(lista.map(({ categoria }) => categoria)),
      gestionesActivas: activas.length,
      atrasadas: activas.filter(({ semaforo }) => semaforo === "atrasado").length,
    };
  });

  return { puntos: ordenarPorUrgencia(puntos), conteos, sinUbicar };
}

/** Más urgentes primero; a igual urgencia, por nombre. */
export function ordenarPorUrgencia(puntos: PuntoComuna[]): PuntoComuna[] {
  return [...puntos].sort(
    (a, b) =>
      SEVERIDAD[b.categoria] - SEVERIDAD[a.categoria] ||
      b.atrasadas - a.atrasadas ||
      a.nombre.localeCompare(b.nombre, "es"),
  );
}

/** Minúsculas y sin tildes, para que "vina" encuentre "Viña". */
export function normalizarBusqueda(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Comunas cuyo nombre, región o alguna estación (nombre, ID, dirección) coincide con la búsqueda. */
export function buscarPuntos(puntos: readonly PuntoComuna[], consulta: string): PuntoComuna[] {
  const terminos = normalizarBusqueda(consulta).split(/\s+/).filter(Boolean);
  if (!terminos.length) return [...puntos];
  return puntos.filter((punto) => {
    const texto = normalizarBusqueda(
      [
        punto.nombre,
        punto.region,
        ...punto.estaciones.flatMap(({ id, nombre, direccion }) => [id, nombre, direccion]),
      ].join(" "),
    );
    return terminos.every((termino) => texto.includes(termino));
  });
}

/** Límites visibles del mapa: [oeste, sur, este, norte]. */
export type Limites = readonly [number, number, number, number];

export function dentroDeLimites(punto: Pick<PuntoComuna, "lat" | "lng">, limites: Limites | null): boolean {
  if (!limites) return true;
  const [oeste, sur, este, norte] = limites;
  return punto.lng >= oeste && punto.lng <= este && punto.lat >= sur && punto.lat <= norte;
}

/** Resumen corto de una comuna para el listado, por ejemplo "3 estaciones, 1 atrasada". */
export function resumenPunto(punto: PuntoComuna): string {
  const estaciones = punto.estaciones.length;
  const partes = [`${estaciones} ${estaciones === 1 ? "estación" : "estaciones"}`];
  if (punto.atrasadas) {
    partes.push(`${punto.atrasadas} ${punto.atrasadas === 1 ? "atrasada" : "atrasadas"}`);
  } else if (punto.gestionesActivas) {
    partes.push(`${punto.gestionesActivas} ${punto.gestionesActivas === 1 ? "gestión activa" : "gestiones activas"}`);
  }
  return partes.join(", ");
}

/** Comunas como GeoJSON para la fuente del mapa. */
export function aGeoJson(puntos: readonly PuntoComuna[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: puntos.map((punto) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [punto.lng, punto.lat] },
      properties: {
        codigo: punto.codigo,
        categoria: punto.categoria,
        severidad: SEVERIDAD[punto.categoria],
        estaciones: punto.estaciones.length,
      },
    })),
  };
}
