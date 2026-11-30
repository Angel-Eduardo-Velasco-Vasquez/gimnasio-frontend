import { BotonAtras } from '../../components/boton-atras/boton-atras';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api';

@Component({
  selector: 'app-restablecer',
  imports: [FormsModule, RouterLink, BotonAtras],
  templateUrl: './restablecer.html',
  styleUrl: './restablecer.css',
})
export class Restablecer {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  correo = '';
  solicitudEnviada = signal(false);
  cargando = signal(false);
  error = signal('');

  reestablecer() {
    if (!this.correo.trim()) {
      this.error.set('Ingresa tu correo electrónico');
      return;
    }
    this.error.set('');
    this.cargando.set(true);

    this.api.solicitarRestablecimiento(this.correo.trim()).subscribe({
      next: () => {
        this.cargando.set(false);
        this.solicitudEnviada.set(true);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err.error?.error || 'No se pudo procesar la solicitud');
      }
    });
  }

  cerrarModal() {
    this.solicitudEnviada.set(false);
    this.correo = '';
    this.router.navigate(['/login'], { replaceUrl: true });
  }
}