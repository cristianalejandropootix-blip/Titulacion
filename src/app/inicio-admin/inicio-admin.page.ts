import { Component, inject, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import {
  AlertController, IonContent, IonHeader, IonToolbar, IonButton, IonIcon, IonItem, IonSelect,
  IonSelectOption, IonModal, IonTitle, IonButtons, IonTextarea, IonBadge, IonSearchbar,
  IonDatetime, IonFooter, PopoverController, IonRefresher, IonRefresherContent
} from '@ionic/angular/standalone';
import { firstValueFrom } from 'rxjs';
import { addIcons } from 'ionicons';
import {
  logOutOutline, documentTextOutline, checkmarkOutline, closeOutline,
  personCircleOutline, chevronForwardOutline, documentAttachOutline,
  alertCircleOutline, eyeOutline, searchOutline, lockClosedOutline, calendarOutline
} from 'ionicons/icons';
import { DatabaseService } from '../services/database';
import { NotificacionService } from '../services/notificacion.service';
import { ScreenRefreshController, mismaRespuesta } from '../shared/screen-refresh';
import { environment } from '../../environments/environment';
import {
  getEtiquetaDocumento as obtenerEtiquetaDocumento,
  getClaseEstadoFase,
  getEtiquetaEstadoFase,
  getResumenEstadoFase
} from '../shared/titulacion.constants';
import {
  extraerFechaProtocolaria,
  formatearFechaProtocolaria as formatearFechaCalendario,
  normalizarFechaProtocolaria,
  obtenerAnioFechaProtocolaria,
  obtenerFechaActualMerida,
  sumarAnosFechaProtocolaria
} from '../shared/protocol-date';

@Component({
  selector: 'app-inicio-admin',
  templateUrl: './inicio-admin.page.html',
  styleUrls: ['./inicio-admin.page.scss'],
  standalone: true,
  imports: [
    CommonModule, FormsModule, IonContent, IonHeader, IonToolbar, IonButton,
    IonIcon, IonItem, IonSelect, IonSelectOption, IonModal, IonTitle, IonButtons,
    IonTextarea, IonBadge, IonSearchbar, IonDatetime, IonFooter, IonRefresher,
    IonRefresherContent
  ]
})
export class InicioAdminPage implements OnInit, OnDestroy {
  @ViewChild('revisionModal') private revisionModal?: IonModal;
  @ViewChild('fechaModal') private fechaModal?: IonModal;
  private readonly alertController = inject(AlertController);
  private readonly popoverController = inject(PopoverController);
  private readonly route = inject(ActivatedRoute);
  private readonly claveFiltroEstado = 'inicio-admin-filtro-estado';
  private readonly actualizacion = new ScreenRefreshController();
  private permitirCerrarRevision = false;
  private permitirCerrarFecha = false;

  private readonly ordenDocumentosPorPaso: Record<string, string[]> = {
    paso1: [
      'Solicitud de Titulación (según opción elegida)',
      'Constancia de Inglés',
      'Certificado Completo de Estudios',
      'Verificación de Documentos',
      'Registro de Proyecto'
    ],
    paso2: ['Dictamen de Trabajo', 'Conformación del Sínodo (Trabajo Final)']
  };

  isModalOpen: boolean = false;
  alumnoSeleccionado: any = null;
  comentariosCoordinador: string = '';
  pasoSeleccionado: string = 'paso1';
  documentosAlumno: any[] = [];

  listaAlumnos: any[] = [];
  listaAlumnosFiltrados: any[] = [];
  alumnosPorCarrera: { carrera: string; alumnos: any[] }[] = [];
  readonly filtrosEstado = ['todo', 'aprobados', 'pendientes', 'rechazados'] as const;
  estadoFiltro: typeof this.filtrosEstado[number] = 'todo';
  conteosEstado = { todo: 0, aprobados: 0, pendientes: 0, rechazados: 0 };
  busquedaTexto = '';
  readonly sinCarreraAsignada = 'Sin carrera asignada';
  errorCargaAlumnos = false;
  errorCargaDocumentos = false;
  procesandoAccion = false;
  isFechaModalOpen = false;
  fechaProtocolariaSeleccionada = '';
  fechaProtocolariaVigente: string | null = null;
  guardandoFechaProtocolaria = false;
  cancelacionEnCurso = false;
  rolPanel = 'coordinador';
  minFechaProtocolaria = obtenerFechaActualMerida();
  maxFechaProtocolaria = sumarAnosFechaProtocolaria(this.minFechaProtocolaria, 3);
  aniosFechaProtocolaria: number[] = [];
  private busquedaPendiente: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private router: Router,
    private dbService: DatabaseService,
    private notificacion: NotificacionService
  ) {
    addIcons({
      logOutOutline, documentTextOutline, checkmarkOutline, closeOutline, 
      personCircleOutline, chevronForwardOutline, documentAttachOutline,
      alertCircleOutline, eyeOutline, searchOutline, lockClosedOutline, calendarOutline
    });
  }

  ngOnInit() {
    this.rolPanel = this.route.snapshot.data['panelRole'] ?? 'coordinador';
    if (this.rolPanel === 'academia') this.pasoSeleccionado = 'paso2';
    if (this.rolPanel === 'servicios_escolares') this.pasoSeleccionado = 'paso4';
    this.cargarFiltroEstado();
  }

  get tituloPanel(): string {
    if (this.rolPanel === 'academia') return 'Panel de Academia';
    if (this.rolPanel === 'servicios_escolares') return 'Panel de Servicios Escolares';
    return 'Panel de Coordinación';
  }

  get esCoordinador(): boolean {
    return this.rolPanel === 'coordinador';
  }

  get pasoPermitidoPorRol(): string | null {
    if (this.rolPanel === 'academia') return 'paso2';
    if (this.rolPanel === 'servicios_escolares') return 'paso4';
    return null;
  }

  get revisionDisponible(): boolean {
    if (this.esCoordinador) return true;
    if (this.rolPanel === 'academia') {
      return this.getFaseEstado(this.alumnoSeleccionado, 'paso1') === 'Aprobado';
    }
    if (this.rolPanel === 'servicios_escolares') {
      return this.getFaseEstado(this.alumnoSeleccionado, 'paso3') === 'Aprobado';
    }
    return false;
  }

  private validarEtapaDeRol(): boolean {
    if (this.esCoordinador) return true;
    if (this.pasoSeleccionado !== this.pasoPermitidoPorRol) {
      void this.notificacion.advertencia('Esta etapa no está disponible para tu rol.');
      return false;
    }
    if (!this.revisionDisponible) {
      void this.notificacion.info('Aún no está disponible para revisión.');
      return false;
    }
    return true;
  }

  private actualizarFaseSegunRol(estado: string): import('rxjs').Observable<any> {
    if (this.esCoordinador) {
      return this.dbService.actualizarFase(
        this.alumnoSeleccionado.id,
        this.pasoSeleccionado,
        estado,
        this.comentariosCoordinador
      );
    }
    return this.dbService.actualizarFasePorRol(
      this.rolPanel,
      this.alumnoSeleccionado.id,
      this.pasoSeleccionado,
      estado,
      this.comentariosCoordinador
    );
  }

  ionViewWillEnter(): void {
    const rolActual = this.route.snapshot.data['panelRole'] ?? 'coordinador';
    if (rolActual !== this.rolPanel) {
      this.rolPanel = rolActual;
      this.pasoSeleccionado = this.pasoPermitidoPorRol ?? 'paso1';
    }
    this.cargarFiltroEstado();
    this.reiniciarBusqueda();
    this.actualizacion.start(
      () => this.actualizarDatosPanel(),
      () => {
        const mensaje = this.errorCargaDocumentos
          ? 'No se pudieron actualizar los documentos del egresado.'
          : 'No se pudieron actualizar los egresados.';
        void this.notificacion.error(mensaje);
      }
    );
  }

  ionViewWillLeave(): void {
    this.cancelarBusquedaPendiente();
    this.actualizacion.stop();
  }

  ngOnDestroy(): void {
    this.cancelarBusquedaPendiente();
    this.actualizacion.stop();
  }

  async refrescar(event: CustomEvent): Promise<void> {
    try {
      await this.actualizacion.refreshNow();
    } finally {
      await (event.target as HTMLIonRefresherElement).complete();
    }
  }

  cargarAlumnos() {
    void this.actualizacion.refreshNow(true);
  }

  private async actualizarDatosPanel(): Promise<void> {
    if (this.isModalOpen && this.alumnoSeleccionado?.id) {
      const alumno = this.alumnoSeleccionado;
      const alumnoId = String(alumno.id);
      try {
        const [fasesRespuesta, documentosRespuesta] = await Promise.all([
          firstValueFrom(this.dbService.getFases(alumnoId)),
          firstValueFrom(this.dbService.getDocumentos(alumnoId))
        ]);
        if (this.alumnoSeleccionado !== alumno) return;
        const fases = Array.isArray(fasesRespuesta) ? fasesRespuesta.filter(Boolean) : [];
        const documentos = Array.isArray(documentosRespuesta)
          ? documentosRespuesta.filter((documento: any) => documento && typeof documento === 'object')
          : [];
        if (!mismaRespuesta(alumno.fases ?? [], fases)) {
          alumno.fases = fases;
          const index = this.listaAlumnos.findIndex((item) => item?.id === alumno.id);
          if (index >= 0) this.listaAlumnos[index].fases = fases;
          this.actualizarResultados();
        }
        if (!mismaRespuesta(this.documentosAlumno, documentos)) {
          this.documentosAlumno = documentos;
        }
        this.errorCargaDocumentos = false;
        this.errorCargaAlumnos = false;
        return;
      } catch (error) {
        this.errorCargaDocumentos = true;
        throw error;
      }
    }

    try {
      const data = await firstValueFrom(this.dbService.getAlumnosCoordinador());
      const alumnos = Array.isArray(data)
        ? data
          .filter((alumno: any) => alumno && typeof alumno === 'object')
          .map((alumno: any) => ({
            ...alumno,
            fases: Array.isArray(alumno.fases) ? alumno.fases.filter(Boolean) : []
          }))
        : [];
      if (!mismaRespuesta(this.listaAlumnos, alumnos)) {
        this.listaAlumnos = alumnos;
        this.actualizarResultados();
      }
      this.errorCargaAlumnos = false;
      this.errorCargaDocumentos = false;
    } catch (error) {
      this.errorCargaAlumnos = true;
      throw error;
    }
  }

  buscarEgresados(event: CustomEvent<{ value?: string | null }>): void {
    this.busquedaTexto = event.detail.value ?? '';
    this.cancelarBusquedaPendiente();
    this.busquedaPendiente = setTimeout(() => {
      this.busquedaPendiente = null;
      this.actualizarResultados();
    }, 250);
  }

  reiniciarBusqueda(): void {
    this.cancelarBusquedaPendiente();
    this.busquedaTexto = '';
    this.actualizarResultados();
  }

  private cancelarBusquedaPendiente(): void {
    if (this.busquedaPendiente !== null) {
      clearTimeout(this.busquedaPendiente);
      this.busquedaPendiente = null;
    }
  }

  actualizarResultados(): void {
    const criterios = this.normalizarTexto(this.busquedaTexto).split(/\s+/).filter(Boolean);
    const alumnos = Array.isArray(this.listaAlumnos) ? this.listaAlumnos : [];
    const alumnosEncontrados = alumnos.filter((egresado) => {
      if (criterios.length === 0) return true;

      const datosNombre = this.getNombreYApellidos(egresado);
      const matricula = this.normalizarTexto(
        egresado.matricula_o_nomina ?? egresado.matricula ?? egresado.numero_control ?? egresado.numeroControl
      );
      const campos = [
        this.normalizarTexto(`${datosNombre.nombre} ${datosNombre.apellidos}`),
        this.normalizarTexto(datosNombre.nombre),
        this.normalizarTexto(datosNombre.apellidos),
        matricula,
        this.normalizarTexto(this.getCarreraEgresado(egresado))
      ];
      return criterios.every((criterio) => campos.some((campo) => campo.includes(criterio)));
    });
    const conteos = { todo: alumnosEncontrados.length, aprobados: 0, pendientes: 0, rechazados: 0 };
    for (const alumno of alumnosEncontrados) {
      conteos[this.estadoGeneral(alumno)]++;
    }
    this.conteosEstado = conteos;
    this.listaAlumnosFiltrados = this.estadoFiltro === 'todo'
      ? alumnosEncontrados
      : alumnosEncontrados.filter((alumno) => this.estadoGeneral(alumno) === this.estadoFiltro);
    this.alumnosPorCarrera = this.agruparAlumnosPorCarrera(this.listaAlumnosFiltrados);
  }

  private agruparAlumnosPorCarrera(alumnos: any[]): { carrera: string; alumnos: any[] }[] {
    const grupos = new Map<string, any[]>();
    for (const alumno of alumnos) {
      const carrera = this.getCarreraEgresado(alumno);
      const alumnosCarrera = grupos.get(carrera) ?? [];
      alumnosCarrera.push(alumno);
      grupos.set(carrera, alumnosCarrera);
    }
    return Array.from(grupos, ([carrera, alumnosGrupo]) => ({ carrera, alumnos: alumnosGrupo }))
      .sort((a, b) => {
        if (a.carrera === this.sinCarreraAsignada) return 1;
        if (b.carrera === this.sinCarreraAsignada) return -1;
        return a.carrera.localeCompare(b.carrera);
      });
  }

  trackByCarrera(_index: number, grupo: { carrera: string }): string {
    return grupo.carrera;
  }

  trackByAlumno(index: number, alumno: any): string | number {
    return alumno?.id ?? alumno?.matricula_o_nomina ?? index;
  }

  trackByFase(index: number, fase: any): string | number {
    return fase?.paso ?? index;
  }

  trackByDocumento(index: number, documento: any): string | number {
    return documento?.id ?? documento?.ruta_archivo ?? index;
  }

  private cargarFiltroEstado(): void {
    this.estadoFiltro = 'todo';
    try {
      const filtro = sessionStorage.getItem(this.claveFiltroEstado);
      this.estadoFiltro = filtro && this.filtrosEstado.includes(filtro as typeof this.estadoFiltro)
        ? filtro as typeof this.estadoFiltro
        : 'todo';
    } catch (error) {
      console.warn('No se pudo recuperar el filtro de estado de esta sesión.', error);
    }
  }

  seleccionarFiltroEstado(filtro: typeof this.estadoFiltro): void {
    this.estadoFiltro = filtro;
    try {
      sessionStorage.setItem(this.claveFiltroEstado, filtro);
    } catch (error) {
      console.warn('No se pudo guardar el filtro de estado de esta sesión.', error);
    }
    this.actualizarResultados();
  }

  estadoGeneral(alumno: any, alcance: string = this.rolPanel): typeof this.filtrosEstado[number] {
    const etapas = alcance === 'academia'
      ? ['paso2']
      : alcance === 'servicios_escolares'
        ? ['paso4']
        : ['paso1', 'paso2', 'paso3', 'paso4', 'paso5'];
    const estados = etapas.map((paso) => this.normalizarTexto(this.getFaseEstado(alumno, paso)));
    if (estados.every((estado) => estado === this.normalizarTexto('Aprobado'))) return 'aprobados';
    if (estados.some((estado) => estado === this.normalizarTexto('Rechazado'))) return 'rechazados';
    return 'pendientes';
  }

  getFaseEstado(alumno: any, paso: string): string {
    if (!Array.isArray(alumno?.fases)) return 'Pendiente';
    const fase = alumno.fases.find((item: any) => item?.paso === paso);
    return typeof fase?.estado === 'string' ? fase.estado : 'Pendiente';
  }

  private getCarreraEgresado(egresado: any): string {
    return typeof egresado?.carrera === 'string' && egresado.carrera.trim()
      ? egresado.carrera.trim()
      : this.sinCarreraAsignada;
  }

  private getNombreYApellidos(egresado: any): { nombre: string; apellidos: string } {
    const primerApellido = String(
      egresado?.primer_apellido ?? egresado?.primerApellido ?? egresado?.apellido_paterno ?? ''
    ).trim();
    const segundoApellido = String(
      egresado?.segundo_apellido ?? egresado?.segundoApellido ?? egresado?.apellido_materno ?? ''
    ).trim();
    const nombre = String(
      egresado?.nombre ?? egresado?.nombres ?? egresado?.nombre_completo ?? egresado?.nombreCompleto ?? ''
    ).trim();

    if (primerApellido || segundoApellido) {
      return { nombre, apellidos: [primerApellido, segundoApellido].filter(Boolean).join(' ') };
    }

    const palabras = nombre.split(/\s+/).filter(Boolean);
    if (palabras.length >= 3) {
      return { nombre: palabras.slice(0, -2).join(' '), apellidos: palabras.slice(-2).join(' ') };
    }
    if (palabras.length === 2) {
      return { nombre: palabras[0], apellidos: palabras[1] };
    }
    return { nombre, apellidos: '' };
  }

  private normalizarTexto(valor: unknown): string {
    return String(valor ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  getClaseEstado(estado: string): string {
    return getClaseEstadoFase(estado);
  }

  getEtiquetaEstado(estado: string): string {
    return getEtiquetaEstadoFase(estado);
  }

  getResumenEstado(estado: string): string {
    return getResumenEstadoFase(estado);
  }

  getEtiquetaDocumento(clave: string): string {
    return obtenerEtiquetaDocumento(clave);
  }

  abrirRevision(alumno: any) {
    this.permitirCerrarRevision = false;
    this.alumnoSeleccionado = alumno;
    this.comentariosCoordinador = '';
    this.pasoSeleccionado = this.pasoPermitidoPorRol ?? 'paso1';
    this.fechaProtocolariaVigente = extraerFechaProtocolaria(alumno);
    this.cargarDocumentosAlumno(alumno.id);
    this.isModalOpen = true;
  }

  get puedeCambiarFechaProtocolaria(): boolean {
    return this.pasoSeleccionado === 'paso3' &&
      this.getFaseEstado(this.alumnoSeleccionado, 'paso1') === 'Aprobado' &&
      this.getFaseEstado(this.alumnoSeleccionado, 'paso2') === 'Aprobado';
  }

  abrirCambioFechaProtocolaria(): void {
    if (!this.esCoordinador || !this.puedeCambiarFechaProtocolaria) {
      void this.notificacion.advertencia('Disponible cuando las etapas 1 y 2 estén aprobadas.');
      return;
    }
    this.minFechaProtocolaria = obtenerFechaActualMerida();
    this.maxFechaProtocolaria = sumarAnosFechaProtocolaria(this.minFechaProtocolaria, 3);
    const anioInicial = obtenerAnioFechaProtocolaria(this.minFechaProtocolaria);
    const anioFinal = obtenerAnioFechaProtocolaria(this.maxFechaProtocolaria);
    this.aniosFechaProtocolaria = anioInicial === null || anioFinal === null
      ? []
      : Array.from({ length: anioFinal - anioInicial + 1 }, (_, indice) => anioInicial + indice);
    this.fechaProtocolariaSeleccionada = this.fechaProtocolariaVigente ?? this.minFechaProtocolaria;
    this.permitirCerrarFecha = false;
    this.isFechaModalOpen = true;
  }

  async cerrarFechaModal(): Promise<void> {
    this.permitirCerrarFecha = true;
    this.isFechaModalOpen = false;
    try {
      await this.fechaModal?.dismiss(undefined, 'cancel');
    } catch (error) {
      console.error('No se pudo cerrar el selector de fecha.', error);
      void this.notificacion.error('No se pudo cerrar el selector de fecha.');
    }
  }

  fechaModalDismissed(): void {
    this.isFechaModalOpen = false;
    this.permitirCerrarFecha = false;
  }

  get puedeGuardarFechaProtocolaria(): boolean {
    const fechaSeleccionada = normalizarFechaProtocolaria(this.fechaProtocolariaSeleccionada);
    return fechaSeleccionada !== null &&
      fechaSeleccionada !== this.fechaProtocolariaVigente &&
      fechaSeleccionada >= this.minFechaProtocolaria &&
      fechaSeleccionada <= this.maxFechaProtocolaria;
  }

  guardarFechaProtocolaria(): void {
    if (!this.esCoordinador || !this.alumnoSeleccionado || !this.puedeCambiarFechaProtocolaria) {
      void this.notificacion.advertencia('Disponible cuando las etapas 1 y 2 estén aprobadas.');
      return;
    }
    const fecha = normalizarFechaProtocolaria(this.fechaProtocolariaSeleccionada);
    if (!fecha || !this.puedeGuardarFechaProtocolaria) {
      void this.notificacion.advertencia('Selecciona una fecha disponible distinta de la asignada.');
      return;
    }
    if (this.guardandoFechaProtocolaria) return;

    this.guardandoFechaProtocolaria = true;
    this.dbService.cambiarFechaProtocolaria(this.alumnoSeleccionado.id, fecha).subscribe({
      next: () => {
        this.guardandoFechaProtocolaria = false;
        this.permitirCerrarFecha = true;
        this.isFechaModalOpen = false;
        this.fechaProtocolariaVigente = fecha;
        this.alumnoSeleccionado.fechaProtocolaria = fecha;
        void this.notificacion.exito('Fecha protocolaria guardada.');
      },
      error: (error) => {
        this.guardandoFechaProtocolaria = false;
        console.error('Error al guardar la fecha protocolaria.', error);
        const mensaje = error?.status === 404
          ? 'El servidor aún no tiene habilitada la asignación de fechas.'
          : error?.status === 0
            ? 'No se pudo conectar con el servidor.'
            : this.notificacion.mensajeApi(error, 'No se pudo guardar la fecha protocolaria.');
        void this.notificacion.error(mensaje);
      }
    });
  }

  async autorizarCancelacion(): Promise<void> {
    if (!this.esCoordinador) return;
    if (!this.alumnoSeleccionado || this.cancelacionEnCurso) return;
    if (!String(this.alumnoSeleccionado.id ?? '').trim()) {
      void this.notificacion.error('No se encontró el identificador del egresado.');
      return;
    }
    const nombre = [
      this.alumnoSeleccionado.nombre,
      this.alumnoSeleccionado.primer_apellido,
      this.alumnoSeleccionado.segundo_apellido
    ].filter(Boolean).join(' ');
    try {
      const alert = await this.alertController.create({
        header: 'Cancelar solicitud de titulación',
        message: `Se cancelará la solicitud de ${nombre}. Se rechazarán sus etapas completadas y sus documentos, y deberá iniciar desde la etapa 1. Escribe "SI" para confirmar.`,
        inputs: [{
          name: 'confirmacion',
          type: 'text',
          attributes: { autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' }
        }],
        buttons: [
          { text: 'Volver', role: 'cancel', cssClass: 'alert-app-cancel' },
          {
            text: 'Confirmar cancelación',
            role: 'confirm',
            cssClass: 'alert-app-confirm',
            handler: (data: { confirmacion?: string }) => {
              if (this.normalizarConfirmacion(data?.confirmacion) !== 'si') {
                void this.notificacion.advertencia('Escribe SI para confirmar.');
                return false;
              }
              this.enviarCancelacionSolicitud();
              return true;
            }
          }
        ],
        cssClass: 'alert-app'
      });
      alert.style.setProperty('--background', '#ffffff');
      alert.style.setProperty('--ion-background-color', '#ffffff');
      alert.style.setProperty('--color', '#1B396A');
      alert.style.setProperty('--ion-text-color', '#1B396A');
      alert.style.setProperty('--ion-color-primary', '#1B396A');
      alert.style.setProperty('--ion-color-step-550', '#64748b');
      alert.style.setProperty('--ion-color-step-150', '#e2e8f0');
      alert.style.setProperty('color-scheme', 'light');
      await alert.present();
      this.estilizarAlertaCancelacion(alert);
    } catch (error) {
      console.error('No se pudo confirmar la cancelación de la solicitud.', error);
      void this.notificacion.error('No se pudo confirmar la cancelación de la solicitud.');
    }
  }

  private enviarCancelacionSolicitud(): void {
    if (!this.alumnoSeleccionado || this.cancelacionEnCurso) return;
    const egresadoId = String(this.alumnoSeleccionado.id ?? '').trim();
    if (!egresadoId) {
      void this.notificacion.error('No se encontró el identificador del egresado.');
      return;
    }
    const url = `${environment.apiUrl}/coordinador/cancelar-solicitud`;
    console.log('Enviando cancelación de solicitud.', { usuarioId: egresadoId, url });
    this.cancelacionEnCurso = true;
    this.dbService.cancelarSolicitud(egresadoId, 'Solicitud cancelada por coordinación').subscribe({
      next: async () => {
        this.cancelacionEnCurso = false;
        await this.cerrarRevision(true);
        await this.notificacion.exito(
          'Solicitud cancelada. El egresado deberá iniciar desde la etapa 1.'
        );
      },
      error: (error) => {
        this.cancelacionEnCurso = false;
        console.error('Error al cancelar la solicitud de titulación.', error, {
          status: error?.status,
          error: error?.error
        });
        const mensaje = error?.status === 404
          ? 'El servidor aún no tiene habilitada la cancelación de solicitudes.'
          : error?.status === 0
            ? 'No se pudo conectar con el servidor.'
            : error?.status === 401 || error?.status === 403
              ? 'No tienes permiso para cancelar solicitudes.'
              : this.notificacion.mensajeApi(error, 'No se pudo cancelar la solicitud.');
        void this.notificacion.error(mensaje);
      }
    });
  }

  private normalizarConfirmacion(valor: unknown): string {
    return String(valor ?? '').trim().toLowerCase();
  }

  private estilizarAlertaCancelacion(alert: HTMLIonAlertElement): void {
    const shadowRoot = alert.shadowRoot;
    if (!shadowRoot) {
      console.error('No se encontró el contenido interno del diálogo de cancelación para aplicar estilos.');
      return;
    }
    const style = document.createElement('style');
    style.textContent = `
      .alert-wrapper {
        background: #ffffff;
        border: 1px solid rgba(197, 168, 122, 0.4);
        border-radius: 16px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.02);
      }
      .alert-title { color: #1B396A; }
      .alert-message { color: #64748b; }
      .alert-input {
        color: #1B396A;
        background: #ffffff;
        border: 1px solid rgba(197, 168, 122, 0.4);
        border-radius: 10px;
        padding: 10px;
      }
      .alert-input:focus {
        border-color: #C5A87A;
        box-shadow: 0 0 0 1px #C5A87A;
      }
      .alert-button.alert-app-cancel { color: #64748b; }
      .alert-button.alert-app-confirm {
        color: #ffffff;
        background: #854d0e;
        border-radius: 10px;
      }
    `;
    shadowRoot.appendChild(style);
  }

  formatearFechaProtocolaria(fecha: string): string {
    return formatearFechaCalendario(fecha);
  }

  cargarDocumentosAlumno(alumnoId: string) {
    this.dbService.getDocumentos(alumnoId).subscribe({
      next: (docs: unknown) => {
        this.errorCargaDocumentos = false;
        const documentos = Array.isArray(docs)
          ? docs.filter((doc: any) => doc && typeof doc === 'object')
          : [];
        if (!mismaRespuesta(this.documentosAlumno, documentos)) {
          this.documentosAlumno = documentos;
        }
      },
      error: (error) => {
        this.errorCargaDocumentos = true;
        this.documentosAlumno = [];
        console.error('Error al cargar documentos del alumno.', error);
        void this.notificacion.error('Error al cargar documentos.');
      }
    });
  }

  getDocumentosPaso(paso: string): any[] {
    const documentosDisponibles = Array.isArray(this.documentosAlumno) ? this.documentosAlumno : [];
    const documentos = documentosDisponibles.filter(d => {
      if (!d || d.paso !== paso) return false;
      const nombre = String(d.nombre_doc ?? '')
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase();
      return !(paso === 'paso2' && nombre === 'verificacion de trabajo sometido');
    });
    const orden = this.ordenDocumentosPorPaso[paso] ?? [];
    return documentos.sort((a, b) => {
      const indiceA = orden.indexOf(a.nombre_doc);
      const indiceB = orden.indexOf(b.nombre_doc);
      return (indiceA < 0 ? Number.MAX_SAFE_INTEGER : indiceA) -
        (indiceB < 0 ? Number.MAX_SAFE_INTEGER : indiceB);
    });
  }

  async cerrarRevision(forzar = false): Promise<void> {
    const estabaAbierta = this.isModalOpen;
    if (!forzar && this.comentariosCoordinador.trim()) {
      try {
        const salir = await this.notificacion.confirmar(
          'Tienes cambios sin guardar. ¿Quieres salir de todos modos?'
        );
        if (!salir) return;
      } catch (error) {
        console.error('No se pudo confirmar el cierre de la revisión.', error);
        void this.notificacion.error('No se pudo confirmar el cierre de la revisión.');
        return;
      }
    }
    try {
      if (this.isFechaModalOpen) {
        this.permitirCerrarFecha = true;
        this.isFechaModalOpen = false;
        await this.fechaModal?.dismiss();
      }
      const popover = await this.popoverController.getTop();
      if (popover?.classList.contains('select-app')) await popover.dismiss();
      if (this.isModalOpen) {
        this.permitirCerrarRevision = true;
        this.isModalOpen = false;
        await this.revisionModal?.dismiss(undefined, 'close');
      }
    } catch (error) {
      console.error('No se pudo cerrar la ventana de revisión.', error);
      void this.notificacion.error('No se pudo cerrar la ventana de revisión.');
    } finally {
      this.limpiarEstadoRevision();
    }
    if (estabaAbierta) this.cargarAlumnos();
  }

  revisionDismissed(): void {
    this.isModalOpen = false;
    this.isFechaModalOpen = false;
    this.permitirCerrarRevision = false;
    this.permitirCerrarFecha = false;
    this.limpiarEstadoRevision();
  }

  readonly puedeCerrarRevision = async (): Promise<boolean> => this.permitirCerrarRevision;
  readonly puedeCerrarFecha = async (): Promise<boolean> => this.permitirCerrarFecha;

  private limpiarEstadoRevision(): void {
    this.isModalOpen = false;
    this.alumnoSeleccionado = null;
    this.documentosAlumno = [];
    this.fechaProtocolariaVigente = null;
  }

  async aprobarFase() {
    if (!this.alumnoSeleccionado) {
      void this.notificacion.advertencia('Selecciona un egresado antes de aprobar la etapa.');
      return;
    }
    if (!this.validarEtapaDeRol()) return;
    try {
      const confirmar = await this.notificacion.confirmar(
        `¿Deseas aprobar ${this.pasoSeleccionado} para ${this.alumnoSeleccionado.nombre}?`,
        { textoAceptar: 'Aprobar' }
      );
      if (!confirmar) return;
    } catch (error) {
      console.error('No se pudo confirmar la aprobación de la etapa.', error);
      void this.notificacion.error('No se pudo confirmar la aprobación de la etapa.');
      return;
    }
    this.procesandoAccion = true;
    this.actualizarFaseSegunRol('Aprobado').subscribe({
      next: () => {
        this.procesandoAccion = false;
        this.comentariosCoordinador = '';
        void this.notificacion.exito(`${this.pasoSeleccionado} aprobado para ${this.alumnoSeleccionado.nombre}.`);
        if (this.esCoordinador) void this.cerrarRevision(true);
        else this.cargarAlumnos();
      },
      error: (error) => {
        this.procesandoAccion = false;
        console.error('Error al aprobar la etapa.', error);
        void this.notificacion.error('Error al aprobar la fase');
      }
    });
  }

  async rechazarFase() {
    if (!this.alumnoSeleccionado) {
      void this.notificacion.advertencia('Selecciona un egresado antes de rechazar la etapa.');
      return;
    }
    if (!this.validarEtapaDeRol()) return;
    if (!this.comentariosCoordinador.trim()) {
      void this.notificacion.advertencia('Escribe una observación para rechazar la etapa.');
      return;
    }
    try {
      const confirmar = await this.notificacion.confirmar('¿Deseas rechazar esta etapa?', {
        textoAceptar: 'Rechazar'
      });
      if (!confirmar) return;
    } catch (error) {
      console.error('No se pudo confirmar el rechazo de la etapa.', error);
      void this.notificacion.error('No se pudo confirmar el rechazo de la etapa.');
      return;
    }
    this.procesandoAccion = true;
    this.actualizarFaseSegunRol('Rechazado').subscribe({
      next: () => {
        this.procesandoAccion = false;
        this.comentariosCoordinador = '';
        void this.notificacion.exito(`${this.pasoSeleccionado} rechazado. El egresado recibirá el motivo.`);
        if (this.esCoordinador) void this.cerrarRevision(true);
        else this.cargarAlumnos();
      },
      error: (error) => {
        this.procesandoAccion = false;
        console.error('Error al rechazar la etapa.', error);
        void this.notificacion.error('Error al rechazar la fase');
      }
    });
  }

  async verDocumento(url: string | null | undefined): Promise<void> {
    const urlArchivo = typeof url === 'string' ? url.trim() : '';
    if (!urlArchivo) {
      void this.notificacion.error('No se encontró el archivo solicitado.');
      return;
    }
    try {
      const urlAbsoluta = new URL(urlArchivo, `${environment.apiUrl}/`).toString();
      if (Capacitor.isNativePlatform()) {
        await Browser.open({ url: urlAbsoluta });
      } else if (!window.open(urlAbsoluta, '_blank')) {
        void this.notificacion.error('No se pudo abrir el archivo. Permite las ventanas emergentes e inténtalo de nuevo.');
      }
    } catch (error) {
      console.error('No se pudo abrir el archivo del egresado.', error);
      void this.notificacion.error('No se pudo abrir el archivo del egresado.');
    }
  }

  async cerrarSesionAdmin() {
    try {
      if (await this.notificacion.confirmar('¿Deseas cerrar sesión?')) {
        this.estadoFiltro = 'todo';
        this.actualizarResultados();
        sessionStorage.clear();
        await this.router.navigate(['/seleccion-rol']);
      }
    } catch (error) {
      console.error('No se pudo cerrar la sesión de coordinación.', error);
      void this.notificacion.error('No se pudo cerrar la sesión.');
    }
  }
}