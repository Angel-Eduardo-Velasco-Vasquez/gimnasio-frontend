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
  private readonly url = 'https://gymsistema.onrender.com/backend/api/admin/entrenadores';
  private readonly opciones = { withCredentials: true };

  readonly entrenadores = signal<EntrenadorRegistro[]>([]);

  private normalizar(item: any): EntrenadorRegistro {
    return {
      id: Number(item.idEntrenador ?? item.id),
      nombre: item.nombre ?? '',
      edad: Number(item.edad ?? 0),
      experiencia: Number(item.experiencia ?? 0),
      especialidad: item.especialidad ?? '',
      telefono: item.telefono ?? '',
      clientes: Number(item.clientes ?? 0),
      estatus: item.estatus === 'Inactivo' ? 'Inactivo' : 'Activo',
      fotoPreview: item.fotoPreview ?? item.fotoUrl ?? null,
      docIne: item.docIne ?? 'INE.pdf',
      docCurp: item.docCurp ?? 'CURP.pdf',
      docCv: item.docCv ?? 'CV.pdf',
    };
  }

  private construirFormData(
    datos: Omit<EntrenadorRegistro, 'id' | 'clientes' | 'estatus'>,
    archivos?: { ine?: File; curp?: File; cv?: File; foto?: File | null }
  ): FormData {
    const fd = new FormData();
    fd.append('nombre', datos.nombre);
    fd.append('edad', String(datos.edad));
    fd.append('experiencia', String(datos.experiencia));
    fd.append('especialidad', datos.especialidad);
    fd.append('telefono', datos.telefono);
    fd.append('docIne', datos.docIne);
    fd.append('docCurp', datos.docCurp);
    fd.append('docCv', datos.docCv);

    if (archivos?.ine) fd.append('ine', archivos.ine);
    if (archivos?.curp) fd.append('curp', archivos.curp);
    if (archivos?.cv) fd.append('cv', archivos.cv);
    if (archivos?.foto) fd.append('foto', archivos.foto);
    return fd;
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
    archivos?: { ine?: File; curp?: File; cv?: File; foto?: File | null }
  ): Observable<EntrenadorRegistro> {
    const fd = this.construirFormData(datos, archivos);
    return this.http.post<any>(this.url, fd, this.opciones).pipe(
      map((res) => this.normalizar({ ...datos, ...res })),
      tap((creado) => this.entrenadores.update((lista) => [...lista, creado]))
    );
  }

  actualizar(
    id: number,
    datos: Omit<EntrenadorRegistro, 'id' | 'clientes' | 'estatus'>,
    archivos?: { ine?: File; curp?: File; cv?: File; foto?: File | null }
  ): Observable<EntrenadorRegistro> {
    const fd = this.construirFormData(datos, archivos);
    return this.http.put<any>(`${this.url}/${id}`, fd, this.opciones).pipe(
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
