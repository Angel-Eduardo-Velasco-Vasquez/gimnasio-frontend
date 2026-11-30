import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  ApiService,
  AlumnoEntrenador,
  ClaseHoy,
  HistorialCliente
} from '../../../core/services/api';

@Component({
  selector: 'app-mis-alumnos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './mis-alumnos.html',
  styleUrl: './mis-alumnos.css'
})
export class MisAlumnos implements OnInit {
  sesionSeleccionada: number | undefined = undefined;
  textoBusqueda: string = '';

  clasesDisponibles: ClaseHoy[] = [];
  alumnos: AlumnoEntrenador[] = [];

  // Modal Historial
  modalHistorialAbierto: boolean = false;
  alumnoHistorialId: number | null = null;
  alumnoHistorialNombre: string = '';
  historialActual: HistorialCliente | null = null;
  eliminandoId: number | null = null;

  // Modal Evaluación
  modalEvaluacionAbierto: boolean = false;
  alumnoEvaluacion: AlumnoEntrenador | null = null;
  nuevoPeso: number | null = null;
  nuevaGrasa: number | null = null;
  notasEntrenador: string = '';
  guardandoEvaluacion: boolean = false;

  constructor(
    private api: ApiService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.api.getClasesHoy().subscribe({
      next: (clases) => {
        this.clasesDisponibles = clases;
        this.cdr.detectChanges();
      },
      error: () => {}
    });
    this.buscarAlumnos();
  }

  buscarAlumnos(): void {
    this.api.getAlumnos(this.textoBusqueda, this.sesionSeleccionada).subscribe({
      next: (lista) => {
        this.alumnos = lista;
        this.cdr.detectChanges();
      },
      error: (err) => {
        if (err.status === 401) this.router.navigate(['/login']);
      }
    });
  }

  abrirHistorial(alumno: AlumnoEntrenador): void {
    this.alumnoHistorialId = alumno.idCliente;
    this.alumnoHistorialNombre = alumno.nombre;
    this.historialActual = null;
    this.modalHistorialAbierto = true;

    this.api.getEvaluacionesCliente(alumno.idCliente).subscribe({
      next: (data) => {
        this.historialActual = data;
        this.cdr.detectChanges();
      },
      error: (err) => alert(err.error?.error || 'No se pudo cargar el historial.')
    });
  }

  eliminarRegistroHistorial(idEvaluacion: number): void {
    if (!idEvaluacion || this.eliminandoId !== null) return;
    this.eliminandoId = idEvaluacion;

    this.api.eliminarEvaluacion(idEvaluacion).subscribe({
      next: () => {
        if (this.historialActual) {
          const restantes = this.historialActual.evaluaciones.filter(
            (e) => e.idEvaluacion !== idEvaluacion
          );
          this.historialActual = {
            ...this.historialActual,
            evaluaciones: restantes,
            totalRegistros: restantes.length,
            pesoInicial: restantes.length ? restantes[restantes.length - 1].pesoKg : undefined,
            pesoActual: restantes.length ? restantes[0].pesoKg : undefined,
            grasaActual: restantes.length ? restantes[0].porcentajeGrasa : undefined
          };
        }
        this.eliminandoId = null;
        this.buscarAlumnos();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.eliminandoId = null;
        alert(err.error?.error || 'No se pudo eliminar el registro de evaluación.');
        this.cdr.detectChanges();
      }
    });
  }

  cerrarHistorial(): void {
    this.modalHistorialAbierto = false;
    this.alumnoHistorialId = null;
    this.historialActual = null;
  }

  abrirEvaluacion(alumno: AlumnoEntrenador): void {
    this.alumnoEvaluacion = alumno;
    this.nuevoPeso = alumno.ultimaEvaluacion?.pesoKg ?? null;
    this.nuevaGrasa = alumno.ultimaEvaluacion?.porcentajeGrasa ?? null;
    this.notasEntrenador = '';
    this.guardandoEvaluacion = false;
    this.modalEvaluacionAbierto = true;
  }

  cerrarEvaluacion(): void {
    if (this.guardandoEvaluacion) return;
    this.modalEvaluacionAbierto = false;
    this.alumnoEvaluacion = null;
  }

  get evaluacionValida(): boolean {
    const pesoOk = this.nuevoPeso !== null && this.nuevoPeso >= 25 && this.nuevoPeso <= 300;
    const grasaOk = this.nuevaGrasa !== null && this.nuevaGrasa >= 3 && this.nuevaGrasa <= 70;
    return pesoOk && grasaOk;
  }

  guardarEvaluacion(): void {
    if (!this.alumnoEvaluacion || !this.evaluacionValida || this.guardandoEvaluacion) return;

    this.guardandoEvaluacion = true;
    this.api
      .registrarEvaluacion({
        idCliente: this.alumnoEvaluacion.idCliente,
        pesoKg: Number(this.nuevoPeso),
        porcentajeGrasa: Number(this.nuevaGrasa),
        notas: this.notasEntrenador.trim().slice(0, 250) || undefined
      })
      .subscribe({
        next: () => {
          this.guardandoEvaluacion = false;
          this.cerrarEvaluacion();
          this.buscarAlumnos();
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.guardandoEvaluacion = false;
          alert(err.error?.error || 'Error al registrar la evaluación.');
          this.cdr.detectChanges();
        }
      });
  }
}
