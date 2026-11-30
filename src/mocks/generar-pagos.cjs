const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const leer = (nombre) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, nombre), 'utf8').replace(/^\uFEFF/, ''));

const cuotas = leer('cuotas.json');
const usuarios = leer('usuarios.json');
const destino = path.join(__dirname, 'pagos.json');

assert.ok(!fs.existsSync(destino), 'pagos.json ya existe');
assert.ok(cuotas.length > 0, 'No hay cuotas');

const admin = usuarios.find((usuario) => usuario.perfil === 'Administración' && usuario.activo);
assert.ok(admin, 'No hay un usuario de Administración activo en usuarios.json');

const mediosValidos = ['efectivo', 'transferencia', 'debito', 'credito'];

const pagos = cuotas
  .filter((cuota) => cuota.pago !== null)
  .map((cuota) => ({
    id: cuota.pago.id,
    cuota: {
      id: cuota.id,
      periodo: cuota.periodo,
      alumno: {
        id: cuota.alumno.id,
        nombre: cuota.alumno.nombre,
        apellido: cuota.alumno.apellido,
      },
    },
    fechaPago: cuota.pago.fechaPago,
    monto: cuota.monto,
    medioPago: cuota.pago.medioPago,
    registradoPor: {
      id: admin.id,
      nombre: admin.nombre,
    },
  }))
  .sort((a, b) => a.id - b.id);

assert.ok(pagos.length >= 30, 'No se alcanzaron 30 registros de pagos');
assert.equal(
  new Set(pagos.map((pago) => pago.id)).size,
  pagos.length,
  'Hay IDs de pago duplicados',
);
assert.equal(
  new Set(pagos.map((pago) => pago.cuota.id)).size,
  pagos.length,
  'Hay cuotas con más de un pago',
);

for (const pago of pagos) {
  assert.ok(Number.isSafeInteger(pago.id) && pago.id > 0);
  assert.ok(typeof pago.monto === 'number' && pago.monto > 0);
  assert.ok(mediosValidos.includes(pago.medioPago), `Medio de pago inválido: ${pago.medioPago}`);
  assert.match(pago.fechaPago, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(pago.cuota.periodo, /^\d{4}-(0[1-9]|1[0-2])$/);
}

fs.writeFileSync(destino, JSON.stringify(pagos, null, 2) + '\n', {
  encoding: 'utf8',
  flag: 'wx',
});

console.log(`OK: ${pagos.length} pagos generados en coherencia con cuotas.json y usuarios.json.`);
