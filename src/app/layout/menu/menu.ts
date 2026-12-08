import { Component } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { MenuItem } from "primeng/api";
import { Menubar } from "primeng/menubar";

@Component({
  selector: "app-menu",
  imports: [Menubar, RouterLink],
  templateUrl: "./menu.html",
  styleUrl: "./menu.scss",
})
export class MenuComponent {
  readonly menuItems: MenuItem[] = [
    {
      id: "home",
      label: "Inicio",
      routerLink: "/home",
    },
    {
      id: "escritorio",
      label: "Escritorio",
      routerLink: "/escritorio",
    },
    {
      id: "todas-las-gestiones",
      label: "Todas las gestiones",
      routerLink: "/todas-las-gestiones",
    },
    {
      id: "mapa",
      label: "Mapa",
      routerLink: "/mapa",
    },
    {
      id: "ingreso-proyecto",
      label: "Ingreso proyecto",
      routerLink: "/tramites/nuevo",
    },
  ];

  constructor(private readonly router: Router) {}

  estaActivo(item: MenuItem): boolean {
    const rutaActual = this.router.url.split(/[?#]/)[0];

    switch (item.id) {
      case "home":
        return rutaActual === "/home";
      case "escritorio":
        return rutaActual === "/escritorio";
      case "todas-las-gestiones":
        return rutaActual === "/todas-las-gestiones";
      case "mapa":
        return rutaActual === "/mapa";
      case "ingreso-proyecto":
        return rutaActual === "/tramites/nuevo";
      default:
        return false;
    }
  }
}
