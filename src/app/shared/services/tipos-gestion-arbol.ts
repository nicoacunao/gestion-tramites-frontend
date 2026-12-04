import { TreeNode } from "primeng/api";
import { ManagementScope, ManagementTypeNode } from "./api-models";

/** Fila del mantenedor de tipos de trámite (`tipo_gestion`). */
export interface TipoGestionFila {
  id: string;
  name: string;
  level: number;
  required: boolean;
  /** Nombre del ámbito; solo en el nivel 1. */
  scopeName: string | null;
  /** Cantidad total de descendientes, para resumir cada rama. */
  descendants: number;
}

const compararNombre = (a: TreeNode<TipoGestionFila>, b: TreeNode<TipoGestionFila>) =>
  a.data!.name.localeCompare(b.data!.name, "es", { sensitivity: "base", numeric: true })
  || a.data!.id.localeCompare(b.data!.id, undefined, { numeric: true });

/**
 * Arma el árbol de tipos de gestión a partir de la lista plana del catálogo,
 * ordenado por nombre en cada nivel. Un tipo cuyo padre no viene en la lista
 * se muestra como raíz para no perderlo; los ciclos se cortan.
 */
export function arbolTiposGestion(
  tipos: readonly ManagementTypeNode[],
  ambitos: readonly ManagementScope[] = [],
): TreeNode<TipoGestionFila>[] {
  const nombreAmbito = new Map(ambitos.map((a) => [a.id, a.name]));
  const nodos = new Map<string, TreeNode<TipoGestionFila>>();
  for (const tipo of tipos) {
    nodos.set(tipo.id, {
      key: tipo.id,
      data: {
        id: tipo.id,
        name: tipo.name,
        level: tipo.level,
        required: tipo.required,
        scopeName: tipo.level === 1 && tipo.scopeId ? nombreAmbito.get(tipo.scopeId) ?? null : null,
        descendants: 0,
      },
      children: [],
      leaf: true,
    });
  }

  const raices: TreeNode<TipoGestionFila>[] = [];
  for (const tipo of tipos) {
    const nodo = nodos.get(tipo.id)!;
    const padre = tipo.parentId ? nodos.get(tipo.parentId) : undefined;
    if (padre && padre !== nodo && !esAncestro(nodo, padre)) {
      padre.children!.push(nodo);
      padre.leaf = false;
      nodo.parent = padre;
    } else {
      raices.push(nodo);
    }
  }

  const ordenar = (lista: TreeNode<TipoGestionFila>[]): number => {
    lista.sort(compararNombre);
    let total = 0;
    for (const nodo of lista) {
      nodo.data!.descendants = ordenar(nodo.children!);
      total += 1 + nodo.data!.descendants;
    }
    return total;
  };
  ordenar(raices);
  // `parent` solo sirve para detectar ciclos; PrimeNG no lo necesita y
  // dejarlo crea referencias circulares en la vista.
  for (const nodo of nodos.values()) delete nodo.parent;
  return raices;
}

/** `true` si `nodo` es `posible` o uno de sus ancestros ya enlazados. */
function esAncestro(nodo: TreeNode, posible: TreeNode): boolean {
  for (let actual: TreeNode | undefined = posible; actual; actual = actual.parent) {
    if (actual === nodo) return true;
  }
  return false;
}

/** Expande o contrae todas las ramas del árbol. */
export function expandirTodo(nodos: readonly TreeNode[], expandido: boolean): void {
  for (const nodo of nodos) {
    if (nodo.children?.length) {
      nodo.expanded = expandido;
      expandirTodo(nodo.children, expandido);
    }
  }
}
