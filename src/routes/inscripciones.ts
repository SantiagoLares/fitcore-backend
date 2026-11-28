import { Router } from "express";
import {
  alumnos,
  clases,
  inscripciones,
} from "../data/gimnasio.js";
import {
  queryList,
  readPagination,
} from "../http/list-query.js";
import {
  sendPaginated,
  sendSuccess,
} from "../http/response.js";
import {
  crearInscripcion,
  eliminarInscripcion,
  modificarInscripcion,
  obtenerInscripcionPorId,
} from "../services/inscripciones-write.js";

const inscripcionesRouter = Router();

inscripcionesRouter.get("/", (req, res) => {
  const pagination = readPagination({
    page: req.query.page,
    limit: req.query.limit,
  });

  const result = queryList(inscripciones, {
    ...pagination,
    compare: (a, b) => a.id - b.id,
  });

  return sendPaginated(res, result);
});

inscripcionesRouter.get("/:id", (req, res) => {
  const inscripcion = obtenerInscripcionPorId(
    inscripciones,
    req.params.id,
  );

  return sendSuccess(res, inscripcion);
});

inscripcionesRouter.post("/", (req, res) => {
  const inscripcion = crearInscripcion(
    inscripciones,
    alumnos,
    clases,
    req.body,
  );

  res.location(`/api/v1/inscripciones/${inscripcion.id}`);

  return sendSuccess(res, inscripcion, 201);
});

inscripcionesRouter.put("/:id", (req, res) => {
  const inscripcion = modificarInscripcion(
    inscripciones,
    alumnos,
    clases,
    req.params.id,
    req.body,
  );

  return sendSuccess(res, inscripcion);
});

inscripcionesRouter.patch("/:id", (req, res) => {
  const inscripcion = modificarInscripcion(
    inscripciones,
    alumnos,
    clases,
    req.params.id,
    req.body,
    true,
  );

  return sendSuccess(res, inscripcion);
});

inscripcionesRouter.delete("/:id", (req, res) => {
  eliminarInscripcion(
    inscripciones,
    clases,
    req.params.id,
  );

  return res.status(204).send();
});

export default inscripcionesRouter;