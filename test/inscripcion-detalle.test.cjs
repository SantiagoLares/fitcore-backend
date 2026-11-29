process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { verificarAlcance } = require('../dist/services/inscripciones.js');
const app = require('../dist/app.js').default;
const inscripcionesMock = require('../dist/mocks/inscripciones.json');
const alumnosMock = require('../dist/mocks/alumnos.json');
const profesoresMock = require('../dist/mocks/profesores.json');
const clasesMock = require('../dist/mocks/clases.json');

const inscripcion = {
  id: 5,
  alumno: { id: 1, nombre: 'Lucía', apellido: 'Gómez' },
  clase: { id: 10, nombre: 'Funcional' },
  fechaInscripcion: '2026-10-01',
  estado: 'activa',
};

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

// Alcance por perfil

test('Administración puede ver cualquier inscripción', () => {
  assert.doesNotThrow(() => verificarAlcance(inscripcion, undefined));
});

test('el alumno solo puede ver sus propias inscripciones', () => {
  assert.doesNotThrow(() => verificarAlcance(inscripcion, { alumnoId: 1 }));
  assert.throws(() => verificarAlcance(inscripcion, { alumnoId: 2 }), errorHttp(403));
});

test('el profesor solo puede ver inscripciones a sus clases', () => {
  assert.doesNotThrow(() => verificarAlcance(inscripcion, { claseIds: new Set([10, 11]) }));
  assert.throws(() => verificarAlcance(inscripcion, { claseIds: new Set([20]) }), errorHttp(403));
  assert.throws(() => verificarAlcance(inscripcion, { claseIds: new Set() }), errorHttp(403));
});

// Ruta HTTP

test('GET /api/v1/inscripciones/:id responde según el contrato y el perfil de la sesión', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/inscripciones`;
  const token = (id) => jwt.sign({}, 'clave-de-prueba', { subject: String(id), expiresIn: '1h' });
  const pedir = (ruta, usuarioId) =>
    fetch(`${base}${ruta}`, {
      headers: usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {},
    });

  const alumno = alumnosMock.find((a) => a.usuarioId === 11);
  const deAlumno = inscripcionesMock.find((i) => i.alumno.id === alumno.id);
  const deOtroAlumno = inscripcionesMock.find((i) => i.alumno.id !== alumno.id);

  const profesor = profesoresMock.find((p) => p.usuarioId === 101);
  const clasesProfesor = new Set(
    clasesMock.filter((c) => c.profesor.id === profesor.id).map((c) => c.id),
  );
  const deSuClase = inscripcionesMock.find((i) => clasesProfesor.has(i.clase.id));
  const deOtraClase = inscripcionesMock.find((i) => !clasesProfesor.has(i.clase.id));

  try {
    let res = await pedir(`/${deAlumno.id}`);
    assert.equal(res.status, 401);

    // Administración: cualquiera, con todos los atributos.
    res = await pedir(`/${deOtroAlumno.id}`, 1);
    let body = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(body, { data: deOtroAlumno });
    assert.deepEqual(Object.keys(body.data), [
      'id',
      'alumno',
      'clase',
      'fechaInscripcion',
      'estado',
    ]);

    res = await pedir('/abc', 1);
    assert.equal(res.status, 400);

    res = await pedir('/999999', 1);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Inscripción no encontrada' });

    // Alumno: la suya sí, la de otro no.
    res = await pedir(`/${deAlumno.id}`, 11);
    body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.alumno.id, alumno.id);

    res = await pedir(`/${deOtroAlumno.id}`, 11);
    assert.equal(res.status, 403);
    assert.equal(typeof (await res.json()).error, 'string');

    // Profesor: las de sus clases sí, las de otras no.
    res = await pedir(`/${deSuClase.id}`, 101);
    assert.equal(res.status, 200);

    res = await pedir(`/${deOtraClase.id}`, 101);
    assert.equal(res.status, 403);
  } finally {
    servidor.close();
  }
});
