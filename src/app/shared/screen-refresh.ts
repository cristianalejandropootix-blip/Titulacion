import { App } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { Subscription, timer } from 'rxjs';

export const INTERVALO_ACTUALIZACION_MS = 30_000;

export function mismaRespuesta(actual: unknown, siguiente: unknown): boolean {
  return JSON.stringify(actual) === JSON.stringify(siguiente);
}

export class ScreenRefreshController {
  private activa = false;
  private visible = true;
  private errorNotificado = false;
  private refrescarDatos: (() => Promise<void>) | null = null;
  private alFallar: ((error: unknown) => void) | null = null;
  private peticionActual: Promise<void> | null = null;
  private refrescoPendiente = false;
  private temporizador?: Subscription;
  private listenerApp?: PluginListenerHandle;
  private generacion = 0;
  private intervaloMs = INTERVALO_ACTUALIZACION_MS;
  private readonly alCambiarVisibilidad = (): void => {
    this.actualizarVisibilidad(!document.hidden);
  };

  start(
    refrescarDatos: () => Promise<void>,
    alFallar: (error: unknown) => void,
    intervaloMs = INTERVALO_ACTUALIZACION_MS
  ): void {
    this.stop();
    this.activa = true;
    this.refrescarDatos = refrescarDatos;
    this.alFallar = alFallar;
    this.intervaloMs = intervaloMs;
    this.errorNotificado = false;
    this.visible = typeof document === 'undefined' || !document.hidden;
    const generacion = this.generacion;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.alCambiarVisibilidad);
    }
    if (Capacitor.isNativePlatform()) {
      void this.escucharEstadoApp(generacion);
    }
    if (this.visible) {
      this.iniciarTemporizador(intervaloMs);
      void this.ejecutarRefresco(true, true);
    }
  }

  stop(): void {
    this.activa = false;
    this.generacion++;
    this.refrescoPendiente = false;
    this.detenerTemporizador();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.alCambiarVisibilidad);
    }
    const listener = this.listenerApp;
    this.listenerApp = undefined;
    if (listener) {
      void listener.remove().catch((error) => {
        console.error('No se pudo quitar el listener del estado de la app.', error);
      });
    }
    this.refrescarDatos = null;
    this.alFallar = null;
  }

  refreshNow(queueIfBusy = false): Promise<void> {
    return this.ejecutarRefresco(false, queueIfBusy);
  }

  private async escucharEstadoApp(generacion: number): Promise<void> {
    try {
      const listener = await App.addListener('appStateChange', ({ isActive }) => {
        if (generacion === this.generacion) this.actualizarVisibilidad(isActive);
      });
      if (this.activa && generacion === this.generacion) {
        this.listenerApp = listener;
      } else {
        await listener.remove();
      }
    } catch (error) {
      console.error('No se pudo escuchar el estado de la app.', error);
    }
  }

  private actualizarVisibilidad(visible: boolean): void {
    if (!this.activa || this.visible === visible) return;
    this.visible = visible;
    if (!visible) {
      this.detenerTemporizador();
      return;
    }
    this.iniciarTemporizador(this.intervaloMs);
    void this.ejecutarRefresco(true, true);
  }

  private iniciarTemporizador(intervaloMs: number): void {
    this.detenerTemporizador();
    this.temporizador = timer(intervaloMs, intervaloMs).subscribe(() => {
      void this.ejecutarRefresco(true);
    });
  }

  private detenerTemporizador(): void {
    this.temporizador?.unsubscribe();
    this.temporizador = undefined;
  }

  private ejecutarRefresco(silencioso: boolean, encolarSiOcupado = false): Promise<void> {
    if (!this.activa || !this.visible || !this.refrescarDatos) return Promise.resolve();
    if (this.peticionActual) {
      if (encolarSiOcupado) this.refrescoPendiente = true;
      return this.peticionActual;
    }

    const refrescarDatos = this.refrescarDatos;
    const generacion = this.generacion;
    const alFallar = this.alFallar;
    const tarea = (async (): Promise<void> => {
      try {
        await refrescarDatos();
        if (generacion === this.generacion) this.errorNotificado = false;
      } catch (error) {
        console.error('Error al actualizar los datos de la pantalla.', error);
        if (generacion === this.generacion && this.activa && (!silencioso || !this.errorNotificado)) {
          this.errorNotificado = true;
          alFallar?.(error);
        }
      } finally {
        this.peticionActual = null;
        const refrescoPendiente = this.refrescoPendiente;
        this.refrescoPendiente = false;
        if (refrescoPendiente && this.activa && this.visible) {
          void this.ejecutarRefresco(true);
        }
      }
    })();
    this.peticionActual = tarea;
    return tarea;
  }
}
