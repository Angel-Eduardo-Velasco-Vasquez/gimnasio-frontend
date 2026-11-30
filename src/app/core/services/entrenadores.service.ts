import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';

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
  private http = inject(HttpClient);
  private readonly url = 'https://gymsistema.onrender.com/backend/api/entrenadores';
  private readonly opciones = { withCredentials: true };

  readonly entrenadores = signal<EntrenadorRegistro[]>([]);

  private normalizar(item: any): EntrenadorRegistro {
    return {
      id: Number(item.idEntrenador ?? item.id),
      nombre: item.nombre ?? '',
      edad: Number(item.edad ?? 0),
      experiencia: Number(item.experienciaAnios ?? item.aniosExperiencia ?? item.experiencia ?? 0),
      especialidad: item.especialidad ?? '',
      telefono: item.telefono ?? '',
      clientes: Number(item.clientes ?? 0),
      estatus: item.estatus === 'Inactivo' ? 'Inactivo' : 'Activo',
      fotoPreview: item.fotoPreview ?? item.fotoUrl ?? item.foto ?? null,
      docIne: item.docIne ?? item.ine ?? 'INE.pdf',
      docCurp: item.docCurp ?? item.curp ?? 'CURP.pdf',
      docCv: item.docCv ?? item.cv ?? 'CV.pdf',
    };
  }

  private construirPayload(datos: Omit<EntrenadorRegistro, 'id' | 'clientes' | 'estatus'>) {
    return {
      nombre: datos.nombre,
      edad: datos.edad,
      experiencia: datos.experiencia,
      experienciaAnios: datos.experiencia,
      aniosExperiencia: datos.experiencia,
      especialidad: datos.especialidad,
      telefono: datos.telefono,
      docIne: datos.docIne,
      docCurp: datos.docCurp,
      docCv: datos.docCv,
      ine: datos.docIne,
      curp: datos.docCurp,
      cv: datos.docCv,
      foto: datos.fotoPreview ?? null,
      fotoUrl: datos.fotoPreview ?? null,
    };
  }

  cargar(): Observable<EntrenadorRegistro[]> {
    return this.http.get<any[]>(this.url, this.opciones).pipe(
      map((lista) => (Array.isArray(lista) ? lista.map((e) => this.normalizar(e)) : [])),
      tap((lista) => this.entrenadores.set(lista))
    );
  }

  obtenerPorId(id: number): EntrenadorRegistro | undefined {
    return this.entrenadores().find((e) => e.id === id);
  }

  agregar(
    datos: Omit<EntrenadorRegistro, 'id' | 'clientes' | 'estatus'>,
    _archivos?: { ine?: File; curp?: File; cv?: File; foto?: File | null }
  ): Observable<EntrenadorRegistro> {
    const body = this.construirPayload(datos);
    return this.http.post<any>(this.url, body, this.opciones).pipe(
      map((res) => this.normalizar({ ...datos, ...res })),
      tap((creado) => this.entrenadores.update((lista) => [...lista, creado]))
    );
  }

  actualizar(
    id: number,
    datos: Omit<EntrenadorRegistro, 'id' | 'clientes' | 'estatus'>,
    _archivos?: { ine?: File; curp?: File; cv?: File; foto?: File | null }
  ): Observable<EntrenadorRegistro> {
    const body = this.construirPayload(datos);
    return this.http.put<any>(`${this.url}/${id}`, body, this.opciones).pipe(
      map((res) => this.normalizar({ id, ...datos, ...res })),
      tap((actualizado) =>
        this.entrenadores.update((lista) =>
          lista.map((e) => (e.id === id ? { ...e, ...actualizado } : e))
        )
      )
    );
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`, this.opciones).pipe(
      tap(() => this.entrenadores.update((lista) => lista.filter((e) => e.id !== id)))
    );
  }
}
