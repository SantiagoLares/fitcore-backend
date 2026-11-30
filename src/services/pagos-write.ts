import { HttpError } from '../http/error-handler.js';
import type { CuotaRegistro } from '../models/cuota.js';
import type { MedioPago, Pago, PagoUsuario } from '../models/pago.js';
import { fechaDeHoy } from './cuotas.js';

const mediosValidos: readonly MedioPago[] = ['efectivo', 'transferencia', 'debito', 'credito'];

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

function leerMedioPago(valor: unknown): MedioPago {
  if (typeof valor !== 'string' || !mediosValidos.includes(valor.trim() as MedioPago)) {
    throw new HttpError(
      400,
      'INVALID_MEDIO_PAGO',
      'medioPago debe ser efectivo, transferencia, debito o credito',
    );
  }

  return valor.trim() as MedioPago;
}

function leerFechaOpcional(valor: unknown, defecto: string): string {
  if (valor === undefined) return defecto;

  if (typeof valor !== 'string') {
    throw new HttpError(400, 'INVALID_DATE', 'fechaPago debe tener el formato AAAA-MM-DD');
  }

  const texto = valor.trim();
  const fecha = new Date(`${texto}T00:00:00Z`);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(texto) ||
    !Number.isFinite(fecha.getTime()) ||
    fecha.toISOString().slice(0, 10) !== texto
  ) {
    throw new HttpError(400, 'INVALID_DATE', 'fechaPago debe ser una fecha válida AAAA-MM-DD');
  }

  return texto;
}

export function crearPago(
  pagos: Pago[],
  cuotas: CuotaRegistro[],
  body: unknown,
  registradoPor: PagoUsuario,
  hoy: string = fechaDeHoy(),
): Pago {
  const entrada = leerObjeto(body);
  const cuotaId = leerEnteroPositivo(entrada.cuotaId, 'cuotaId');
  const monto = leerMonto(entrada.monto);
  const medioPago = leerMedioPago(entrada.medioPago);
  const fechaPago = leerFechaOpcional(entrada.fechaPago, hoy);

  const cuota = cuotas.find((item) => item.id === cuotaId);

  if (!cuota) {
    throw new HttpError(400, 'INVALID_CUOTA', 'La cuota indicada no existe');
  }

  if (cuota.pago !== null || pagos.some((item) => item.cuota.id === cuotaId)) {
    throw new HttpError(409, 'CUOTA_YA_PAGADA', 'La cuota ya tiene un pago registrado');
  }

  if (monto !== cuota.monto) {
    throw new HttpError(
      400,
      'INVALID_MONTO',
      'El monto del pago debe coincidir con el monto de la cuota',
    );
  }

  const id = pagos.reduce((maximo, item) => Math.max(maximo, item.id), 0) + 1;

  const nuevoPago: Pago = {
    id,
    cuota: {
      id: cuota.id,
      periodo: cuota.periodo,
      alumno: {
        id: cuota.alumno.id,
        nombre: cuota.alumno.nombre,
        apellido: cuota.alumno.apellido,
      },
    },
    fechaPago,
    monto,
    medioPago,
    registradoPor: {
      id: registradoPor.id,
      nombre: registradoPor.nombre,
    },
  };

  cuota.pago = {
    id: nuevoPago.id,
    fechaPago,
    medioPago,
  };

  pagos.push(nuevoPago);

  return structuredClone(nuevoPago);
}

export function eliminarPago(pagos: Pago[], cuotas: CuotaRegistro[], id: unknown): void {
  const pagoId = leerId(id);
  const indice = pagos.findIndex((item) => item.id === pagoId);

  if (indice === -1) {
    throw new HttpError(404, 'PAGO_NOT_FOUND', 'Pago no encontrado');
  }

  const [eliminado] = pagos.splice(indice, 1);
  const cuota = cuotas.find((item) => item.id === eliminado.cuota.id);

  if (cuota) {
    cuota.pago = null;
  }
}

// PATCH: solo se corrigen medioPago y fechaPago. El monto y la cuota no cambian:
// si están mal, el pago se anula y se registra de nuevo (trazabilidad, contrato).
export function modificarPago(
  pagos: Pago[],
  cuotas: CuotaRegistro[],
  id: unknown,
  body: unknown,
): Pago {
  const pagoId = leerId(id);
  const pago = pagos.find((item) => item.id === pagoId);

  if (!pago) {
    throw new HttpError(404, 'PAGO_NOT_FOUND', 'Pago no encontrado');
  }

  const entrada = leerObjeto(body);
  const campos = Object.keys(entrada);

  if (
    campos.length === 0 ||
    campos.some((campo) => campo !== 'medioPago' && campo !== 'fechaPago')
  ) {
    throw new HttpError(400, 'INVALID_BODY', 'Solo se pueden modificar medioPago y fechaPago');
  }

  const medioPago =
    entrada.medioPago === undefined ? pago.medioPago : leerMedioPago(entrada.medioPago);
  const fechaPago = leerFechaOpcional(entrada.fechaPago, pago.fechaPago);

  pago.medioPago = medioPago;
  pago.fechaPago = fechaPago;

  // La cuota guarda una copia del pago: se mantiene igual que el pago.
  const cuota = cuotas.find((item) => item.id === pago.cuota.id);

  if (cuota?.pago?.id === pago.id) {
    cuota.pago = { id: pago.id, fechaPago, medioPago };
  }

  return structuredClone(pago);
}
