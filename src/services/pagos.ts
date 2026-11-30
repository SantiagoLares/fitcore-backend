import { HttpError } from '../http/error-handler.js';
import { queryList, readPagination } from '../http/list-query.js';
import type { MedioPago, Pago } from '../models/pago.js';
import type { Usuario } from '../models/usuario.js';

type Query = Record<string, unknown>;

const camposOrden = ['fechaPago', 'id', 'monto'] as const;

type CampoOrden = (typeof camposOrden)[number];

const mediosValidos: readonly MedioPago[] = ['efectivo', 'transferencia', 'debito', 'credito'];

// Qué pagos puede ver la sesión. undefined = todos (Administración).
export interface AlcancePagos {
  alumnoId?: number;
}

function texto(query: Query, campo: string): string | undefined {
  const valor = query[campo];

  if (valor === undefined) return undefined;

  if (typeof valor !== 'string') {
    throw new HttpError(400, 'INVALID_QUERY', `${campo} debe ser un único texto`);
  }

  return valor.trim();
}

function normalizar(valor: string): string {
  return valor.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function idFiltro(query: Query, campo: string): number | undefined {
  const valor = texto(query, campo);

  if (valor === undefined) return undefined;

  if (!/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(Number(valor))) {
    throw new HttpError(400, 'INVALID_FILTER', `${campo} debe ser un entero positivo`);
  }

  return Number(valor);
}

function fechaFiltro(query: Query, campo: string): string | undefined {
  const valor = texto(query, campo);

  if (valor === undefined) return undefined;

  const fecha = new Date(`${valor}T00:00:00Z`);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(valor) ||
    !Number.isFinite(fecha.getTime()) ||
    fecha.toISOString().slice(0, 10) !== valor
  ) {
    throw new HttpError(
      400,
      'INVALID_FILTER',
      `${campo} debe ser una fecha válida con formato AAAA-MM-DD`,
    );
  }

  return valor;
}

function medioPagoFiltro(query: Query): MedioPago | undefined {
  const valor = texto(query, 'medioPago');

  if (valor === undefined) return undefined;

  const medio = mediosValidos.find((item) => item === normalizar(valor));

  if (!medio) {
    throw new HttpError(
      400,
      'INVALID_FILTER',
      'medioPago debe ser efectivo, transferencia, debito o credito',
    );
  }

  return medio;
}

// Administración ve todos los pagos; Alumno solo los suyos.
export function alcancePagosDeSesion(
  usuario: Usuario,
  alumnos: readonly { id: number; usuarioId: number }[],
): AlcancePagos | undefined {
  if (usuario.perfil === 'Administración') return undefined;

  const alumno = alumnos.find((a) => a.usuarioId === usuario.id);

  return { alumnoId: alumno?.id ?? 0 };
}

export function listarPagos(pagos: readonly Pago[], query: Query, alcance?: AlcancePagos) {
  const pagination = readPagination({
    page: query.page,
    limit: query.limit,
  });

  const sortBy = texto(query, 'sortBy') ?? 'fechaPago';
  const order = texto(query, 'order') ?? 'asc';

  if (!camposOrden.includes(sortBy as CampoOrden)) {
    throw new HttpError(400, 'INVALID_SORT', 'Campo de orden no permitido');
  }

  if (order !== 'asc' && order !== 'desc') {
    throw new HttpError(400, 'INVALID_ORDER', 'order debe ser asc o desc');
  }

  const alumnoId = idFiltro(query, 'alumnoId');
  const fecha = fechaFiltro(query, 'fecha');
  const desde = fechaFiltro(query, 'desde');
  const hasta = fechaFiltro(query, 'hasta');
  const medioPago = medioPagoFiltro(query);

  if (alcance?.alumnoId !== undefined && alumnoId !== undefined && alumnoId !== alcance.alumnoId) {
    throw new HttpError(403, 'FORBIDDEN', 'No tenés permiso para ver esos pagos');
  }

  const campo = sortBy as CampoOrden;
  const direccion = order === 'asc' ? 1 : -1;

  const resultado = queryList(pagos, {
    ...pagination,
    filter: (item) =>
      (alcance?.alumnoId === undefined || item.cuota.alumno.id === alcance.alumnoId) &&
      (alumnoId === undefined || item.cuota.alumno.id === alumnoId) &&
      (fecha === undefined || item.fechaPago === fecha) &&
      (desde === undefined || item.fechaPago >= desde) &&
      (hasta === undefined || item.fechaPago <= hasta) &&
      (medioPago === undefined || item.medioPago === medioPago),
    compare: (a, b) => {
      let comparacion: number;

      if (campo === 'id') {
        comparacion = a.id - b.id;
      } else if (campo === 'monto') {
        comparacion = a.monto - b.monto;
      } else {
        comparacion = a.fechaPago.localeCompare(b.fechaPago);
      }

      return (comparacion || a.id - b.id) * direccion;
    },
  });

  // Copias para evitar mutar el estado en memoria desde la respuesta.
  return { ...resultado, data: resultado.data.map((item) => structuredClone(item)) };
}

export function obtenerPagoPorId(
  pagos: readonly Pago[],
  id: unknown,
  alcance?: AlcancePagos,
): Pago {
  if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new HttpError(400, 'INVALID_ID', 'El ID debe ser un entero positivo');
  }

  const pago = pagos.find((item) => item.id === Number(id));

  if (!pago) {
    throw new HttpError(404, 'PAGO_NOT_FOUND', 'Pago no encontrado');
  }

  if (alcance?.alumnoId !== undefined && pago.cuota.alumno.id !== alcance.alumnoId) {
    throw new HttpError(403, 'FORBIDDEN', 'No tenés permiso para ver este pago');
  }

  return structuredClone(pago);
}
