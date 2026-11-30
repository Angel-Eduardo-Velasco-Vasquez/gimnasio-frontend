import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, forkJoin, from, map, of, switchMap, tap } from 'rxjs';
import { hashSha256 } from '../utils/crypto.util';
import { asegurarTurnosHoy } from '../utils/turnos-gym.util';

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
  credencialesGeneradas?: {
    usuario: string;
    correo: string;
    passwordPlano: string;
    errorCuenta?: string;
  };
}

@Injectable({
  providedIn: 'root',
})
export class EntrenadoresService {
  private http = inject(HttpClient);
  private readonly baseUrl = 'https://gymsistema.onrender.com/backend/api';
  private readonly opciones = { withCredentials: true };

  readonly entrenadores = signal<EntrenadorRegistro[]>([]);

  private extraerId(item: any): number {
    const candidatos = [
      item?.idEntrenador,
      item?.entrenador?.idEntrenador,
      item?.id,
      item?.id_entrenador,
      item?.entrenadorId,
    ];
    for (const val of candidatos) {
      const num = Number(val);
      if (Number.isFinite(num) && num > 0) return num;
    }
    return 0;
  }

  private normalizar(item: any): EntrenadorRegistro {
    return {
      id: this.extraerId(item),
      nombre: item.nombre ?? '',
      edad: Number(item.edad ?? 0),
      experiencia: Number(
        item.tiempoActivoAnios ?? item.experienciaAnios ?? item.experiencia ?? 0
      ),
      especialidad: item.especialidad ?? '',
      telefono: item.telefono ?? '',
      clientes: Number(item.clientes ?? 0),
      estatus: item.estatus === 'Inactivo' || item.estado === false ? 'Inactivo' : 'Activo',
      fotoPreview: item.fotoPreview ?? item.fotoUrl ?? null,
      docIne: item.docIne ?? 'INE.pdf',
      docCurp: item.docCurp ?? 'CURP.pdf',
      docCv: item.docCv ?? 'CV.pdf',
    };
  }

  private generarCredenciales(nombre: string, telefono: string) {
    const limpio = nombre
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .trim();
    const partes = limpio.split(/\s+/).filter(Boolean);
    const sufijo = telefono.slice(-4) || String(Math.floor(1000 + Math.random() * 9000));
    const baseUsuario =
      partes.length >= 2 ? `${partes[0]}.${partes[1]}` : `${partes[0] ?? 'entrenador'}`;
    const usuario = `${baseUsuario}.${sufijo}`.slice(0, 45);
    const correo = `${usuario}@fitgym.com`;
    const passwordPlano = `Gym${telefono.slice(-6).padStart(6, '0')}`;
    return { usuario, correo, passwordPlano };
  }

  private subirDocumento(idEntrenador: number, tipo: 'INE' | 'CURP' | 'CV', archivo?: File) {
    if (!archivo || !idEntrenador) return of(null);
    const fd = new FormData();
    fd.append('entrenador', String(idEntrenador));
    fd.append('tipo', tipo);
    fd.append('archivo', archivo);
    return this.http
      .post(`${this.baseUrl}/documentos`, fd, this.opciones)
      .pipe(catchError(() => of(null)));
  }

  cargar(): Observable<EntrenadorRegistro[]> {
    return forkJoin({
      admin: this.http
        .get<any[]>(`${this.baseUrl}/admin/entrenadores`, this.opciones)
        .pipe(catchError(() => of([]))),
      crud: this.http
        .get<any[]>(`${this.baseUrl}/entrenadores`, this.opciones)
        .pipe(catchError(() => of([]))),
      clientesAdmin: this.http
        .get<any[]>(`${this.baseUrl}/admin/clientes`, this.opciones)
        .pipe(catchError(() => of([]))),
      clientesCrud: this.http
        .get<any[]>(`${this.baseUrl}/clientes`, this.opciones)
        .pipe(catchError(() => of([]))),
      entSesiones: this.http
        .get<any[]>(`${this.baseUrl}/entrenador-sesiones`, this.opciones)
        .pipe(catchError(() => of([]))),
      horSesiones: this.http
        .get<any[]>(`${this.baseUrl}/horario-sesiones`, this.opciones)
        .pipe(catchError(() => of([]))),
    }).pipe(
      switchMap(({ admin, crud, clientesAdmin, clientesCrud, entSesiones, horSesiones }) => {
        const listaAdmin = Array.isArray(admin) ? admin : [];
        const listaCrud = Array.isArray(crud) ? crud : [];
        const origen = listaAdmin.length > 0 ? listaAdmin : listaCrud;

        const entrenadoresActivos = origen
          .map((item) => {
            const norm = this.normalizar(item);
            if (norm.id > 0) return norm;
            const match = listaCrud.find(
              (c) =>
                (c.telefono && c.telefono === item.telefono) ||
                (c.nombre && c.nombre === item.nombre)
            );
            return { ...norm, id: this.extraerId(match) };
          })
          .filter((e) => e.estatus === 'Activo');

        const rawClientes =
          Array.isArray(clientesAdmin) && clientesAdmin.length > 0
            ? clientesAdmin
            : Array.isArray(clientesCrud)
              ? clientesCrud
              : [];
        const idsClientesActivos = new Set(
          rawClientes
            .filter((c) => c.estatus !== 'Inactivo' && c.estado !== false)
            .map((c) => Number(c.idCliente ?? c.id ?? 0))
            .filter((id) => id > 0)
        );

        const paresHS = Array.isArray(horSesiones) ? horSesiones : [];
        const listaES = Array.isArray(entSesiones) ? entSesiones : [];

        if (paresHS.length === 0 || listaES.length === 0) {
          return of(entrenadoresActivos);
        }

        return forkJoin(
          paresHS.map((p) =>
            this.http
              .get<any[]>(
                `${this.baseUrl}/inscripciones?horario=${p.idHorario}&sesion=${p.idSesion}`,
                this.opciones
              )
              .pipe(
                map((ins) => ({
                  idSesion: Number(p.idSesion),
                  clientes: (Array.isArray(ins) ? ins : [])
                    .map((i) => Number(i.idCliente ?? i.id ?? 0))
                    .filter((idC) => idsClientesActivos.has(idC)),
                })),
                catchError(() => of({ idSesion: Number(p.idSesion), clientes: [] as number[] }))
              )
          )
        ).pipe(
          map((inscripcionesPorSesion) => {
            const clientesPorSesion = new Map<number, Set<number>>();
            for (const item of inscripcionesPorSesion) {
              const actual = clientesPorSesion.get(item.idSesion) ?? new Set<number>();
              for (const idC of item.clientes) actual.add(idC);
              clientesPorSesion.set(item.idSesion, actual);
            }

            return entrenadoresActivos.map((entItem) => {
              const sesionesEnt = listaES
                .filter((es) => Number(es.idEntrenador) === entItem.id)
                .map((es) => Number(es.idSesion));
              const alumnosUnicos = new Set<number>();
              for (const idS of sesionesEnt) {
                const setC = clientesPorSesion.get(idS);
                if (setC) {
                  for (const idC of setC) alumnosUnicos.add(idC);
                }
              }
              return { ...entItem, clientes: alumnosUnicos.size };
            });
          })
        );
      }),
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
    const telLimpio = (datos.telefono ?? '').trim();
    const cifrarTel$ =
      telLimpio && !/^[a-f0-9]{64}$/i.test(telLimpio)
        ? from(hashSha256(telLimpio))
        : of(telLimpio);

    return cifrarTel$.pipe(
      switchMap((telefonoCifrado) =>
        this.http.post<any>(
          `${this.baseUrl}/entrenadores`,
          {
            nombre: datos.nombre,
            especialidad: datos.especialidad,
            telefono: telefonoCifrado,
            edad: datos.edad,
            experienciaAnios: datos.experiencia,
          },
          this.opciones
        )
      ),
      switchMap((res) => {
        const creado = this.normalizar({ ...datos, ...res });
        const creds = this.generarCredenciales(datos.nombre, datos.telefono);

        const crearCuenta$ = from(hashSha256(creds.passwordPlano)).pipe(
          switchMap((passwordHash) =>
            this.http.post(
              `${this.baseUrl}/usuarios`,
              {
                usuario: creds.usuario,
                correo: creds.correo,
                password: passwordHash,
                idEntrenador: creado.id,
              },
              this.opciones
            )
          ),
          map(() => creds),
          catchError((err) =>
            of({
              ...creds,
              errorCuenta: err?.error?.error ?? `Error HTTP ${err?.status || 'al crear usuario'}`,
            })
          )
        );

        const subirDocs$ = forkJoin([
          this.subirDocumento(creado.id, 'INE', archivos?.ine),
          this.subirDocumento(creado.id, 'CURP', archivos?.curp),
          this.subirDocumento(creado.id, 'CV', archivos?.cv),
        ]);

        const asignarTurno$ = asegurarTurnosHoy(this.http, this.baseUrl, this.opciones).pipe(
          switchMap((turnos) => {
            if (!turnos.length || !creado.id) return of(null);
            const elegida = turnos[(creado.id - 1) % turnos.length];
            return this.http
              .post(
                `${this.baseUrl}/entrenador-sesiones`,
                { idEntrenador: creado.id, idSesion: elegida.idSesion },
                this.opciones
              )
              .pipe(catchError(() => of(null)));
          }),
          catchError(() => of(null))
        );

        return forkJoin({
          credenciales: crearCuenta$,
          docs: subirDocs$,
          turno: asignarTurno$,
        }).pipe(
          map(({ credenciales }) => ({
            ...creado,
            credencialesGeneradas: credenciales,
          }))
        );
      }),
      tap((creado) => this.entrenadores.update((lista) => [...lista, creado]))
    );
  }

  actualizar(
    id: number,
    datos: Omit<EntrenadorRegistro, 'id' | 'clientes' | 'estatus'>,
    archivos?: { ine?: File; curp?: File; cv?: File; foto?: File | null }
  ): Observable<EntrenadorRegistro> {
    const telLimpio = (datos.telefono ?? '').trim();
    const cifrarTel$ =
      telLimpio && !/^[a-f0-9]{64}$/i.test(telLimpio)
        ? from(hashSha256(telLimpio))
        : of(telLimpio);

    return cifrarTel$.pipe(
      switchMap((telefonoCifrado) =>
        this.http.patch<any>(
          `${this.baseUrl}/entrenadores/${id}`,
          {
            nombre: datos.nombre,
            especialidad: datos.especialidad,
            telefono: telefonoCifrado,
            edad: datos.edad,
            experienciaAnios: datos.experiencia,
          },
          this.opciones
        )
      ),
      switchMap((res) => {
        const actualizado = this.normalizar({ idEntrenador: id, ...datos, ...res });
        return forkJoin([
          this.subirDocumento(id, 'INE', archivos?.ine),
          this.subirDocumento(id, 'CURP', archivos?.curp),
          this.subirDocumento(id, 'CV', archivos?.cv),
        ]).pipe(map(() => actualizado));
      }),
      tap((actualizado) =>
        this.entrenadores.update((lista) =>
          lista.map((e) => (e.id === id ? { ...e, ...actualizado } : e))
        )
      )
    );
  }

  eliminar(id: number): Observable<unknown> {
    const limpiarDocs$ = this.http
      .get<any[]>(`${this.baseUrl}/documentos?entrenador=${id}`, this.opciones)
      .pipe(
        switchMap((docs) => {
          if (!Array.isArray(docs) || docs.length === 0) return of([]);
          return forkJoin(
            docs.map((d) =>
              this.http
                .delete(`${this.baseUrl}/documentos/${d.idDocumento ?? d.id}`, this.opciones)
                .pipe(catchError(() => of(null)))
            )
          );
        }),
        catchError(() => of([]))
      );

    const limpiarSesiones$ = forkJoin({
      filtradas: this.http
        .get<any[]>(`${this.baseUrl}/entrenador-sesiones?entrenador=${id}`, this.opciones)
        .pipe(catchError(() => of([]))),
      todas: this.http
        .get<any[]>(`${this.baseUrl}/entrenador-sesiones`, this.opciones)
        .pipe(catchError(() => of([]))),
    }).pipe(
      switchMap(({ filtradas, todas }) => {
        const lista = (Array.isArray(filtradas) && filtradas.length > 0 ? filtradas : todas)
          .filter((s) => Number(s?.idEntrenador ?? id) === id);
        if (lista.length === 0) return of([]);
        return forkJoin(
          lista.map((s) =>
            this.http
              .delete(
                `${this.baseUrl}/entrenador-sesiones?entrenador=${id}&sesion=${s.idSesion}`,
                this.opciones
              )
              .pipe(catchError(() => of(null)))
          )
        );
      }),
      catchError(() => of([]))
    );

    const eliminarUsuario$ = this.http
      .get<any[]>(`${this.baseUrl}/usuarios`, this.opciones)
      .pipe(
        switchMap((usuarios) => {
          const cuentas = Array.isArray(usuarios)
            ? usuarios.filter((u) => Number(u.idEntrenador) === id)
            : [];
          if (cuentas.length === 0) return of([]);
          return forkJoin(
            cuentas.map((c) =>
              this.http
                .delete(`${this.baseUrl}/usuarios/${c.idUsuario}`, this.opciones)
                .pipe(
                  catchError(() =>
                    this.http
                      .patch(
                        `${this.baseUrl}/usuarios/${c.idUsuario}`,
                        { estado: false, idEntrenador: null },
                        this.opciones
                      )
                      .pipe(catchError(() => of(null)))
                  )
                )
            )
          );
        }),
        catchError(() => of([]))
      );

    return forkJoin([limpiarDocs$, limpiarSesiones$, eliminarUsuario$]).pipe(
      switchMap(() =>
        this.http.delete<void>(`${this.baseUrl}/entrenadores/${id}`, this.opciones).pipe(
          catchError(() =>
            this.http.patch(
              `${this.baseUrl}/entrenadores/${id}`,
              { estado: false },
              this.opciones
            )
          )
        )
      ),
      tap(() => this.entrenadores.update((lista) => lista.filter((e) => e.id !== id)))
    );
  }
}
