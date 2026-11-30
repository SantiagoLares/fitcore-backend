import { Router } from 'express';
import { sendPaginated, sendSuccess } from '../http/response.js';
import { HttpError } from '../http/error-handler.js';
import { requerirSesion, verificarPerfil } from '../http/auth.js';
import {
  listarClases,
  obtenerClasePorId,
} from '../services/clases.js';
import {
  crearClase,
  modificarClase,
  eliminarClase,
} from '../services/clases-write.js';
import type { ClaseProfesor } from '../models/clase.js';
import { clases, horarios } from '../data/clases.js';
import { usuarios } from '../data/usuarios.js';
import profesoresMock from '../mocks/profesores.json';

const profesores: ClaseProfesor[] = [
  ...new Map(
    clases.map((clase) => [
      clase.profesor.id,
      { ...clase.profesor },
    ]),
  ).values(),
];

const clasesRouter = Router();

clasesRouter.get('/', requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, [
    'Administración',
    'Profesor',
    'Alumno',
  ]);

  const profesor = profesoresMock.find(
    (item) => item.usuarioId === usuario.id,
  );

  // Restringe las clases antes de filtrar, ordenar y paginar.
  const visibles =
    usuario.perfil === 'Profesor'
      ? clases.filter(
          (clase) => profesor && clase.profesor.id === profesor.id,
        )
      : clases;

  return sendPaginated(
    res,
    listarClases(visibles, horarios, req.query),
  );
});

clasesRouter.get('/:id', requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, [
    'Administración',
    'Profesor',
    'Alumno',
  ]);

  const clase = obtenerClasePorId(clases, horarios, req.params.id);

  if (usuario.perfil === 'Profesor') {
    const profesor = profesoresMock.find(
      (item) => item.usuarioId === usuario.id,
    );

    if (!profesor || clase.profesor.id !== profesor.id) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'No tenés permiso para ver esta clase',
      );
    }
  }

  return sendSuccess(res, clase);
});

clasesRouter.post('/', (req, res) => {
  const clase = crearClase(clases, horarios, profesores, req.body);

  res.location(`/api/v1/clases/${clase.id}`);

  return sendSuccess(res, clase, 201);
});

clasesRouter.put('/:id', (req, res) => {
  const clase = modificarClase(
    clases,
    profesores,
    req.params.id,
    req.body,
  );

  return sendSuccess(res, clase);
});

clasesRouter.delete('/:id', (req, res) => {
  eliminarClase(clases, horarios, req.params.id);

  return res.status(204).send();
});

export default clasesRouter;