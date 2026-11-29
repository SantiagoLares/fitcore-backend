import { Router } from 'express';
import { cuotas } from '../data/cuotas.js';
import { alumnos } from '../data/inscripciones.js';
import { sendPaginated, sendSuccess } from '../http/response.js';
import { listarCuotas, obtenerCuotaPorId } from '../services/cuotas.js';
import { crearCuota, eliminarCuota, modificarCuota } from '../services/cuotas-write.js';

const cuotasRouter = Router();

cuotasRouter.get('/', (req, res) => {
  const result = listarCuotas(cuotas, req.query);

  return sendPaginated(res, result);
});

cuotasRouter.get('/:id', (req, res) => {
  const cuota = obtenerCuotaPorId(cuotas, req.params.id);

  return sendSuccess(res, cuota);
});

cuotasRouter.post('/', (req, res) => {
  const cuota = crearCuota(cuotas, alumnos, req.body);

  res.location(`/api/v1/cuotas/${cuota.id}`);

  return sendSuccess(res, cuota, 201);
});

cuotasRouter.put('/:id', (req, res) => {
  const cuota = modificarCuota(cuotas, req.params.id, req.body);

  return sendSuccess(res, cuota);
});

cuotasRouter.delete('/:id', (req, res) => {
  eliminarCuota(cuotas, req.params.id);

  return res.status(204).send();
});

export default cuotasRouter;
