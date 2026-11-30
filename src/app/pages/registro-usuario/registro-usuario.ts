import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BotonAtras } from '../../components/boton-atras/boton-atras';
import { Sidebar } from '../../components/sidebar/sidebar';
import { ClientesService, TipoSuscripcion } from '../../core/services/clientes.service';

interface EstadoModal {
  tipo: 'error' | 'confirmar' | 'ok';
  titulo: string;
  detalles?: string[];
}

@Component({
  selector: 'app-registro-usuario',
  imports: [FormsModule, Sidebar, BotonAtras],
  templateUrl: './registro-usuario.html',
  styleUrl: './registro-usuario.css',
})
export class RegistroUsuario implements OnInit {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private clientesService = inject(ClientesService);

  menuAbierto = signal(false);
  modal = signal<EstadoModal | null>(null);
  clienteId = signal<number | null>(null);

  private readonly REGEX_NOMBRE =
    /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}(?:\s+[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,})+$/;
  private readonly REGEX_TELEFONO_MX = /^[1-9]\d{9}$/;
  private readonly REGEX_FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

  readonly fechaHoy = this.obtenerFechaLocalIso();
  fechaMinima = this.fechaHoy;

  nombre = '';
  tipoSuscripcion: TipoSuscripcion | '' = '';
  horarioSeleccionado = '';
  telefono = '';
  telefonoHashExistente = '';
  fechaRegistro = '';

  tiposSuscripcion: TipoSuscripcion[] = ['Mensual', 'Trimestral', 'Anual'];
  horariosDisponibles: string[] = [
    'Turno 6:00 - 10:00',
    'Turno 10:00 - 14:00',
    'Turno 14:00 - 18:00',
    'Turno 18:00 - 22:00',
  ];
  errores = signal<Record<string, string>>({});
  private limpiando = false;

  get esEdicion(): boolean {
    return this.clienteId() !== null;
  }

  private obtenerFechaLocalIso(): string {
    const hoy = new Date();
    const yyyy = hoy.getFullYear();
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const dd = String(hoy.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (!idParam) return;

    const id = Number(idParam);
    const cargarFormulario = () => {
      const existente = this.clientesService.obtenerPorId(id);
      if (!existente) {
        this.router.navigate(['/clientes']);
        return;
      }
      this.clienteId.set(id);
      this.nombre = existente.nombre;
      this.tipoSuscripcion = existente.suscripcion;
      if (/^[a-f0-9]{64}$/i.test(existente.telefono ?? '')) {
        this.telefonoHashExistente = existente.telefono;
        this.telefono = '';
    this.telefonoHashExistente = '';
      } else {
        this.telefonoHashExistente = '';
        this.telefono = existente.telefono;
      }
      this.fechaRegistro = existente.fechaRegistro;
      this.fechaMinima =
        existente.fechaRegistro < this.fechaHoy ? existente.fechaRegistro : this.fechaHoy;
    };

    if (this.clientesService.clientes().length === 0) {
      this.clientesService.cargar().subscribe({
        next: () => cargarFormulario(),
        error: () => this.router.navigate(['/clientes']),
      });
    } else {
      cargarFormulario();
    }
  }

  onTelefonoInput(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const soloDigitos = input.value.replace(/\D/g, '').slice(0, 10);
    this.telefono = soloDigitos;
    input.value = soloDigitos;
    this.validarCampo('telefono');
  }

  validarCampo(campo: string): boolean {
    if (this.limpiando) return true;

    const actual = { ...this.errores() };
    delete actual[campo];

    if (campo === 'nombre') {
      if (this.esEdicion) {
        this.errores.set(actual);
        return true;
      }
      const valor = (this.nombre ?? '').trim();
      if (!valor) {
        actual['nombre'] = 'El nombre completo es obligatorio.';
      } else if (valor.length > 45) {
        actual['nombre'] = 'Máximo 45 caracteres.';
      } else if (!this.REGEX_NOMBRE.test(valor)) {
        actual['nombre'] = 'Ingresa nombre y apellido usando solo letras (sin números ni símbolos).';
      }
    }

    if (campo === 'tipoSuscripcion') {
      if (!this.tiposSuscripcion.includes(this.tipoSuscripcion as TipoSuscripcion)) {
        actual['tipoSuscripcion'] = 'Selecciona un tipo de suscripción válido.';
      }
    }

    if (campo === 'horario') {
      if (!this.esEdicion && !this.horariosDisponibles.includes(this.horarioSeleccionado)) {
        actual['horario'] = 'Selecciona un horario de entrenamiento.';
      }
    }

    if (campo === 'telefono') {
      const valor = (this.telefono ?? '').trim();
      if (!valor && this.esEdicion && this.telefonoHashExistente) {
        // Conserva el teléfono cifrado previamente guardado
      } else if (!valor) {
        actual['telefono'] = 'El teléfono es obligatorio.';
      } else if (!this.REGEX_TELEFONO_MX.test(valor)) {
        actual['telefono'] = `Debe tener exactamente 10 dígitos de México (${valor.length}/10).`;
      }
    }

    if (campo === 'fechaRegistro') {
      const valor = (this.fechaRegistro ?? '').trim();
      if (!valor) {
        actual['fechaRegistro'] = 'La fecha de registro es obligatoria.';
      } else if (!this.REGEX_FECHA_ISO.test(valor)) {
        actual['fechaRegistro'] = 'Formato de fecha inválido.';
      } else if (valor < this.fechaMinima) {
        actual['fechaRegistro'] = 'No puedes seleccionar una fecha anterior al día de hoy.';
      }
    }

    this.errores.set(actual);
    return !actual[campo];
  }

  guardar(): void {
    const camposValidos = [
      this.validarCampo('nombre'),
      this.validarCampo('tipoSuscripcion'),
      this.validarCampo('horario'),
      this.validarCampo('telefono'),
      this.validarCampo('fechaRegistro'),
    ].every(Boolean);

    if (!camposValidos) {
      this.modal.set({
        tipo: 'error',
        titulo: 'Corrige los siguientes datos antes de guardar',
        detalles: Object.values(this.errores()),
      });
      return;
    }

    const suscripcion = this.tipoSuscripcion as TipoSuscripcion;
    const proximoPago = this.clientesService.calcularFechaPago(this.fechaRegistro, suscripcion);
    const detalles = [
      `Nombre: ${(this.nombre ?? '').trim()}`,
      `Suscripción: ${suscripcion}`,
      ...(!this.esEdicion ? [`Horario elegido: ${this.horarioSeleccionado}`] : []),
      `Teléfono: ${this.telefono || 'Cifrado guardado (sin cambios)'}`,
      `Fecha de registro: ${this.fechaRegistro} | Próximo pago: ${proximoPago}`,
    ];

    this.modal.set({
      tipo: 'confirmar',
      titulo: this.esEdicion
        ? '¿Confirmar cambios del usuario?'
        : '¿Confirmar registro de usuario?',
      detalles,
    });
  }

  confirmarGuardado(): void {
    const payload = {
      nombre: (this.nombre ?? '').trim(),
      suscripcion: this.tipoSuscripcion as TipoSuscripcion,
      telefono: this.telefono || this.telefonoHashExistente,
      fechaRegistro: this.fechaRegistro,
      horarioEtiqueta: this.horarioSeleccionado || undefined,
    };

    const id = this.clienteId();
    const peticion =
      id !== null
        ? this.clientesService.actualizar(id, payload)
        : this.clientesService.agregar(payload);

    peticion.subscribe({
      next: (guardado) => {
        const asig = guardado?.asignacionTurno;
        this.modal.set({
          tipo: 'ok',
          titulo:
            id !== null
              ? 'Usuario actualizado correctamente'
              : 'Usuario agregado correctamente',
          detalles: asig
            ? [
                `Horario asignado: ${asig.turno}`,
                `Entrenador asignado: ${asig.entrenador}`,
              ]
            : undefined,
        });
      },
      error: (err) => {
        this.modal.set({
          tipo: 'error',
          titulo: 'No se pudo guardar en el servidor',
          detalles: [err.error?.error ?? `Error HTTP ${err.status || 'de red'}`],
        });
      },
    });
  }

  limpiar(formulario: NgForm): void {
    this.limpiando = true;
    formulario.resetForm({
      nombre: '',
      tipoSuscripcion: '',
      horario: '',
      telefono: '',
      fechaRegistro: '',
    });
    this.nombre = '';
    this.tipoSuscripcion = '';
    this.horarioSeleccionado = '';
    this.telefono = '';
    this.fechaRegistro = '';
    this.errores.set({});
    setTimeout(() => {
      this.limpiando = false;
    });
  }

  cerrarModal(): void {
    const eraOk = this.modal()?.tipo === 'ok';
    this.modal.set(null);
    if (eraOk) {
      this.router.navigate(['/clientes']);
    }
  }
}
