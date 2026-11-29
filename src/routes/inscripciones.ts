import { Router } from "express";
import { clases } from "../data/clases.js";
import { alumnos, inscripciones } from "../data/inscripciones.js";
import { sendPaginated, sendSuccess } from "../http/response.js";
import {
  cancelarInscripcion,
  crearInscripcion,
  listarInscripciones,
  obtenerInscripcionPorId,
} from "../services/inscripciones-write.js";

const inscripcionesRouter = Router();

inscripcionesRouter.get("/", (req, res) => {
  const resultado = listarInscripciones(inscripciones, req.query);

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