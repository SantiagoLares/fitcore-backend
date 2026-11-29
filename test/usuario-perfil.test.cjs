process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { cambiarPerfil } = require('../dist/services/usuarios-write.js');
const app = require('../dist/app.js').default;

const ADMIN = 1;

function datos() {
  return [
    {
      id: 1,
      nombre: 'Ana Pérez',
      email: 'admin@fitcore.com',
      perfil: 'Administración',
      activo: true,
    },
    { id: 11, nombre: 'Lucía Gómez', email: 'lucia@mail.com', perfil: 'Alumno', activo: true },
  ];
}

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

test('cambiarPerfil cambia solo el perfil y devuelve el usuario completo', () => {
  const usuarios = datos();

  const usuario = cambiarPerfil(usuarios, ADMIN, '11', { perfil: 'Profesor' });

  assert.deepEqual(usuario, { ...datos()[1], perfil: 'Profesor' });
  assert.equal(usuarios[1].perfil, 'Profesor');
  assert.equal(usuarios[1].nombre, 'Lucía Gómez');
});

test('cambiarPerfil con perfil faltante o inválido da 400 y no cambia nada', () => {
  const usuarios = datos();

  for (const body of [{}, { perfil: '' }, { perfil: 'Invitado' }, { perfil: 'alumno' }, null]) {
    assert.throws(
      () => cambiarPerfil(usuarios, ADMIN, '11', body),
      errorHttp(400),
      JSON.stringify(body),
    );
  }
  assert.equal(usuarios[1].perfil, 'Alumno');
});

test('cambiarPerfil: id inválido da 400 y usuario inexistente da 404', () => {
  const usuarios = datos();

  assert.throws(() => cambiarPerfil(usuarios, ADMIN, 'abc', { perfil: 'Alumno' }), errorHttp(400));
  assert.throws(() => cambiarPerfil(usuarios, ADMIN, '999', { perfil: 'Alumno' }), errorHttp(404));
});

test('cambiarPerfil: el admin no puede quitarse su propio perfil (409)', () => {
  const usuarios = datos();

  assert.throws(() => cambiarPerfil(usuarios, ADMIN, '1', { perfil: 'Alumno' }), errorHttp(409));
  assert.equal(usuarios[0].perfil, 'Administración');
  assert.equal(
    cambiarPerfil(usuarios, ADMIN, '1', { perfil: 'Administración' }).perfil,
    'Administración',
  );
});

test('PATCH /api/v1/usuarios/:id/perfil responde según el contrato y aplica los permisos nuevos', async () => {
  const servidor = app.listen(0);
  const api = `http://localhost:${servidor.address().port}/api/v1`;
  const token = (id) => jwt.sign({}, 'clave-de-prueba', { subject: String(id), expiresIn: '1h' });
  const pedir = (metodo, ruta, { usuarioId, body } = {}) =>
    fetch(`${api}${ruta}`, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  // Usuario propio del test, para no depender del estado de otros tests.
  let res = await pedir('POST', '/usuarios', {
    usuarioId: ADMIN,
    body: {
      nombre: 'Perfil Test',
      email: 'perfil.test.http@mail.com',
      password: 'clave1234',
      perfil: 'Alumno',
    },
  });
  const { id } = (await res.json()).data;

  try {
    res = await pedir('PATCH', `/usuarios/${id}/perfil`, { body: { perfil: 'Profesor' } });
    assert.equal(res.status, 401);

    res = await pedir('PATCH', `/usuarios/${id}/perfil`, {
      usuarioId: 11,
      body: { perfil: 'Profesor' },
    });
    assert.equal(res.status, 403);

    // Como Alumno, el usuario no puede entrar a Usuarios.
    res = await pedir('GET', '/usuarios', { usuarioId: id });
    assert.equal(res.status, 403);

    res = await pedir('PATCH', `/usuarios/${id}/perfil`, {
      usuarioId: ADMIN,
      body: { perfil: 'Administración' },
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(body.data, {
      id,
      nombre: 'Perfil Test',
      email: 'perfil.test.http@mail.com',
      perfil: 'Administración',
      activo: true,
    });

    // Con el perfil nuevo, ya tiene los permisos de Administración.
    res = await pedir('GET', '/usuarios', { usuarioId: id });
    assert.equal(res.status, 200);

    res = await pedir('PATCH', `/usuarios/${id}/perfil`, {
      usuarioId: ADMIN,
      body: { perfil: 'Invitado' },
    });
    assert.equal(res.status, 400);

    res = await pedir('PATCH', '/usuarios/999999/perfil', {
      usuarioId: ADMIN,
      body: { perfil: 'Alumno' },
    });
    assert.equal(res.status, 404);

    res = await pedir('PATCH', `/usuarios/${ADMIN}/perfil`, {
      usuarioId: ADMIN,
      body: { perfil: 'Alumno' },
    });
    assert.equal(res.status, 409);
    assert.equal(typeof (await res.json()).error, 'string');
  } finally {
    servidor.close();
  }
});
