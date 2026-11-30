import { Component, inject, input } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

@Component({
  selector: 'app-boton-atras',
  templateUrl: './boton-atras.html',
  styleUrl: './boton-atras.css',
})
export class BotonAtras {
  private location = inject(Location);
  private router = inject(Router);

  // Ruta de respaldo por si no hay historial (ej. se abrió la página directo)
  ruta = input<string>('/principal');

  atras() {
    if (window.history.length > 1) {
      this.location.back();
    } else {
      this.router.navigateByUrl(this.ruta());
    }
  }
}