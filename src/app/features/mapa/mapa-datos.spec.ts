import { CatalogStation, TrafficLight } from "../../shared/services/api-models";
import { crearTramiteFixture } from "../../testing/tramite-fixtures";
import { Tramite } from "../tramites/models/tramite";
import { COMUNAS_CHILE } from "./comunas-chile";
import {
  CATEGORIAS_MAPA,
  CategoriaMapa,
  aGeoJson,
  buscarPuntos,
  categoriaEstacion,
  construirMapa,
  dentroDeLimites,
  resumenPunto,
  ubicarComuna,
} from "./mapa-datos";

const TODAS = new Set<CategoriaMapa>(CATEGORIAS_MAPA.map(({ id }) => id));

function estacion(id: string, commune: string, legalName = `Estación ${id}`): CatalogStation {
  return {
    id,
    address: `Calle ${id}`,
    commune,
    legalName,
    zoneManagerId: null,
    commercialManagerId: null,
    zoneManager: "Jefatura Centro",
    commercialManager: null,
    estado: "Activa",
  };
}

function gestion(id: string, idEstacion: string, estado: string, semaforo: TrafficLight = "al-dia"): Tramite {
  return { ...crearTramiteFixture(Number(id)), id, idEstacion, estado, semaforo, semaforoEtiqueta: semaforo };
}

describe("comunas de Chile", () => {
  it("tiene las 346 comunas con códigos únicos y coordenadas dentro de Chile", () => {
    expect(COMUNAS_CHILE).toHaveLength(346);
    expect(new Set(COMUNAS_CHILE.map(([codigo]) => codigo)).size).toBe(346);
    for (const [, , region, lat, lng] of COMUNAS_CHILE) {
      expect(region).toBeGreaterThanOrEqual(1);
      expect(region).toBeLessThanOrEqual(16);
      expect(lat).toBeLessThan(-17);
      expect(lat).toBeGreaterThan(-63);
      expect(lng).toBeLessThan(-58);
      expect(lng).toBeGreaterThan(-110);
    }
  });

  it("reconoce comunas con tildes, eñes, mayúsculas y otras grafías", () => {
    expect(ubicarComuna("Ñuñoa")?.codigo).toBe("13120");
    expect(ubicarComuna("  VIÑA DEL MAR ")?.codigo).toBe("05109");
    expect(ubicarComuna("Til Til")?.codigo).toBe("13303");
    expect(ubicarComuna("O'Higgins")?.codigo).toBe("11302");
    expect(ubicarComuna("Coyhaique")?.codigo).toBe("11101");
    expect(ubicarComuna("Llay-Llay")?.codigo).toBe("05703");
    expect(ubicarComuna("La Calera")?.codigo).toBe("05502");
  });

  it("devuelve null si no reconoce la comuna", () => {
    expect(ubicarComuna("Springfield")).toBeNull();
    expect(ubicarComuna("")).toBeNull();
    expect(ubicarComuna(null)).toBeNull();
  });
});

describe("categoriaEstacion", () => {
  const g = (semaforo: TrafficLight, cerrada = false) => ({
    id: "1", codigo: "X", tipo: "", estado: "", semaforo, semaforoEtiqueta: "", cerrada,
  });

  it("usa el peor semáforo de las gestiones activas", () => {
    expect(categoriaEstacion([g("al-dia"), g("atrasado"), g("proximo-vencer")])).toBe("atrasado");
    expect(categoriaEstacion([g("al-dia"), g("proximo-vencer")])).toBe("proximo-vencer");
  });

  it("ignora el semáforo de las cerradas", () => {
    expect(categoriaEstacion([g("atrasado", true), g("al-dia")])).toBe("al-dia");
    expect(categoriaEstacion([g("atrasado", true)])).toBe("cerradas");
  });

  it("marca sin gestiones a la estación que no tiene", () => {
    expect(categoriaEstacion([])).toBe("sin-gestiones");
  });
});

describe("construirMapa", () => {
  const estaciones = [
    estacion("1", "Ñuñoa", "Copec Irarrázaval"),
    estacion("2", "Nuñoa", "Copec Grecia"),
    estacion("3", "Valparaíso"),
    estacion("4", "Concón"),
    estacion("5", "Comuna inventada"),
  ];
  const tramites = [
    gestion("10", "1", "En tramitación", "al-dia"),
    gestion("11", "2", "Observado", "atrasado"),
    gestion("12", "3", "Terminado aprobado", "atrasado"),
  ];

  it("agrupa por comuna y pinta cada comuna con su estación más urgente", () => {
    const { puntos } = construirMapa(estaciones, tramites, { estado: null, visibles: TODAS });
    const nunoa = puntos.find(({ codigo }) => codigo === "13120");

    expect(nunoa?.estaciones.map(({ id }) => id)).toEqual(["2", "1"]);
    expect(nunoa?.categoria).toBe("atrasado");
    expect(nunoa?.atrasadas).toBe(1);
    expect(nunoa?.region).toBe("Metropolitana");
    expect(puntos[0].codigo).toBe("13120");
    expect(puntos.find(({ codigo }) => codigo === "05101")?.categoria).toBe("cerradas");
    expect(puntos.find(({ codigo }) => codigo === "05103")?.categoria).toBe("sin-gestiones");
  });

  it("cuenta estaciones por categoría y separa las que no puede ubicar", () => {
    const { conteos, sinUbicar } = construirMapa(estaciones, tramites, { estado: null, visibles: TODAS });

    expect(conteos).toEqual({ atrasado: 1, "proximo-vencer": 0, "al-dia": 1, cerradas: 1, "sin-gestiones": 2 });
    expect(sinUbicar.map(({ id }) => id)).toEqual(["5"]);
  });

  it("oculta las categorías apagadas en la leyenda sin cambiar los conteos", () => {
    const { puntos, conteos } = construirMapa(estaciones, tramites, {
      estado: null,
      visibles: new Set<CategoriaMapa>(["al-dia"]),
    });

    expect(puntos).toHaveLength(1);
    expect(puntos[0].estaciones.map(({ id }) => id)).toEqual(["1"]);
    expect(puntos[0].categoria).toBe("al-dia");
    expect(conteos.atrasado).toBe(1);
  });

  it("con un estado elegido, solo considera esas gestiones y omite las estaciones sin ninguna", () => {
    const { puntos, conteos } = construirMapa(estaciones, tramites, { estado: "Observado", visibles: TODAS });

    expect(puntos.map(({ codigo }) => codigo)).toEqual(["13120"]);
    expect(puntos[0].estaciones.map(({ id }) => id)).toEqual(["2"]);
    expect(conteos["sin-gestiones"]).toBe(0);
  });
});

describe("búsqueda, límites y GeoJSON", () => {
  const { puntos } = construirMapa(
    [estacion("1", "Ñuñoa", "Copec Irarrázaval"), estacion("3", "Valparaíso")],
    [gestion("10", "1", "Ingresado", "proximo-vencer")],
    { estado: null, visibles: TODAS },
  );

  it("busca por comuna, región o estación, sin importar tildes", () => {
    expect(buscarPuntos(puntos, "nunoa").map(({ codigo }) => codigo)).toEqual(["13120"]);
    expect(buscarPuntos(puntos, "irarrazaval").map(({ codigo }) => codigo)).toEqual(["13120"]);
    expect(buscarPuntos(puntos, "valparaiso").map(({ codigo }) => codigo)).toEqual(["05101"]);
    expect(buscarPuntos(puntos, "  ")).toHaveLength(2);
  });

  it("filtra por los límites visibles del mapa", () => {
    const santiago = [-71, -34, -70, -33] as const;
    expect(puntos.filter((punto) => dentroDeLimites(punto, santiago)).map(({ codigo }) => codigo)).toEqual(["13120"]);
    expect(puntos.filter((punto) => dentroDeLimites(punto, null))).toHaveLength(2);
  });

  it("resume la comuna para el listado", () => {
    expect(resumenPunto(puntos[0])).toBe("1 estación, 1 gestión activa");
  });

  it("convierte las comunas a puntos GeoJSON con su categoría y urgencia", () => {
    const [primero] = aGeoJson(puntos).features;
    expect(primero.geometry.type).toBe("Point");
    expect(primero.properties).toEqual({ codigo: "13120", categoria: "proximo-vencer", severidad: 3, estaciones: 1 });
  });
});
