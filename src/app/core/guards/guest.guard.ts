import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { ApiService } from '../services/api';
import { InactivityService } from '../services/inactivity.service';

export const guestGuard: CanActivateFn = () => {
  const api = inject(ApiService);
  const inactivity = inject(InactivityService);

  inactivity.detener();

  return api.logout().pipe(
    map(() => true),
    catchError(() => of(true))
  );
};