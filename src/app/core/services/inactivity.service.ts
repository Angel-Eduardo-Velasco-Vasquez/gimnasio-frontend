import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from './api';

@Injectable({ providedIn: 'root' })
export class InactivityService {
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  private readonly ngZone = inject(NgZone);

  // 20 minutos en milisegundos (para probar con la maestra puedes poner 15 * 1000)
  private readonly TIEMPO_LIMITE_MS = 20 * 60 * 1000;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private activo = false;

  private readonly eventos = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
  private readonly reiniciarBound = () => this.reiniciarTemporizador();

  iniciar(): void {
    if (this.activo) return;
    this.activo = true;

    // Ejecutamos fuera de la zona de detección de cambios para no afectar rendimiento
    this.ngZone.runOutsideAngular(() => {
      this.eventos.forEach((ev) => window.addEventListener(ev, this.reiniciarBound, true));
    });

    this.reiniciarTemporizador();
  }

  detener(): void {
    this.activo = false;
    if (this.temporizador) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
    this.eventos.forEach((ev) => window.removeEventListener(ev, this.reiniciarBound, true));
  }

  private reiniciarTemporizador(): void {
    if (!this.activo) return;
    if (this.temporizador) {
      clearTimeout(this.temporizador);
    }

    this.temporizador = setTimeout(() => {
      this.ngZone.run(() => {
        this.detener();
        this.api.logout().subscribe({
          next: () => this.router.navigate(['/login'], { replaceUrl: true }),
          error: () => this.router.navigate(['/login'], { replaceUrl: true }),
        });
      });
    }, this.TIEMPO_LIMITE_MS);
  }
}