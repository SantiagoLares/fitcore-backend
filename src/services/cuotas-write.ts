import { HttpError } from '../http/error-handler.js';
import type { Alumno } from '../models/alumno.js';
import type { Cuota, CuotaRegistro } from '../models/cuota.js';
import { calcularEstado, fechaDeHoy } from './cuotas.js';

function leerObjeto(body: unknown): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'INVALID_BODY', 'Se espera un objeto JSON');
  }

  return body as Record<string, unknown>;
}

function leerId(id: unknown): number {
  if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new HttpError(400, 'INVALID_ID', 'El ID debe ser un entero positivo');
  }

  return Number(id);
}

function leerEnteroPositivo(valor: unknown, campo: string): number {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < 1) {
    throw new HttpError(400, 'INVALID_FIELD', `${campo} debe ser un entero positivo`);
  }

  return valor;
}

function leerMonto(valor: unknown): number {
  if (
    typeof valor !== 'number' ||
    !Number.isFinite(valor) ||
    valor <= 0 ||
    Number(valor.toFixed(2)) !== valor
  ) {
    throw new HttpError(
      400,
      'INVALID_MONTO',
      'monto debe ser un número mayor a 0 con hasta dos decimales',
    );
  }

  return valor;
}

function leerPeriodo(valor: unknown): string {
  if (typeof valor !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(valor.trim())) {
    throw new HttpError(400, 'INVALID_PERIODO', 'periodo debe tener el formato AAAA-MM');
  }

  return valor.trim();
}

function leerFecha(valor: unknown, campo: string): string {
  if (typeof valor !== 'string') {
    throw new HttpError(400, 'INVALID_DATE', `${campo} debe tener el formato AAAA-MM-DD`);
  }

  const texto = valor.trim();
  const fecha = new Date(`${texto}T00:00:00Z`);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(texto) ||
    !Number.isFinite(fecha.getTime()) ||
    fecha.toISOString().slice(0, 10) !== texto
  ) {
    throw new HttpError(400, 'INVALID_DATE', `${campo} debe ser una fecha válida AAAA-MM-DD`);
  }

  return texto;
}

function conEstado(cuota: CuotaRegistro, hoy: string): Cuota {
  return {
    ...structuredClone(cuota),
    estado: calcularEstado(cuota, hoy),
  };
}

export function crearCuota(
  cuotas: CuotaRegistro[],
  alumnos: readonly Alumno[],
  body: unknown,
  hoy: string = fechaDeHoy(),
): Cuota {
  const entrada = leerObjeto(body);
  const alumnoId = leerEnteroPositivo(entrada.alumnoId, 'alumnoId');
  const periodo = leerPeriodo(entrada.periodo);
  const monto = leerMonto(entrada.monto);
  const fechaVencimiento = leerFecha(entrada.fechaVencimiento, 'fechaVencimiento');

  const alumno = alumnos.find((item) => item.id === alumnoId);

  if (!alumno) {
    throw new HttpError(400, 'INVALID_ALUMNO', 'El alumno indicado no existe');
  }

  if (cuotas.some((item) => item.alumno.id === alumnoId && item.periodo === periodo)) {
    throw new HttpError(409, 'DUPLICATE_CUOTA', 'El alumno ya tiene una cuota para ese período');
  }

  const id = cuotas.reduce((maximo, item) => Math.max(maximo, item.id), 0) + 1;

  const nueva: CuotaRegistro = {
    id,
    alumno: {
      id: alumno.id,
      nombre: alumno.nombre,
      apellido: alumno.apellido,
    },
    periodo,
    monto,
    fechaVencimiento,
    pago: null,
  };

  cuotas.push(nueva);

  return conEstado(nueva, hoy);
}

export function modificarCuota(
  cuotas: CuotaRegistro[],
  id: unknown,
  body: unknown,
  hoy: string = fechaDeHoy(),
): Cuota {
  const cuotaId = leerId(id);
  const indice = cuotas.findIndex((item) => item.id === cuotaId);

  if (indice === -1) {
    throw new HttpError(404, 'CUOTA_NOT_FOUND', 'Cuota no encontrada');
  }

  const actual = cuotas[indice];

  if (actual.pago !== null) {
    throw new HttpError(409, 'CUOTA_PAGADA', 'No se puede modificar una cuota que ya está pagada');
  }

  const entrada = leerObjeto(body);
  const monto = leerMonto(entrada.monto);
  const fechaVencimiento = leerFecha(entrada.fechaVencimiento, 'fechaVencimiento');

  const actualizada: CuotaRegistro = {
    ...actual,
    monto,
    fechaVencimiento,
  };

  cuotas[indice] = actualizada;

  return conEstado(actualizada, hoy);
}

export function eliminarCuota(cuotas: CuotaRegistro[], id: unknown): void {
  const cuotaId = leerId(id);
  const indice = cuotas.findIndex((item) => item.id === cuotaId);

  if (indice === -1) {
    throw new HttpError(404, 'CUOTA_NOT_FOUND', 'Cuota no encontrada');
  }

  if (cuotas[indice].pago !== null) {
    throw new HttpError(409, 'CUOTA_PAGADA', 'No se puede eliminar una cuota que ya está pagada');
  }

  cuotas.splice(indice, 1);
}
