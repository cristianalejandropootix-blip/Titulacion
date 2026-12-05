import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  IonContent, IonHeader, IonToolbar, IonButton, IonIcon, IonButtons, IonTitle,
  IonRefresher, IonRefresherContent
} from '@ionic/angular/standalone';
import { firstValueFrom } from 'rxjs';
import { addIcons } from 'ionicons';
import { 
  arrowBackOutline, documentTextOutline, cloudUploadOutline, 
  documentAttachOutline, chatbubbleEllipsesOutline, timeOutline 
} from 'ionicons/icons';
import { DatabaseService } from '../services/database';
import {
  getEtiquetaDocumento as obtenerEtiquetaDocumento,
  MAX_FILE_SIZE_BYTES
} from '../shared/titulacion.constants';
import { NotificacionService } from '../services/notificacion.service';
import { ScreenRefreshController, mismaRespuesta } from '../shared/screen-refresh';

@Component({
  selector: 'app-asesor-alumno',
  templateUrl: './asesor-alumno.page.html',
  styleUrls: ['./asesor-alumno.page.scss'],
  standalone: true,
  imports: [
    CommonModule, FormsModule, IonContent, IonHeader, IonToolbar, 
    IonButton, IonIcon, IonButtons, IonTitle, IonRefresher, IonRefresherContent
  ]
})
export class AsesorAlumnoPage implements OnInit, OnDestroy {

  nombreAsesor: string = '';
  nombreArchivo: string = '';
  urlArchivo: string = '';
  comentarioAsesor: string = '';
  usuarioId: string = '';
  toastAbierto = false;
  mensajeToast = '';
  readonly maxFileSizeBytes = MAX_FILE_SIZE_BYTES;
  errorCargaUsuario = false;
  errorCargaDocumento = false;
  errorCargaRetroalimentacion = false;
  subiendoDocumento = false;
  private readonly actualizacion = new ScreenRefreshController();

  constructor(
    private router: Router,
    private dbService: DatabaseService,
    private notificacion: NotificacionService
  ) {
    addIcons({ 
      arrowBackOutline, documentTextOutline, cloudUploadOutline, 
      documentAttachOutline, chatbubbleEllipsesOutline, timeOutline 
    });
  }

  getEtiquetaDocumento(clave: string): string {
    return obtenerEtiquetaDocumento(clave);
  }

  ngOnInit() {
    try {
      const sesion = sessionStorage.getItem('usuario');
      if (!sesion) {
        void this.notificacion.advertencia('Tu sesión expiró. Inicia sesión de nuevo.');
        void this.router.navigate(['/seleccion-rol']).catch((error) => {
          console.error('No se pudo volver a la selección de rol.', error);
          void this.notificacion.error('No se pudo abrir la selección de rol.');
        });
        return;
      }
      const usuario = JSON.parse(sesion);
      this.usuarioId = String(usuario?.id ?? '');
    } catch (error) {
      console.error('No se pudo leer la sesión del estudiante.', error);
      void this.notificacion.error('No se pudieron cargar los datos de tu sesión.');
    }
  }

  ionViewWillEnter(): void {
    if (!this.usuarioId) return;
    this.actualizacion.start(
      () => this.actualizarDatos(),
      () => {
        this.errorCargaUsuario = true;
        this.errorCargaDocumento = true;
        this.errorCargaRetroalimentacion = true;
        void this.notificacion.error('No se pudieron actualizar los datos de tu proyecto.');
      }
    );
  }

  ionViewWillLeave(): void {
    this.actualizacion.stop();
  }

  ngOnDestroy(): void {
    this.actualizacion.stop();
  }

  async refrescar(event: CustomEvent): Promise<void> {
    try {
      await this.actualizacion.refreshNow();
    } finally {
      await (event.target as HTMLIonRefresherElement).complete();
    }
  }

  private async actualizarDatos(): Promise<void> {
    const estudiante = await firstValueFrom(this.dbService.getUsuario(this.usuarioId));
    const asesor = estudiante?.asesor_asignado_id
      ? await firstValueFrom(this.dbService.getUsuario(String(estudiante.asesor_asignado_id)))
      : null;
    const [documentosRespuesta, fasesRespuesta] = await Promise.all([
      firstValueFrom(this.dbService.getDocumentos(this.usuarioId)),
      firstValueFrom(this.dbService.getFases(this.usuarioId))
    ]);

    const nombreAsesor = asesor
      ? `${asesor.nombre ?? ''} ${asesor.primer_apellido ?? ''}`.trim()
      : 'Sin asesor asignado';
    if (this.nombreAsesor !== nombreAsesor) this.nombreAsesor = nombreAsesor;

    const documentos = Array.isArray(documentosRespuesta) ? documentosRespuesta : [];
    const documentoProyecto = documentos.find((documento: any) =>
      documento?.paso === 'paso2' && documento?.nombre_doc === 'Dictamen de Trabajo'
    );
    if (!this.subiendoDocumento) {
      const nombreArchivo = typeof documentoProyecto?.nombre_archivo === 'string'
        ? documentoProyecto.nombre_archivo
        : '';
      const urlArchivo = typeof documentoProyecto?.ruta_archivo === 'string'
        ? documentoProyecto.ruta_archivo
        : '';
      if (this.nombreArchivo !== nombreArchivo) this.nombreArchivo = nombreArchivo;
      if (this.urlArchivo !== urlArchivo) this.urlArchivo = urlArchivo;
    }

    const fases = Array.isArray(fasesRespuesta) ? fasesRespuesta : [];
    const comentarios = fases.filter((fase: any) =>
      typeof fase?.comentario === 'string' && fase.comentario.trim()
    );
    const comentario = comentarios.length
      ? comentarios[comentarios.length - 1].comentario
      : '';
    if (!mismaRespuesta(this.comentarioAsesor, comentario)) this.comentarioAsesor = comentario;
    this.errorCargaUsuario = false;
    this.errorCargaDocumento = false;
    this.errorCargaRetroalimentacion = false;
  }

  async seleccionarYSubirArchivo() {
    if (this.nombreArchivo) {
      try {
        const reemplazar = await this.notificacion.confirmar('¿Deseas reemplazar el archivo existente?', {
          textoAceptar: 'Reemplazar'
        });
        if (!reemplazar) return;
      } catch (error) {
        console.error('No se pudo confirmar el reemplazo del archivo.', error);
        void this.notificacion.error('No se pudo confirmar el reemplazo del archivo.');
        return;
      }
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf';
    input.oncancel = () => this.notificacion.advertencia('No seleccionaste ningún archivo.');
    input.onchange = async (event: Event) => {
      const archivo = (event.target as HTMLInputElement).files?.[0];
      if (!archivo) {
        void this.notificacion.advertencia('No seleccionaste ningún archivo.');
        return;
      }
      if (archivo.type !== 'application/pdf') {
        void this.notificacion.advertencia('Solo se aceptan archivos en formato PDF.');
        input.value = '';
        return;
      }
      if (archivo.size === 0) {
        void this.notificacion.advertencia('El archivo está vacío.');
        input.value = '';
        return;
      }
      if (archivo.size > this.maxFileSizeBytes) {
        void this.notificacion.advertencia('El archivo excede el límite de 2 MB. Reduce su tamaño e inténtalo de nuevo.');
        input.value = '';
        return;
      }
      try {
        const cabecera = new Uint8Array(await archivo.slice(0, 5).arrayBuffer());
        if (new TextDecoder().decode(cabecera) !== '%PDF-') {
          void this.notificacion.advertencia('El archivo PDF está dañado o no se puede leer.');
          input.value = '';
          return;
        }
      } catch (error) {
        console.error('No se pudo leer el archivo de proyecto.', error);
        void this.notificacion.error('El archivo PDF está dañado o no se puede leer.');
        input.value = '';
        return;
      }
      this.subirDocumentoProyecto(archivo);
    };
    input.click();
  }

  private subirDocumentoProyecto(archivo: File) {
    this.subiendoDocumento = true;
    this.dbService.subirDocumento(
      this.usuarioId,
      'paso2',
      'Dictamen de Trabajo',
      archivo
    ).subscribe({
      next: (response: any) => {
        this.nombreArchivo = archivo.name;
        this.urlArchivo = response.url;
        this.subiendoDocumento = false;
        void this.notificacion.exito(`${this.getEtiquetaDocumento('Dictamen de Trabajo')} subido correctamente.`);
      },
      error: (error) => {
        this.subiendoDocumento = false;
        console.error(`Error al subir ${this.getEtiquetaDocumento('Dictamen de Trabajo')}.`, error);
        void this.reintentarSubida(archivo);
      }
    });
  }

  private async reintentarSubida(archivo: File) {
    try {
      const reintentar = await this.notificacion.confirmar('Error al subir el archivo. Intenta de nuevo.', {
        textoAceptar: 'Reintentar',
        textoCancelar: 'Cancelar'
      });
      if (reintentar) this.subirDocumentoProyecto(archivo);
    } catch (error) {
      console.error('No se pudo mostrar la opción de reintento para el proyecto.', error);
      void this.notificacion.error('Error al subir el archivo. Intenta de nuevo.');
    }
  }

  verArchivo() {
    if (!this.urlArchivo) {
      void this.notificacion.error('No se encontró el archivo del proyecto.');
      return;
    }
    if (!window.open(this.urlArchivo, '_blank')) {
      void this.notificacion.error('No se pudo abrir el archivo del proyecto.');
    }
  }

  regresarAlMenu() {
    void this.router.navigate(['/inicio']).catch((error) => {
      console.error('No se pudo volver al menú del estudiante.', error);
      void this.notificacion.error('No se pudo abrir el menú del estudiante.');
    });
  }
}