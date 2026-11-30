import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Sidebar } from '../../components/sidebar/sidebar';
import { AfluenciaHora, ApiService } from '../../core/services/api';

interface BarraHorario {
  label: string;
  inicio: number;
  fin: number;
  inscritos: number;
  porcentaje: number;
  color: string;
}

@Component({
  selector: 'app-principal',
  imports: [Sidebar],
  templateUrl: './principal.html',
  styleUrl: './principal.css',
})
export class Principal implements OnInit {
  private router = inject(Router);
  private api = inject(ApiService);

  menuAbierto = signal(false);

  estadisticas = signal([
    { valor: '0', etiqueta: 'Usuarios activos', icono: '👤' },
    { valor: '0', etiqueta: 'Entrenadores activos', icono: '🏋️' },
    { valor: '$0', etiqueta: 'Ingresos del mes', icono: '📈' },
    { valor: '0', etiqueta: 'Membresías por vencer', icono: '📅' },
  ]);

  afluencia = signal<BarraHorario[]>([
    { label: '6 a.m. - 10 a.m.', inicio: 6, fin: 10, inscritos: 0, porcentaje: 0, color: '#4f80f7' },
    { label: '10 a.m. - 2 p.m.', inicio: 10, fin: 14, inscritos: 0, porcentaje: 0, color: '#a98cf5' },
    { label: '2 p.m. - 6 p.m.', inicio: 14, fin: 18, inscritos: 0, porcentaje: 0, color: '#f3b76a' },
    { label: '6 p.m. - 10 p.m.', inicio: 18, fin: 23, inscritos: 0, porcentaje: 0, color: '#ffdf5e' },
  ]);

  ngOnInit(): void {
    this.api.getAdminResumen().subscribe({
      next: (res) => {
        const ingresos = Number(res.ingresosMes ?? 0).toLocaleString('es-MX');
        this.estadisticas.set([
          { valor: String(res.usuariosActivos ?? 0), etiqueta: 'Usuarios activos', icono: '👤' },
          { valor: String(res.entrenadoresActivos ?? 0), etiqueta: 'Entrenadores activos', icono: '🏋️' },
          { valor: `$${ingresos}`, etiqueta: 'Ingresos del mes', icono: '📈' },
          { valor: String(res.membresiasPorVencer ?? 0), etiqueta: 'Membresías por vencer', icono: '📅' },
        ]);
      },
      error: () => {},
    });

    this.api.getAdminAfluencia().subscribe({
      next: (lista) => this.actualizarGrafica(lista ?? []),
      error: () => {},
    });
  }

  private actualizarGrafica(lista: AfluenciaHora[]): void {
    const rangos = this.afluencia().map((r) => ({ ...r, inscritos: 0, porcentaje: 0 }));

    for (const item of lista) {
      const hora = this.extraerHora(item.hora);
      const cantidad = Number(item.inscritos) || 0;
      const bloque = rangos.find((r) => hora >= r.inicio && hora < r.fin);
      if (bloque) {
        bloque.inscritos += cantidad;
      }
    }

    const maximo = Math.max(...rangos.map((r) => r.inscritos), 0);
    for (const r of rangos) {
      r.porcentaje = maximo > 0 ? Math.round((r.inscritos / maximo) * 100) : 0;
    }

    this.afluencia.set(rangos);
  }

  private extraerHora(valor: string | number): number {
    if (typeof valor === 'number') return valor;
    const texto = String(valor).trim();
    const parteHora = texto.includes('T') ? texto.split('T')[1] : texto;
    const hora = parseInt(parteHora.split(':')[0], 10);
    return Number.isNaN(hora) ? -1 : hora;
  }

  eliminarEntrenador() {
    this.router.navigate(['/entrenadores']);
  }

  registrarCliente() {
    this.router.navigate(['/registro-usuario']);
  }
}
