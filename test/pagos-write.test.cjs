process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const jwt = require('jsonwebtoken');

const { crearPago, eliminarPago } = require('../dist/services/pagos-write.js');
const app = require('../dist/app.js').default;

const cuotasMock = JSON.parse(fs.readFileSync('src/mocks/cuotas.json', 'utf8'));
const pagosMock = JSON.parse(fs.readFileSync('src/mocks/pagos.json', 'utf8'));

const HOY = '2026-11-29';
const ADMIN = { id: 1, nombre: 'Ana Pérez' };

function preparar() {
  return {
    pagos: structuredClone(pagosMock),
    cuotas: structuredClone(cuotasMock),
  };
}

function cuerpoValido() {
  // La cuota 1 en el mock está impaga y su monto es 25000.
  return {
    cuotaId: 1,
    monto: 25000,
    medioPago: 'efectivo',
    fechaPago: '2026-11-28',
  };
}

const token = (usuarioId) =>
  jwt.sign({}, 'clave-de-prueba', { subject: String(usuarioId), expiresIn: '1h' });

// --- ALTA (POST) ---

test('crearPago registra el pago, vincula la cuota y toma registradoPor de la sesión', () => {
  const { pagos, cuotas } = preparar();
  const idEsperado = Math.max(...pagos.map((p) => p.id)) + 1;

  const resultado = crearPago(pagos, cuotas, cuerpoValido(), ADMIN, HOY);

  assert.deepEqual(resultado, {
    id: idEsperado,
    cuota: {
      id: 1,
      periodo: '2026-08',
      alumno: { id: 1, nombre: 'Lucía', apellido: 'Gómez' },
    },
    fechaPago: '2026-11-28',
    monto: 25000,
    medioPago: 'efectivo',
    registradoPor: ADMIN,
  });

  assert.equal(pagos.length, pagosMock.length + 1);
  assert.deepEqual(cuotas[0].pago, {
    id: idEsperado,
    fechaPago: '2026-11-28',
    medioPago: 'efectivo',
  });
});

test('crearPago usa la fecha del día si no se envía fechaPago', () => {
  const { pagos, cuotas } = preparar();
  const { fechaPago, ...sinFecha } = cuerpoValido();
  assert.ok(fechaPago);

  const resultado = crearPago(pagos, cuotas, sinFecha, ADMIN, HOY);

  assert.equal(resultado.fechaPago, HOY);
  assert.equal(cuotas[0].pago.fechaPago, HOY);
});

test('crearPago rechaza campos obligatorios ausentes o datos inválidos con 400', () => {
  for (const campo of ['cuotaId', 'monto', 'medioPago']) {
    const { pagos, cuotas } = preparar();
    const cuerpo = cuerpoValido();
    delete cuerpo[campo];

    assert.throws(() => crearPago(pagos, cuotas, cuerpo, ADMIN, HOY), { status: 400 });
    assert.equal(pagos.length, pagosMock.length);
  }

  for (const invalido of [
    null,
    [],
    { ...cuerpoValido(), cuotaId: 9999 },
    { ...cuerpoValido(), cuotaId: '1' },
    { ...cuerpoValido(), monto: 24000 },
    { ...cuerpoValido(), monto: 0 },
    { ...cuerpoValido(), medioPago: 'cheque' },
    { ...cuerpoValido(), fechaPago: '2026-02-30' },
  ]) {
    const { pagos, cuotas } = preparar();
    assert.throws(() => crearPago(pagos, cuotas, invalido, ADMIN, HOY), { status: 400 });
    assert.equal(pagos.length, pagosMock.length);
    assert.equal(cuotas[0].pago, null);
  }
});

test('crearPago rechaza con 409 si la cuota ya tiene un pago registrado', () => {
  const { pagos, cuotas } = preparar();

  // La cuota 2 ya está pagada y su monto es 30000.
  assert.throws(
    () => crearPago(pagos, cuotas, { cuotaId: 2, monto: 30000, medioPago: 'debito' }, ADMIN, HOY),
    { status: 409, code: 'CUOTA_YA_PAGADA' },
  );
  assert.equal(pagos.length, pagosMock.length);
});

// --- BAJA (DELETE) ---

test('eliminarPago anula el pago y deja la cuota impaga nuevamente', () => {
  const { pagos, cuotas } = preparar();

  // El pago 1 corresponde a la cuota 2.
  eliminarPago(pagos, cuotas, '1');

  assert.equal(pagos.length, pagosMock.length - 1);
  assert.equal(
    pagos.some((p) => p.id === 1),
    false,
  );
  assert.equal(cuotas.find((c) => c.id === 2).pago, null);
});

test('eliminarPago devuelve 400 por ID inválido y 404 si no existe', () => {
  assert.throws(() => eliminarPago(preparar().pagos, preparar().cuotas, 'abc'), { status: 400 });
  assert.throws(() => eliminarPago(preparar().pagos, preparar().cuotas, '9999'), { status: 404 });
});

// --- ENDPOINTS HTTP ---

test('POST y DELETE /api/v1/pagos respetan contrato, permisos y actualizan la cuota', async () => {
  const servidor = app.listen(0);
  const baseApi = `http://localhost:${servidor.address().port}/api/v1`;
  let idPagoCreado;

  try {
    // Sin token -> 401
    let res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpoValido()),
    });
    assert.equal(res.status, 401);

    // Con perfil Alumno -> 403
    res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token(11)}`,
      },
      body: JSON.stringify(cuerpoValido()),
    });
    assert.equal(res.status, 403);

    // POST válido como Administración -> 201
    res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token(1)}`,
      },
      body: JSON.stringify(cuerpoValido()),
    });
    assert.equal(res.status, 201);
    const pago = (await res.json()).data;
    idPagoCreado = pago.id;
    assert.equal(res.headers.get('location'), `/api/v1/pagos/${idPagoCreado}`);
    assert.deepEqual(pago.registradoPor, ADMIN);

    // La cuota 1 ahora figura pagada en GET /cuotas/1
    res = await fetch(`${baseApi}/cuotas/1`);
    let cuota = (await res.json()).data;
    assert.equal(cuota.estado, 'pagada');
    assert.equal(cuota.pago.id, idPagoCreado);

    // DELETE con perfil Alumno -> 403
    res = await fetch(`${baseApi}/pagos/${idPagoCreado}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token(11)}` },
    });
    assert.equal(res.status, 403);

    // DELETE como Administración -> 204
    res = await fetch(`${baseApi}/pagos/${idPagoCreado}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token(1)}` },
    });
    assert.equal(res.status, 204);
    assert.equal(await res.text(), '');
    idPagoCreado = undefined;

    // La cuota 1 vuelve a quedar vencida y sin pago
    res = await fetch(`${baseApi}/cuotas/1`);
    cuota = (await res.json()).data;
    assert.equal(cuota.estado, 'vencida');
    assert.equal(cuota.pago, null);
  } finally {
    if (idPagoCreado) {
      await fetch(`${baseApi}/pagos/${idPagoCreado}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token(1)}` },
      });
    }
    servidor.close();
  }
});
