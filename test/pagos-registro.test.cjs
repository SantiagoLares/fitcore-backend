process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const { calcularEstado } = require('../dist/services/cuotas.js');
const { crearPago } = require('../dist/services/pagos-write.js');
const app = require('../dist/app.js').default;

const HOY = '2026-11-30';
const ADMIN_ANA = { id: 1, nombre: 'Ana Pérez' };
const ADMIN_CARLOS = { id: 2, nombre: 'Carlos Ruiz' };

const token = (usuarioId) =>
  jwt.sign({}, 'clave-de-prueba', { subject: String(usuarioId), expiresIn: '1h' });

function cuotaImpaga(id = 1, monto = 28500) {
  return {
    id,
    alumno: { id: 1, nombre: 'Lucía', apellido: 'Gómez' },
    periodo: '2026-11',
    monto,
    fechaVencimiento: '2026-11-10',
    pago: null,
  };
}

// --- Reglas de registro de pago ---

test('registrar pago guarda fecha, monto, medio y usuario, y pasa la cuota a pagada', () => {
  const cuotas = [cuotaImpaga(10, 28500)];
  const pagos = [];

  const pago = crearPago(
    pagos,
    cuotas,
    {
      id: 999,
      cuotaId: 10,
      monto: 28500,
      medioPago: 'transferencia',
      fechaPago: '2026-11-28',
      registradoPor: { id: 99, nombre: 'Usuario Falso' },
    },
    ADMIN_CARLOS,
    HOY,
  );

  assert.deepEqual(pago, {
    id: 1,
    cuota: {
      id: 10,
      periodo: '2026-11',
      alumno: { id: 1, nombre: 'Lucía', apellido: 'Gómez' },
    },
    fechaPago: '2026-11-28',
    monto: 28500,
    medioPago: 'transferencia',
    registradoPor: ADMIN_CARLOS,
  });

  assert.equal(pagos.length, 1);
  assert.deepEqual(cuotas[0].pago, {
    id: 1,
    fechaPago: '2026-11-28',
    medioPago: 'transferencia',
  });
  assert.equal(calcularEstado(cuotas[0], HOY), 'pagada');
});

test('si no se envía fechaPago usa la fecha del día tanto en el pago como en la cuota', () => {
  const cuotas = [cuotaImpaga(11, 25000)];
  const pagos = [];

  const pago = crearPago(
    pagos,
    cuotas,
    { cuotaId: 11, monto: 25000, medioPago: 'efectivo' },
    ADMIN_ANA,
    HOY,
  );

  assert.equal(pago.fechaPago, HOY);
  assert.equal(cuotas[0].pago.fechaPago, HOY);
  assert.deepEqual(pago.registradoPor, ADMIN_ANA);
});

test('evita pago doble con 409 aunque cambien el medio de pago o el monto, sin mutar datos', () => {
  const cuotas = [cuotaImpaga(12, 30000)];
  const pagos = [];

  crearPago(
    pagos,
    cuotas,
    { cuotaId: 12, monto: 30000, medioPago: 'debito', fechaPago: '2026-11-20' },
    ADMIN_ANA,
    HOY,
  );

  const cuotasAntes = structuredClone(cuotas);
  const pagosAntes = structuredClone(pagos);

  for (const intento of [
    { cuotaId: 12, monto: 30000, medioPago: 'efectivo', fechaPago: '2026-11-21' },
    { cuotaId: 12, monto: 15000, medioPago: 'credito', fechaPago: '2026-11-22' },
  ]) {
    assert.throws(() => crearPago(pagos, cuotas, intento, ADMIN_CARLOS, HOY), {
      status: 409,
      code: 'CUOTA_YA_PAGADA',
      message: 'La cuota ya tiene un pago registrado',
    });
  }

  assert.deepEqual(cuotas, cuotasAntes);
  assert.deepEqual(pagos, pagosAntes);
});

// --- Integración HTTP ---

test('POST /api/v1/pagos persiste los datos, actualiza GET /cuotas/:id y bloquea pago doble (409)', async () => {
  const servidor = app.listen(0);
  const baseApi = `http://localhost:${servidor.address().port}/api/v1`;
  const headersAdmin = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token(1)}`,
  };

  let cuotaId;
  let pagoId;

  try {
    // 1. Crear una cuota impaga para aislar la prueba.
    let res = await fetch(`${baseApi}/cuotas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alumnoId: 1,
        periodo: '2098-05',
        monto: 29500,
        fechaVencimiento: '2098-05-10',
      }),
    });
    assert.equal(res.status, 201);
    const cuotaCreada = (await res.json()).data;
    cuotaId = cuotaCreada.id;
    assert.equal(cuotaCreada.estado, 'pendiente');
    assert.equal(cuotaCreada.pago, null);

    // 2. Registrar el pago enviando un registradoPor falso para validar que se toma el del JWT.
    res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: headersAdmin,
      body: JSON.stringify({
        cuotaId,
        monto: 29500,
        medioPago: 'credito',
        fechaPago: '2026-11-29',
        registradoPor: { id: 999, nombre: 'Suplantado' },
      }),
    });
    assert.equal(res.status, 201);
    const pagoCreado = (await res.json()).data;
    pagoId = pagoCreado.id;

    assert.equal(res.headers.get('location'), `/api/v1/pagos/${pagoId}`);
    assert.equal(pagoCreado.fechaPago, '2026-11-29');
    assert.equal(pagoCreado.monto, 29500);
    assert.equal(pagoCreado.medioPago, 'credito');
    assert.deepEqual(pagoCreado.registradoPor, ADMIN_ANA);

    // 3. Verificar persistencia en GET /pagos/:id.
    res = await fetch(`${baseApi}/pagos/${pagoId}`, {
      headers: { Authorization: `Bearer ${token(1)}` },
    });
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).data, pagoCreado);

    // 4. Verificar que la cuota pasó a pagada en GET /cuotas/:id.
    res = await fetch(`${baseApi}/cuotas/${cuotaId}`);
    assert.equal(res.status, 200);
    const cuotaActualizada = (await res.json()).data;
    assert.equal(cuotaActualizada.estado, 'pagada');
    assert.deepEqual(cuotaActualizada.pago, {
      id: pagoId,
      fechaPago: '2026-11-29',
      medioPago: 'credito',
    });

    // 5. Intentar pagar la misma cuota por segunda vez -> 409.
    res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: headersAdmin,
      body: JSON.stringify({
        cuotaId,
        monto: 29500,
        medioPago: 'efectivo',
        fechaPago: '2026-11-30',
      }),
    });
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), {
      error: 'La cuota ya tiene un pago registrado',
    });

    // 6. Confirmar que el pago original de la cuota no fue sobrescrito.
    res = await fetch(`${baseApi}/cuotas/${cuotaId}`);
    assert.deepEqual((await res.json()).data.pago, {
      id: pagoId,
      fechaPago: '2026-11-29',
      medioPago: 'credito',
    });
  } finally {
    if (pagoId) {
      await fetch(`${baseApi}/pagos/${pagoId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token(1)}` },
      });
    }
    if (cuotaId) {
      await fetch(`${baseApi}/cuotas/${cuotaId}`, { method: 'DELETE' });
    }
    servidor.closeAllConnections?.();
    servidor.close();
  }
});
