process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { alcancePagosDeSesion, listarPagos } = require('../dist/services/pagos.js');
const app = require('../dist/app.js').default;
const pagosMock = require('../dist/mocks/pagos.json');
const alumnosMock = require('../dist/mocks/alumnos.json');

function pago(id, alumnoId, fechaPago, monto, medioPago) {
  return {
    id,
    cuota: {
      id: id + 10,
      periodo: fechaPago.slice(0, 7),
      alumno: { id: alumnoId, nombre: `Alumno ${alumnoId}`, apellido: 'Test' },
    },
    fechaPago,
    monto,
    medioPago,
    registradoPor: { id: 1, nombre: 'Ana Pérez' },
  };
}

const pagos = [
  pago(1, 1, '2026-10-05', 25000, 'efectivo'),
  pago(2, 2, '2026-10-01', 30000, 'debito'),
  pago(3, 1, '2026-10-03', 25000, 'transferencia'),
  pago(4, 3, '2026-10-01', 30000, 'credito'),
  pago(5, 2, '2026-10-02', 25000, 'efectivo'),
];

const ids = (resultado) => resultado.data.map((p) => p.id);

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

// --- Listado, orden y paginado ---

test('por defecto ordena por fechaPago ascendente (y por id si empatan)', () => {
  const resultado = listarPagos(pagos, {});

  assert.deepEqual(ids(resultado), [2, 4, 5, 3, 1]);
  assert.deepEqual(resultado.meta, { page: 1, limit: 10, total: 5, totalPages: 1 });
});

test('ordena por id, fechaPago y monto en ambos sentidos', () => {
  assert.deepEqual(
    ids(listarPagos(pagos, { sortBy: 'id', order: 'desc' })),
    [5, 4, 3, 2, 1],
  );
  assert.deepEqual(
    ids(listarPagos(pagos, { sortBy: 'fechaPago', order: 'desc' })),
    [1, 3, 5, 4, 2],
  );
  assert.deepEqual(
    ids(listarPagos(pagos, { sortBy: 'monto', order: 'desc' })),
    [4, 2, 5, 3, 1],
  );
});

test('pagina después de filtrar y ordenar', () => {
  const resultado = listarPagos(pagos, { sortBy: 'id', page: '2', limit: '2' });

  assert.deepEqual(ids(resultado), [3, 4]);
  assert.deepEqual(resultado.meta, { page: 2, limit: 2, total: 5, totalPages: 3 });

  const vacia = listarPagos(pagos, { page: '9', limit: '2' });
  assert.deepEqual(vacia.data, []);
  assert.equal(vacia.meta.total, 5);
});

test('filtra por alumnoId, fecha, rango desde/hasta y medioPago, combinables', () => {
  assert.deepEqual(ids(listarPagos(pagos, { alumnoId: '1', sortBy: 'id' })), [1, 3]);
  assert.deepEqual(ids(listarPagos(pagos, { fecha: '2026-10-01' })), [2, 4]);
  assert.deepEqual(
    ids(listarPagos(pagos, { desde: '2026-10-02', hasta: '2026-10-03', sortBy: 'id' })),
    [3, 5],
  );
  assert.deepEqual(ids(listarPagos(pagos, { medioPago: 'efectivo', sortBy: 'id' })), [1, 5]);
  assert.deepEqual(ids(listarPagos(pagos, { medioPago: 'DÉBITO' })), [2]);
  assert.deepEqual(
    ids(listarPagos(pagos, { alumnoId: '2', medioPago: 'efectivo', fecha: '2026-10-02' })),
    [5],
  );
});

test('parámetros inválidos dan 400', () => {
  for (const query of [
    { page: '0' },
    { limit: '500' },
    { sortBy: 'medioPago' },
    { order: 'arriba' },
    { alumnoId: 'abc' },
    { alumnoId: '-1' },
    { medioPago: 'cheque' },
    { fecha: '01/10/2026' },
    { fecha: '2026-02-30' },
    { desde: 'ayer' },
    { hasta: '2026-13-01' },
    { fecha: ['2026-10-01', '2026-10-02'] },
  ]) {
    assert.throws(() => listarPagos(pagos, query), errorHttp(400), JSON.stringify(query));
  }
});

test('no permite modificar el estado en memoria desde la respuesta', () => {
  const resultado = listarPagos(pagos, { sortBy: 'id' });

  resultado.data[0].cuota.alumno.nombre = 'Cambiado';
  assert.equal(pagos[0].cuota.alumno.nombre, 'Alumno 1');
});

// --- Permisos por perfil ---

test('el alumno solo ve sus pagos y recibe 403 si pide los de otro', () => {
  const alcance = { alumnoId: 1 };

  assert.deepEqual(ids(listarPagos(pagos, { sortBy: 'id' }, alcance)), [1, 3]);
  assert.deepEqual(ids(listarPagos(pagos, { alumnoId: '1', sortBy: 'id' }, alcance)), [1, 3]);
  assert.throws(() => listarPagos(pagos, { alumnoId: '2' }, alcance), errorHttp(403));
});

test('alcancePagosDeSesion arma el alcance según el perfil del usuario', () => {
  const alumnos = [{ id: 7, usuarioId: 11 }];
  const usuario = (id, perfil) => ({ id, nombre: 'X', email: 'x@mail.com', perfil, activo: true });

  assert.equal(alcancePagosDeSesion(usuario(1, 'Administración'), alumnos), undefined);
  assert.deepEqual(alcancePagosDeSesion(usuario(11, 'Alumno'), alumnos), { alumnoId: 7 });
  assert.deepEqual(alcancePagosDeSesion(usuario(99, 'Alumno'), alumnos), { alumnoId: 0 });
});

// --- Ruta HTTP ---

test('GET /api/v1/pagos responde según el contrato, filtros y perfil de sesión', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/pagos`;
  const token = (id) => jwt.sign({}, 'clave-de-prueba', { subject: String(id), expiresIn: '1h' });
  const pedir = (ruta, usuarioId) =>
    fetch(`${base}${ruta}`, {
      headers: usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {},
    });

  const alumno = alumnosMock.find((a) => a.usuarioId === 11);

  try {
    // Sin token -> 401
    let res = await pedir('');
    assert.equal(res.status, 401);

    // Profesor -> 403
    res = await pedir('', 101);
    assert.equal(res.status, 403);

    // Administración: ejemplo exacto del ticket
    res = await pedir('?page=1&limit=10&sortBy=id&order=desc', 1);
    let body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.length, 10);
    assert.equal(body.data[0].id, Math.max(...pagosMock.map((p) => p.id)));
    assert.deepEqual(body.meta, {
      page: 1,
      limit: 10,
      total: pagosMock.length,
      totalPages: Math.ceil(pagosMock.length / 10),
    });

    // Administración con filtros combinados
    res = await pedir('?alumnoId=1&medioPago=efectivo', 1);
    body = await res.json();
    assert.equal(res.status, 200);
    assert.ok(body.data.length > 0);
    assert.ok(body.data.every((p) => p.cuota.alumno.id === 1 && p.medioPago === 'efectivo'));

    // Alumno: solo sus propios pagos
    res = await pedir('?limit=100', 11);
    body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(
      body.meta.total,
      pagosMock.filter((p) => p.cuota.alumno.id === alumno.id).length,
    );
    assert.ok(body.data.every((p) => p.cuota.alumno.id === alumno.id));

    // Alumno pidiendo pagos de otro -> 403
    res = await pedir(`?alumnoId=${alumno.id + 1}`, 11);
    assert.equal(res.status, 403);

    // Parámetro inválido -> 400
    res = await pedir('?medioPago=cheque', 1);
    assert.equal(res.status, 400);
  } finally {
    servidor.close();
  }
});