const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rutaPagos = path.join(__dirname, '..', 'src', 'mocks', 'pagos.json');
const cuotas = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'src', 'mocks', 'cuotas.json'), 'utf8'),
);
const usuarios = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'src', 'mocks', 'usuarios.json'), 'utf8'),
);

const mediosValidos = ['efectivo', 'transferencia', 'debito', 'credito'];
const clavesPago = ['cuota', 'fechaPago', 'id', 'medioPago', 'monto', 'registradoPor'];
const clavesCuota = ['alumno', 'id', 'periodo'];
const clavesAlumno = ['apellido', 'id', 'nombre'];
const clavesUsuario = ['id', 'nombre'];

function leerPagos() {
  return JSON.parse(fs.readFileSync(rutaPagos, 'utf8'));
}

test('pagos.json existe y tiene al menos 30 registros con IDs únicos', () => {
  const pagos = leerPagos();

  assert.ok(Array.isArray(pagos));
  assert.ok(pagos.length >= 30, `Se esperaban al menos 30 pagos y hay ${pagos.length}`);
  assert.equal(new Set(pagos.map((pago) => pago.id)).size, pagos.length);
});

test('cada pago respeta la interfaz Pago definida en src/models/pago.ts', () => {
  const pagos = leerPagos();

  for (const pago of pagos) {
    assert.deepEqual(Object.keys(pago).sort(), clavesPago);
    assert.ok(Number.isSafeInteger(pago.id) && pago.id > 0);
    assert.ok(typeof pago.monto === 'number' && Number.isFinite(pago.monto) && pago.monto > 0);
    assert.ok(mediosValidos.includes(pago.medioPago));

    assert.match(pago.fechaPago, /^\d{4}-\d{2}-\d{2}$/);
    const fecha = new Date(`${pago.fechaPago}T00:00:00Z`);
    assert.equal(fecha.toISOString().slice(0, 10), pago.fechaPago);

    assert.deepEqual(Object.keys(pago.cuota).sort(), clavesCuota);
    assert.ok(Number.isSafeInteger(pago.cuota.id) && pago.cuota.id > 0);
    assert.match(pago.cuota.periodo, /^\d{4}-(0[1-9]|1[0-2])$/);

    assert.deepEqual(Object.keys(pago.cuota.alumno).sort(), clavesAlumno);
    assert.ok(Number.isSafeInteger(pago.cuota.alumno.id) && pago.cuota.alumno.id > 0);
    assert.ok(
      typeof pago.cuota.alumno.nombre === 'string' && pago.cuota.alumno.nombre.trim() !== '',
    );
    assert.ok(
      typeof pago.cuota.alumno.apellido === 'string' && pago.cuota.alumno.apellido.trim() !== '',
    );

    assert.deepEqual(Object.keys(pago.registradoPor).sort(), clavesUsuario);
    assert.ok(Number.isSafeInteger(pago.registradoPor.id) && pago.registradoPor.id > 0);
    assert.ok(
      typeof pago.registradoPor.nombre === 'string' && pago.registradoPor.nombre.trim() !== '',
    );
  }
});

test('los pagos coinciden con las cuotas pagadas y con un usuario administrador existente', () => {
  const pagos = leerPagos();
  const cuotasPagadas = cuotas.filter((cuota) => cuota.pago !== null);
  const adminsPorId = new Map(
    usuarios.filter((u) => u.perfil === 'Administración').map((u) => [u.id, u]),
  );

  assert.equal(pagos.length, cuotasPagadas.length);

  for (const cuota of cuotasPagadas) {
    const pago = pagos.find((item) => item.id === cuota.pago.id);

    assert.ok(pago, `Falta el pago ${cuota.pago.id} para la cuota ${cuota.id}`);
    assert.equal(pago.cuota.id, cuota.id);
    assert.equal(pago.cuota.periodo, cuota.periodo);
    assert.deepEqual(pago.cuota.alumno, cuota.alumno);
    assert.equal(pago.fechaPago, cuota.pago.fechaPago);
    assert.equal(pago.monto, cuota.monto);
    assert.equal(pago.medioPago, cuota.pago.medioPago);

    const admin = adminsPorId.get(pago.registradoPor.id);
    assert.ok(admin, `registradoPor ${pago.registradoPor.id} no es un usuario de Administración`);
    assert.equal(pago.registradoPor.nombre, admin.nombre);
  }
});
