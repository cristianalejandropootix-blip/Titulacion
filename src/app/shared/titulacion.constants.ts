export const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

export const DOCUMENTOS_ETAPAS = [
  {
    clave: 'Solicitud de Titulación (según opción elegida)',
    etiqueta: 'Solicitud para la Titulación Integral'
  },
  {
    clave: 'Constancia de Inglés',
    etiqueta: 'Constancia o Certificado de Acreditación de Lengua Extranjera'
  },
  {
    clave: 'Certificado Completo de Estudios',
    etiqueta: 'Certificado de Estudios Totales / Terminación de Estudios'
  },
  {
    clave: 'Verificación de Documentos',
    etiqueta: 'Constancia de Verificación de Documentos / Cotejo de Expediente'
  },
  {
    clave: 'Registro de Proyecto',
    etiqueta: 'Formato de Registro de Proyecto para Titulación Integral'
  },
  {
    clave: 'Dictamen de Trabajo',
    etiqueta: 'Dictamen de Anteproyecto / Dictamen de Academia (Anexo IV)'
  },
  {
    clave: 'Emisión de Solicitud de Acto Protocolario',
    etiqueta: 'Solicitud del Acto Protocolario para la Titulación Integral (acompañada de la Autorización del Informe Final)'
  }
] as const;

export function getEtiquetaDocumento(clave: string): string {
  return DOCUMENTOS_ETAPAS.find(documento => documento.clave === clave)?.etiqueta ?? clave;
}

const ESTADOS_FASE = {
  revision: 'En Revisión',
  aprobada: 'Aprobado',
  rechazada: 'Rechazado',
  pendiente: 'Pendiente'
} as const;

export function getEtiquetaEstadoFase(estado: string): string {
  switch (estado) {
    case ESTADOS_FASE.revision:
      return 'Documentos en revisión';
    case ESTADOS_FASE.aprobada:
      return 'Documentos aceptados';
    case ESTADOS_FASE.rechazada:
      return 'Documentos rechazados';
    default:
      return estado || ESTADOS_FASE.pendiente;
  }
}

export function getClaseEstadoFase(estado: string): string {
  switch (estado) {
    case ESTADOS_FASE.revision:
      return 'estado--revision';
    case ESTADOS_FASE.aprobada:
      return 'estado--aprobada';
    case ESTADOS_FASE.rechazada:
      return 'estado--rechazada';
    default:
      return 'estado--pendiente';
  }
}

export function getResumenEstadoFase(estado: string): string {
  const resumen = estado === ESTADOS_FASE.aprobada ? 'Aprobada' : 'No aprobada';
  return `${resumen}: ${getEtiquetaEstadoFase(estado)}`;
}
