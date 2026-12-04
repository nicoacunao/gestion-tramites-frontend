import { TestBed } from "@angular/core/testing";
import { of, Subject, throwError } from "rxjs";
import { ApiClientError } from "../../services/api-base";
import { ManagementScope, ManagementTypeNode } from "../../services/api-models";
import { CatalogApiService } from "../../services/catalog-api";
import { TiposTramitePanel } from "./tipos-tramite-panel";

const tipos: ManagementTypeNode[] = [
  { id: "1", parentId: null, scopeId: "10", name: "Patente comercial", level: 1, required: true },
  { id: "2", parentId: "1", scopeId: null, name: "Alta de patente", level: 2, required: false },
  { id: "5", parentId: null, scopeId: "10", name: "Demolición", level: 1, required: true },
];
const ambitos: ManagementScope[] = [{ id: "10", code: "MUN", name: "Municipal" }];

function crear(catalogApi: Partial<CatalogApiService>) {
  TestBed.configureTestingModule({
    imports: [TiposTramitePanel],
    providers: [{ provide: CatalogApiService, useValue: catalogApi }],
  });
  const fixture = TestBed.createComponent(TiposTramitePanel);
  fixture.detectChanges();
  return fixture;
}

const texto = (fixture: { nativeElement: HTMLElement }) => fixture.nativeElement.textContent!.replace(/\s+/g, " ");

describe("TiposTramitePanel", () => {
  it("muestra el skeleton mientras carga el catálogo", () => {
    const fixture = crear({ managementTypes: () => new Subject<never>(), scopes: () => of(ambitos) });
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector(".tipos-table-wrap")?.getAttribute("aria-busy")).toBe("true");
    expect(el.querySelectorAll(".tipos-row--skeleton").length).toBeGreaterThan(0);
    expect(el.querySelector(".p-paginator")).toBeNull();
  });

  it("lista los tipos de nivel 1 ordenados por nombre, con ámbito y requerida", () => {
    const fixture = crear({ managementTypes: () => of(tipos), scopes: () => of(ambitos) });
    const el = fixture.nativeElement as HTMLElement;

    const filas = [...el.querySelectorAll<HTMLElement>("tr.tipos-row")];
    expect(filas.map((f) => f.querySelector(".nombre-texto")?.textContent?.trim())).toEqual([
      "Demolición",
      "Patente comercial",
    ]);
    expect(filas[1].querySelector(".ambito")?.textContent).toContain("Municipal");
    expect(filas[1].querySelector(".requerida")?.textContent).toContain("Requerida");
    expect(texto(fixture)).toContain("2 tipos de trámite, 3 registros en total");
    expect(el.querySelector(".p-paginator")).not.toBeNull();
  });

  it("muestra los hijos al expandir todo", () => {
    const fixture = crear({ managementTypes: () => of(tipos), scopes: () => of(ambitos) });
    const boton = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(".tipos-toggle-all")!;
    boton.click();
    fixture.detectChanges();

    expect(boton.textContent).toContain("Contraer todo");

    const hijo = (fixture.nativeElement as HTMLElement).querySelector("tr.tipos-row--nivel-2");
    expect(hijo?.textContent).toContain("Alta de patente");
    expect(hijo?.querySelector(".requerida")?.textContent).toContain("Complementaria");
  });

  it("explica la falta de permisos y permite reintentar", () => {
    const managementTypes = vi.fn()
      .mockReturnValueOnce(throwError(() => new ApiClientError("Sin permiso", 403, "FORBIDDEN")))
      .mockReturnValue(of(tipos));
    const fixture = crear({ managementTypes, scopes: () => of(ambitos) });

    expect(texto(fixture)).toContain("No tienes permisos para ver el catálogo de tipos de trámite.");

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(".tipos-error button")!.click();
    fixture.detectChanges();
    expect(managementTypes).toHaveBeenCalledTimes(2);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll("tr.tipos-row").length).toBe(2);
  });
});
