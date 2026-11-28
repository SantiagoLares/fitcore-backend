import { HttpError } from "../http/error-handler.js";
import type { Alumno } from "../models/alumno.js";
import type { Clase } from "../models/clase.js";
import type {
  EstadoInscripcion,
  Inscripcion,
} from "../models/inscripcion.js";

interface DatosInscripcion {
  alumnoId: number;
  claseId: number;
  fechaInscripcion: string;
  estado: EstadoInscripcion;
}

const camposPermitidos = [
  "alumnoId",
  "claseId",
  "fechaInscripcion",
  "estado",
];

function objeto(valor: unknown): Record<string, unknown> {
  if (
    valor === null ||
    typeof valor !== "object" ||
    Array.isArray(valor)
  ) {
    throw new HttpError(
      400,
      "INVALID_BODY",
      "Se espera un objeto JSON",
    );
  }

  const entrada = valor as Record<string, unknown>;

  if (
    Object.keys(entrada).some(
      (campo) => !camposPermitidos.includes(campo),
    )
  ) {
    throw new HttpError(
      400,
      "INVALID_BODY",
      "Solo se permiten alumnoId, claseId, fechaInscripcion y estado",
    );
  }

  return entrada;
}

function enteroPositivo(
  valor: unknown,
  campo: string,
): number {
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

function fechaValida(valor: unknown): string {
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(valor)
  ) {
    throw new HttpError(
      400,
      "INVALID_DATE",
      "fechaInscripcion debe tener formato AAAA-MM-DD",
    );
  }

  const fecha = new Date(`${valor}T00:00:00.000Z`);

  if (
    !Number.isFinite(fecha.getTime()) ||
    fecha.toISOString().slice(0, 10) !== valor
  ) {
    throw new HttpError(
      400,
      "INVALID_DATE",
      "fechaInscripcion no es una fecha válida",
    );
  }

  return valor;
}

function estadoValido(valor: unknown): EstadoInscripcion {
  if (valor !== "activa" && valor !== "cancelada") {
    throw new HttpError(
      400,
      "INVALID_STATE",
      "estado debe ser activa o cancelada",
    );
  }

  return valor;
}

function validarDatos(
  entrada: Record<string, unknown>,
): DatosInscripcion {
  return {
    alumnoId: enteroPositivo(entrada.alumnoId, "alumnoId"),
    claseId: enteroPositivo(entrada.claseId, "claseId"),
    fechaInscripcion: fechaValida(entrada.fechaInscripcion),
    estado: estadoValido(entrada.estado),
  };
}

export function obtenerInscripcionPorId(
  inscripciones: readonly Inscripcion[],
  id: unknown,
): Inscripcion {
  const numero = leerId(id);

  const inscripcion = inscripciones.find(
    (item) => item.id === numero,
  );

  if (!inscripcion) {
    throw new HttpError(
      404,
      "ENROLLMENT_NOT_FOUND",
      "Inscripción no encontrada",
    );
  }

  return inscripcion;
}

function construirInscripcion(
  id: number,
  datos: DatosInscripcion,
  alumnos: readonly Alumno[],
  clases: readonly Clase[],
  inscripciones: readonly Inscripcion[],
): Inscripcion {
  const alumno = alumnos.find(
    (item) => item.id === datos.alumnoId,
  );

  if (!alumno) {
    throw new HttpError(
      400,
      "INVALID_ALUMNO",
      "El alumno indicado no existe",
    );
  }

  const clase = clases.find(
    (item) => item.id === datos.claseId,
  );

  if (!clase) {
    throw new HttpError(
      400,
      "INVALID_CLASE",
      "La clase indicada no existe",
    );
  }

  if (
    datos.estado === "activa" &&
    alumno.estado !== "activo"
  ) {
    throw new HttpError(
      409,
      "INACTIVE_STUDENT",
      "No se puede activar la inscripción de un alumno dado de baja",
    );
  }

  if (datos.fechaInscripcion < alumno.fechaAlta) {
    throw new HttpError(
      400,
      "INVALID_DATE",
      "La inscripción no puede ser anterior al alta del alumno",
    );
  }

  const duplicada = inscripciones.some(
    (item) =>
      item.id !== id &&
      item.alumno.id === datos.alumnoId &&
      item.clase.id === datos.claseId,
  );

  if (duplicada) {
    throw new HttpError(
      409,
      "DUPLICATE_ENROLLMENT",
      "Ya existe una inscripción de este alumno a esta clase; modificá la existente",
    );
  }

  return {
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
    fechaInscripcion: datos.fechaInscripcion,
    estado: datos.estado,
  };
}

// Calcula y valida todos los cambios antes de tocar los contadores.
// También permite trasladar una inscripción entre clases.
function actualizarCupos(
  clases: Clase[],
  anterior: Inscripcion | undefined,
  siguiente: Inscripcion | undefined,
): void {
  const cambios = new Map<number, number>();

  if (anterior?.estado === "activa") {
    cambios.set(anterior.clase.id, -1);
  }

  if (siguiente?.estado === "activa") {
    cambios.set(
      siguiente.clase.id,
      (cambios.get(siguiente.clase.id) ?? 0) + 1,
    );
  }

  const actualizaciones: {
    clase: Clase;
    ocupados: number;
  }[] = [];

  for (const [claseId, variacion] of cambios) {
    if (variacion === 0) continue;

    const clase = clases.find((item) => item.id === claseId);

    if (!clase) {
      throw new HttpError(
        409,
        "CLASS_NOT_AVAILABLE",
        "La clase de la inscripción ya no está disponible",
      );
    }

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

    actualizaciones.push({ clase, ocupados });
  }

  for (const { clase, ocupados } of actualizaciones) {
    clase.cuposOcupados = ocupados;
    clase.cuposDisponibles = clase.cupoMaximo - ocupados;
  }
}

export function crearInscripcion(
  inscripciones: Inscripcion[],
  alumnos: readonly Alumno[],
  clases: Clase[],
  body: unknown,
): Inscripcion {
  const datos = validarDatos(objeto(body));

  const id =
    inscripciones.reduce(
      (maximo, item) => Math.max(maximo, item.id),
      0,
    ) + 1;

  if (!Number.isSafeInteger(id)) {
    throw new Error("No se puede generar un ID seguro");
  }

  const nueva = construirInscripcion(
    id,
    datos,
    alumnos,
    clases,
    inscripciones,
  );

  actualizarCupos(clases, undefined, nueva);
  inscripciones.push(nueva);

  return nueva;
}

export function modificarInscripcion(
  inscripciones: Inscripcion[],
  alumnos: readonly Alumno[],
  clases: Clase[],
  id: unknown,
  body: unknown,
  parcial = false,
): Inscripcion {
  const actual = obtenerInscripcionPorId(inscripciones, id);
  const entrada = objeto(body);

  if (parcial && Object.keys(entrada).length === 0) {
    throw new HttpError(
      400,
      "INVALID_BODY",
      "Debés enviar al menos un campo para modificar",
    );
  }

  const datos = validarDatos(
    parcial
      ? {
          alumnoId: actual.alumno.id,
          claseId: actual.clase.id,
          fechaInscripcion: actual.fechaInscripcion,
          estado: actual.estado,
          ...entrada,
        }
      : entrada,
  );

  const modificada = construirInscripcion(
    actual.id,
    datos,
    alumnos,
    clases,
    inscripciones,
  );

  actualizarCupos(clases, actual, modificada);

  const indice = inscripciones.findIndex(
    (item) => item.id === actual.id,
  );

  inscripciones[indice] = modificada;

  return modificada;
}

export function eliminarInscripcion(
  inscripciones: Inscripcion[],
  clases: Clase[],
  id: unknown,
): void {
  const actual = obtenerInscripcionPorId(inscripciones, id);

  actualizarCupos(clases, actual, undefined);

  const indice = inscripciones.findIndex(
    (item) => item.id === actual.id,
  );

  inscripciones.splice(indice, 1);
}