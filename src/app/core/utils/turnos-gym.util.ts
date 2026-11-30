import { HttpClient } from '@angular/common/http';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';

export interface ClaseTurno {
  idHorario: number;
  idSesion: number;
  etiqueta: string;
}

export interface ResumenAsignaciones {
  turnos: ClaseTurno[];
  inscripcionesPorTurno: Array<{
    turno: ClaseTurno;
    clientesActivos: number[];
  }>;
  sesionesPorEntrenador: Map<number, number[]>;
}

const BLOQUES_DIA = [
  { hora: '06:00', etiqueta: 'Turno 6:00 - 10:00' },
  { hora: '10:00', etiqueta: 'Turno 10:00 - 14:00' },
  { hora: '14:00', etiqueta: 'Turno 14:00 - 18:00' },
  { hora: '18:00', etiqueta: 'Turno 18:00 - 22:00' },
];

function fechaHoyIsoLocal(): string {
  const hoy = new Date();
  const yyyy = hoy.getFullYear();
  const mm = String(hoy.getMonth() + 1).padStart(2, '0');
  const dd = String(hoy.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function asegurarTurnosHoy(
  http: HttpClient,
  baseUrl: string,
  opciones: { withCredentials: boolean }
): Observable<ClaseTurno[]> {
  const hoy = fechaHoyIsoLocal();

  return forkJoin({
    sesiones: http.get<any[]>(`${baseUrl}/sesiones`, opciones).pipe(catchError(() => of([]))),
    horarios: http.get<any[]>(`${baseUrl}/horarios`, opciones).pipe(catchError(() => of([]))),
    horarioSesiones: http
      .get<any[]>(`${baseUrl}/horario-sesiones`, opciones)
      .pipe(catchError(() => of([]))),
  }).pipe(
    switchMap(({ sesiones, horarios, horarioSesiones }) => {
      const listaSesiones = Array.isArray(sesiones) ? sesiones : [];
      const listaHorarios = Array.isArray(horarios) ? horarios : [];
      const listaHS = Array.isArray(horarioSesiones) ? horarioSesiones : [];

      const tareasTurnos = BLOQUES_DIA.map((bloque) => {
        const fechaHoraObjetivo = `${hoy}T${bloque.hora}`;

        const sesionExistente = listaSesiones.find((s) => s.nombre === bloque.etiqueta);
        const sesion$ = sesionExistente?.idSesion
          ? of(Number(sesionExistente.idSesion))
          : http
              .post<any>(
                `${baseUrl}/sesiones`,
                {
                  nombre: bloque.etiqueta,
                  descripcion: 'Bloque automático de 4 horas',
                  capacidadMaxima: 50,
                  area: 'Sala Principal',
                },
                opciones
              )
              .pipe(
                map((res) => Number(res?.idSesion ?? 0)),
                catchError(() => of(0))
              );

        const horarioExistente = listaHorarios.find((h) =>
          String(h.fechaHora ?? '').startsWith(fechaHoraObjetivo)
        );
        const horario$ = horarioExistente?.idHorario
          ? of(Number(horarioExistente.idHorario))
          : http
              .post<any>(
                `${baseUrl}/horarios`,
                {
                  fechaHora: fechaHoraObjetivo,
                  duracionMinutos: 240,
                },
                opciones
              )
              .pipe(
                map((res) => Number(res?.idHorario ?? 0)),
                catchError(() => of(0))
              );

        return forkJoin({ idSesion: sesion$, idHorario: horario$ }).pipe(
          switchMap(({ idSesion, idHorario }) => {
            if (!idSesion || !idHorario) return of(null);
            const yaVinculado = listaHS.some(
              (hs) =>
                Number(hs.idSesion) === idSesion && Number(hs.idHorario) === idHorario
            );
            const vincular$ = yaVinculado
              ? of(true)
              : http
                  .post(
                    `${baseUrl}/horario-sesiones`,
                    { idHorario, idSesion },
                    opciones
                  )
                  .pipe(catchError(() => of(true)));

            return vincular$.pipe(
              map(() => ({ idHorario, idSesion, etiqueta: bloque.etiqueta }))
            );
          })
        );
      });

      return forkJoin(tareasTurnos).pipe(
        map((res) => res.filter((x): x is ClaseTurno => x !== null))
      );
    }),
    catchError(() => of([]))
  );
}

/**
 * Sincroniza los turnos de hoy, asegura que los clientes activos sin turno
 * queden inscritos con entrenadores activos repartidos y devuelve los conteos reales.
 */
export function sincronizarAsignacionesActivas(
  http: HttpClient,
  baseUrl: string,
  opciones: { withCredentials: boolean },
  idsClientesActivos: number[],
  idsEntrenadoresActivos: number[]
): Observable<ResumenAsignaciones> {
  return asegurarTurnosHoy(http, baseUrl, opciones).pipe(
    switchMap((turnos) => {
      if (!turnos.length) {
        return of({
          turnos: [],
          inscripcionesPorTurno: [],
          sesionesPorEntrenador: new Map<number, number[]>(),
        });
      }

      const setClientesActivos = new Set(idsClientesActivos);

      const consultarInscripciones$ = forkJoin(
        turnos.map((t) =>
          http
            .get<any[]>(
              `${baseUrl}/inscripciones?horario=${t.idHorario}&sesion=${t.idSesion}`,
              opciones
            )
            .pipe(
              map((ins) => ({
                turno: t,
                clientesActivos: (Array.isArray(ins) ? ins : [])
                  .map((i) => Number(i.idCliente ?? i.id ?? 0))
                  .filter((idC) => setClientesActivos.has(idC)),
              })),
              catchError(() => of({ turno: t, clientesActivos: [] as number[] }))
            )
        )
      );

      const consultarEntSesiones$ =
        idsEntrenadoresActivos.length > 0
          ? forkJoin(
              idsEntrenadoresActivos.map((idEnt) =>
                http
                  .get<any[]>(
                    `${baseUrl}/entrenador-sesiones?entrenador=${idEnt}`,
                    opciones
                  )
                  .pipe(
                    map((lista) => ({
                      idEnt,
                      sesiones: (Array.isArray(lista) ? lista : [])
                        .map((s) => Number(s.idSesion ?? 0))
                        .filter((idS) => idS > 0),
                    })),
                    catchError(() => of({ idEnt, sesiones: [] as number[] }))
                  )
              )
            )
          : of([] as Array<{ idEnt: number; sesiones: number[] }>);

      return forkJoin({
        inscActuales: consultarInscripciones$,
        entSesActuales: consultarEntSesiones$,
      }).pipe(
        switchMap(({ inscActuales, entSesActuales }) => {
          const sesionesPorEntrenador = new Map<number, number[]>();
          const sesionesYaConEntrenador = new Set<number>();

          for (const item of entSesActuales) {
            sesionesPorEntrenador.set(item.idEnt, item.sesiones);
            for (const idS of item.sesiones) sesionesYaConEntrenador.add(idS);
          }

          // 1. Asegurar que cada entrenador activo tenga al menos un turno asignado
          const tareasVincularEnt: Observable<unknown>[] = [];
          idsEntrenadoresActivos.forEach((idEnt, idx) => {
            const actuales = sesionesPorEntrenador.get(idEnt) ?? [];
            if (actuales.length === 0) {
              const turnoDestino =
                turnos.find((t) => !sesionesYaConEntrenador.has(t.idSesion)) ??
                turnos[idx % turnos.length];
              sesionesPorEntrenador.set(idEnt, [turnoDestino.idSesion]);
              sesionesYaConEntrenador.add(turnoDestino.idSesion);
              tareasVincularEnt.push(
                http
                  .post(
                    `${baseUrl}/entrenador-sesiones`,
                    { idEntrenador: idEnt, idSesion: turnoDestino.idSesion },
                    opciones
                  )
                  .pipe(catchError(() => of(null)))
              );
            }
          });

          // 2. Detectar clientes activos que aún no están inscritos en ningún turno de hoy
          const yaInscritos = new Set<number>();
          for (const b of inscActuales) {
            for (const idC of b.clientesActivos) yaInscritos.add(idC);
          }
          const sinTurno = idsClientesActivos.filter((idC) => !yaInscritos.has(idC));

          const tareasInscribir: Observable<unknown>[] = [];
          if (sinTurno.length > 0 && idsEntrenadoresActivos.length > 0) {
            for (const idCliente of sinTurno) {
              const entAzar =
                idsEntrenadoresActivos[
                  Math.floor(Math.random() * idsEntrenadoresActivos.length)
                ];
              const sesionesEnt = sesionesPorEntrenador.get(entAzar) ?? [];
              const idSesionElegida =
                sesionesEnt[0] ?? turnos[Math.floor(Math.random() * turnos.length)].idSesion;
              const turnoObj =
                turnos.find((t) => t.idSesion === idSesionElegida) ?? turnos[0];

              const bloqueLocal = inscActuales.find(
                (b) => b.turno.idSesion === turnoObj.idSesion
              );
              if (bloqueLocal && !bloqueLocal.clientesActivos.includes(idCliente)) {
                bloqueLocal.clientesActivos.push(idCliente);
              }

              tareasInscribir.push(
                http
                  .post(
                    `${baseUrl}/inscripciones`,
                    {
                      idCliente,
                      idHorario: turnoObj.idHorario,
                      idSesion: turnoObj.idSesion,
                    },
                    opciones
                  )
                  .pipe(catchError(() => of(null)))
              );
            }
          }

          const pendientes = [...tareasVincularEnt, ...tareasInscribir];
          if (pendientes.length === 0) {
            return of({
              turnos,
              inscripcionesPorTurno: inscActuales,
              sesionesPorEntrenador,
            });
          }

          return forkJoin(pendientes).pipe(
            map(() => ({
              turnos,
              inscripcionesPorTurno: inscActuales,
              sesionesPorEntrenador,
            }))
          );
        })
      );
    })
  );
}
