import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, forkJoin, map, of, switchMap, tap } from 'rxjs';

export type TipoSuscripcion = 'Mensual' | 'Trimestral' | 'Anual';

export interface ClienteRegistro {
  id: number;
  nombre: string;
  suscripcion: TipoSuscripcion;
  telefono: string;
  fechaRegistro: string; // YYYY-MM-DD
  fechaPago: string;     // DD/MM/YYYY
  estatus: 'Activo' | 'Inactivo';
}

@Injectable({
  providedIn: 'root',
})
export class ClientesService {
  private http = inject(HttpClient);
  private readonly baseUrl = 'https://gymsistema.onrender.com/backend/api';
  private readonly opciones = { withCredentials: true };

  readonly clientes = signal<ClienteRegistro[]>([]);

  private formatearFechaSlash(fechaIso?: string): string | null {
    if (!fechaIso || !/^\d{4}-\d{2}-\d{2}/.test(fechaIso)) return null;
    const [yyyy, mm, dd] = fechaIso.slice(0, 10).split('-');
    return `${dd}/${mm}/${yyyy}`;
  }

  private normalizarSuscripcion(valor: any): TipoSuscripcion {
    const txt = String(valor ?? '').toLowerCase();
    if (txt.includes('trimest')) return 'Trimestral';
    if (txt.includes('anual') || txt.includes('año')) return 'Anual';
    return 'Mensual';
  }

  private normalizar(item: any): ClienteRegistro {
    const suscripcion = this.normalizarSuscripcion(item.suscripcion ?? item.membresia);
    const fechaRegistro = (item.fechaRegistro ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
    const fechaFin = this.formatearFechaSlash(item.fechaFin) ?? item.fechaPago;
    return {
      id: Number(item.idCliente ?? item.id),
      nombre: item.nombre ?? '',
      suscripcion,
      telefono: item.telefono ?? '',
      fechaRegistro,
      fechaPago: fechaFin ?? this.calcularFechaPago(fechaRegistro, suscripcion),
      estatus: item.estatus === 'Inactivo' ? 'Inactivo' : 'Activo',
    };
  }

  cargar(): Observable<ClienteRegistro[]> {
    return this.http.get<any[]>(`${this.baseUrl}/admin/clientes`, this.opciones).pipe(
      map((lista) => (Array.isArray(lista) ? lista.map((c) => this.normalizar(c)) : [])),
      tap((lista) => this.clientes.set(lista))
    );
  }

  obtenerPorId(id: number): ClienteRegistro | undefined {
    return this.clientes().find((c) => c.id === id);
  }

  calcularFechaPago(fechaRegistroIso: string, suscripcion: TipoSuscripcion): string {
    const [anio, mes, dia] = fechaRegistroIso.split('-').map(Number);
    const fecha = new Date(anio, mes - 1, dia);

    if (suscripcion === 'Mensual') {
      fecha.setMonth(fecha.getMonth() + 1);
    } else if (suscripcion === 'Trimestral') {
      fecha.setMonth(fecha.getMonth() + 3);
    } else {
      fecha.setFullYear(fecha.getFullYear() + 1);
    }

    const dd = String(fecha.getDate()).padStart(2, '0');
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const yyyy = fecha.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  private resolverIdMembresia(suscripcion: TipoSuscripcion): Observable<number> {
    const fallback: Record<TipoSuscripcion, number> = {
      Mensual: 1,
      Trimestral: 2,
      Anual: 3,
    };
    return this.http.get<any[]>(`${this.baseUrl}/membresias`, this.opciones).pipe(
      map((lista) => {
        if (!Array.isArray(lista) || lista.length === 0) return fallback[suscripcion];
        const clave = suscripcion.toLowerCase().slice(0, 5);
        const encontrada = lista.find((m) =>
          String(m.nombre ?? '').toLowerCase().includes(clave)
        );
        return Number(encontrada?.idMembresia ?? lista[0].idMembresia ?? fallback[suscripcion]);
      }),
      catchError(() => of(fallback[suscripcion]))
    );
  }

  private asignarClaseAleatoria(idCliente: number): Observable<unknown> {
    if (!idCliente) return of(null);
    return forkJoin({
      horariosSesiones: this.http
        .get<any[]>(`${this.baseUrl}/horario-sesiones`, this.opciones)
        .pipe(catchError(() => of([]))),
      entrenadorSesiones: this.http
        .get<any[]>(`${this.baseUrl}/entrenador-sesiones`, this.opciones)
        .pipe(catchError(() => of([]))),
    }).pipe(
      switchMap(({ horariosSesiones, entrenadorSesiones }) => {
        if (!Array.isArray(horariosSesiones) || horariosSesiones.length === 0) {
          return of(null);
        }
        const sesionesConEntrenador = new Set(
          (Array.isArray(entrenadorSesiones) ? entrenadorSesiones : []).map((es) =>
            Number(es.idSesion)
          )
        );
        const candidatas = horariosSesiones.filter(
          (hs) =>
            sesionesConEntrenador.size === 0 ||
            sesionesConEntrenador.has(Number(hs.idSesion))
        );
        const pool = candidatas.length > 0 ? candidatas : horariosSesiones;
        const elegida = pool[Math.floor(Math.random() * pool.length)];
        if (!elegida?.idHorario || !elegida?.idSesion) return of(null);

        return this.http
          .post(
            `${this.baseUrl}/inscripciones`,
            {
              idCliente,
              idHorario: Number(elegida.idHorario),
              idSesion: Number(elegida.idSesion),
            },
            this.opciones
          )
          .pipe(catchError(() => of(null)));
      }),
      catchError(() => of(null))
    );
  }

  agregar(datos: {
    nombre: string;
    suscripcion: TipoSuscripcion;
    telefono: string;
    fechaRegistro: string;
  }): Observable<ClienteRegistro> {
    return this.resolverIdMembresia(datos.suscripcion).pipe(
      switchMap((idMembresia) =>
        this.http.post<any>(
          `${this.baseUrl}/registro-cliente`,
          {
            nombre: datos.nombre,
            telefono: datos.telefono,
            idMembresia,
          },
          this.opciones
        )
      ),
      switchMap((res) => {
        const creado = this.normalizar({
          ...datos,
          ...res,
          idCliente: res?.idCliente ?? res?.cliente?.idCliente ?? res?.id,
        });
        return this.asignarClaseAleatoria(creado.id).pipe(map(() => creado));
      }),
      tap((creado) => this.clientes.update((lista) => [...lista, creado]))
    );
  }

  actualizar(
    id: number,
    datos: {
      nombre: string;
      suscripcion: TipoSuscripcion;
      telefono: string;
      fechaRegistro: string;
    }
  ): Observable<ClienteRegistro> {
    return this.http
      .patch<any>(
        `${this.baseUrl}/clientes/${id}`,
        {
          nombre: datos.nombre,
          telefono: datos.telefono,
        },
        this.opciones
      )
      .pipe(
        map((res) =>
          this.normalizar({
            idCliente: id,
            ...datos,
            ...res,
            fechaPago: this.calcularFechaPago(datos.fechaRegistro, datos.suscripcion),
          })
        ),
        tap((actualizado) =>
          this.clientes.update((lista) =>
            lista.map((c) => (c.id === id ? actualizado : c))
          )
        )
      );
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/clientes/${id}`, this.opciones).pipe(
      tap(() => this.clientes.update((lista) => lista.filter((c) => c.id !== id)))
    );
  }
}
