import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { ApiService } from '../services/api';
import { InactivityService } from '../services/inactivity.service';

export const authGuard = (rolEsperado?: 'ADMIN' | 'ENTRENADOR'): CanActivateFn => {
  return () => {
    const api = inject(ApiService);
    const router = inject(Router);
    const inactivity = inject(InactivityService);

    return api.me().pipe(
      map((sesion) => {
        if (!sesion || !sesion.rol) {
          inactivity.detener();
          router.navigate(['/login'], { replaceUrl: true });
          return false;
        }
        if (rolEsperado && sesion.rol !== rolEsperado) {
          const destino = sesion.rol === 'ENTRENADOR' ? '/entrenador/clases-dia' : '/principal';
          router.navigate([destino], { replaceUrl: true });
          return false;
        }
        inactivity.iniciar();
        return true;
      }),
      catchError(() => {
        inactivity.detener();
        router.navigate(['/login'], { replaceUrl: true });
        return of(false);
      })
    );
  };
};