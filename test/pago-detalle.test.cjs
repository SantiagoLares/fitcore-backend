process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { obtenerPagoPorId } = require('../dist/services/pagos.js');
const app = require('../dist/app.js').default;
const pagosMock = require('../dist/mocks/pagos.json');
const alumnosMock = require('../dist/mocks/alumnos.json');

const pagos = [
  {
    id: 1,
    cuota: {
      id: 2,
      periodo: '2026-08',
      alumno: { id: 2, nombre: 'Martín', apellido: 'Fernández' },
    },
    fechaPago: '2026-08-03',
    monto: 30000,
    medioPago: 'debito',
    registradoPor: { id: 1, nombre: 'Ana Pérez' },
  },
  {
    id: 55,
    cuota: {
      id: 60,
      periodo: '2026-10',
      alumno: { id: 1, nombre: 'Lucía', apellido: 'Gómez' },
    },
    fechaPago: '2026-10-06',
    monto: 25000,
    medioPago: 'efectivo',
    registradoPor: { id: 1, nombre: 'Ana Pérez' },
  },
];

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

// --- Servicio ---

test('devuelve el pago con todos sus atributos', () => {
  const resultado = obtenerPagoPorId(pagos, '1');

  assert.deepEqual(resultado, pagos[0]);
  assert.deepEqual(Object.keys(resultado), [
    'id',
    'cuota',
    'fechaPago',
    'monto',
    'medioPago',
    'registradoPor',
  ]);
});

test('devuelve 400 para IDs inválidos', () => {
  for (const id of ['abc', '0', '-1', '1.5', '01', '', undefined, '9007199254740992']) {
    assert.throws(() => obtenerPagoPorId(pagos, id), errorHttp(400), String(id));
  }
});

test('devuelve 404 si el pago no existe', () => {
  assert.throws(() => obtenerPagoPorId(pagos, '999999'), {
    status: 404,
    code: 'PAGO_NOT_FOUND',
  });
});

test('el alumno solo puede ver sus propios pagos y recibe 403 por uno ajeno', () => {
  assert.equal(obtenerPagoPorId(pagos, '55', { alumnoId: 1 }).id, 55);
  assert.throws(() => obtenerPagoPorId(pagos, '1', { alumnoId: 1 }), errorHttp(403));
});

test('no permite modificar el estado en memoria desde la respuesta', () => {
  const resultado = obtenerPagoPorId(pagos, '1');

  resultado.cuota.alumno.nombre = 'Cambiado';
  assert.equal(pagos[0].cuota.alumno.nombre, 'Martín');
});

// --- Ruta HTTP ---

test('GET /api/v1/pagos/:id responde según el contrato y el perfil de la sesión', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/pagos`;
  const token = (id) => jwt.sign({}, 'clave-de-prueba', { subject: String(id), expiresIn: '1h' });
  const pedir = (ruta, usuarioId) =>
    fetch(`${base}${ruta}`, {
      headers: usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {},
    });

  const lucia = alumnosMock.find((a) => a.usuarioId === 11);
  const pagoPropio = pagosMock.find((p) => p.cuota.alumno.id === lucia.id);
  const pagoAjeno = pagosMock.find((p) => p.cuota.alumno.id !== lucia.id);

  try {
    // Sin token -> 401
    let res = await pedir(`/${pagoPropio.id}`);
    assert.equal(res.status, 401);

    // Usuario inactivo -> 401
    res = await pedir(`/${pagoPropio.id}`, 13);
    assert.equal(res.status, 401);

    // Profesor -> 403
    res = await pedir(`/${pagoPropio.id}`, 101);
    assert.equal(res.status, 403);

    // Administración: puede ver cualquier pago con todos sus atributos
    res = await pedir(`/${pagoAjeno.id}`, 1);
    let body = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(body, { data: pagoAjeno });

    // ID inválido -> 400
    res = await pedir('/abc', 1);
    assert.equal(res.status, 400);
    assert.equal(typeof (await res.json()).error, 'string');

    // Pago inexistente -> 404
    res = await pedir('/999999', 1);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Pago no encontrado' });

    // Alumno: el suyo sí (200), el de otro no (403)
    res = await pedir(`/${pagoPropio.id}`, 11);
    body = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(body, { data: pagoPropio });

    res = await pedir(`/${pagoAjeno.id}`, 11);
    assert.equal(res.status, 403);
    assert.equal(typeof (await res.json()).error, 'string');
  } finally {
    servidor.close();
  }
});
