import { Routes } from '@angular/router';
import { Login } from './features/auth/login/login';
import { Principal } from './pages/principal/principal';
import { Restablecer } from './pages/restablecer/restablecer';
import { Entrenadores } from './pages/entrenadores/entrenadores';
import { AgregarEntrenador } from './pages/agregar-entrenador/agregar-entrenador';
import { Clientes } from './pages/clientes/clientes';
import { RegistroUsuario } from './pages/registro-usuario/registro-usuario';
import { Layout } from './features/entrenador/layout/layout';
import { ClasesDia } from './features/entrenador/clases-dia/clases-dia';
import { PaseLista } from './features/entrenador/pase-lista/pase-lista';
import { MisAlumnos } from './features/entrenador/mis-alumnos/mis-alumnos';
import { MiPerfil } from './features/entrenador/mi-perfil/mi-perfil';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: Login, canActivate: [guestGuard] },
  { path: 'restablecer', component: Restablecer, canActivate: [guestGuard] },

  // Vistas protegidas del módulo Administrador
  { path: 'admin', redirectTo: 'principal', pathMatch: 'full' },
  { path: 'principal', component: Principal, canActivate: [authGuard('ADMIN')] },
  { path: 'entrenadores', component: Entrenadores, canActivate: [authGuard('ADMIN')] },
  { path: 'entrenadores/nuevo', component: AgregarEntrenador, canActivate: [authGuard('ADMIN')] },
  { path: 'entrenadores/editar/:id', component: AgregarEntrenador, canActivate: [authGuard('ADMIN')] },
  { path: 'registro-entrenador', component: AgregarEntrenador, canActivate: [authGuard('ADMIN')] },
  { path: 'clientes', component: Clientes, canActivate: [authGuard('ADMIN')] },
  { path: 'clientes/editar/:id', component: RegistroUsuario, canActivate: [authGuard('ADMIN')] },
  { path: 'registro-usuario', component: RegistroUsuario, canActivate: [authGuard('ADMIN')] },

  // Vistas protegidas del módulo Entrenador
  {
    path: 'entrenador',
    component: Layout,
    canActivate: [authGuard('ENTRENADOR')],
    children: [
      { path: '', redirectTo: 'clases-dia', pathMatch: 'full' },
      { path: 'clases-dia', component: ClasesDia },
      { path: 'pase-lista/:idHorario/:idSesion', component: PaseLista },
      { path: 'mis-alumnos', component: MisAlumnos },
      { path: 'mi-perfil', component: MiPerfil }
    ]
  },

  { path: '**', redirectTo: 'login' }
];
