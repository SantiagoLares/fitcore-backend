process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { alcanceDeSesion, listarInscripciones } = require('../dist/services/inscripciones.js');
const app = require('../dist/app.js').default;
const inscripcionesMock = require('../dist/mocks/inscripciones.json');
const alumnosMock = require('../dist/mocks/alumnos.json');
const profesoresMock = require('../dist/mocks/profesores.json');
const clasesMock = require('../dist/mocks/clases.json');

function inscripcion(id, alumnoId, claseId, fechaInscripcion, estado = 'activa') {
  return {
    id,
    alumno: { id: alumnoId, nombre: `Alumno ${alumnoId}`, apellido: 'Test' },
    clase: { id: claseId, nombre: `Clase ${claseId}` },
    fechaInscripcion,
    estado,
  };
}

const inscripciones = [
  inscripcion(1, 1, 10, '2026-10-05'),
  inscripcion(2, 2, 10, '2026-10-01'),
  inscripcion(3, 1, 20, '2026-10-03', 'cancelada'),
  inscripcion(4, 3, 20, '2026-10-01'),
  inscripcion(5, 2, 30, '2026-10-02'),
];

const ids = (resultado) => resultado.data.map((i) => i.id);

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

// Listado

test('por defecto ordena por fechaInscripcion ascendente (y por id si empatan)', () => {
  const resultado = listarInscripciones(inscripciones, {});

  assert.deepEqual(ids(resultado), [2, 4, 5, 3, 1]);
  assert.deepEqual(resultado.meta, { page: 1, limit: 10, total: 5, totalPages: 1 });
});

test('ordena por id o por fecha en ambos sentidos', () => {
  assert.deepEqual(
    ids(listarInscripciones(inscripciones, { sortBy: 'id', order: 'desc' })),
    [5, 4, 3, 2, 1],
  );
  assert.deepEqual(ids(listarInscripciones(inscripciones, { order: 'desc' })), [1, 3, 5, 4, 2]);
});

test('pagina después de filtrar y ordenar', () => {
  const resultado = listarInscripciones(inscripciones, { sortBy: 'id', page: '2', limit: '2' });

  assert.deepEqual(ids(resultado), [3, 4]);
  assert.deepEqual(resultado.meta, { page: 2, limit: 2, total: 5, totalPages: 3 });

  const vacia = listarInscripciones(inscripciones, { page: '9', limit: '2' });
  assert.deepEqual(vacia.data, []);
  assert.equal(vacia.meta.total, 5);
});

test('filtra por alumnoId, claseId, estado y fecha, combinables', () => {
  assert.deepEqual(
    ids(listarInscripciones(inscripciones, { alumnoId: '1', sortBy: 'id' })),
    [1, 3],
  );
  assert.deepEqual(
    ids(listarInscripciones(inscripciones, { claseId: '20', sortBy: 'id' })),
    [3, 4],
  );
  assert.deepEqual(ids(listarInscripciones(inscripciones, { estado: 'cancelada' })), [3]);
  assert.deepEqual(ids(listarInscripciones(inscripciones, { fecha: '2026-10-01' })), [2, 4]);
  assert.deepEqual(
    ids(
      listarInscripciones(inscripciones, { claseId: '10', fecha: '2026-10-01', estado: 'activa' }),
    ),
    [2],
  );
});

test('parámetros inválidos dan 400', () => {
  for (const query of [
    { page: '0' },
    { limit: '500' },
    { sortBy: 'estado' },
    { order: 'arriba' },
    { alumnoId: 'abc' },
    { claseId: '-1' },
    { estado: 'pendiente' },
    { fecha: '01/10/2026' },
    { fecha: '2026-02-30' },
    { fecha: ['2026-10-01', '2026-10-02'] },
  ]) {
    assert.throws(
      () => listarInscripciones(inscripciones, query),
      errorHttp(400),
      JSON.stringify(query),
    );
  }
});

test('no permite modificar el estado en memoria desde la respuesta', () => {
  const resultado = listarInscripciones(inscripciones, { sortBy: 'id' });

  resultado.data[0].alumno.nombre = 'Cambiado';
  assert.equal(inscripciones[0].alumno.nombre, 'Alumno 1');
});

// Permisos por perfil

test('el alumno solo ve sus inscripciones y no puede pedir las de otro', () => {
  const alcance = { alumnoId: 1 };

  assert.deepEqual(ids(listarInscripciones(inscripciones, { sortBy: 'id' }, alcance)), [1, 3]);
  assert.deepEqual(
    ids(listarInscripciones(inscripciones, { alumnoId: '1', sortBy: 'id' }, alcance)),
    [1, 3],
  );
  assert.throws(
    () => listarInscripciones(inscripciones, { alumnoId: '2' }, alcance),
    errorHttp(403),
  );
});

test('el profesor solo ve las inscripciones a sus clases', () => {
  const alcance = { claseIds: new Set([10, 30]) };

  assert.deepEqual(ids(listarInscripciones(inscripciones, { sortBy: 'id' }, alcance)), [1, 2, 5]);
  assert.deepEqual(ids(listarInscripciones(inscripciones, { claseId: '30' }, alcance)), [5]);
  assert.throws(
    () => listarInscripciones(inscripciones, { claseId: '20' }, alcance),
    errorHttp(403),
  );
});

test('alcanceDeSesion arma el alcance según el perfil del usuario', () => {
  const alumnos = [{ id: 7, usuarioId: 11 }];
  const profesores = [{ id: 3, usuarioId: 101 }];
  const clases = [
    { id: 10, profesor: { id: 3 } },
    { id: 20, profesor: { id: 4 } },
  ];
  const usuario = (id, perfil) => ({ id, nombre: 'X', email: 'x@mail.com', perfil, activo: true });

  assert.equal(
    alcanceDeSesion(usuario(1, 'Administración'), alumnos, profesores, clases),
    undefined,
  );
  assert.deepEqual(alcanceDeSesion(usuario(11, 'Alumno'), alumnos, profesores, clases), {
    alumnoId: 7,
  });
  assert.deepEqual(
    [...alcanceDeSesion(usuario(101, 'Profesor'), alumnos, profesores, clases).claseIds],
    [10],
  );
  // Sin alumno o profesor asociado no ve ninguna inscripción.
  assert.deepEqual(alcanceDeSesion(usuario(99, 'Alumno'), alumnos, profesores, clases), {
    alumnoId: 0,
  });
  assert.equal(
    alcanceDeSesion(usuario(98, 'Profesor'), alumnos, profesores, clases).claseIds.size,
    0,
  );
});

// Ruta HTTP

test('GET /api/v1/inscripciones responde según el contrato y el perfil de la sesión', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/inscripciones`;
  const token = (id) => jwt.sign({}, 'clave-de-prueba', { subject: String(id), expiresIn: '1h' });
  const pedir = (ruta, usuarioId) =>
    fetch(`${base}${ruta}`, {
      headers: usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {},
    });

  const alumno = alumnosMock.find((a) => a.usuarioId === 11);
  const profesor = profesoresMock.find((p) => p.usuarioId === 101);
  const clasesProfesor = new Set(
    clasesMock.filter((c) => c.profesor.id === profesor.id).map((c) => c.id),
  );

  try {
    let res = await pedir('');
    assert.equal(res.status, 401);

    // Administración: todas, con el ejemplo del ticket.
    res = await pedir('?page=1&limit=10&sortBy=id&order=desc', 1);
    let body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.length, 10);
    assert.equal(body.data[0].id, Math.max(...inscripcionesMock.map((i) => i.id)));
    assert.equal(body.meta.total, inscripcionesMock.length);

    // Alumno: solo las suyas.
    res = await pedir('?limit=100', 11);
    body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(
      body.meta.total,
      inscripcionesMock.filter((i) => i.alumno.id === alumno.id).length,
    );
    assert.ok(body.data.every((i) => i.alumno.id === alumno.id));

    res = await pedir(`?alumnoId=${alumno.id + 1}`, 11);
    assert.equal(res.status, 403);

    // Profesor: solo las de sus clases.
    res = await pedir('?limit=100', 101);
    body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(
      body.meta.total,
      inscripcionesMock.filter((i) => clasesProfesor.has(i.clase.id)).length,
    );
    assert.ok(body.data.every((i) => clasesProfesor.has(i.clase.id)));

    const claseAjena = clasesMock.find((c) => !clasesProfesor.has(c.id));
    res = await pedir(`?claseId=${claseAjena.id}`, 101);
    assert.equal(res.status, 403);

    res = await pedir('?fecha=ayer', 1);
    assert.equal(res.status, 400);
  } finally {
    servidor.close();
  }
});
