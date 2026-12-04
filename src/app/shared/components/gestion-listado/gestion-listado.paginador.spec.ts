import { TestBed } from "@angular/core/testing";
import { GestionListado, GestionListadoItem } from "./gestion-listado";

describe("GestionListado · paginador", () => {
  it("da nombre accesible al campo «Ir a la página»", async () => {
    TestBed.configureTestingModule({ imports: [GestionListado] });
    const fixture = TestBed.createComponent(GestionListado);
    fixture.componentInstance.gestiones = Array.from(
      { length: 30 },
      (_, i) => ({ id: i, codigo: `N1-MUN-${i}` }) as GestionListadoItem,
    );
    fixture.componentInstance.loading = false;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const campo = fixture.nativeElement.querySelector(".p-paginator-jtp-input input");

    expect(campo?.getAttribute("aria-label")).toBe("Ir a la página");
  });
});
