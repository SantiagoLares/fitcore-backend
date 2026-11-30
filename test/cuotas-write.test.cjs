process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const { crearCuota, modificarCuota, eliminarCuota } = require('../dist/services/cuotas-write.js');
const app = require('../dist/app.js').default;

const cuotasMock = JSON.parse(fs.readFileSync('src/mocks/cuotas.json', 'utf8'));
const alumnosMock = JSON.parse(fs.readFileSync('src/mocks/alumnos.json', 'utf8'));

const HOY = '2026-11-26';

function preparar() {
  return {
    cuotas: structuredClone(cuotasMock),
    alumnos: structuredClone(alumnosMock),
  };
}

function cuerpoValido() {
  return {
    alumnoId: 1,
    periodo: '2027-01',
    monto: 28000.5,
    fechaVencimiento: '2027-01-10',
  };
}

// --- ALTA (POST) ---

test('crearCuota crea una cuota con estado calculado y la almacena', () => {
  const { cuotas, alumnos } = preparar();
  const idEsperado = Math.max(...cuotas.map((c) => c.id)) + 1;

  const resultado = crearCuota(cuotas, alumnos, cuerpoValido(), HOY);

  assert.deepEqual(resultado, {
    id: idEsperado,
    alumno: { id: 1, nombre: 'Lucía', apellido: 'Gómez' },
    periodo: '2027-01',
    monto: 28000.5,
    fechaVencimiento: '2027-01-10',
    estado: 'pendiente',
    pago: null,
  });
  assert.equal(cuotas.length, cuotasMock.length + 1);
  assert.equal('estado' in cuotas.at(-1), false);
});

test('crearCuota calcula estado vencida si la fechaVencimiento ya pasó', () => {
  const { cuotas, alumnos } = preparar();

  const resultado = crearCuota(
    cuotas,
    alumnos,
    { ...cuerpoValido(), periodo: '2026-07', fechaVencimiento: '2026-07-10' },
    HOY,
  );

  assert.equal(resultado.estado, 'vencida');
});

test('crearCuota rechaza campos obligatorios ausentes o inválidos con 400', () => {
  for (const campo of ['alumnoId', 'periodo', 'monto', 'fechaVencimiento']) {
    const { cuotas, alumnos } = preparar();
    const cuerpo = cuerpoValido();
    delete cuerpo[campo];

    assert.throws(() => crearCuota(cuotas, alumnos, cuerpo, HOY), { status: 400 });
    assert.equal(cuotas.length, cuotasMock.length);
  }

  for (const invalido of [
    null,
    [],
    { ...cuerpoValido(), alumnoId: 9999 },
    { ...cuerpoValido(), alumnoId: '1' },
    { ...cuerpoValido(), periodo: '2027-13' },
    { ...cuerpoValido(), monto: 0 },
    { ...cuerpoValido(), monto: -100 },
    { ...cuerpoValido(), monto: 100.123 },
    { ...cuerpoValido(), fechaVencimiento: '2027-02-30' },
    { ...cuerpoValido(), fechaVencimiento: '10/01/2027' },
  ]) {
    const { cuotas, alumnos } = preparar();
    assert.throws(() => crearCuota(cuotas, alumnos, invalido, HOY), { status: 400 });
    assert.equal(cuotas.length, cuotasMock.length);
  }
});

test('crearCuota rechaza con 409 si el alumno ya tiene una cuota para ese período', () => {
  const { cuotas, alumnos } = preparar();

  assert.throws(
    () => crearCuota(cuotas, alumnos, { ...cuerpoValido(), alumnoId: 1, periodo: '2026-08' }, HOY),
    { status: 409, code: 'DUPLICATE_CUOTA' },
  );
});

// --- MODIFICACIÓN (PUT) ---

test('modificarCuota actualiza monto y fechaVencimiento de una cuota impaga', () => {
  const { cuotas } = preparar();

  const resultado = modificarCuota(
    cuotas,
    '1',
    { monto: 32000, fechaVencimiento: '2026-12-15' },
    HOY,
  );

  assert.equal(resultado.id, 1);
  assert.equal(resultado.monto, 32000);
  assert.equal(resultado.fechaVencimiento, '2026-12-15');
  assert.equal(resultado.estado, 'pendiente');
  assert.equal(cuotas[0].monto, 32000);
});

test('modificarCuota devuelve 409 si la cuota ya está pagada', () => {
  const { cuotas } = preparar();

  assert.throws(
    () => modificarCuota(cuotas, '2', { monto: 32000, fechaVencimiento: '2026-12-15' }, HOY),
    { status: 409, code: 'CUOTA_PAGADA' },
  );
  assert.deepEqual(cuotas, cuotasMock);
});

test('modificarCuota devuelve 400 por ID o datos inválidos y 404 si no existe', () => {
  const valido = { monto: 32000, fechaVencimiento: '2026-12-15' };

  assert.throws(() => modificarCuota(preparar().cuotas, 'abc', valido, HOY), { status: 400 });
  assert.throws(() => modificarCuota(preparar().cuotas, '9999', valido, HOY), { status: 404 });

  for (const cambio of [
    { monto: undefined },
    { monto: -50 },
    { fechaVencimiento: undefined },
    { fechaVencimiento: 'invalida' },
  ]) {
    assert.throws(() => modificarCuota(preparar().cuotas, '1', { ...valido, ...cambio }, HOY), {
      status: 400,
    });
  }
});

// --- BAJA (DELETE) ---

test('eliminarCuota elimina una cuota impaga y devuelve 409 si está pagada', () => {
  const { cuotas } = preparar();

  eliminarCuota(cuotas, '1');
  assert.equal(cuotas.length, cuotasMock.length - 1);
  assert.equal(
    cuotas.some((c) => c.id === 1),
    false,
  );

  assert.throws(() => eliminarCuota(cuotas, '2'), { status: 409, code: 'CUOTA_PAGADA' });
  assert.throws(() => eliminarCuota(cuotas, 'abc'), { status: 400 });
  assert.throws(() => eliminarCuota(cuotas, '9999'), { status: 404 });
});

// --- ENDPOINTS HTTP ---

test('POST, PUT y DELETE /api/v1/cuotas responden 201, 200 y 204', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/cuotas`;
  let idCreada;

  try {
    // POST 400
    let res = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ alumnoId: 1 }),
    });
    assert.equal(res.status, 400);

    // POST 201
    res = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpoValido()),
    });
    assert.equal(res.status, 201);
    const creada = (await res.json()).data;
    idCreada = creada.id;
    assert.equal(res.headers.get('location'), `/api/v1/cuotas/${idCreada}`);
    assert.equal(creada.monto, 28000.5);

    // PUT 200
    res = await fetch(`${base}/${idCreada}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monto: 31000, fechaVencimiento: '2027-01-20' }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data.monto, 31000);

    // DELETE 204
    res = await fetch(`${base}/${idCreada}`, { method: 'DELETE' });
    assert.equal(res.status, 204);
    assert.equal(await res.text(), '');
    idCreada = undefined;
  } finally {
    if (idCreada) {
      await fetch(`${base}/${idCreada}`, { method: 'DELETE' });
    }
    servidor.close();
  }
});
