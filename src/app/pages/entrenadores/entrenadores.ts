import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BotonAtras } from '../../components/boton-atras/boton-atras';
import { Sidebar } from '../../components/sidebar/sidebar';
import { EntrenadoresService } from '../../core/services/entrenadores.service';

@Component({
  selector: 'app-entrenadores',
  imports: [RouterLink, Sidebar, BotonAtras],
  templateUrl: './entrenadores.html',
  styleUrl: './entrenadores.css',
})
export class Entrenadores implements OnInit {
  private router = inject(Router);
  private entrenadoresService = inject(EntrenadoresService);

  menuAbierto = signal(false);
  idAEliminar = signal<number | null>(null);
  entrenadores = this.entrenadoresService.entrenadores;

  ngOnInit(): void {
    this.entrenadoresService.cargar().subscribe({
      error: (err) => console.error('Error al cargar entrenadores:', err),
    });
  }

  editar(id: number): void {
    this.router.navigate(['/entrenadores/editar', id]);
  }

  pedirEliminar(id: number): void {
    this.idAEliminar.set(id);
  }

  cancelar(): void {
    this.idAEliminar.set(null);
  }

  confirmarEliminar(): void {
    const id = this.idAEliminar();
    if (id === null) return;
    this.entrenadoresService.eliminar(id).subscribe({
      next: () => this.idAEliminar.set(null),
      error: (err) => {
        console.error('Error al eliminar entrenador:', err);
        this.idAEliminar.set(null);
      },
    });
  }
}
