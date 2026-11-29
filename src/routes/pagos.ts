import { Router } from 'express';
import { cuotas, pagos } from '../data/cuotas.js';
import { usuarios } from '../data/usuarios.js';
import { requerirSesion, verificarPerfil } from '../http/auth.js';
import { sendSuccess } from '../http/response.js';
import { crearPago, eliminarPago } from '../services/pagos-write.js';

const pagosRouter = Router();

pagosRouter.post('/', requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, ['Administración']);
  const pago = crearPago(pagos, cuotas, req.body, {
    id: usuario.id,
    nombre: usuario.nombre,
  });

  res.location(`/api/v1/pagos/${pago.id}`);

  return sendSuccess(res, pago, 201);
});

pagosRouter.delete('/:id', requerirSesion, (req, res) => {
  verificarPerfil(usuarios, res.locals.usuarioId, ['Administración']);
  eliminarPago(pagos, cuotas, req.params.id);

  return res.status(204).send();
});

export default pagosRouter;
