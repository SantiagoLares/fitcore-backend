import { Router } from 'express';
import { clases, horarios } from '../data/clases.js';
import { cuotas } from '../data/cuotas.js';
import { alumnos, inscripciones } from '../data/inscripciones.js';
import { usuarios } from '../data/usuarios.js';
import { requerirSesion, verificarPerfil } from '../http/auth.js';
import { sendSuccess } from '../http/response.js';
import profesoresMock from '../mocks/profesores.json';
import { obtenerDashboard } from '../services/dashboard.js';

const dashboardRouter = Router();

dashboardRouter.get('/', requerirSesion, (_req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, [
    'Administración',
    'Profesor',
    'Alumno',
  ]);

  const dashboard = obtenerDashboard(usuario, {
    alumnos,
    profesores: profesoresMock,
    clases,
    horarios,
    inscripciones,
    cuotas,
  });

  return sendSuccess(res, dashboard);
});

export default dashboardRouter;
