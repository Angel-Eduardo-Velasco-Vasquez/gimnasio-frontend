import { Injectable, signal } from '@angular/core';

export interface EntrenadorRegistro {
  id: number;
  nombre: string;
  edad: number;
  experiencia: number;
  especialidad: string;
  telefono: string;
  clientes: number;
  estatus: 'Activo' | 'Inactivo';
  fotoPreview?: string | null;
  docIne: string;
  docCurp: string;
  docCv: string;
}

@Injectable({
  providedIn: 'root',
})
export class EntrenadoresService {
  private siguienteId = 2;

  readonly entrenadores = signal<EntrenadorRegistro[]>([
    {
      id: 1,
      nombre: 'Hany Rambod',
      edad: 51,
      experiencia: 25,
      especialidad: 'Físico culturismo',
      telefono: '9514579353',
      clientes: 6,
      estatus: 'Activo',
      fotoPreview: null,
      docIne: 'HR_INE.pdf',
      docCurp: 'HR_CURP.pdf',
      docCv: 'HR_CV.pdf',
    },
  ]);

  obtenerPorId(id: number): EntrenadorRegistro | undefined {
    return this.entrenadores().find((e) => e.id === id);
  }

  agregar(datos: Omit<EntrenadorRegistro, 'id' | 'clientes' | 'estatus'>): void {
    const nuevo: EntrenadorRegistro = {
      ...datos,
      id: this.siguienteId++,
      clientes: 0,
      estatus: 'Activo',
    };
    this.entrenadores.update((lista) => [...lista, nuevo]);
  }

  actualizar(
    id: number,
    datos: Omit<EntrenadorRegistro, 'id' | 'clientes' | 'estatus'>
  ): void {
    this.entrenadores.update((lista) =>
      lista.map((e) => (e.id === id ? { ...e, ...datos } : e))
    );
  }

  eliminar(id: number): void {
    this.entrenadores.update((lista) => lista.filter((e) => e.id !== id));
  }
}
