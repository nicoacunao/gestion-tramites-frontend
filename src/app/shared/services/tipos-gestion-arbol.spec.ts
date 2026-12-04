import { ManagementScope, ManagementTypeNode } from "./api-models";
import { arbolTiposGestion, expandirTodo } from "./tipos-gestion-arbol";

const ambitos: ManagementScope[] = [
  { id: "10", code: "MUN", name: "Municipal" },
  { id: "11", code: "SEC", name: "SEC" },
];

const catalogo: ManagementTypeNode[] = [
  { id: "59", parentId: null, scopeId: "11", name: "Antecedentes Complementarios", level: 1, required: false },
  { id: "1", parentId: null, scopeId: "10", name: "Patente comercial", level: 1, required: true },
  { id: "3", parentId: "1", scopeId: null, name: "Renovación de patente", level: 2, required: true },
  { id: "2", parentId: "1", scopeId: null, name: "Alta de patente", level: 2, required: true },
  { id: "4", parentId: "2", scopeId: null, name: "Certificado de zonificación", level: 3, required: false },
];

describe("arbolTiposGestion", () => {
  it("anida por padre, ordena por nombre en cada nivel y cuenta descendientes", () => {
    const arbol = arbolTiposGestion(catalogo, ambitos);

    expect(arbol.map((n) => n.data!.name)).toEqual(["Antecedentes Complementarios", "Patente comercial"]);
    const patente = arbol[1];
    expect(patente.data!.descendants).toBe(3);
    expect(patente.leaf).toBe(false);
    expect(patente.children!.map((n) => n.data!.name)).toEqual(["Alta de patente", "Renovación de patente"]);
    expect(patente.children![0].children!.map((n) => n.data!.name)).toEqual(["Certificado de zonificación"]);
    expect(arbol[0].leaf).toBe(true);
  });

  it("muestra el nombre del ámbito solo en el nivel 1", () => {
    const [antecedentes, patente] = arbolTiposGestion(catalogo, ambitos);

    expect(antecedentes.data!.scopeName).toBe("SEC");
    expect(patente.data!.scopeName).toBe("Municipal");
    expect(patente.children![0].data!.scopeName).toBeNull();
  });

  it("deja como raíz un tipo cuyo padre no existe y corta los ciclos", () => {
    const arbol = arbolTiposGestion([
      { id: "7", parentId: "999", scopeId: null, name: "Huérfano", level: 2, required: false },
      { id: "8", parentId: "9", scopeId: null, name: "Ciclo A", level: 2, required: false },
      { id: "9", parentId: "8", scopeId: null, name: "Ciclo B", level: 2, required: false },
    ]);

    expect(arbol.map((n) => n.data!.name)).toEqual(["Ciclo B", "Huérfano"]);
    expect(arbol[0].children!.map((n) => n.data!.name)).toEqual(["Ciclo A"]);
    expect(arbol.every((n) => n.parent === undefined)).toBe(true);
  });

  it("expande y contrae todas las ramas", () => {
    const arbol = arbolTiposGestion(catalogo, ambitos);

    expandirTodo(arbol, true);
    expect(arbol[1].expanded).toBe(true);
    expect(arbol[1].children![0].expanded).toBe(true);
    expect(arbol[0].expanded).toBeUndefined();

    expandirTodo(arbol, false);
    expect(arbol[1].expanded).toBe(false);
  });
});
