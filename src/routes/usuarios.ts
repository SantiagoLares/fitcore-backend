import { Router } from 'express';
import { sendPaginated, sendSuccess } from '../http/response.js';
import { requerirPerfil, requerirSesion } from '../http/auth.js';
import { usuarios } from '../data/usuarios.js';
import { listarUsuarios, obtenerUsuarioPorId } from '../services/usuarios.js';

const usuariosRouter = Router();

// Según el contrato, todas las rutas de Usuarios son solo para Administración.
usuariosRouter.use(requerirSesion, requerirPerfil(usuarios, 'Administración'));

usuariosRouter.get('/', (req, res) => {
  const result = listarUsuarios(usuarios, req.query);

  return sendPaginated(res, result);
});

usuariosRouter.get('/:id', (req, res) => {
  const usuario = obtenerUsuarioPorId(usuarios, req.params.id);

  return sendSuccess(res, usuario);
});

export default usuariosRouter;
