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
} from "../services/inscripciones.js";
import {
  cancelarInscripcion,
  crearInscripcion,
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

inscripcionesRouter.get("/:id", (req, res) => {
  const inscripcion = obtenerInscripcionPorId(
    inscripciones,
    req.params.id,
  );

  return sendSuccess(res, inscripcion);
});

inscripcionesRouter.post("/", (req, res) => {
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

inscripcionesRouter.delete("/:id", (req, res) => {
  cancelarInscripcion(inscripciones, clases, req.params.id);

  return res.status(204).send();
});

export default inscripcionesRouter;