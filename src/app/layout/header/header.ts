import { Component, inject } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { UserSessionService } from "../../shared/services/user-session";

@Component({
  selector: "app-header",
  imports: [RouterLink],
  templateUrl: "./header.html",
  styleUrl: "./header.scss",
})
export class HeaderComponent {
  private readonly router = inject(Router);
  private readonly userSession = inject(UserSessionService);

  readonly user = this.userSession.currentUser;

  signOut(): void {
    this.userSession.clearSession();
    void this.router.navigate(["/login"]);
  }
}
