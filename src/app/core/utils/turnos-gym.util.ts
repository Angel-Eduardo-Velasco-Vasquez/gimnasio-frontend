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

export function extraerIdEntidad(
  item: any,
  tipo: 'cliente' | 'entrenador' | 'sesion' | 'horario'
): number {
  if (typeof item === 'number') return Number.isFinite(item) && item > 0 ? item : 0;
  if (!item || typeof item !== 'object') return 0;

  const mapaClaves: Record<typeof tipo, any[]> = {
    cliente: [
      item.idCliente,
      item.id_cliente,
      item.clienteId,
      item.cliente?.idCliente,
      item.cliente?.id_cliente,
      item.cliente?.id,
      item.id,
    ],
    entrenador: [
      item.idEntrenador,
      item.id_entrenador,
      item.entrenadorId,
      item.entrenador?.idEntrenador,
      item.entrenador?.id_entrenador,
      item.entrenador?.id,
      item.id,
    ],
    sesion: [
      item.idSesion,
      item.id_sesion,
      item.sesionId,
      item.sesion?.idSesion,
      item.sesion?.id_sesion,
      item.sesion?.id,
      item.id,
    ],
    horario: [
      item.idHorario,
      item.id_horario,
      item.horarioId,
      item.horario?.idHorario,
      item.horario?.id_horario,
      item.horario?.id,
      item.id,
    ],
  };

  for (const val of mapaClaves[tipo]) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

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
        const idSesionExistente = extraerIdEntidad(sesionExistente, 'sesion');
        const sesion$ = idSesionExistente
          ? of(idSesionExistente)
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
                map((res) => extraerIdEntidad(res, 'sesion')),
                catchError(() => of(0))
              );

        const horarioExistente = listaHorarios.find((h) =>
          String(h.fechaHora ?? h.fecha_hora ?? '').startsWith(fechaHoraObjetivo)
        );
        const idHorarioExistente = extraerIdEntidad(horarioExistente, 'horario');
        const horario$ = idHorarioExistente
          ? of(idHorarioExistente)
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
                map((res) => extraerIdEntidad(res, 'horario')),
                catchError(() => of(0))
              );

        return forkJoin({ idSesion: sesion$, idHorario: horario$ }).pipe(
          switchMap(({ idSesion, idHorario }) => {
            if (!idSesion || !idHorario) return of(null);
            const yaVinculado = listaHS.some(
              (hs) =>
                extraerIdEntidad(hs, 'sesion') === idSesion &&
                extraerIdEntidad(hs, 'horario') === idHorario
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
              map((ins) => {
                const lista = Array.isArray(ins)
                  ? ins
                  : Array.isArray((ins as any)?.inscripciones)
                    ? (ins as any).inscripciones
                    : [];
                return {
                  turno: t,
                  clientesActivos: lista
                    .map((i: any) => extraerIdEntidad(i, 'cliente'))
                    .filter((idC: number) => idC > 0 && setClientesActivos.has(idC)),
                };
              }),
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
                    map((lista) => {
                      const arr = Array.isArray(lista)
                        ? lista
                        : Array.isArray((lista as any)?.sesiones)
                          ? (lista as any).sesiones
                          : [];
                      return {
                        idEnt,
                        sesiones: arr
                          .map((s: any) => extraerIdEntidad(s, 'sesion'))
                          .filter((idS: number) => idS > 0),
                      };
                    }),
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
