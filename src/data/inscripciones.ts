import alumnosMock from "../mocks/alumnos.json";
import inscripcionesMock from "../mocks/inscripciones.json";
import type { Alumno } from "../models/alumno.js";
import type { Inscripcion } from "../models/inscripcion.js";

export const alumnos = structuredClone(alumnosMock) as Alumno[];

export const inscripciones = structuredClone(
  inscripcionesMock,
) as Inscripcion[];