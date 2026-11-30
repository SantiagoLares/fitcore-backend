import { Router } from "express";
import { clases } from "../data/clases.js";
import { alumnos, inscripciones } from "../data/inscripciones.js";
import { usuarios } from "../data/usuarios.js";
import profesoresMock from "../mocks/profesores.json";
import { sendPaginated, sendSuccess } from "../http/response.js";
import { requerirSesion, verificarPerfil } from "../http/auth.js";
import {
  alcanceDeSesion,
  listarInscripciones,
  verificarAlcance,
  verificarInscripcionPropia,
} from "../services/inscripciones.js";
import {
  cancelarInscripcion,
  crearInscripcion,
  modificarEstadoInscripcion,
  obtenerInscripcionPorId,
} from "../services/inscripciones-write.js";

const inscripcionesRouter = Router();

// Admin ve todas; Profesor, las de sus clases; Alumno, solo las suyas (contrato).
inscripcionesRouter.get("/", requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, [
    "Administración",
    "Profesor",
    "Alumno",
  ]);
  const alcance = alcanceDeSesion(usuario, alumnos, profesoresMock, clases);

  const resultado = listarInscripciones(inscripciones, req.query, alcance);

  return sendPaginated(res, resultado);
});

// Primero valida el id (400) y que exista (404); después, el permiso del perfil (403).
inscripcionesRouter.get("/:id", requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, [
    "Administración",
    "Profesor",
    "Alumno",
  ]);
  const inscripcion = obtenerInscripcionPorId(
    inscripciones,
    req.params.id,
  );

  verificarAlcance(
    inscripcion,
    alcanceDeSesion(usuario, alumnos, profesoresMock, clases),
  );

  // Copia, para que nadie modifique el estado en memoria desde la respuesta.
  return sendSuccess(res, structuredClone(inscripcion));
});

// Admin inscribe a cualquiera; Alumno, solo a sí mismo; Profesor no puede (contrato).
inscripcionesRouter.post("/", requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, [
    "Administración",
    "Alumno",
  ]);
  verificarInscripcionPropia(
    alcanceDeSesion(usuario, alumnos, profesoresMock, clases),
    req.body,
  );

  const { inscripcion, creada } = crearInscripcion(
    inscripciones,
    alumnos,
    clases,
    req.body,
  );

  if (creada) {
    res.location(`/api/v1/inscripciones/${inscripcion.id}`);
  }

  return sendSuccess(res, inscripcion, creada ? 201 : 200);
});

// Solo cambia el estado (activa o cancelada). Mismos permisos que el DELETE:
// Admin modifica cualquiera; Alumno, solo las suyas; Profesor no puede (contrato).
inscripcionesRouter.patch("/:id", requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, [
    "Administración",
    "Alumno",
  ]);

  verificarAlcance(
    obtenerInscripcionPorId(inscripciones, req.params.id),
    alcanceDeSesion(usuario, alumnos, profesoresMock, clases),
  );

  const inscripcion = modificarEstadoInscripcion(
    inscripciones,
    alumnos,
    clases,
    req.params.id,
    req.body,
  );

  return sendSuccess(res, structuredClone(inscripcion));
});

// Admin cancela cualquiera; Alumno, solo las suyas; Profesor no puede (contrato).
inscripcionesRouter.delete("/:id", requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, [
    "Administración",
    "Alumno",
  ]);

  verificarAlcance(
    obtenerInscripcionPorId(inscripciones, req.params.id),
    alcanceDeSesion(usuario, alumnos, profesoresMock, clases),
  );

  cancelarInscripcion(inscripciones, clases, req.params.id);

  return res.status(204).send();
});

export default inscripcionesRouter;