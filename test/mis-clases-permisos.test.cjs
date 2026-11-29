const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'clave-exclusiva-para-tests-mis-clases';

const moduloApp = require('../dist/app.js');
const app = moduloApp.default ?? moduloApp;

const { usuarios } = require('../dist/data/usuarios.js');
const { clases } = require('../dist/data/clases.js');
const profesores = require('../dist/mocks/profesores.json');

let server;
let base;
let profesor;
let headers;
let propia;
let ajena;

before(async () => {
  profesor = profesores.find((item) =>
    usuarios.some(
      (usuario) =>
        usuario.id === item.usuarioId &&
        usuario.activo &&
        usuario.perfil === 'Profesor',
    ) &&
    clases.some((clase) => clase.profesor.id === item.id),
  );

  assert.ok(profesor, 'Falta un profesor activo con clases para probar');

  propia = clases.find((clase) => clase.profesor.id === profesor.id);
  ajena = clases.find((clase) => clase.profesor.id !== profesor.id);

  assert.ok(ajena, 'Falta una clase de otro profesor para probar');

  const token = jwt.sign(
    {},
    process.env.JWT_SECRET,
    {
      subject: String(profesor.usuarioId),
      algorithm: 'HS256',
      expiresIn: '5m',
    },
  );

  headers = { Authorization: `Bearer ${token}` };

  server = await new Promise((resolve, reject) => {
    const instancia = app.listen(0, '127.0.0.1', () => {
      resolve(instancia);
    });
    instancia.once('error', reject);
  });

  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  if (!server) return;

  server.closeAllConnections();

  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

function consultar(ruta, encabezados = headers) {
  return fetch(`${base}${ruta}`, {
    headers: encabezados,
    signal: AbortSignal.timeout(10000),
  });
}

test('GET /clases exige una sesion', async () => {
  const respuesta = await consultar('/clases', {});
  assert.equal(respuesta.status, 401);
});

test('el profesor recibe solo sus clases en todas las paginas', async () => {
  const recibidas = [];
  let page = 1;

  while (true) {
    const respuesta = await consultar(`/clases?page=${page}&limit=2`);
    assert.equal(respuesta.status, 200);

    const resultado = await respuesta.json();
    recibidas.push(...resultado.data);

    const esperadas = clases.filter(
      (clase) => clase.profesor.id === profesor.id,
    );

    assert.equal(resultado.meta.total, esperadas.length);

    if (page >= resultado.meta.totalPages) break;
    page++;
  }

  assert.deepEqual(
    recibidas.map((clase) => clase.id).sort((a, b) => a - b),
    clases
      .filter((clase) => clase.profesor.id === profesor.id)
      .map((clase) => clase.id)
      .sort((a, b) => a - b),
  );
});

test('cambiar profesorId no permite listar clases ajenas', async () => {
  const respuesta = await consultar(
    `/clases?profesorId=${ajena.profesor.id}`,
  );

  assert.equal(respuesta.status, 200);

  const resultado = await respuesta.json();

  assert.deepEqual(resultado.data, []);
  assert.equal(resultado.meta.total, 0);
});

test('el profesor puede consultar el detalle de una clase propia', async () => {
  const respuesta = await consultar(`/clases/${propia.id}`);
  assert.equal(respuesta.status, 200);

  const resultado = await respuesta.json();

  assert.equal(resultado.data.id, propia.id);
  assert.equal(resultado.data.profesor.id, profesor.id);
  assert.ok(Array.isArray(resultado.data.horarios));
});

test('el detalle de una clase ajena devuelve 403', async () => {
  const respuesta = await consultar(`/clases/${ajena.id}`);
  assert.equal(respuesta.status, 403);

  assert.deepEqual(await respuesta.json(), {
    error: 'No tenés permiso para ver esta clase',
  });
});

test('el profesor no puede consultar inscripciones de una clase ajena', async () => {
  const respuesta = await consultar(
    `/inscripciones?claseId=${ajena.id}`,
  );

  assert.equal(respuesta.status, 403);
});