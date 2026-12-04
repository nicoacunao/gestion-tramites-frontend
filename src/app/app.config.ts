import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from "@angular/core";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { provideRouter } from "@angular/router";
import { definePreset } from "@primeuix/themes";
import Aura from "@primeuix/themes/aura";
import { providePrimeNG } from "primeng/config";

import { routes } from "./app.routes";
import { PRIMENG_ES } from "./shared/config/primeng-es";
import { authInterceptor } from "./shared/interceptors/auth.interceptor";

/**
 * Preset "Expediente": azul petróleo como color principal. Los mismos valores
 * están como variables CSS (`--app-*`) en `styles.scss`.
 */
const AppPreset = definePreset(Aura, {
  primitive: {
    petroleo: {
      50: "#eef6f7",
      100: "#d5e8eb",
      200: "#abd1d7",
      300: "#7db6bf",
      400: "#4a96a2",
      500: "#1e7a8a",
      600: "#0f5f6e",
      700: "#0b4e5b",
      800: "#083f4a",
      900: "#06323b",
      950: "#03222a",
    },
  },
  semantic: {
    primary: {
      50: "{petroleo.50}",
      100: "{petroleo.100}",
      200: "{petroleo.200}",
      300: "{petroleo.300}",
      400: "{petroleo.400}",
      500: "{petroleo.500}",
      600: "{petroleo.600}",
      700: "{petroleo.700}",
      800: "{petroleo.800}",
      900: "{petroleo.900}",
      950: "{petroleo.950}",
    },
    colorScheme: {
      light: {
        primary: {
          color: "{primary.600}",
          contrastColor: "#ffffff",
          hoverColor: "{primary.700}",
          activeColor: "{primary.800}",
        },
        highlight: {
          background: "{primary.50}",
          focusBackground: "{primary.100}",
          color: "{primary.700}",
          focusColor: "{primary.800}",
        },
      },
    },
  },
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideRouter(routes),
    providePrimeNG({
      ripple: true,
      translation: PRIMENG_ES,
      theme: {
        preset: AppPreset,
        options: {
          darkModeSelector: false,
        },
      },
    }),
  ],
};
