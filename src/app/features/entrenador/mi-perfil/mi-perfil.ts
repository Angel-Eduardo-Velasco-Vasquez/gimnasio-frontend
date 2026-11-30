import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../../core/services/api';

@Component({
  selector: 'app-mi-perfil',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './mi-perfil.html',
  styleUrl: './mi-perfil.css'
})
export class MiPerfil implements OnInit {
  nombreCompleto: string = '';
  especialidad: string = '';
  telefono: string = '';
  telefonoHashExistente: string = '';
  estado: string = 'Activo';
  avisoNombre: string = '';
  avisoEspecialidad: string = '';
  avisoTelefono: string = '';

  clasesImpartidas: number = 0;
  evaluacionesRealizadas: number = 0;

  guardando: boolean = false;
  mostrarConfirmacion: boolean = false;
  mensajeError: string = '';

  constructor(
    private api: ApiService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.api.getPerfil().subscribe({
      next: (perfil) => {
        this.nombreCompleto = perfil.nombre ?? '';
        this.especialidad = (perfil.especialidad ?? '').slice(0, 30);
        const telRaw = String(perfil.telefono ?? '').trim();
        if (/^[a-f0-9]{64}$/i.test(telRaw)) {
          this.telefonoHashExistente = telRaw;
          this.telefono = '';
        } else {
          this.telefonoHashExistente = '';
          this.telefono = telRaw.replace(/\D/g, '').slice(0, 10);
        }
        this.estado = perfil.estado ? 'Activo' : 'Inactivo';
        this.clasesImpartidas = perfil.clasesImpartidas;
        this.evaluacionesRealizadas = perfil.evaluacionesRealizadas;
        this.validarEspecialidad();
        this.cdr.detectChanges();
      },
      error: (err) => {
        if (err.status === 401) this.router.navigate(['/login']);
      }
    });
  }

  get inicial(): string {
    return this.nombreCompleto.trim().charAt(0).toUpperCase() || 'E';
  }

  filtrarSoloLetras(campo: 'nombreCompleto' | 'especialidad'): void {
    const limite = campo === 'especialidad' ? 30 : 80;
    const original = this[campo];
    const limpio = original.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s]/g, '').slice(0, limite);
    this[campo] = limpio;

    if (campo === 'nombreCompleto') {
      this.avisoNombre = original !== limpio ? 'Solo se permiten letras y espacios.' : '';
    } else {
      this.validarEspecialidad(original !== limpio);
    }
  }

  validarEspecialidad(caracterInvalido = false): boolean {
    const valor = this.especialidad.trim();
    const palabras = valor.split(/\s+/).filter(Boolean);
    const palabraMuyLarga = palabras.some((p) => p.length > 20);

    if (caracterInvalido) {
      this.avisoEspecialidad = 'Solo se permiten letras y espacios (máx. 30 caracteres).';
      return false;
    }
    if (valor.length < 3) {
      this.avisoEspecialidad = 'Escribe al menos 3 letras.';
      return false;
    }
    if (valor.length > 30 || palabraMuyLarga) {
      this.avisoEspecialidad = 'Especialidad inválida (máx. 30 caracteres y 20 por palabra).';
      return false;
    }
    this.avisoEspecialidad = '';
    return true;
  }

  filtrarSoloNumeros(): void {
    const original = this.telefono;
    const limpio = original.replace(/\D/g, '').slice(0, 10);
    this.telefono = limpio;

    if (/\D/.test(original)) {
      this.avisoTelefono = 'Solo se permiten números (10 dígitos).';
    } else if (limpio.length > 0 && limpio.length < 10) {
      this.avisoTelefono = `Faltan ${10 - limpio.length} dígitos para completar los 10.`;
    } else if (!limpio && !this.telefonoHashExistente) {
      this.avisoTelefono = 'El teléfono es obligatorio (10 dígitos).';
    } else {
      this.avisoTelefono = '';
    }
  }

  get formularioValido(): boolean {
    const nombreOk = this.nombreCompleto.trim().length >= 3 && !this.avisoNombre;
    const espVal = this.especialidad.trim();
    const palabrasEsp = espVal.split(/\s+/).filter(Boolean);
    const espOk =
      espVal.length >= 3 &&
      espVal.length <= 30 &&
      !palabrasEsp.some((p) => p.length > 20) &&
      !this.avisoEspecialidad;
    const telOk = /^\d{10}$/.test(this.telefono) || (!this.telefono && !!this.telefonoHashExistente);
    return nombreOk && espOk && telOk;
  }

  guardarCambios(): void {
    this.mensajeError = '';
    if (!this.formularioValido || this.guardando) {
      this.mensajeError =
        'Revisa que el nombre, especialidad (3-30 letras) y teléfono (10 dígitos) sean válidos.';
      return;
    }

    this.guardando = true;
    this.api
      .actualizarPerfil({
        nombre: this.nombreCompleto.trim(),
        especialidad: this.especialidad.trim(),
        telefono: this.telefono || this.telefonoHashExistente
      })
      .subscribe({
        next: (actualizado) => {
          this.nombreCompleto = actualizado.nombre;
          this.especialidad = actualizado.especialidad;
          const telResp = String(actualizado.telefono ?? '').trim();
          if (/^[a-f0-9]{64}$/i.test(telResp)) {
            this.telefonoHashExistente = telResp;
            this.telefono = '';
          } else {
            this.telefonoHashExistente = '';
            this.telefono = telResp.replace(/\D/g, '').slice(0, 10);
          }
          this.guardando = false;
          this.mostrarConfirmacion = true;
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.guardando = false;
          this.mensajeError = err.error?.error || 'Error al guardar los cambios del perfil.';
          this.cdr.detectChanges();
        }
      });
  }

  cerrarConfirmacion(): void {
    this.mostrarConfirmacion = false;
  }
}
