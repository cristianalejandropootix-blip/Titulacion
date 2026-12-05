import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent, IonButton, IonIcon, IonHeader, IonToolbar, IonTitle, IonButtons,
  IonRefresher, IonRefresherContent
} from '@ionic/angular/standalone';
import { firstValueFrom } from 'rxjs';
import { addIcons } from 'ionicons';
import { 
  arrowBackOutline, personCircleOutline, 
  mailOutline, informationCircleOutline 
} from 'ionicons/icons';
import { Router } from '@angular/router';
import { DatabaseService } from '../services/database';
import { NotificacionService } from '../services/notificacion.service';
import { ScreenRefreshController, mismaRespuesta } from '../shared/screen-refresh';

@Component({
  selector: 'app-profesores',
  templateUrl: './profesores.page.html',
  styleUrls: ['./profesores.page.scss'],
  standalone: true,
  imports: [
    CommonModule, IonContent, IonButton, IonIcon, IonHeader, IonToolbar, IonTitle,
    IonButtons, IonRefresher, IonRefresherContent
  ]
})
export class ProfesoresPage implements OnInit, OnDestroy {

  asesor: any = null;
  coordinador: any = null;
  private usuarioId = '';
  private readonly actualizacion = new ScreenRefreshController();

  constructor(
    private router: Router,
    private dbService: DatabaseService,
    private notificacion: NotificacionService
  ) {
    addIcons({ 
      arrowBackOutline, personCircleOutline, 
      mailOutline, informationCircleOutline 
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
      const usuario = JSON.parse(sesion);
      this.usuarioId = String(usuario?.id ?? '');
    } catch (error) {
      console.error('No se pudo leer la sesión del estudiante en el directorio.', error);
      void this.notificacion.error('No se pudieron cargar los datos de tu sesión.');
    }
  }

  ionViewWillEnter(): void {
    if (!this.usuarioId) return;
    this.actualizacion.start(
      () => this.actualizarDatos(),
      () => void this.notificacion.error('No se pudieron actualizar los datos del directorio.')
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
    const [usuario, coordinador] = await Promise.all([
      firstValueFrom(this.dbService.getUsuario(this.usuarioId)),
      firstValueFrom(this.dbService.getCoordinador())
    ]);
    const asesor = usuario?.asesor_asignado_id
      ? await firstValueFrom(this.dbService.getUsuario(String(usuario.asesor_asignado_id)))
      : null;

    if (!mismaRespuesta(this.coordinador, coordinador)) this.coordinador = coordinador ?? null;
    if (!mismaRespuesta(this.asesor, asesor)) this.asesor = asesor ?? null;
  }

  async contactarCorreo(correo: string) {
    if (!correo) {
      void this.notificacion.advertencia('El correo de contacto no está disponible.');
      return;
    }
    const ventana = window.open(`mailto:${correo}`, '_blank');
    if (ventana) return;
    try {
      const copiar = await this.notificacion.confirmar(
        'No se pudo abrir el cliente de correo. ¿Deseas copiar la dirección?',
        { textoAceptar: 'Copiar correo' }
      );
      if (!copiar) return;
      await navigator.clipboard.writeText(correo);
      void this.notificacion.exito('Correo copiado al portapapeles.');
    } catch (error) {
      console.error('No se pudo abrir el cliente de correo ni copiar la dirección.', error);
      void this.notificacion.advertencia(`No se pudo copiar el correo: ${correo}`);
    }
  }

  regresar() {
    void this.router.navigate(['/inicio']).catch((error) => {
      console.error('No se pudo volver al menú del estudiante.', error);
      void this.notificacion.error('No se pudo abrir el menú del estudiante.');
    });
  }
}