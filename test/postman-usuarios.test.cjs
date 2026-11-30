const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const leerJson = (ruta) => JSON.parse(fs.readFileSync(ruta, 'utf8'));

function carpetaUsuarios() {
  const coleccion = leerJson('postman/FitCore.postman_collection.json');
  const carpeta = coleccion.item.find((item) => item.name === 'Usuarios');
  assert.ok(carpeta, 'Debe existir la carpeta Usuarios en la colección');
  return { coleccion, carpeta };
}

test('la colección incluye la carpeta Usuarios con auth Bearer y los 6 endpoints', () => {
  const { coleccion, carpeta } = carpetaUsuarios();

  assert.equal(carpeta.auth?.type, 'bearer');
  assert.ok(
    carpeta.auth.bearer.some((param) => param.key === 'token' && param.value === '{{token}}'),
    'La carpeta Usuarios debe usar {{token}}',
  );

  const esperados = [
    ['Listar usuarios', 'GET', '{{baseUrl}}/usuarios?'],
    ['Ver usuario', 'GET', '{{baseUrl}}/usuarios/{{usuarioId}}'],
    ['Crear usuario', 'POST', '{{baseUrl}}/usuarios'],
    ['Modificar usuario', 'PUT', '{{baseUrl}}/usuarios/{{usuarioCreadoId}}'],
    ['Cambiar perfil', 'PATCH', '{{baseUrl}}/usuarios/{{usuarioCreadoId}}/perfil'],
    ['Dar de baja usuario', 'DELETE', '{{baseUrl}}/usuarios/{{usuarioCreadoId}}'],
  ];

  assert.deepEqual(
    carpeta.item.map((item) => item.name),
    esperados.map(([nombre]) => nombre),
  );

  for (const [nombre, metodo, prefijoUrl] of esperados) {
    const req = carpeta.item.find((item) => item.name === nombre);
    assert.equal(req.request.method, metodo);
    assert.ok(req.request.url.raw.startsWith(prefijoUrl), `${nombre} debe usar ${prefijoUrl}`);
    assert.deepEqual(req.request.url.host, ['{{baseUrl}}']);
    assert.ok(req.request.description, `${nombre} debe tener descripción`);
  }

  const variables = new Map((coleccion.variable ?? []).map((v) => [v.key, v.value]));
  assert.match(String(variables.get('usuarioId') ?? ''), /^[1-9]\d*$/);
  for (const clave of ['emailUsuario', 'usuarioCreadoId']) {
    assert.equal(variables.has(clave), true, `Falta la variable ${clave}`);
  }
});

test('cada request de Usuarios incluye ejemplos de respuesta de éxito y error', () => {
  const { carpeta } = carpetaUsuarios();

  const codigosPorRequest = {
    'Listar usuarios': [200, 400, 401, 403],
    'Ver usuario': [200, 404],
    'Crear usuario': [201, 400, 409],
    'Modificar usuario': [200, 404, 409],
    'Cambiar perfil': [200, 400, 409],
    'Dar de baja usuario': [204, 404, 409],
  };

  for (const [nombre, codigosEsperados] of Object.entries(codigosPorRequest)) {
    const req = carpeta.item.find((item) => item.name === nombre);
    const codigos = (req.response ?? []).map((ej) => ej.code);

    assert.deepEqual(codigos, codigosEsperados, `Ejemplos de "${nombre}"`);
  }
});

test('ningún request de Usuarios modifica usuarios de demo', () => {
  const { carpeta } = carpetaUsuarios();

  for (const item of carpeta.item) {
    if (['PUT', 'PATCH', 'DELETE'].includes(item.request.method)) {
      assert.match(
        item.request.url.raw,
        /\{\{usuarioCreadoId\}\}/,
        `${item.name} debe usar el usuario creado`,
      );
    }
  }

  const crear = carpeta.item.find((item) => item.name === 'Crear usuario');
  assert.equal(JSON.parse(crear.request.body.raw).email, '{{emailUsuario}}');

  const scripts = crear.event.flatMap((ev) => ev.script.exec).join('\n');
  assert.match(scripts, /set\('emailUsuario'/);
  assert.match(scripts, /set\('usuarioCreadoId'/);
});
