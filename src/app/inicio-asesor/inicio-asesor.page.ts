import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { 
  IonContent, IonHeader, IonToolbar, IonButton, IonIcon, IonModal, 
  IonTitle, IonButtons, IonTextarea, IonRefresher, IonRefresherContent
} from '@ionic/angular/standalone';
import { firstValueFrom } from 'rxjs';
import { addIcons } from 'ionicons';
import { 
  logOutOutline, personCircleOutline, chevronForwardOutline, 
  documentAttachOutline, cloudUploadOutline, eyeOutline
} from 'ionicons/icons';
import { DatabaseService } from '../services/database';
import { NotificacionService } from '../services/notificacion.service';
import { getEtiquetaDocumento as obtenerEtiquetaDocumento } from '../shared/titulacion.constants';
import { ScreenRefreshController, mismaRespuesta } from '../shared/screen-refresh';

@Component({
  selector: 'app-inicio-asesor',
  templateUrl: './inicio-asesor.page.html',
  styleUrls: ['./inicio-asesor.page.scss'],
  standalone: true,
  imports: [
    CommonModule, FormsModule, IonContent, IonHeader, IonToolbar, 
    IonButton, IonIcon, IonModal, IonTitle, IonButtons, IonTextarea,
    IonRefresher, IonRefresherContent
  ]
})
export class InicioAsesorPage implements OnInit, OnDestroy {

  isModalOpen: boolean = false;
  private permitirCerrarModal = false;
  readonly puedeCerrarModal = async (): Promise<boolean> => this.permitirCerrarModal;
  alumnoSeleccionado: any = null;
  comentarioAsesor: string = '';
  misAlumnos: any[] = [];
  documentosAlumno: any[] = [];
  asesor: any = null;
  errorCargaAlumnos = false;
  errorCargaDocumentos = false;
  guardandoRetroalimentacion = false;
  private readonly actualizacion = new ScreenRefreshController();

  constructor(
    private router: Router,
    private dbService: DatabaseService,
    private notificacion: NotificacionService
  ) {
    addIcons({ 
      logOutOutline, personCircleOutline, chevronForwardOutline, 
      documentAttachOutline, cloudUploadOutline, eyeOutline
    });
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

      this.asesor = JSON.parse(sesion);
    } catch (error) {
      console.error('No se pudo leer la sesión del asesor.', error);
      void this.notificacion.error('No se pudieron cargar los datos de tu sesión.');
    }
  }

  ionViewWillEnter(): void {
    if (!this.asesor?.id) return;
    this.actualizacion.start(
      () => this.actualizarDatos(),
      () => {
        if (this.isModalOpen) this.errorCargaDocumentos = true;
        else this.errorCargaAlumnos = true;
        void this.notificacion.error('No se pudieron actualizar los datos de asesoría.');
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

  getEtiquetaDocumento(clave: string): string {
    return obtenerEtiquetaDocumento(clave);
  }

  cargarAlumnos() {
    void this.actualizacion.refreshNow(true);
  }

  private async actualizarDatos(): Promise<void> {
    if (this.isModalOpen && this.alumnoSeleccionado?.id) {
      const alumno = this.alumnoSeleccionado;
      const documentosRespuesta = await firstValueFrom(
        this.dbService.getDocumentos(String(alumno.id))
      );
      if (this.alumnoSeleccionado !== alumno) return;
      const documentos = Array.isArray(documentosRespuesta)
        ? documentosRespuesta.filter((documento: any) =>
          documento?.paso === 'paso2' && documento?.nombre_doc === 'Dictamen de Trabajo'
        )
        : [];
      if (!mismaRespuesta(this.documentosAlumno, documentos)) {
        this.documentosAlumno = documentos;
      }
      this.errorCargaDocumentos = false;
      return;
    }

    const data = await firstValueFrom(this.dbService.getAlumnosAsesor(String(this.asesor.id)));
    const alumnos = Array.isArray(data)
      ? data.filter((alumno: any) => alumno && typeof alumno === 'object')
      : [];
    if (!mismaRespuesta(this.misAlumnos, alumnos)) this.misAlumnos = alumnos;
    this.errorCargaAlumnos = false;
  }

  revisarProyectoAlumno(alumno: any) {
    this.permitirCerrarModal = false;
    this.alumnoSeleccionado = alumno;
    this.comentarioAsesor = '';
    this.documentosAlumno = [];
    // Solo cargamos documentos del paso2 (proyecto)
    this.dbService.getDocumentos(alumno.id.toString()).subscribe({
      next: (respuesta: any) => {
        this.errorCargaDocumentos = false;
        const documentos = Array.isArray(respuesta)
          ? respuesta.filter(
            (documento: any) => documento?.paso === 'paso2' && documento?.nombre_doc === 'Dictamen de Trabajo'
          )
          : [];
        if (!mismaRespuesta(this.documentosAlumno, documentos)) this.documentosAlumno = documentos;
        if (this.documentosAlumno.length === 0) {
          void this.notificacion.info('El egresado aún no ha subido documentos del proyecto.');
        }
      },
      error: (error) => {
        this.errorCargaDocumentos = true;
        this.documentosAlumno = [];
        console.error('Error al cargar documentos del alumno para revisión.', error);
        void this.notificacion.error('Error al cargar los documentos del egresado.');
      }
    });
    this.isModalOpen = true;
  }

  verDocumento(url: string) {
    if (!url || !window.open(url, '_blank')) {
      void this.notificacion.error('No se pudo abrir el archivo del egresado.');
    }
  }

  guardarComentariosAsesor() {
    if (!this.comentarioAsesor.trim()) {
      void this.notificacion.advertencia('Escribe una retroalimentación antes de guardar.');
      return;
    }
    this.guardandoRetroalimentacion = true;
    this.dbService.actualizarFase(
      this.alumnoSeleccionado.id.toString(),
      'paso2',
      'En Revisión',
      this.comentarioAsesor
    ).subscribe({
      next: () => {
        this.guardandoRetroalimentacion = false;
        this.comentarioAsesor = '';
        void this.notificacion.exito(`Retroalimentación enviada al egresado ${this.alumnoSeleccionado.nombre}.`);
        void this.cerrarModal(true);
      },
      error: (error) => {
        this.guardandoRetroalimentacion = false;
        console.error('Error al guardar la retroalimentación del asesor.', error);
        void this.notificacion.error('Error al guardar la retroalimentación.');
      }
    });
  }

  async cerrarModal(forzar = false): Promise<void> {
    if (!forzar && this.comentarioAsesor.trim()) {
      try {
        const salir = await this.notificacion.confirmar(
          'Tienes cambios sin guardar. ¿Quieres salir de todos modos?'
        );
        if (!salir) return;
      } catch (error) {
        console.error('No se pudo confirmar el cierre de la retroalimentación.', error);
        void this.notificacion.error('No se pudo confirmar el cierre de la retroalimentación.');
        return;
      }
    }
    this.permitirCerrarModal = true;
    this.isModalOpen = false;
  }

  modalDismissed(): void {
    this.permitirCerrarModal = false;
    this.alumnoSeleccionado = null;
    this.documentosAlumno = [];
    this.comentarioAsesor = '';
    void this.actualizacion.refreshNow(true);
  }

  trackByAlumno(index: number, alumno: any): string | number {
    return alumno?.id ?? index;
  }

  trackByDocumento(index: number, documento: any): string | number {
    return documento?.id ?? documento?.ruta_archivo ?? index;
  }

  async cerrarSesion() {
    try {
      if (await this.notificacion.confirmar('¿Deseas cerrar sesión?')) {
        sessionStorage.clear();
        await this.router.navigate(['/seleccion-rol']);
      }
    } catch (error) {
      console.error('No se pudo cerrar la sesión del asesor.', error);
      void this.notificacion.error('No se pudo cerrar la sesión.');
    }
  }
}