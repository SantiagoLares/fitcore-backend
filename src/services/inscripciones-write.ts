import { HttpError } from "../http/error-handler.js";
import type { Alumno } from "../models/alumno.js";
import type { Clase } from "../models/clase.js";
import type { Inscripcion } from "../models/inscripcion.js";

function enteroPositivo(valor: unknown, campo: string): number {
  if (
    typeof valor !== "number" ||
    !Number.isSafeInteger(valor) ||
    valor < 1
  ) {
    throw new HttpError(
      400,
      "INVALID_BODY",
      `${campo} debe ser un entero positivo`,
    );
  }

  return valor;
}

function leerId(valor: unknown): number {
  if (
    typeof valor !== "string" ||
    !/^[1-9]\d*$/.test(valor) ||
    !Number.isSafeInteger(Number(valor))
  ) {
    throw new HttpError(
      400,
      "INVALID_ID",
      "El ID debe ser un entero positivo",
    );
  }

  return Number(valor);
}

export function obtenerInscripcionPorId(
  inscripciones: readonly Inscripcion[],
  id: unknown,
): Inscripcion {
  const numero = leerId(id);
  const inscripcion = inscripciones.find((item) => item.id === numero);

  if (!inscripcion) {
    throw new HttpError(
      404,
      "ENROLLMENT_NOT_FOUND",
      "Inscripción no encontrada",
    );
  }

  return inscripcion;
}

function cambiarCupos(clase: Clase, variacion: number): void {
  const ocupados = clase.cuposOcupados + variacion;

  if (!Number.isSafeInteger(ocupados) || ocupados < 0) {
    throw new HttpError(
      409,
      "CAPACITY_CONFLICT",
      "Los cupos de la clase son inconsistentes",
    );
  }

  if (ocupados > clase.cupoMaximo) {
    throw new HttpError(
      409,
      "CLASS_FULL",
      "La clase no tiene cupos disponibles",
    );
  }

  clase.cuposOcupados = ocupados;
  clase.cuposDisponibles = clase.cupoMaximo - ocupados;
}

export function crearInscripcion(
  inscripciones: Inscripcion[],
  alumnos: readonly Alumno[],
  clases: Clase[],
  body: unknown,
): { inscripcion: Inscripcion; creada: boolean } {
  if (
    body === null ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    throw new HttpError(
      400,
      "INVALID_BODY",
      "Se espera un objeto JSON",
    );
  }

  const entrada = body as Record<string, unknown>;

  if (
    Object.keys(entrada).some(
      (campo) => campo !== "alumnoId" && campo !== "claseId",
    )
  ) {
    throw new HttpError(
      400,
      "INVALID_BODY",
      "Solo se permiten alumnoId y claseId",
    );
  }

  const alumnoId = enteroPositivo(entrada.alumnoId, "alumnoId");
  const claseId = enteroPositivo(entrada.claseId, "claseId");

  const alumno = alumnos.find((item) => item.id === alumnoId);
  const clase = clases.find((item) => item.id === claseId);

  if (!alumno) {
    throw new HttpError(
      400,
      "INVALID_ALUMNO",
      "El alumno indicado no existe",
    );
  }

  if (!clase) {
    throw new HttpError(
      400,
      "INVALID_CLASE",
      "La clase indicada no existe",
    );
  }

  if (alumno.estado !== "activo") {
    throw new HttpError(
      409,
      "INACTIVE_STUDENT",
      "No se puede inscribir a un alumno dado de baja",
    );
  }

  const existente = inscripciones.find(
    (item) =>
      item.alumno.id === alumnoId &&
      item.clase.id === claseId,
  );

  if (existente?.estado === "activa") {
    throw new HttpError(
      409,
      "DUPLICATE_ENROLLMENT",
      "El alumno ya tiene una inscripción activa en esta clase",
    );
  }

  const fechaInscripcion = new Date().toISOString().slice(0, 10);

  if (existente) {
    cambiarCupos(clase, 1);

    existente.estado = "activa";
    existente.fechaInscripcion = fechaInscripcion;
    existente.alumno = {
      id: alumno.id,
      nombre: alumno.nombre,
      apellido: alumno.apellido,
    };
    existente.clase = {
      id: clase.id,
      nombre: clase.nombre,
    };

    return { inscripcion: existente, creada: false };
  }

  const id =
    inscripciones.reduce(
      (maximo, item) => Math.max(maximo, item.id),
      0,
    ) + 1;

  if (!Number.isSafeInteger(id)) {
    throw new Error("No se puede generar un ID seguro");
  }

  const nueva: Inscripcion = {
    id,
    alumno: {
      id: alumno.id,
      nombre: alumno.nombre,
      apellido: alumno.apellido,
    },
    clase: {
      id: clase.id,
      nombre: clase.nombre,
    },
    fechaInscripcion,
    estado: "activa",
  };

  cambiarCupos(clase, 1);
  inscripciones.push(nueva);

  return { inscripcion: nueva, creada: true };
}

export function cancelarInscripcion(
  inscripciones: Inscripcion[],
  clases: Clase[],
  id: unknown,
): void {
  const actual = obtenerInscripcionPorId(inscripciones, id);

  if (actual.estado === "cancelada") {
    throw new HttpError(
      409,
      "ENROLLMENT_ALREADY_CANCELLED",
      "La inscripción ya está cancelada",
    );
  }

  const clase = clases.find((item) => item.id === actual.clase.id);

  if (!clase) {
    throw new HttpError(
      409,
      "CLASS_NOT_AVAILABLE",
      "La clase de la inscripción ya no está disponible",
    );
  }

  cambiarCupos(clase, -1);
  actual.estado = "cancelada";
}

// PATCH: lo único que se modifica de una inscripción es su estado (contrato).
// Cancelar libera el cupo; reactivar lo vuelve a ocupar, igual que el POST.
export function modificarEstadoInscripcion(
  inscripciones: Inscripcion[],
  alumnos: readonly Alumno[],
  clases: Clase[],
  id: unknown,
  body: unknown,
): Inscripcion {
  const actual = obtenerInscripcionPorId(inscripciones, id);

  if (
    body === null ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    throw new HttpError(
      400,
      "INVALID_BODY",
      "Se espera un objeto JSON",
    );
  }

  const entrada = body as Record<string, unknown>;

  if (Object.keys(entrada).some((campo) => campo !== "estado")) {
    throw new HttpError(
      400,
      "INVALID_BODY",
      "Solo se permite modificar el estado",
    );
  }

  const estado = entrada.estado;

  if (estado !== "activa" && estado !== "cancelada") {
    throw new HttpError(
      400,
      "INVALID_ESTADO",
      "estado debe ser activa o cancelada",
    );
  }

  if (actual.estado === estado) {
    throw new HttpError(
      409,
      "ENROLLMENT_SAME_STATE",
      `La inscripción ya está ${estado}`,
    );
  }

  if (estado === "cancelada") {
    cancelarInscripcion(inscripciones, clases, id);

    return actual;
  }

  const alumno = alumnos.find((item) => item.id === actual.alumno.id);

  if (!alumno || alumno.estado !== "activo") {
    throw new HttpError(
      409,
      "INACTIVE_STUDENT",
      "No se puede reactivar la inscripción de un alumno dado de baja",
    );
  }

  const clase = clases.find((item) => item.id === actual.clase.id);

  if (!clase) {
    throw new HttpError(
      409,
      "CLASS_NOT_AVAILABLE",
      "La clase de la inscripción ya no está disponible",
    );
  }

  cambiarCupos(clase, 1);
  actual.estado = "activa";
  actual.fechaInscripcion = new Date().toISOString().slice(0, 10);

  return actual;
}