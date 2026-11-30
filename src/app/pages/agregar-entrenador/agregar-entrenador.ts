import {
  Component,
  ElementRef,
  OnInit,
  QueryList,
  ViewChildren,
  inject,
  signal,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BotonAtras } from '../../components/boton-atras/boton-atras';
import { Sidebar } from '../../components/sidebar/sidebar';
import { EntrenadoresService } from '../../core/services/entrenadores.service';

type TipoDoc = 'ine' | 'curp' | 'cv';

interface EstadoModal {
  tipo: 'error' | 'confirmar' | 'ok';
  titulo: string;
  detalles?: string[];
}

@Component({
  selector: 'app-agregar-entrenador',
  imports: [FormsModule, Sidebar, BotonAtras],
  templateUrl: './agregar-entrenador.html',
  styleUrl: './agregar-entrenador.css',
})
export class AgregarEntrenador implements OnInit {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private entrenadoresService = inject(EntrenadoresService);

  @ViewChildren('inputArchivo') inputsArchivo!: QueryList<ElementRef<HTMLInputElement>>;

  menuAbierto = signal(false);
  modal = signal<EstadoModal | null>(null);
  entrenadorId = signal<number | null>(null);

  private readonly REGEX_NOMBRE =
    /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}(?:\s+[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,})+$/;
  private readonly REGEX_EDAD = /^(?:1[89]|[2-6]\d|7[0-5])$/;
  private readonly REGEX_EXPERIENCIA = /^(?:0|[1-9]\d?)$/;
  private readonly REGEX_ESPECIALIDAD = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s-]{3,45}$/;
  private readonly REGEX_TELEFONO_MX = /^[1-9]\d{9}$/;
  private readonly REGEX_FOTO_MIME = /^image\/(jpeg|png|webp)$/;
  private readonly REGEX_FOTO_EXT = /\.(jpe?g|png|webp)$/i;
  private readonly MAX_BYTES = 5 * 1024 * 1024; // 5 MB

  nombre = '';
  edad: number | null = null;
  especialidad = 'Musculación';
  experiencia: number | null = null;
  telefono = '';
  telefonoHashExistente = '';

  archivos: Partial<Record<TipoDoc, File>> = {};
  docsExistentes = signal<Partial<Record<TipoDoc, string>>>({});
  fotoArchivo: File | null = null;
  fotoPreview = signal<string | null>(null);

  errores = signal<Record<string, string>>({});
  private limpiando = false;

  get esEdicion(): boolean {
    return this.entrenadorId() !== null;
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (!idParam) return;

    const id = Number(idParam);
    const cargarFormulario = () => {
      const existente = this.entrenadoresService.obtenerPorId(id);
      if (!existente) {
        this.router.navigate(['/entrenadores']);
        return;
      }
      this.entrenadorId.set(id);
      this.nombre = existente.nombre;
      this.edad = existente.edad;
      this.experiencia = existente.experiencia;
      this.especialidad = existente.especialidad;
      if (/^[a-f0-9]{64}$/i.test(existente.telefono ?? '')) {
        this.telefonoHashExistente = existente.telefono;
        this.telefono = '';
    this.telefonoHashExistente = '';
      } else {
        this.telefonoHashExistente = '';
        this.telefono = existente.telefono;
      }
      this.fotoPreview.set(existente.fotoPreview ?? null);
      this.docsExistentes.set({
        ine: existente.docIne,
        curp: existente.docCurp,
        cv: existente.docCv,
      });
    };

    if (this.entrenadoresService.entrenadores().length === 0) {
      this.entrenadoresService.cargar().subscribe({
        next: () => cargarFormulario(),
        error: () => this.router.navigate(['/entrenadores']),
      });
    } else {
      cargarFormulario();
    }
  }

  nombreDocumentoActual(doc: TipoDoc): string {
    return this.archivos[doc]?.name ?? this.docsExistentes()[doc] ?? '';
  }

  onNombreChange(): void {
    if (this.limpiando) return;
    this.validarCampo('nombre');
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
      const valor = (this.nombre ?? '').trim();
      if (!valor) {
        actual['nombre'] = 'El nombre completo es obligatorio.';
      } else if (valor.length > 45) {
        actual['nombre'] = 'Máximo 45 caracteres.';
      } else if (!this.REGEX_NOMBRE.test(valor)) {
        actual['nombre'] = 'Ingresa nombre y apellido usando solo letras (sin números ni símbolos).';
      }
    }

    if (campo === 'edad') {
      const texto = this.edad === null || this.edad === undefined ? '' : String(this.edad).trim();
      if (!texto) {
        actual['edad'] = 'La edad es obligatoria.';
      } else if (!this.REGEX_EDAD.test(texto)) {
        actual['edad'] = 'Ingresa una edad válida entre 18 y 75 años.';
      }
    }

    if (campo === 'experiencia') {
      const texto =
        this.experiencia === null || this.experiencia === undefined
          ? ''
          : String(this.experiencia).trim();
      const edadNum = Number(this.edad);
      const expNum = Number(texto);

      if (!texto) {
        actual['experiencia'] = 'Los años de experiencia son obligatorios.';
      } else if (!this.REGEX_EXPERIENCIA.test(texto)) {
        actual['experiencia'] = 'Ingresa un número entero válido (0 o mayor).';
      } else if (this.REGEX_EDAD.test(String(edadNum)) && expNum > edadNum - 18) {
        actual['experiencia'] = `La experiencia no puede superar ${edadNum - 18} años según la edad.`;
      }
    }

    if (campo === 'especialidad') {
      const valor = (this.especialidad ?? '').trim();
      if (!valor) {
        actual['especialidad'] = 'La especialidad es obligatoria.';
      } else if (!this.REGEX_ESPECIALIDAD.test(valor)) {
        actual['especialidad'] = 'Solo se permiten letras y espacios (3 a 45 caracteres).';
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

    this.errores.set(actual);
    return !actual[campo];
  }

  elegirArchivo(doc: TipoDoc, evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];

    if (!archivo) {
      delete this.archivos[doc];
      this.validarDocumento(doc);
      return;
    }

    this.archivos[doc] = archivo;
    this.validarDocumento(doc);
  }

  validarDocumento(doc: TipoDoc): boolean {
    const actual = { ...this.errores() };
    delete actual[doc];

    const archivo = this.archivos[doc];
    const docGuardado = this.docsExistentes()[doc];
    const etiqueta = doc.toUpperCase();

    if (!archivo && docGuardado) {
      this.errores.set(actual);
      return true;
    }

    if (!archivo) {
      actual[doc] = `El archivo ${etiqueta} en formato PDF es obligatorio.`;
      this.errores.set(actual);
      return false;
    }

    const esPdf =
      archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
    if (!esPdf) {
      actual[doc] = `Formato inválido: "${archivo.name}" debe ser un archivo .pdf.`;
      this.errores.set(actual);
      return false;
    }

    if (archivo.size > this.MAX_BYTES) {
      actual[doc] = `El archivo supera el límite máximo de 5 MB.`;
      this.errores.set(actual);
      return false;
    }

    const regexNombreDoc = new RegExp(`^[A-ZÑ]{2}_${etiqueta}\\.pdf$`);
    if (!regexNombreDoc.test(archivo.name)) {
      actual[doc] = `Nombre inválido ("${archivo.name}"). Debe iniciar con 2 iniciales en mayúscula sin números seguidas de _${etiqueta}.pdf (ej. JJ_${etiqueta}.pdf).`;
      this.errores.set(actual);
      return false;
    }

    this.errores.set(actual);
    return true;
  }

  elegirFoto(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;

    const actual = { ...this.errores() };
    delete actual['foto'];

    const formatoValido =
      this.REGEX_FOTO_MIME.test(archivo.type) || this.REGEX_FOTO_EXT.test(archivo.name);

    if (!formatoValido) {
      actual['foto'] = 'La foto debe ser una imagen JPG, PNG o WEBP.';
      this.errores.set(actual);
      input.value = '';
      return;
    }

    if (archivo.size > this.MAX_BYTES) {
      actual['foto'] = 'La foto no debe superar los 5 MB.';
      this.errores.set(actual);
      input.value = '';
      return;
    }

    this.errores.set(actual);
    this.fotoArchivo = archivo;

    const lector = new FileReader();
    lector.onload = () => this.fotoPreview.set(lector.result as string);
    lector.readAsDataURL(archivo);
  }

  quitarFoto(evento: Event, inputFoto?: HTMLInputElement): void {
    evento.stopPropagation();
    this.fotoArchivo = null;
    this.fotoPreview.set(null);
    if (inputFoto) {
      inputFoto.value = '';
    }
    const actual = { ...this.errores() };
    delete actual['foto'];
    this.errores.set(actual);
  }

  guardar(): void {
    const camposValidos = [
      this.validarCampo('nombre'),
      this.validarCampo('edad'),
      this.validarCampo('experiencia'),
      this.validarCampo('especialidad'),
      this.validarCampo('telefono'),
      this.validarDocumento('ine'),
      this.validarDocumento('curp'),
      this.validarDocumento('cv'),
    ].every(Boolean);

    if (!camposValidos) {
      this.modal.set({
        tipo: 'error',
        titulo: 'Corrige los siguientes datos antes de guardar',
        detalles: Object.values(this.errores()),
      });
      return;
    }

    this.modal.set({
      tipo: 'confirmar',
      titulo: this.esEdicion
        ? '¿Confirmar cambios del entrenador?'
        : '¿Confirmar registro de entrenador?',
      detalles: [
        `Nombre: ${(this.nombre ?? '').trim()}`,
        `Edad: ${this.edad} años | Experiencia: ${this.experiencia} años`,
        `Especialidad: ${(this.especialidad ?? '').trim()}`,
        `Teléfono: ${this.telefono || 'Cifrado guardado (sin cambios)'}`,
        `Documentos: ${this.nombreDocumentoActual('ine')}, ${this.nombreDocumentoActual('curp')}, ${this.nombreDocumentoActual('cv')}`,
      ],
    });
  }

  confirmarGuardado(): void {
    const payload = {
      nombre: (this.nombre ?? '').trim(),
      edad: Number(this.edad),
      experiencia: Number(this.experiencia),
      especialidad: (this.especialidad ?? '').trim(),
      telefono: this.telefono || this.telefonoHashExistente,
      fotoPreview: this.fotoPreview(),
      docIne: this.nombreDocumentoActual('ine'),
      docCurp: this.nombreDocumentoActual('curp'),
      docCv: this.nombreDocumentoActual('cv'),
    };

    const archivosAdjuntos = {
      ine: this.archivos.ine,
      curp: this.archivos.curp,
      cv: this.archivos.cv,
      foto: this.fotoArchivo,
    };

    const id = this.entrenadorId();
    const peticion =
      id !== null
        ? this.entrenadoresService.actualizar(id, payload, archivosAdjuntos)
        : this.entrenadoresService.agregar(payload, archivosAdjuntos);

    peticion.subscribe({
      next: (guardado) => {
        const creds = guardado.credencialesGeneradas;
        this.modal.set({
          tipo: 'ok',
          titulo:
            id !== null
              ? 'Entrenador actualizado correctamente'
              : 'Entrenador agregado correctamente',
          detalles: creds
            ? [
                `Usuario de acceso: ${creds.usuario}`,
                `Correo: ${creds.correo}`,
                `Contraseña temporal: ${creds.passwordPlano}`,
                ...(creds.errorCuenta ? [`Aviso cuenta: ${creds.errorCuenta}`] : []),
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
      edad: null,
      experiencia: null,
      especialidad: 'Musculación',
      telefono: '',
    });
    this.nombre = '';
    this.edad = null;
    this.experiencia = null;
    this.especialidad = 'Musculación';
    this.telefono = '';
    this.archivos = {};
    this.docsExistentes.set({});
    this.fotoArchivo = null;
    this.fotoPreview.set(null);
    this.errores.set({});
    this.inputsArchivo?.forEach((el) => (el.nativeElement.value = ''));
    setTimeout(() => {
      this.limpiando = false;
    });
  }

  cerrarModal(): void {
    const eraOk = this.modal()?.tipo === 'ok';
    this.modal.set(null);
    if (eraOk) {
      this.router.navigate(['/entrenadores']);
    }
  }
}
