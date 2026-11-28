import alumnosMock from "../mocks/alumnos.json";
import clasesMock from "../mocks/clases.json";
import horariosMock from "../mocks/horarios.json";
import inscripcionesMock from "../mocks/inscripciones.json";

import type { Alumno } from "../models/alumno.js";
import type { Clase, ClaseProfesor } from "../models/clase.js";
import type { Horario } from "../models/horario.js";
import type { Inscripcion } from "../models/inscripcion.js";

// Estado compartido en memoria.
// Los cambios se pierden al reiniciar el servidor.
export const alumnos = structuredClone(alumnosMock) as Alumno[];
export const clases = structuredClone(clasesMock) as Clase[];
export const horarios = structuredClone(horariosMock) as Horario[];
export const inscripciones = structuredClone(
  inscripcionesMock,
) as Inscripcion[];

// Conserva la fuente temporal de profesores utilizada por Clases.
export const profesores: ClaseProfesor[] = [
  ...new Map(
    clases.map((clase) => [
      clase.profesor.id,
      { ...clase.profesor },
    ]),
  ).values(),
];