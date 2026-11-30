import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BotonAtras } from '../../components/boton-atras/boton-atras';
import { Sidebar } from '../../components/sidebar/sidebar';
import { ClientesService } from '../../core/services/clientes.service';

@Component({
  selector: 'app-clientes',
  imports: [RouterLink, Sidebar, BotonAtras],
  templateUrl: './clientes.html',
  styleUrl: './clientes.css',
})
export class Clientes {
  private router = inject(Router);
  private clientesService = inject(ClientesService);

  menuAbierto = signal(false);
  idAEliminar = signal<number | null>(null);
  clientes = this.clientesService.clientes;

  editar(id: number): void {
    this.router.navigate(['/clientes/editar', id]);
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
    this.clientesService.eliminar(id);
    this.idAEliminar.set(null);
  }
}
