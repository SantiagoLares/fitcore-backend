process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { obtenerUsuarioPorId } = require('../dist/services/usuarios.js');
const app = require('../dist/app.js').default;
const usuariosMock = require('../dist/mocks/usuarios.json');

const usuarios = [
  {
    id: 1,
    nombre: 'Ana Pérez',
    email: 'admin@fitcore.com',
    perfil: 'Administración',
    activo: true,
  },
  { id: 13, nombre: 'Bruno Díaz', email: 'bruno@mail.com', perfil: 'Alumno', activo: false },
];

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

test('devuelve todos los atributos del usuario, sin contraseña', () => {
  const usuario = obtenerUsuarioPorId(usuarios, '1');

  assert.deepEqual(usuario, usuarios[0]);
  assert.deepEqual(Object.keys(usuario), ['id', 'nombre', 'email', 'perfil', 'activo']);
});

test('también devuelve usuarios dados de baja', () => {
  assert.equal(obtenerUsuarioPorId(usuarios, '13').activo, false);
});

test('un id inválido da 400', () => {
  for (const id of ['abc', '0', '-1', '1.5', '01', '', undefined, '99999999999999999999']) {
    assert.throws(() => obtenerUsuarioPorId(usuarios, id), errorHttp(400), String(id));
  }
});

test('un usuario que no existe da 404', () => {
  assert.throws(() => obtenerUsuarioPorId(usuarios, '999'), errorHttp(404));
});

test('no permite modificar el estado en memoria desde la respuesta', () => {
  obtenerUsuarioPorId(usuarios, '1').nombre = 'Cambiado';

  assert.equal(usuarios[0].nombre, 'Ana Pérez');
});

test('GET /api/v1/usuarios/:id responde según el contrato y solo para Administración', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/usuarios`;
  const token = (id) => jwt.sign({}, 'clave-de-prueba', { subject: String(id), expiresIn: '1h' });
  const pedir = (ruta, id) =>
    fetch(`${base}${ruta}`, { headers: id ? { Authorization: `Bearer ${token(id)}` } : {} });

  try {
    let res = await pedir('/11');
    assert.equal(res.status, 401);

    res = await pedir('/11', 11);
    assert.equal(res.status, 403);

    res = await pedir('/11', 1);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { data: usuariosMock.find((u) => u.id === 11) });

    res = await pedir('/abc', 1);
    assert.equal(res.status, 400);
    assert.equal(typeof (await res.json()).error, 'string');

    res = await pedir('/999', 1);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Usuario no encontrado' });
  } finally {
    servidor.close();
  }
});
