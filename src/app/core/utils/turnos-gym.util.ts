import { HttpClient } from '@angular/common/http';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';

export interface ClaseTurno {
  idHorario: number;
  idSesion: number;
  etiqueta: string;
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

/**
 * Garantiza que existan las 4 clases de hoy (6-10, 10-2, 2-6, 6-10)
 * y devuelve la lista de pares { idHorario, idSesion } listos para asignar.
 */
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
