import type { EstadoAvisos } from './recordatorios';

// Los avisos son del teléfono; en la vista previa del navegador no existen.
export const estadoAvisos = async (): Promise<EstadoAvisos> => 'no-disponibles';
export const pedirAvisos = async (): Promise<void> => {};
export const programarAvisos = async (): Promise<void> => {};
