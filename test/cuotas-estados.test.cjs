process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const { calcularEstado } = require('../dist/services/cuotas.js');
const { crearPago, eliminarPago } = require('../dist/services/pagos-write.js');
const app = require('../dist/app.js').default;

const ADMIN = { id: 1, nombre: 'Ana Pérez' };

const tokenAdmin = () => jwt.sign({}, 'clave-de-prueba', { subject: '1', expiresIn: '1h' });

// --- Reglas de cálculo de estado ---

test('calcula pendiente antes y el mismo día del vencimiento, y vencida al día siguiente', () => {
  const cuota = { fechaVencimiento: '2026-11-10', pago: null };

  assert.equal(calcularEstado(cuota, '2026-11-09'), 'pendiente');
  assert.equal(calcularEstado(cuota, '2026-11-10'), 'pendiente');
  assert.equal(calcularEstado(cuota, '2026-11-11'), 'vencida');
});

test('una cuota con pago siempre figura pagada aunque la fecha de vencimiento haya pasado', () => {
  const cuotaPagada = {
    fechaVencimiento: '2026-08-10',
    pago: { id: 10, fechaPago: '2026-08-15', medioPago: 'efectivo' },
  };

  assert.equal(calcularEstado(cuotaPagada, '2026-11-30'), 'pagada');
});

test('crearPago no permite pagar dos veces la misma cuota ni altera los arreglos al rechazar', () => {
  const cuotas = [
    {
      id: 1,
      alumno: { id: 1, nombre: 'Lucía', apellido: 'Gómez' },
      periodo: '2026-11',
      monto: 25000,
      fechaVencimiento: '2026-11-10',
      pago: null,
    },
  ];
  const pagos = [];

  const primerPago = crearPago(
    pagos,
    cuotas,
    { cuotaId: 1, monto: 25000, medioPago: 'efectivo', fechaPago: '2026-11-05' },
    ADMIN,
    '2026-11-05',
  );

  assert.equal(calcularEstado(cuotas[0], '2026-11-30'), 'pagada');

  const cuotasAntes = structuredClone(cuotas);
  const pagosAntes = structuredClone(pagos);

  assert.throws(
    () =>
      crearPago(
        pagos,
        cuotas,
        { cuotaId: 1, monto: 25000, medioPago: 'transferencia', fechaPago: '2026-11-06' },
        ADMIN,
        '2026-11-06',
      ),
    {
      status: 409,
      code: 'CUOTA_YA_PAGADA',
      message: 'La cuota ya tiene un pago registrado',
    },
  );

  assert.deepEqual(cuotas, cuotasAntes);
  assert.deepEqual(pagos, pagosAntes);

  // Al anular el pago, la cuota vuelve a quedar vencida y puede volver a pagarse.
  eliminarPago(pagos, cuotas, String(primerPago.id));
  assert.equal(calcularEstado(cuotas[0], '2026-11-30'), 'vencida');

  const segundoPago = crearPago(
    pagos,
    cuotas,
    { cuotaId: 1, monto: 25000, medioPago: 'debito', fechaPago: '2026-11-30' },
    ADMIN,
    '2026-11-30',
  );

  assert.equal(segundoPago.medioPago, 'debito');
  assert.equal(calcularEstado(cuotas[0], '2026-11-30'), 'pagada');
});

// --- Flujo completo HTTP entre /cuotas y /pagos ---

test('flujo HTTP: estado pendiente/vencida/pagada, rechazo 409 en doble pago y reversión al anular', async () => {
  const servidor = app.listen(0);
  const baseApi = `http://localhost:${servidor.address().port}/api/v1`;
  const headersAdmin = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${tokenAdmin()}`,
  };

  let cuotaPendienteId;
  let cuotaVencidaId;
  let pagoPendienteId;
  let pagoVencidaId;

  try {
    // 1. Crear una cuota con vencimiento futuro -> nace "pendiente".
    let res = await fetch(`${baseApi}/cuotas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alumnoId: 1,
        periodo: '2099-01',
        monto: 27500,
        fechaVencimiento: '2099-01-10',
      }),
    });
    assert.equal(res.status, 201);
    let cuota = (await res.json()).data;
    cuotaPendienteId = cuota.id;
    assert.equal(cuota.estado, 'pendiente');

    // 2. Mover el vencimiento al pasado con PUT -> pasa a "vencida", y volver al futuro -> "pendiente".
    res = await fetch(`${baseApi}/cuotas/${cuotaPendienteId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monto: 27500, fechaVencimiento: '2020-01-10' }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data.estado, 'vencida');

    res = await fetch(`${baseApi}/cuotas/${cuotaPendienteId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monto: 27500, fechaVencimiento: '2099-01-10' }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data.estado, 'pendiente');

    // 3. Registrar el primer pago -> 201 y la cuota figura "pagada" en GET /:id y en GET /?estado=pagada.
    res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: headersAdmin,
      body: JSON.stringify({
        cuotaId: cuotaPendienteId,
        monto: 27500,
        medioPago: 'transferencia',
        fechaPago: '2026-11-30',
      }),
    });
    assert.equal(res.status, 201);
    pagoPendienteId = (await res.json()).data.id;

    res = await fetch(`${baseApi}/cuotas/${cuotaPendienteId}`);
    assert.equal((await res.json()).data.estado, 'pagada');

    res = await fetch(`${baseApi}/cuotas?alumnoId=1&periodo=2099-01&estado=pagada`);
    assert.equal((await res.json()).meta.total, 1);

    // 4. Intentar pagar la misma cuota por segunda vez -> 409 con mensaje claro.
    res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: headersAdmin,
      body: JSON.stringify({
        cuotaId: cuotaPendienteId,
        monto: 27500,
        medioPago: 'efectivo',
        fechaPago: '2026-11-30',
      }),
    });
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), {
      error: 'La cuota ya tiene un pago registrado',
    });

    // 5. Anular el pago -> la cuota futura vuelve a "pendiente".
    res = await fetch(`${baseApi}/pagos/${pagoPendienteId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenAdmin()}` },
    });
    assert.equal(res.status, 204);
    pagoPendienteId = undefined;

    res = await fetch(`${baseApi}/cuotas/${cuotaPendienteId}`);
    assert.equal((await res.json()).data.estado, 'pendiente');

    // 6. Crear una cuota vencida, pagarla (-> pagada), rechazar doble pago (409) y anular (-> vencida).
    res = await fetch(`${baseApi}/cuotas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alumnoId: 1,
        periodo: '2020-01',
        monto: 22000,
        fechaVencimiento: '2020-01-10',
      }),
    });
    assert.equal(res.status, 201);
    cuota = (await res.json()).data;
    cuotaVencidaId = cuota.id;
    assert.equal(cuota.estado, 'vencida');

    res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: headersAdmin,
      body: JSON.stringify({
        cuotaId: cuotaVencidaId,
        monto: 22000,
        medioPago: 'debito',
      }),
    });
    assert.equal(res.status, 201);
    pagoVencidaId = (await res.json()).data.id;

    res = await fetch(`${baseApi}/cuotas/${cuotaVencidaId}`);
    assert.equal((await res.json()).data.estado, 'pagada');

    res = await fetch(`${baseApi}/pagos`, {
      method: 'POST',
      headers: headersAdmin,
      body: JSON.stringify({
        cuotaId: cuotaVencidaId,
        monto: 22000,
        medioPago: 'debito',
      }),
    });
    assert.equal(res.status, 409);

    res = await fetch(`${baseApi}/pagos/${pagoVencidaId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenAdmin()}` },
    });
    assert.equal(res.status, 204);
    pagoVencidaId = undefined;

    res = await fetch(`${baseApi}/cuotas/${cuotaVencidaId}`);
    assert.equal((await res.json()).data.estado, 'vencida');
  } finally {
    if (pagoPendienteId) {
      await fetch(`${baseApi}/pagos/${pagoPendienteId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenAdmin()}` },
      });
    }
    if (pagoVencidaId) {
      await fetch(`${baseApi}/pagos/${pagoVencidaId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenAdmin()}` },
      });
    }
    if (cuotaPendienteId) {
      await fetch(`${baseApi}/cuotas/${cuotaPendienteId}`, { method: 'DELETE' });
    }
    if (cuotaVencidaId) {
      await fetch(`${baseApi}/cuotas/${cuotaVencidaId}`, { method: 'DELETE' });
    }
    servidor.closeAllConnections?.();
    servidor.close();
  }
});
