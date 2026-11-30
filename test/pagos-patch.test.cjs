process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const jwt = require('jsonwebtoken');

const { modificarPago } = require('../dist/services/pagos-write.js');
const app = require('../dist/app.js').default;

const cuotasMock = JSON.parse(fs.readFileSync('src/mocks/cuotas.json', 'utf8'));
const pagosMock = JSON.parse(fs.readFileSync('src/mocks/pagos.json', 'utf8'));

const ADMIN = 1;
const PROFESOR = 101;
const LUCIA = 11; // usuario con perfil Alumno

function preparar() {
  return {
    pagos: structuredClone(pagosMock),
    cuotas: structuredClone(cuotasMock),
  };
}

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

const token = (usuarioId) =>
  jwt.sign({}, 'clave-de-prueba', { subject: String(usuarioId), expiresIn: '1h' });

test('modificarPago corrige medio y fecha, y actualiza la copia de la cuota', () => {
  const { pagos, cuotas } = preparar();
  const original = pagos[0];
  const nuevoMedio = original.medioPago === 'efectivo' ? 'transferencia' : 'efectivo';

  const resultado = modificarPago(pagos, cuotas, String(original.id), {
    medioPago: nuevoMedio,
    fechaPago: '2026-11-28',
  });

  assert.equal(resultado.medioPago, nuevoMedio);
  assert.equal(resultado.fechaPago, '2026-11-28');
  // El monto, la cuota y quién lo registró no cambian.
  assert.equal(resultado.monto, original.monto);
  assert.deepEqual(resultado.cuota, original.cuota);
  assert.deepEqual(resultado.registradoPor, original.registradoPor);

  const cuota = cuotas.find((item) => item.id === original.cuota.id);
  assert.deepEqual(cuota.pago, {
    id: original.id,
    fechaPago: '2026-11-28',
    medioPago: nuevoMedio,
  });
});

test('modificarPago permite cambiar un solo campo', () => {
  const { pagos, cuotas } = preparar();
  const original = structuredClone(pagos[0]);

  const resultado = modificarPago(pagos, cuotas, String(original.id), {
    fechaPago: '2026-11-15',
  });

  assert.equal(resultado.fechaPago, '2026-11-15');
  assert.equal(resultado.medioPago, original.medioPago);
});

test('modificarPago valida el body (400) y el id (400 / 404)', () => {
  const { pagos, cuotas } = preparar();
  const id = String(pagos[0].id);
  const patch = (pagoId, body) => () => modificarPago(pagos, cuotas, pagoId, body);

  assert.throws(patch(id, null), errorHttp(400));
  assert.throws(patch(id, {}), errorHttp(400));
  assert.throws(patch(id, { monto: 1 }), errorHttp(400));
  assert.throws(patch(id, { medioPago: 'efectivo', cuotaId: 2 }), errorHttp(400));
  assert.throws(patch(id, { medioPago: 'cheque' }), errorHttp(400));
  assert.throws(patch(id, { fechaPago: '2026-02-30' }), errorHttp(400));
  assert.throws(patch('abc', { medioPago: 'efectivo' }), errorHttp(400));
  assert.throws(patch('999999', { medioPago: 'efectivo' }), errorHttp(404));
  assert.deepEqual(pagos, pagosMock);
});

test('PATCH /api/v1/pagos/:id: solo Administración y devuelve el pago completo', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/pagos`;
  const pago = pagosMock[0];
  const patch = (id, body, usuarioId) =>
    fetch(`${base}/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {}),
      },
      body: JSON.stringify(body),
    });

  try {
    assert.equal((await patch(pago.id, { medioPago: 'credito' })).status, 401);
    assert.equal((await patch(pago.id, { medioPago: 'credito' }, LUCIA)).status, 403);
    assert.equal((await patch(pago.id, { medioPago: 'credito' }, PROFESOR)).status, 403);
    assert.equal((await patch(999999, { medioPago: 'credito' }, ADMIN)).status, 404);
    assert.equal((await patch(pago.id, { monto: 1 }, ADMIN)).status, 400);

    const respuesta = await patch(
      pago.id,
      { medioPago: 'credito', fechaPago: '2026-11-20' },
      ADMIN,
    );
    assert.equal(respuesta.status, 200);
    const { data } = await respuesta.json();
    assert.equal(data.id, pago.id);
    assert.equal(data.medioPago, 'credito');
    assert.equal(data.fechaPago, '2026-11-20');
    assert.equal(data.monto, pago.monto);

    // La cuota muestra los datos corregidos del pago.
    const cuota = await fetch(
      `http://localhost:${servidor.address().port}/api/v1/cuotas/${pago.cuota.id}`,
    ).then((r) => r.json());
    assert.deepEqual(cuota.data.pago, {
      id: pago.id,
      fechaPago: '2026-11-20',
      medioPago: 'credito',
    });
  } finally {
    servidor.close();
  }
});
