import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, forkJoin, from, map, of, switchMap, tap } from 'rxjs';
import { hashSha256 } from '../utils/crypto.util';
import { asegurarTurnosHoy, extraerIdEntidad, sincronizarAsignacionesActivas } from '../utils/turnos-gym.util';

export type TipoSuscripcion = 'Mensual' | 'Trimestral' | 'Anual';

export interface ClienteRegistro {
  id: number;
  nombre: string;
  suscripcion: TipoSuscripcion;
  telefono: string;
  fechaRegistro: string; // YYYY-MM-DD
  fechaPago: string;     // DD/MM/YYYY
  estatus: 'Activo' | 'Inactivo';
  asignacionTurno?: {
    turno: string;
    entrenador: string;
  };
}

@Injectable({
  providedIn: 'root',
})
export class ClientesService {
  private http = inject(HttpClient);
  private readonly baseUrl = 'https://gymsistema.onrender.com/backend/api';
  private readonly opciones = { withCredentials: true };

  readonly clientes = signal<ClienteRegistro[]>([]);

  private extraerId(item: any): number {
    const candidatos = [
      item?.idCliente,
      item?.cliente?.idCliente,
      item?.id,
      item?.id_cliente,
      item?.clienteId,
    ];
    for (const val of candidatos) {
      const num = Number(val);
      if (Number.isFinite(num) && num > 0) return num;
    }
    return 0;
  }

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
      id: this.extraerId(item),
      nombre: item.nombre ?? '',
      suscripcion,
      telefono: item.telefono ?? '',
      fechaRegistro,
      fechaPago: fechaFin ?? this.calcularFechaPago(fechaRegistro, suscripcion),
      estatus: item.estatus === 'Inactivo' ? 'Inactivo' : 'Activo',
    };
  }

  cargar(): Observable<ClienteRegistro[]> {
    return forkJoin({
      admin: this.http
        .get<any[]>(`${this.baseUrl}/admin/clientes`, this.opciones)
        .pipe(catchError(() => of([]))),
      crud: this.http
        .get<any[]>(`${this.baseUrl}/clientes`, this.opciones)
        .pipe(catchError(() => of([]))),
      entAdmin: this.http
        .get<any[]>(`${this.baseUrl}/admin/entrenadores`, this.opciones)
        .pipe(catchError(() => of([]))),
      entCrud: this.http
        .get<any[]>(`${this.baseUrl}/entrenadores`, this.opciones)
        .pipe(catchError(() => of([]))),
    }).pipe(
      switchMap(({ admin, crud, entAdmin, entCrud }) => {
        const listaAdmin = Array.isArray(admin) ? admin : [];
        const listaCrud = Array.isArray(crud) ? crud : [];
        const origen = listaAdmin.length > 0 ? listaAdmin : listaCrud;

        const activos = origen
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
          .filter((c) => c.estatus === 'Activo');

        const rawEnt =
          Array.isArray(entAdmin) && entAdmin.length > 0
            ? entAdmin
            : Array.isArray(entCrud)
              ? entCrud
              : [];
        const crudEnt = Array.isArray(entCrud) ? entCrud : [];
        const entrenadoresActivos = rawEnt
          .filter((e) => e.estatus !== 'Inactivo' && e.estado !== false)
          .map((e) => {
            const idDirecto = extraerIdEntidad(e, 'entrenador');
            const match = crudEnt.find(
              (x) => (x.telefono && x.telefono === e.telefono) || (x.nombre && x.nombre === e.nombre)
            );
            return {
              id: idDirecto > 0 ? idDirecto : extraerIdEntidad(match, 'entrenador'),
              nombre: String(e.nombre ?? match?.nombre ?? '').trim(),
            };
          })
          .filter((e) => e.id > 0);

        return sincronizarAsignacionesActivas(
          this.http,
          this.baseUrl,
          this.opciones,
          activos.map((c) => c.id),
          entrenadoresActivos.map((e) => e.id)
        ).pipe(
          map(({ inscripcionesPorTurno, sesionesPorEntrenador }) => {
            const entrenadorPorSesion = new Map<number, string>();
            for (const ent of entrenadoresActivos) {
              const sesiones = sesionesPorEntrenador.get(ent.id) ?? [];
              for (const idS of sesiones) {
                if (!entrenadorPorSesion.has(idS)) {
                  entrenadorPorSesion.set(idS, ent.nombre);
                }
              }
            }

            const asigPorCliente = new Map<number, { turno: string; entrenador: string }>();
            for (const bloque of inscripcionesPorTurno) {
              const nombreEnt =
                entrenadorPorSesion.get(bloque.turno.idSesion) ?? 'Sin asignar';
              for (const idC of bloque.clientesActivos) {
                if (!asigPorCliente.has(idC)) {
                  asigPorCliente.set(idC, {
                    turno: bloque.turno.etiqueta,
                    entrenador: nombreEnt,
                  });
                }
              }
            }

            return activos.map((c) => ({
              ...c,
              asignacionTurno: asigPorCliente.get(c.id) ?? {
                turno: 'Sin turno',
                entrenador: 'Sin asignar',
              },
            }));
          })
        );
      }),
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

  private asignarClaseAleatoria(
    idCliente: number,
    horarioEtiqueta?: string
  ): Observable<{ turno: string; entrenador: string } | undefined> {
    if (!idCliente) return of(undefined);
    return forkJoin({
      turnos: asegurarTurnosHoy(this.http, this.baseUrl, this.opciones),
      entrenadoresCrud: this.http
        .get<any[]>(`${this.baseUrl}/entrenadores`, this.opciones)
        .pipe(catchError(() => of([]))),
      entrenadoresAdmin: this.http
        .get<any[]>(`${this.baseUrl}/admin/entrenadores`, this.opciones)
        .pipe(catchError(() => of([]))),
      entrenadorSesiones: this.http
        .get<any[]>(`${this.baseUrl}/entrenador-sesiones`, this.opciones)
        .pipe(catchError(() => of([]))),
    }).pipe(
      switchMap(({ turnos, entrenadoresCrud, entrenadoresAdmin, entrenadorSesiones }) => {
        if (!turnos.length) return of(undefined);

        const elegida =
          turnos.find((t) => t.etiqueta === horarioEtiqueta) ??
          turnos[Math.floor(Math.random() * turnos.length)];

        const listaCrud = Array.isArray(entrenadoresCrud) ? entrenadoresCrud : [];
        const listaAdmin = Array.isArray(entrenadoresAdmin) ? entrenadoresAdmin : [];

        // Usar /entrenadores como fuente primaria porque incluye idEntrenador y estado real
        const activos = (listaCrud.length > 0 ? listaCrud : listaAdmin)
          .map((e, idx) => {
            const idEnt = Number(e?.idEntrenador ?? e?.id ?? idx + 1);
            const activo = e?.estado !== false && e?.estatus !== 'Inactivo';
            return {
              idEnt,
              nombre: String(e?.nombre ?? '').trim() || `Entrenador #${idEnt}`,
              activo,
            };
          })
          .filter((e) => e.idEnt > 0 && e.activo);

        const elegidoEnt =
          activos.length > 0
            ? activos[Math.floor(Math.random() * activos.length)]
            : null;

        const listaES = Array.isArray(entrenadorSesiones) ? entrenadorSesiones : [];
        const yaVinculado = elegidoEnt
          ? listaES.some(
              (es) =>
                Number(es.idEntrenador) === elegidoEnt.idEnt &&
                Number(es.idSesion) === elegida.idSesion
            )
          : true;

        const vincularEnt$ =
          elegidoEnt && !yaVinculado
            ? this.http
                .post(
                  `${this.baseUrl}/entrenador-sesiones`,
                  { idEntrenador: elegidoEnt.idEnt, idSesion: elegida.idSesion },
                  this.opciones
                )
                .pipe(catchError(() => of(null)))
            : of(null);

        return vincularEnt$.pipe(
          switchMap(() =>
            this.http.post(
              `${this.baseUrl}/inscripciones`,
              {
                idCliente,
                idHorario: elegida.idHorario,
                idSesion: elegida.idSesion,
              },
              this.opciones
            )
          ),
          map(() => ({
            turno: elegida.etiqueta,
            entrenador: elegidoEnt?.nombre ?? 'Por asignar',
          })),
          catchError(() => of(undefined))
        );
      }),
      catchError(() => of(undefined))
    );
  }

  agregar(datos: {
    nombre: string;
    suscripcion: TipoSuscripcion;
    telefono: string;
    fechaRegistro: string;
    horarioEtiqueta?: string;
  }): Observable<ClienteRegistro> {
    const telLimpio = (datos.telefono ?? '').trim();
    const cifrarTel$ =
      telLimpio && !/^[a-f0-9]{64}$/i.test(telLimpio)
        ? from(hashSha256(telLimpio))
        : of(telLimpio);

    return forkJoin({
      idMembresia: this.resolverIdMembresia(datos.suscripcion),
      telefonoCifrado: cifrarTel$,
    }).pipe(
      switchMap(({ idMembresia, telefonoCifrado }) =>
        this.http.post<any>(
          `${this.baseUrl}/registro-cliente`,
          {
            nombre: datos.nombre,
            telefono: telefonoCifrado,
            idMembresia,
          },
          this.opciones
        )
      ),
      switchMap((res) => {
        const creado = this.normalizar({
          ...datos,
          ...res,
          idCliente: this.extraerId(res),
        });
        return this.asignarClaseAleatoria(creado.id, datos.horarioEtiqueta).pipe(
          map((asignacionTurno) => ({
            ...creado,
            asignacionTurno,
          }))
        );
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
    const anterior = this.obtenerPorId(id);
    const cambioSuscripcion = anterior && anterior.suscripcion !== datos.suscripcion;

    const telLimpio = (datos.telefono ?? '').trim();
    const cifrarTel$ =
      telLimpio && !/^[a-f0-9]{64}$/i.test(telLimpio)
        ? from(hashSha256(telLimpio))
        : of(telLimpio);

    const actualizarCliente$ = cifrarTel$.pipe(
      switchMap((telefonoCifrado) =>
        this.http.patch<any>(
          `${this.baseUrl}/clientes/${id}`,
          { telefono: telefonoCifrado },
          this.opciones
        )
      )
    );

    const actualizarSuscripcion$ = cambioSuscripcion
      ? this.resolverIdMembresia(datos.suscripcion).pipe(
          switchMap((idMembresia) =>
            this.http
              .post(
                `${this.baseUrl}/suscripciones`,
                { idCliente: id, idMembresia },
                this.opciones
              )
              .pipe(catchError(() => of(null)))
          )
        )
      : of(null);

    return forkJoin({ cliente: actualizarCliente$, sub: actualizarSuscripcion$ }).pipe(
      map(({ cliente }) =>
        this.normalizar({
          idCliente: id,
          ...datos,
          ...cliente,
          nombre: anterior?.nombre ?? datos.nombre,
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

  eliminar(id: number): Observable<unknown> {
    const limpiarInscripciones$ = this.http
      .get<any[]>(`${this.baseUrl}/horario-sesiones`, this.opciones)
      .pipe(
        switchMap((pares) => {
          const listaPares = Array.isArray(pares) ? pares : [];
          if (listaPares.length === 0) return of([]);
          return forkJoin(
            listaPares.map((p) =>
              this.http
                .get<any[]>(
                  `${this.baseUrl}/inscripciones?horario=${p.idHorario}&sesion=${p.idSesion}`,
                  this.opciones
                )
                .pipe(
                  switchMap((inscritos) => {
                    const tieneCliente =
                      Array.isArray(inscritos) &&
                      inscritos.some((i) => Number(i.idCliente ?? i.id) === id);
                    if (!tieneCliente) return of(null);
                    return this.http
                      .delete(
                        `${this.baseUrl}/inscripciones?cliente=${id}&horario=${p.idHorario}&sesion=${p.idSesion}`,
                        this.opciones
                      )
                      .pipe(catchError(() => of(null)));
                  }),
                  catchError(() => of(null))
                )
            )
          );
        }),
        catchError(() => of([]))
      );

    const limpiarSuscripciones$ = this.http
      .get<any[]>(`${this.baseUrl}/suscripciones`, this.opciones)
      .pipe(
        switchMap((lista) => {
          const propias = Array.isArray(lista)
            ? lista.filter((s) => Number(s.idCliente) === id)
            : [];
          if (propias.length === 0) return of([]);
          return forkJoin(
            propias.map((s) =>
              this.http
                .delete(
                  `${this.baseUrl}/suscripciones/${s.idSuscripcion ?? s.id}`,
                  this.opciones
                )
                .pipe(catchError(() => of(null)))
            )
          );
        }),
        catchError(() => of([]))
      );

    const limpiarEvaluaciones$ = this.http
      .get<any>(`${this.baseUrl}/evaluaciones?cliente=${id}`, this.opciones)
      .pipe(
        switchMap((res) => {
          const evals = Array.isArray(res?.evaluaciones)
            ? res.evaluaciones
            : Array.isArray(res)
              ? res
              : [];
          if (evals.length === 0) return of([]);
          return forkJoin(
            evals.map((ev: any) =>
              this.http
                .delete(
                  `${this.baseUrl}/evaluaciones/${ev.idEvaluacion ?? ev.id}`,
                  this.opciones
                )
                .pipe(catchError(() => of(null)))
            )
          );
        }),
        catchError(() => of([]))
      );

    return forkJoin([limpiarInscripciones$, limpiarSuscripciones$, limpiarEvaluaciones$]).pipe(
      switchMap(() =>
        this.http.delete<void>(`${this.baseUrl}/clientes/${id}`, this.opciones).pipe(
          catchError(() =>
            this.http.patch(
              `${this.baseUrl}/clientes/${id}`,
              { estado: false },
              this.opciones
            )
          )
        )
      ),
      tap(() => this.clientes.update((lista) => lista.filter((c) => c.id !== id)))
    );
  }
}
