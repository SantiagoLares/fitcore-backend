import { Router } from 'express';
import { sendPaginated, sendSuccess } from '../http/response.js';
import { requerirPerfil, requerirSesion } from '../http/auth.js';
import { credenciales, usuarios } from '../data/usuarios.js';
import { listarUsuarios, obtenerUsuarioPorId } from '../services/usuarios.js';
import {
  cambiarPerfil,
  crearUsuario,
  darDeBajaUsuario,
  modificarUsuario,
} from '../services/usuarios-write.js';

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

usuariosRouter.post('/', (req, res) => {
  const usuario = crearUsuario(usuarios, credenciales, req.body);

  res.location(`/api/v1/usuarios/${usuario.id}`);

  return sendSuccess(res, usuario, 201);
});

usuariosRouter.put('/:id', (req, res) => {
  const usuario = modificarUsuario(
    usuarios,
    credenciales,
    res.locals.usuarioId,
    req.params.id,
    req.body,
  );

  return sendSuccess(res, usuario);
});

usuariosRouter.patch('/:id/perfil', (req, res) => {
  const usuario = cambiarPerfil(usuarios, res.locals.usuarioId, req.params.id, req.body);

  return sendSuccess(res, usuario);
});

usuariosRouter.delete('/:id', (req, res) => {
  darDeBajaUsuario(usuarios, res.locals.usuarioId, req.params.id);

  return res.status(204).send();
});

export default usuariosRouter;
