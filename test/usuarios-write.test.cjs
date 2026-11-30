process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { crearCredenciales, iniciarSesion } = require('../dist/services/auth.js');
const {
  crearUsuario,
  darDeBajaUsuario,
  modificarUsuario,
} = require('../dist/services/usuarios-write.js');
const app = require('../dist/app.js').default;

const ADMIN = 1;

function datos() {
  const usuarios = [
    {
      id: 1,
      nombre: 'Ana Pérez',
      email: 'admin@fitcore.com',
      perfil: 'Administración',
      activo: true,
    },
    { id: 11, nombre: 'Lucía Gómez', email: 'lucia@mail.com', perfil: 'Alumno', activo: true },
    {
      id: 101,
      nombre: 'Federico Martínez',
      email: 'fede@mail.com',
      perfil: 'Profesor',
      activo: true,
    },
  ];

  return { usuarios, credenciales: crearCredenciales(usuarios) };
}

const nuevo = () => ({
  nombre: 'Juan Gómez',
  email: 'juan@mail.com',
  password: 'clave1234',
  perfil: 'Profesor',
});

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

const campos = ['id', 'nombre', 'email', 'perfil', 'activo'];

// Alta

test('crearUsuario asigna id y activo: true, y el usuario puede iniciar sesión', () => {
  const { usuarios, credenciales } = datos();

  const usuario = crearUsuario(usuarios, credenciales, nuevo());

  assert.deepEqual(usuario, {
    id: 102,
    nombre: 'Juan Gómez',
    email: 'juan@mail.com',
    perfil: 'Profesor',
    activo: true,
  });
  assert.deepEqual(Object.keys(usuario), campos);
  assert.equal(usuarios.length, 4);
  assert.equal(
    iniciarSesion(usuarios, credenciales, { email: 'juan@mail.com', password: 'clave1234' }).usuario
      .id,
    102,
  );
});

test('crearUsuario valida los campos obligatorios (400) y no agrega nada', () => {
  const { usuarios, credenciales } = datos();

  for (const cambio of [
    { nombre: '' },
    { email: undefined },
    { email: 'no-es-email' },
    { password: undefined },
    { password: 'corta' },
    { perfil: undefined },
    { perfil: 'Invitado' },
  ]) {
    assert.throws(
      () => crearUsuario(usuarios, credenciales, { ...nuevo(), ...cambio }),
      errorHttp(400),
      JSON.stringify(cambio),
    );
  }
  assert.throws(() => crearUsuario(usuarios, credenciales, null), errorHttp(400));
  assert.equal(usuarios.length, 3);
});

test('crearUsuario con un email existente da 409', () => {
  const { usuarios, credenciales } = datos();

  assert.throws(
    () => crearUsuario(usuarios, credenciales, { ...nuevo(), email: 'LUCIA@mail.com' }),
    errorHttp(409),
  );
  assert.equal(usuarios.length, 3);
});

// Modificación

test('modificarUsuario cambia los datos y mantiene la contraseña si no se envía', () => {
  const { usuarios, credenciales } = datos();

  const usuario = modificarUsuario(usuarios, credenciales, ADMIN, '11', {
    nombre: 'Lucía G.',
    email: 'lucia.nueva@mail.com',
    perfil: 'Alumno',
    activo: true,
  });

  assert.deepEqual(usuario, {
    id: 11,
    nombre: 'Lucía G.',
    email: 'lucia.nueva@mail.com',
    perfil: 'Alumno',
    activo: true,
  });
  assert.equal(
    iniciarSesion(usuarios, credenciales, { email: 'lucia.nueva@mail.com', password: 'secreto123' })
      .usuario.id,
    11,
  );
});

test('modificarUsuario cambia la contraseña si se envía', () => {
  const { usuarios, credenciales } = datos();

  modificarUsuario(usuarios, credenciales, ADMIN, '11', {
    nombre: 'Lucía Gómez',
    email: 'lucia@mail.com',
    perfil: 'Alumno',
    activo: true,
    password: 'nueva1234',
  });

  assert.equal(
    iniciarSesion(usuarios, credenciales, { email: 'lucia@mail.com', password: 'nueva1234' })
      .usuario.id,
    11,
  );
  assert.throws(
    () =>
      iniciarSesion(usuarios, credenciales, { email: 'lucia@mail.com', password: 'secreto123' }),
    errorHttp(401),
  );
});

test('modificarUsuario: 400 por datos inválidos, 404 si no existe, 409 por email de otro', () => {
  const { usuarios, credenciales } = datos();
  const valido = { nombre: 'Lucía Gómez', email: 'lucia@mail.com', perfil: 'Alumno', activo: true };

  for (const cambio of [
    { activo: undefined },
    { activo: 'no' },
    { password: 'corta' },
    { perfil: 'x' },
  ]) {
    assert.throws(
      () => modificarUsuario(usuarios, credenciales, ADMIN, '11', { ...valido, ...cambio }),
      errorHttp(400),
      JSON.stringify(cambio),
    );
  }
  assert.throws(
    () => modificarUsuario(usuarios, credenciales, ADMIN, 'abc', valido),
    errorHttp(400),
  );
  assert.throws(
    () => modificarUsuario(usuarios, credenciales, ADMIN, '999', valido),
    errorHttp(404),
  );
  assert.throws(
    () =>
      modificarUsuario(usuarios, credenciales, ADMIN, '11', { ...valido, email: 'fede@mail.com' }),
    errorHttp(409),
  );
  assert.equal(usuarios[1].email, 'lucia@mail.com');
});

test('modificarUsuario: el admin no puede desactivarse ni quitarse el perfil (409)', () => {
  const { usuarios, credenciales } = datos();
  const propio = {
    nombre: 'Ana Pérez',
    email: 'admin@fitcore.com',
    perfil: 'Administración',
    activo: true,
  };

  assert.throws(
    () => modificarUsuario(usuarios, credenciales, ADMIN, '1', { ...propio, activo: false }),
    errorHttp(409),
  );
  assert.throws(
    () => modificarUsuario(usuarios, credenciales, ADMIN, '1', { ...propio, perfil: 'Alumno' }),
    errorHttp(409),
  );
  assert.equal(
    modificarUsuario(usuarios, credenciales, ADMIN, '1', { ...propio, nombre: 'Ana P.' }).nombre,
    'Ana P.',
  );
  assert.equal(usuarios[0].activo, true);
});

// Baja

test('darDeBajaUsuario hace una baja lógica y el usuario ya no puede iniciar sesión', () => {
  const { usuarios, credenciales } = datos();

  darDeBajaUsuario(usuarios, ADMIN, '11');

  assert.equal(usuarios.length, 3);
  assert.equal(usuarios[1].activo, false);
  assert.throws(
    () =>
      iniciarSesion(usuarios, credenciales, { email: 'lucia@mail.com', password: 'secreto123' }),
    errorHttp(401),
  );
  assert.doesNotThrow(() => darDeBajaUsuario(usuarios, ADMIN, '11'));
});

test('darDeBajaUsuario: 400, 404 y 409 si se da de baja a sí mismo', () => {
  const { usuarios } = datos();

  assert.throws(() => darDeBajaUsuario(usuarios, ADMIN, '0'), errorHttp(400));
  assert.throws(() => darDeBajaUsuario(usuarios, ADMIN, '999'), errorHttp(404));
  assert.throws(() => darDeBajaUsuario(usuarios, ADMIN, '1'), errorHttp(409));
  assert.equal(usuarios[0].activo, true);
});

// Rutas HTTP

test('POST, PUT y DELETE /api/v1/usuarios responden según el contrato', async () => {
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
  const alta = {
    nombre: 'Profe Nuevo',
    email: 'profe.nuevo.http@mail.com',
    password: 'clave1234',
    perfil: 'Profesor',
  };

  try {
    let res = await pedir('POST', '/usuarios', { body: alta });
    assert.equal(res.status, 401);

    res = await pedir('POST', '/usuarios', { usuarioId: 11, body: alta });
    assert.equal(res.status, 403);

    // Alta: 201 con Location, sin contraseña, y el usuario puede iniciar sesión.
    res = await pedir('POST', '/usuarios', { usuarioId: ADMIN, body: alta });
    const creado = (await res.json()).data;
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('location'), `/api/v1/usuarios/${creado.id}`);
    assert.deepEqual(Object.keys(creado), campos);
    assert.equal(creado.activo, true);

    res = await pedir('POST', '/auth/login', {
      body: { email: alta.email, password: alta.password },
    });
    assert.equal(res.status, 200);

    res = await pedir('POST', '/usuarios', { usuarioId: ADMIN, body: alta });
    assert.equal(res.status, 409);

    res = await pedir('POST', '/usuarios', {
      usuarioId: ADMIN,
      body: { ...alta, perfil: undefined },
    });
    assert.equal(res.status, 400);

    // El usuario nuevo se puede asociar a un profesor (Profesores usa la misma lista).
    res = await pedir('POST', '/profesores', {
      usuarioId: ADMIN,
      body: {
        usuarioId: creado.id,
        dni: '39999111',
        nombre: 'Profe',
        apellido: 'Nuevo',
        email: alta.email,
        especialidad: 'Funcional',
      },
    });
    assert.equal(res.status, 201);

    // Modificación.
    res = await pedir('PUT', `/usuarios/${creado.id}`, {
      usuarioId: ADMIN,
      body: { nombre: 'Profe Editado', email: alta.email, perfil: 'Profesor', activo: true },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data.nombre, 'Profe Editado');

    res = await pedir('PUT', '/usuarios/999999', {
      usuarioId: ADMIN,
      body: { nombre: 'X', email: 'x@mail.com', perfil: 'Alumno', activo: true },
    });
    assert.equal(res.status, 404);

    res = await pedir('PUT', `/usuarios/${ADMIN}`, {
      usuarioId: ADMIN,
      body: {
        nombre: 'Ana Pérez',
        email: 'admin@fitcore.com',
        perfil: 'Administración',
        activo: false,
      },
    });
    assert.equal(res.status, 409);

    // Baja lógica: 204 y ya no puede iniciar sesión.
    res = await pedir('DELETE', `/usuarios/${creado.id}`, { usuarioId: ADMIN });
    assert.equal(res.status, 204);

    res = await pedir('POST', '/auth/login', {
      body: { email: alta.email, password: alta.password },
    });
    assert.equal(res.status, 401);

    res = await pedir('GET', `/usuarios/${creado.id}`, { usuarioId: ADMIN });
    assert.equal((await res.json()).data.activo, false);

    res = await pedir('DELETE', `/usuarios/${ADMIN}`, { usuarioId: ADMIN });
    assert.equal(res.status, 409);
  } finally {
    servidor.close();
  }
});
