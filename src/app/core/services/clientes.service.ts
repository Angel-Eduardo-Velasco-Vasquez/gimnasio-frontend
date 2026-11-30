import { Injectable, signal } from '@angular/core';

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
  private siguienteId = 2;

  readonly clientes = signal<ClienteRegistro[]>([
    {
      id: 1,
      nombre: 'Yescas Pacheco',
      suscripcion: 'Mensual',
      telefono: '9511234567',
      fechaRegistro: '2026-09-15',
      fechaPago: '15/10/2026',
      estatus: 'Activo',
    },
  ]);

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
  }): void {
    const nuevo: ClienteRegistro = {
      id: this.siguienteId++,
      nombre: datos.nombre,
      suscripcion: datos.suscripcion,
      telefono: datos.telefono,
      fechaRegistro: datos.fechaRegistro,
      fechaPago: this.calcularFechaPago(datos.fechaRegistro, datos.suscripcion),
      estatus: 'Activo',
    };
    this.clientes.update((lista) => [...lista, nuevo]);
  }

  actualizar(
    id: number,
    datos: {
      nombre: string;
      suscripcion: TipoSuscripcion;
      telefono: string;
      fechaRegistro: string;
    }
  ): void {
    this.clientes.update((lista) =>
      lista.map((c) =>
        c.id === id
          ? {
              ...c,
              nombre: datos.nombre,
              suscripcion: datos.suscripcion,
              telefono: datos.telefono,
              fechaRegistro: datos.fechaRegistro,
              fechaPago: this.calcularFechaPago(datos.fechaRegistro, datos.suscripcion),
            }
          : c
      )
    );
  }

  eliminar(id: number): void {
    this.clientes.update((lista) => lista.filter((c) => c.id !== id));
  }
}
