import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { Sidebar } from '../../components/sidebar/sidebar';
import { ApiService } from '../../core/services/api';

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
  private http = inject(HttpClient);
  private readonly baseUrl = 'https://gymsistema.onrender.com/backend/api';
  private readonly opciones = { withCredentials: true };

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
    forkJoin({
      resumen: this.api.getAdminResumen().pipe(catchError(() => of(null))),
      clientesAdmin: this.http
        .get<any[]>(`${this.baseUrl}/admin/clientes`, this.opciones)
        .pipe(catchError(() => of([]))),
      clientesCrud: this.http
        .get<any[]>(`${this.baseUrl}/clientes`, this.opciones)
        .pipe(catchError(() => of([]))),
      entrenadoresAdmin: this.http
        .get<any[]>(`${this.baseUrl}/admin/entrenadores`, this.opciones)
        .pipe(catchError(() => of([]))),
      entrenadoresCrud: this.http
        .get<any[]>(`${this.baseUrl}/entrenadores`, this.opciones)
        .pipe(catchError(() => of([]))),
      horarios: this.http
        .get<any[]>(`${this.baseUrl}/horarios`, this.opciones)
        .pipe(catchError(() => of([]))),
      horarioSesiones: this.http
        .get<any[]>(`${this.baseUrl}/horario-sesiones`, this.opciones)
        .pipe(catchError(() => of([]))),
    })
      .pipe(
        switchMap(
          ({
            resumen,
            clientesAdmin,
            clientesCrud,
            entrenadoresAdmin,
            entrenadoresCrud,
            horarios,
            horarioSesiones,
          }) => {
            const listaClientes =
              Array.isArray(clientesAdmin) && clientesAdmin.length > 0
                ? clientesAdmin
                : Array.isArray(clientesCrud)
                  ? clientesCrud
                  : [];
            const clientesActivos = listaClientes.filter(
              (c) => c.estatus !== 'Inactivo' && c.estado !== false
            );
            const idsClientesActivos = new Set(
              clientesActivos
                .map((c) => Number(c.idCliente ?? c.id ?? 0))
                .filter((id) => id > 0)
            );

            const listaEntrenadores =
              Array.isArray(entrenadoresAdmin) && entrenadoresAdmin.length > 0
                ? entrenadoresAdmin
                : Array.isArray(entrenadoresCrud)
                  ? entrenadoresCrud
                  : [];
            const entrenadoresActivos = listaEntrenadores.filter(
              (e) => e.estatus !== 'Inactivo' && e.estado !== false
            );

            const ingresos = Number(resumen?.ingresosMes ?? 0).toLocaleString('es-MX');
            this.estadisticas.set([
              {
                valor: String(clientesActivos.length),
                etiqueta: 'Usuarios activos',
                icono: '👤',
              },
              {
                valor: String(entrenadoresActivos.length),
                etiqueta: 'Entrenadores activos',
                icono: '🏋️',
              },
              { valor: `$${ingresos}`, etiqueta: 'Ingresos del mes', icono: '📈' },
              {
                valor: String(resumen?.membresiasPorVencer ?? 0),
                etiqueta: 'Membresías por vencer',
                icono: '📅',
              },
            ]);

            const listaHorarios = Array.isArray(horarios) ? horarios : [];
            const paresHS = Array.isArray(horarioSesiones) ? horarioSesiones : [];

            if (paresHS.length === 0) {
              return of([]);
            }

            return forkJoin(
              paresHS.map((p) => {
                const horarioObj = listaHorarios.find(
                  (h) => Number(h.idHorario) === Number(p.idHorario)
                );
                const hora = this.extraerHora(horarioObj?.fechaHora ?? '');
                return this.http
                  .get<any[]>(
                    `${this.baseUrl}/inscripciones?horario=${p.idHorario}&sesion=${p.idSesion}`,
                    this.opciones
                  )
                  .pipe(
                    map((ins) => ({
                      hora,
                      idsActivos: (Array.isArray(ins) ? ins : [])
                        .map((i) => Number(i.idCliente ?? i.id ?? 0))
                        .filter((idC) => idsClientesActivos.has(idC)),
                    })),
                    catchError(() => of({ hora, idsActivos: [] as number[] }))
                  );
              })
            );
          }
        )
      )
      .subscribe({
        next: (bloques) => this.actualizarGraficaSincronizada(bloques),
        error: () => {},
      });
  }

  private actualizarGraficaSincronizada(
    bloques: Array<{ hora: number; idsActivos: number[] }>
  ): void {
    const rangos = this.afluencia().map((r) => ({ ...r, inscritos: 0, porcentaje: 0 }));
    const setsPorRango = rangos.map(() => new Set<number>());

    for (const item of bloques) {
      const idx = rangos.findIndex((r) => item.hora >= r.inicio && item.hora < r.fin);
      if (idx !== -1) {
        for (const idC of item.idsActivos) {
          setsPorRango[idx].add(idC);
        }
      }
    }

    for (let i = 0; i < rangos.length; i++) {
      rangos[i].inscritos = setsPorRango[i].size;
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
