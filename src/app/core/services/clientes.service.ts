import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';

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
  private readonly url = 'https://gymsistema.onrender.com/backend/api/admin/clientes';
  private readonly opciones = { withCredentials: true };

  readonly clientes = signal<ClienteRegistro[]>([]);

  private normalizar(item: any): ClienteRegistro {
    const suscripcion = (item.suscripcion ?? 'Mensual') as TipoSuscripcion;
    const fechaRegistro = item.fechaRegistro ?? new Date().toISOString().slice(0, 10);
    return {
      id: Number(item.idCliente ?? item.id),
      nombre: item.nombre ?? '',
      suscripcion,
      telefono: item.telefono ?? '',
      fechaRegistro,
      fechaPago: item.fechaPago ?? this.calcularFechaPago(fechaRegistro, suscripcion),
      estatus: item.estatus === 'Inactivo' ? 'Inactivo' : 'Activo',
    };
  }

  cargar(): Observable<ClienteRegistro[]> {
    return this.http.get<any[]>(this.url, this.opciones).pipe(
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

  agregar(datos: {
    nombre: string;
    suscripcion: TipoSuscripcion;
    telefono: string;
    fechaRegistro: string;
  }): Observable<ClienteRegistro> {
    const body = {
      ...datos,
      fechaPago: this.calcularFechaPago(datos.fechaRegistro, datos.suscripcion),
    };
    return this.http.post<any>(this.url, body, this.opciones).pipe(
      map((res) => this.normalizar({ ...body, ...res })),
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
    const body = {
      ...datos,
      fechaPago: this.calcularFechaPago(datos.fechaRegistro, datos.suscripcion),
    };
    return this.http.put<any>(`${this.url}/${id}`, body, this.opciones).pipe(
      map((res) => this.normalizar({ id, ...body, ...res })),
      tap((actualizado) =>
        this.clientes.update((lista) =>
          lista.map((c) => (c.id === id ? actualizado : c))
        )
      )
    );
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`, this.opciones).pipe(
      tap(() => this.clientes.update((lista) => lista.filter((c) => c.id !== id)))
    );
  }
}
