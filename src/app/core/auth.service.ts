import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { from, Observable, switchMap } from 'rxjs';
import { API_URL } from './api.config';
import { hashSha256 } from './utils/crypto.util';

export interface SesionUsuario {
  idUsuario: number;
  usuario: string;
  correo: string;
  rol: 'ADMIN' | 'ENTRENADOR';
  idEntrenador?: number;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private readonly opciones = { withCredentials: true };

  login(usuario: string, password: string, rol: 'ADMIN' | 'ENTRENADOR'): Observable<SesionUsuario> {
    return from(hashSha256(password)).pipe(
      switchMap((passwordEncriptada) =>
        this.http.post<SesionUsuario>(
          `${API_URL}/auth/login`,
          {
            usuario,
            password: passwordEncriptada,
            rol,
          },
          this.opciones
        )
      )
    );
  }

  logout(): Observable<unknown> {
    return this.http.post(`${API_URL}/auth/logout`, {}, this.opciones);
  }
}
