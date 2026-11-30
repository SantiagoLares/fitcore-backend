import { Router } from 'express';
import { cuotas, pagos } from '../data/cuotas.js';
import { alumnos } from '../data/inscripciones.js';
import { usuarios } from '../data/usuarios.js';
import { requerirSesion, verificarPerfil } from '../http/auth.js';
import { sendPaginated, sendSuccess } from '../http/response.js';
import { alcancePagosDeSesion, listarPagos, obtenerPagoPorId } from '../services/pagos.js';
import { crearPago, eliminarPago, modificarPago } from '../services/pagos-write.js';

const pagosRouter = Router();

pagosRouter.get('/', requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, ['Administración', 'Alumno']);
  const alcance = alcancePagosDeSesion(usuario, alumnos);
  const resultado = listarPagos(pagos, req.query, alcance);

  return sendPaginated(res, resultado);
});

pagosRouter.get('/:id', requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, ['Administración', 'Alumno']);
  const alcance = alcancePagosDeSesion(usuario, alumnos);
  const pago = obtenerPagoPorId(pagos, req.params.id, alcance);

  return sendSuccess(res, pago);
});

pagosRouter.post('/', requerirSesion, (req, res) => {
  const usuario = verificarPerfil(usuarios, res.locals.usuarioId, ['Administración']);
  const pago = crearPago(pagos, cuotas, req.body, {
    id: usuario.id,
    nombre: usuario.nombre,
  });

  res.location(`/api/v1/pagos/${pago.id}`);

  return sendSuccess(res, pago, 201);
});

// Corrige medioPago y/o fechaPago. Solo Administración, igual que registrar y anular.
pagosRouter.patch('/:id', requerirSesion, (req, res) => {
  verificarPerfil(usuarios, res.locals.usuarioId, ['Administración']);
  const pago = modificarPago(pagos, cuotas, req.params.id, req.body);

  return sendSuccess(res, pago);
});

pagosRouter.delete('/:id', requerirSesion, (req, res) => {
  verificarPerfil(usuarios, res.locals.usuarioId, ['Administración']);
  eliminarPago(pagos, cuotas, req.params.id);

  return res.status(204).send();
});

export default pagosRouter;
