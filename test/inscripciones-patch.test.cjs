process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { modificarEstadoInscripcion } = require('../dist/services/inscripciones-write.js');
const app = require('../dist/app.js').default;
const inscripcionesMock = require('../dist/mocks/inscripciones.json');
const alumnosMock = require('../dist/mocks/alumnos.json');

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

// Datos propios para probar el servicio sin depender de los mocks.
function escenario({ estado = 'activa', alumnoEstado = 'activo', ocupados = 5, maximo = 10 } = {}) {
  const alumnos = [{ id: 1, nombre: 'Lucía', apellido: 'Gómez', estado: alumnoEstado }];
  const clases = [
    {
      id: 7,
      nombre: 'Funcional',
      cupoMaximo: maximo,
      cuposOcupados: ocupados,
      cuposDisponibles: maximo - ocupados,
    },
  ];
  const inscripciones = [
    {
      id: 3,
      alumno: { id: 1, nombre: 'Lucía', apellido: 'Gómez' },
      clase: { id: 7, nombre: 'Funcional' },
      fechaInscripcion: '2026-03-01',
      estado,
    },
  ];
  return { alumnos, clases, inscripciones };
}

test('PATCH a cancelada: cambia el estado y libera el cupo', () => {
  const { alumnos, clases, inscripciones } = escenario();

  const resultado = modificarEstadoInscripcion(inscripciones, alumnos, clases, '3', {
    estado: 'cancelada',
  });

  assert.equal(resultado.estado, 'cancelada');
  assert.equal(resultado.fechaInscripcion, '2026-03-01');
  assert.equal(clases[0].cuposOcupados, 4);
  assert.equal(clases[0].cuposDisponibles, 6);
});

test('PATCH a activa: reactiva, ocupa el cupo y pone la fecha del día', () => {
  const { alumnos, clases, inscripciones } = escenario({ estado: 'cancelada' });
  const hoy = new Date().toISOString().slice(0, 10);

  const resultado = modificarEstadoInscripcion(inscripciones, alumnos, clases, '3', {
    estado: 'activa',
  });

  assert.equal(resultado.estado, 'activa');
  assert.equal(resultado.fechaInscripcion, hoy);
  assert.equal(clases[0].cuposOcupados, 6);
  assert.equal(clases[0].cuposDisponibles, 4);
});

test('PATCH al mismo estado devuelve 409 y no cambia los cupos', () => {
  const { alumnos, clases, inscripciones } = escenario();

  assert.throws(
    () => modificarEstadoInscripcion(inscripciones, alumnos, clases, '3', { estado: 'activa' }),
    errorHttp(409),
  );
  assert.equal(clases[0].cuposOcupados, 5);
});

test('reactivar con la clase llena o con el alumno de baja devuelve 409', () => {
  const llena = escenario({ estado: 'cancelada', ocupados: 10 });
  assert.throws(
    () =>
      modificarEstadoInscripcion(llena.inscripciones, llena.alumnos, llena.clases, '3', {
        estado: 'activa',
      }),
    errorHttp(409),
  );
  assert.equal(llena.inscripciones[0].estado, 'cancelada');

  const baja = escenario({ estado: 'cancelada', alumnoEstado: 'baja' });
  assert.throws(
    () =>
      modificarEstadoInscripcion(baja.inscripciones, baja.alumnos, baja.clases, '3', {
        estado: 'activa',
      }),
    errorHttp(409),
  );
  assert.equal(baja.clases[0].cuposOcupados, 5);
});

test('PATCH valida el body (400) y el id (400 / 404)', () => {
  const { alumnos, clases, inscripciones } = escenario();
  const patch = (id, body) => () =>
    modificarEstadoInscripcion(inscripciones, alumnos, clases, id, body);

  assert.throws(patch('3', null), errorHttp(400));
  assert.throws(patch('3', ['cancelada']), errorHttp(400));
  assert.throws(patch('3', {}), errorHttp(400));
  assert.throws(patch('3', { estado: 'pausada' }), errorHttp(400));
  assert.throws(patch('3', { estado: 'cancelada', claseId: 2 }), errorHttp(400));
  assert.throws(patch('abc', { estado: 'cancelada' }), errorHttp(400));
  assert.throws(patch('999', { estado: 'cancelada' }), errorHttp(404));
  assert.equal(inscripciones[0].estado, 'activa');
});

test('PATCH /api/v1/inscripciones/:id aplica los permisos del contrato', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/inscripciones`;
  const token = (id) => jwt.sign({}, 'clave-de-prueba', { subject: String(id), expiresIn: '1h' });
  const patch = (id, body, usuarioId) =>
    fetch(`${base}/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {}),
      },
      body: JSON.stringify(body),
    });

  const ADMIN = 1;
  const PROFESOR = 101;
  const LUCIA = 11; // usuario de la alumna Lucía Gómez
  const alumnoDeLucia = alumnosMock.find((alumno) => alumno.usuarioId === LUCIA);
  const activas = inscripcionesMock.filter((i) => i.estado === 'activa');
  const propia = activas.find((i) => i.alumno.id === alumnoDeLucia.id);
  const ajena = activas.find((i) => i.alumno.id !== alumnoDeLucia.id);

  try {
    // Sin sesión → 401; Profesor → 403; alumno con una inscripción ajena → 403.
    assert.equal((await patch(ajena.id, { estado: 'cancelada' })).status, 401);
    assert.equal((await patch(ajena.id, { estado: 'cancelada' }, PROFESOR)).status, 403);
    assert.equal((await patch(ajena.id, { estado: 'cancelada' }, LUCIA)).status, 403);

    // Inexistente → 404; body inválido → 400.
    assert.equal((await patch(999999, { estado: 'cancelada' }, ADMIN)).status, 404);
    assert.equal((await patch(ajena.id, { estado: 'pausada' }, ADMIN)).status, 400);

    // El alumno cancela y reactiva la suya: 200 con la inscripción completa.
    const cancelada = await patch(propia.id, { estado: 'cancelada' }, LUCIA);
    assert.equal(cancelada.status, 200);
    const cuerpo = await cancelada.json();
    assert.equal(cuerpo.data.id, propia.id);
    assert.equal(cuerpo.data.estado, 'cancelada');

    assert.equal((await patch(propia.id, { estado: 'cancelada' }, LUCIA)).status, 409);

    const reactivada = await patch(propia.id, { estado: 'activa' }, LUCIA);
    assert.equal(reactivada.status, 200);
    assert.equal((await reactivada.json()).data.estado, 'activa');

    // Administración puede modificar cualquiera.
    const admin = await patch(ajena.id, { estado: 'cancelada' }, ADMIN);
    assert.equal(admin.status, 200);
    assert.equal((await admin.json()).data.estado, 'cancelada');
  } finally {
    servidor.close();
  }
});
