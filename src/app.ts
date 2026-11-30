import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { sendSuccess } from './http/response.js';
import { errorHandler, notFound } from './http/error-handler.js';
import authRouter from './routes/auth.js';
import alumnosRouter from './routes/alumnos.js';
import clasesRouter from './routes/clases.js';
import cuotasRouter from './routes/cuotas.js';
import horariosRouter from './routes/horarios.js';
import inscripcionesRouter from './routes/inscripciones.js';
import profesoresRouter from './routes/profesores.js';
import usuariosRouter from './routes/usuarios.js';
import pagosRouter from './routes/pagos.js';
import dashboardRouter from './routes/dashboard.js';

const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  }),
);

app.use(express.json());

const apiRouter = express.Router();

apiRouter.get('/health', (_req, res) => {
  return sendSuccess(res, {
    status: 'ok',
    service: 'fitcore-backend',
  });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/alumnos', alumnosRouter);
apiRouter.use('/clases', clasesRouter);
apiRouter.use('/cuotas', cuotasRouter);
apiRouter.use('/horarios', horariosRouter);
apiRouter.use('/inscripciones', inscripcionesRouter);
apiRouter.use('/profesores', profesoresRouter);
apiRouter.use('/usuarios', usuariosRouter);
apiRouter.use('/pagos', pagosRouter);
apiRouter.use('/dashboard', dashboardRouter);

app.use('/api/v1', apiRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
