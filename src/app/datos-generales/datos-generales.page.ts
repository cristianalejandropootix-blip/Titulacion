import { Component, OnDestroy, OnInit } from '@angular/core';
import {
  IonContent, IonButton, IonIcon, IonRefresher, IonRefresherContent
} from '@ionic/angular/standalone';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { addIcons } from 'ionicons';
import { arrowBackOutline, personOutline, medalOutline, bookOutline, mailOutline } from 'ionicons/icons';
import { Router } from '@angular/router';
import { DatabaseService } from '../services/database';
import { NotificacionService } from '../services/notificacion.service';
import { ScreenRefreshController, mismaRespuesta } from '../shared/screen-refresh';

@Component({
  selector: 'app-datos-generales',
  templateUrl: './datos-generales.page.html',
  styleUrls: ['./datos-generales.page.scss'],
  standalone: true,
  imports: [CommonModule, IonContent, IonButton, IonIcon, IonRefresher, IonRefresherContent]
})
export class DatosGeneralesPage implements OnInit, OnDestroy {

  usuario: any = null;
  private usuarioId = '';
  private usuarioSesion: any = null;
  private readonly actualizacion = new ScreenRefreshController();

  constructor(
    private router: Router,
    private dbService: DatabaseService,
    private notificacion: NotificacionService
  ) {
    addIcons({ arrowBackOutline, personOutline, medalOutline, bookOutline, mailOutline });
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
      const usuarioSesion = JSON.parse(sesion);
      this.usuarioId = String(usuarioSesion?.id ?? '');
      this.usuarioSesion = usuarioSesion;
    } catch (error) {
      console.error('No se pudo leer la sesión del estudiante.', error);
      void this.notificacion.error('No se pudieron cargar los datos del estudiante.');
    }
  }

  ionViewWillEnter(): void {
    if (!this.usuarioId) return;
    this.actualizacion.start(
      () => this.actualizarDatos(),
      (error) => {
        console.error('No se pudo actualizar el perfil del estudiante.', error);
        if (!this.usuario) this.usuario = this.usuarioSesion;
        void this.notificacion.error('No se pudieron actualizar los datos del estudiante.');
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
    const respuesta = await firstValueFrom(this.dbService.getUsuario(this.usuarioId));
    const usuario = respuesta ?? this.usuarioSesion;
    if (!mismaRespuesta(this.usuario, usuario)) this.usuario = usuario;
  }

  regresar() {
    void this.router.navigate(['/inicio']).catch((error) => {
      console.error('No se pudo volver al menú del estudiante.', error);
      void this.notificacion.error('No se pudo abrir el menú del estudiante.');
    });
  }
}