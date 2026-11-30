import { HttpError } from '../http/error-handler.js';
import { queryList, readPagination } from '../http/list-query.js';
import type { Inscripcion } from '../models/inscripcion.js';
import type { Usuario } from '../models/usuario.js';

type Query = Record<string, unknown>;

// Campos de orden permitidos por el contrato: fechaInscripcion (por defecto) e id.
const camposOrden = ['fechaInscripcion', 'id'] as const;

type CampoOrden = (typeof camposOrden)[number];

// Qué inscripciones puede ver la sesión. undefined = todas (Administración).
export interface AlcanceInscripciones {
  alumnoId?: number;
  claseIds?: ReadonlySet<number>;
}

function texto(query: Query, campo: string): string | undefined {
  const valor = query[campo];

  if (valor === undefined) return undefined;

  if (typeof valor !== 'string') {
    throw new HttpError(400, 'INVALID_QUERY', `${campo} debe ser un único texto`);
  }

  return valor.trim();
}

function idFiltro(query: Query, campo: string): number | undefined {
  const valor = texto(query, campo);

  if (valor === undefined) return undefined;

  if (!/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(Number(valor))) {
    throw new HttpError(400, 'INVALID_FILTER', `${campo} debe ser un entero positivo`);
  }

  return Number(valor);
}

function fechaFiltro(query: Query): string | undefined {
  const valor = texto(query, 'fecha');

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
      'fecha debe ser una fecha válida con formato AAAA-MM-DD',
    );
  }

  return valor;
}

// Según el contrato: Administración ve todo, Profesor las inscripciones a sus clases
// y Alumno solo las suyas. Un perfil sin alumno o profesor asociado no ve ninguna.
export function alcanceDeSesion(
  usuario: Usuario,
  alumnos: readonly { id: number; usuarioId: number }[],
  profesores: readonly { id: number; usuarioId: number }[],
  clases: readonly { id: number; profesor: { id: number } }[],
): AlcanceInscripciones | undefined {
  if (usuario.perfil === 'Administración') return undefined;

  if (usuario.perfil === 'Alumno') {
    const alumno = alumnos.find((a) => a.usuarioId === usuario.id);
    return { alumnoId: alumno?.id ?? 0 };
  }

  const profesor = profesores.find((p) => p.usuarioId === usuario.id);

  return {
    claseIds: new Set(
      clases.filter((clase) => profesor && clase.profesor.id === profesor.id).map((c) => c.id),
    ),
  };
}

// GET /inscripciones: filtra, ordena y pagina según el contrato de la API.
export function listarInscripciones(
  inscripciones: readonly Inscripcion[],
  query: Query,
  alcance?: AlcanceInscripciones,
) {
  const pagination = readPagination({
    page: query.page,
    limit: query.limit,
  });

  const sortBy = texto(query, 'sortBy') ?? 'fechaInscripcion';
  const order = texto(query, 'order') ?? 'asc';

  if (!camposOrden.includes(sortBy as CampoOrden)) {
    throw new HttpError(400, 'INVALID_SORT', 'Campo de orden no permitido');
  }

  if (order !== 'asc' && order !== 'desc') {
    throw new HttpError(400, 'INVALID_ORDER', 'order debe ser asc o desc');
  }

  const alumnoId = idFiltro(query, 'alumnoId');
  const claseId = idFiltro(query, 'claseId');
  const estado = texto(query, 'estado');
  const fecha = fechaFiltro(query);

  if (estado !== undefined && estado !== 'activa' && estado !== 'cancelada') {
    throw new HttpError(400, 'INVALID_FILTER', 'estado debe ser activa o cancelada');
  }

  // Pedir datos de otro alumno, o de una clase ajena, está fuera del perfil → 403.
  if (
    (alcance?.alumnoId !== undefined && alumnoId !== undefined && alumnoId !== alcance.alumnoId) ||
    (alcance?.claseIds !== undefined && claseId !== undefined && !alcance.claseIds.has(claseId))
  ) {
    throw new HttpError(403, 'FORBIDDEN', 'No tenés permiso para ver esas inscripciones');
  }

  const direccion = order === 'asc' ? 1 : -1;

  const resultado = queryList(inscripciones, {
    ...pagination,
    filter: (item) =>
      (alcance?.alumnoId === undefined || item.alumno.id === alcance.alumnoId) &&
      (alcance?.claseIds === undefined || alcance.claseIds.has(item.clase.id)) &&
      (alumnoId === undefined || item.alumno.id === alumnoId) &&
      (claseId === undefined || item.clase.id === claseId) &&
      (estado === undefined || item.estado === estado) &&
      (fecha === undefined || item.fechaInscripcion === fecha),
    compare: (a, b) => {
      const comparacion =
        sortBy === 'id' ? a.id - b.id : a.fechaInscripcion.localeCompare(b.fechaInscripcion);

      return (comparacion || a.id - b.id) * direccion;
    },
  });

  // Copias, para que nadie modifique el estado en memoria desde la respuesta.
  return { ...resultado, data: resultado.data.map((item) => structuredClone(item)) };
}

// GET y DELETE /inscripciones/:id: la sesión solo puede usar una inscripción dentro de su alcance.
// Alumno: solo las suyas; Profesor: solo las de sus clases; Administración: todas.
export function verificarAlcance(
  inscripcion: Inscripcion,
  alcance: AlcanceInscripciones | undefined,
): void {
  if (
    (alcance?.alumnoId !== undefined && inscripcion.alumno.id !== alcance.alumnoId) ||
    (alcance?.claseIds !== undefined && !alcance.claseIds.has(inscripcion.clase.id))
  ) {
    throw new HttpError(403, 'FORBIDDEN', 'No tenés permiso sobre esta inscripción');
  }
}

// POST /inscripciones: un alumno solo puede inscribirse a sí mismo.
// Si alumnoId no es un número, lo rechaza después la validación del alta (400).
export function verificarInscripcionPropia(
  alcance: AlcanceInscripciones | undefined,
  body: unknown,
): void {
  if (alcance?.alumnoId === undefined || body === null || typeof body !== 'object') return;

  const { alumnoId } = body as Record<string, unknown>;

  if (typeof alumnoId === 'number' && alumnoId !== alcance.alumnoId) {
    throw new HttpError(403, 'FORBIDDEN', 'Solo podés inscribirte a vos mismo');
  }
}
