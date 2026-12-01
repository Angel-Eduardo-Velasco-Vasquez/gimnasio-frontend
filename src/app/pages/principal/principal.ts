import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, forkJoin, of, switchMap } from 'rxjs';
import { Sidebar } from '../../components/sidebar/sidebar';
import { ApiService } from '../../core/services/api';
import { extraerIdEntidad, sincronizarAsignacionesActivas } from '../../core/utils/turnos-gym.util';

interface BarraHorario {
  label: string;
  etiquetaTurno: string;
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
    { label: '6 a.m. - 10 a.m.', etiquetaTurno: 'Turno 6:00 - 10:00', inscritos: 0, porcentaje: 0, color: '#4f80f7' },
    { label: '10 a.m. - 2 p.m.', etiquetaTurno: 'Turno 10:00 - 14:00', inscritos: 0, porcentaje: 0, color: '#a98cf5' },
    { label: '2 p.m. - 6 p.m.', etiquetaTurno: 'Turno 14:00 - 18:00', inscritos: 0, porcentaje: 0, color: '#f3b76a' },
    { label: '6 p.m. - 10 p.m.', etiquetaTurno: 'Turno 18:00 - 22:00', inscritos: 0, porcentaje: 0, color: '#ffdf5e' },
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
    })
      .pipe(
        switchMap(
          ({
            resumen,
            clientesAdmin,
            clientesCrud,
            entrenadoresAdmin,
            entrenadoresCrud,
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
            const crudCli = Array.isArray(clientesCrud) ? clientesCrud : [];
            const idsClientesActivos = clientesActivos
              .map((c) => {
                const idDirecto = extraerIdEntidad(c, 'cliente');
                if (idDirecto > 0) return idDirecto;
                const match = crudCli.find(
                  (x) => (x.telefono && x.telefono === c.telefono) || (x.nombre && x.nombre === c.nombre)
                );
                return extraerIdEntidad(match, 'cliente');
              })
              .filter((id) => id > 0);

            const crudEnt = Array.isArray(entrenadoresCrud) ? entrenadoresCrud : [];
            const listaEntrenadores =
              Array.isArray(entrenadoresAdmin) && entrenadoresAdmin.length > 0
                ? entrenadoresAdmin
                : crudEnt;
            const entrenadoresActivos = listaEntrenadores.filter(
              (e) => e.estatus !== 'Inactivo' && e.estado !== false
            );
            const idsEntActivos = entrenadoresActivos
              .map((e) => {
                const idDirecto = extraerIdEntidad(e, 'entrenador');
                if (idDirecto > 0) return idDirecto;
                const match = crudEnt.find(
                  (x) => (x.telefono && x.telefono === e.telefono) || (x.nombre && x.nombre === e.nombre)
                );
                return extraerIdEntidad(match, 'entrenador');
              })
              .filter((id) => id > 0);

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

            return sincronizarAsignacionesActivas(
              this.http,
              this.baseUrl,
              this.opciones,
              idsClientesActivos,
              idsEntActivos
            );
          }
        )
      )
      .subscribe({
        next: ({ inscripcionesPorTurno }) => {
          const rangos = this.afluencia().map((r) => ({ ...r, inscritos: 0, porcentaje: 0 }));

          for (const bloque of inscripcionesPorTurno) {
            const barra = rangos.find((r) => r.etiquetaTurno === bloque.turno.etiqueta);
            if (barra) {
              barra.inscritos = new Set(bloque.clientesActivos).size;
            }
          }

          const maximo = Math.max(...rangos.map((r) => r.inscritos), 0);
          for (const r of rangos) {
            r.porcentaje = maximo > 0 ? Math.round((r.inscritos / maximo) * 100) : 0;
          }

          this.afluencia.set(rangos);
        },
        error: () => {},
      });
  }

  eliminarEntrenador() {
    this.router.navigate(['/entrenadores']);
  }

  registrarCliente() {
    this.router.navigate(['/registro-usuario']);
  }
}
