import { HttpError } from '../http/error-handler.js';
import type { Clase } from '../models/clase.js';
import type { Horario } from '../models/horario.js';

export function validarSuperposicion(
  horarios: readonly Horario[],
  clases: readonly Clase[],
  nuevoHorario: Omit<Horario, 'id'>,
  excluirId?: number,
): void {
  const clase = clases.find((clase) => clase.id === nuevoHorario.claseId);

  for (const horario of horarios) {
    if (horario.id === excluirId) {
      continue;
    }

    if (horario.diaSemana !== nuevoHorario.diaSemana) {
      continue;
    }

    const mismaClase = horario.claseId === nuevoHorario.claseId;

    const claseExistente = clases.find((clase) => clase.id === horario.claseId);

    const mismoProfesor =
      clase !== undefined &&
      claseExistente !== undefined &&
      clase.profesor.id === claseExistente.profesor.id;

    if (!mismaClase && !mismoProfesor) {
      continue;
    }

    const seSuperpone =
      nuevoHorario.horaInicio < horario.horaFin && nuevoHorario.horaFin > horario.horaInicio;

    if (seSuperpone) {
      throw new HttpError(
        409,
        'SCHEDULE_OVERLAP',
        mismaClase
          ? 'El horario se superpone con otro horario de la misma clase'
          : 'El horario se superpone con otro horario del mismo profesor',
      );
    }
  }
}
