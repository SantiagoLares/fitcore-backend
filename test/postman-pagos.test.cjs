const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const leerJson = (ruta) => JSON.parse(fs.readFileSync(ruta, 'utf8'));

test('la colección incluye la carpeta Pagos con auth Bearer y los 5 endpoints', () => {
  const coleccion = leerJson('postman/FitCore.postman_collection.json');
  const carpeta = coleccion.item.find((item) => item.name === 'Pagos');

  assert.ok(carpeta, 'Debe existir la carpeta Pagos en la colección');
  assert.equal(carpeta.auth?.type, 'bearer');
  assert.ok(
    carpeta.auth.bearer.some((param) => param.key === 'token' && param.value === '{{token}}'),
    'La carpeta Pagos debe usar {{token}}',
  );

  const esperados = [
    ['Listar pagos', 'GET', '{{baseUrl}}/pagos'],
    ['Ver pago', 'GET', '{{baseUrl}}/pagos/{{pagoId}}'],
    ['Registrar pago', 'POST', '{{baseUrl}}/pagos'],
    ['Modificar pago', 'PATCH', '{{baseUrl}}/pagos/{{pagoCreadoId}}'],
    ['Anular pago', 'DELETE', '{{baseUrl}}/pagos/{{pagoCreadoId}}'],
  ];

  // Modificar usa el pago creado, así que tiene que ir antes de Anular.
  const nombres = carpeta.item.map((item) => item.name);
  assert.ok(nombres.indexOf('Modificar pago') < nombres.indexOf('Anular pago'));

  for (const [nombre, metodo, prefijoUrl] of esperados) {
    const req = carpeta.item.find((item) => item.name === nombre);
    assert.ok(req, `Falta el request "${nombre}"`);
    assert.equal(req.request.method, metodo);
    assert.ok(req.request.url.raw.startsWith(prefijoUrl), `${nombre} debe usar ${prefijoUrl}`);
    assert.deepEqual(req.request.url.host, ['{{baseUrl}}']);
  }

  const variables = new Map((coleccion.variable ?? []).map((v) => [v.key, v.value]));
  assert.match(String(variables.get('pagoId') ?? ''), /^[1-9]\d*$/);
  assert.equal(variables.has('pagoCreadoId'), true);
});

test('cada request de Pagos incluye ejemplos de respuesta de éxito y error', () => {
  const coleccion = leerJson('postman/FitCore.postman_collection.json');
  const carpeta = coleccion.item.find((item) => item.name === 'Pagos');

  assert.ok(carpeta, 'Debe existir la carpeta Pagos en la colección');

  const codigosPorRequest = {
    'Listar pagos': [200, 401, 403],
    'Ver pago': [200, 400, 404],
    'Registrar pago': [201, 400, 409],
    'Modificar pago': [200, 400, 404],
    'Anular pago': [204, 404],
  };

  for (const [nombre, codigosEsperados] of Object.entries(codigosPorRequest)) {
    const req = carpeta.item.find((item) => item.name === nombre);
    assert.ok(req, `Falta el request "${nombre}"`);
    const codigos = (req.response ?? []).map((ej) => ej.code);

    for (const codigo of codigosEsperados) {
      assert.ok(
        codigos.includes(codigo),
        `${nombre} debe incluir un ejemplo de respuesta ${codigo}`,
      );
    }
  }
});

test('los entornos local y Render tienen configurada la variable baseUrl', () => {
  const local = leerJson('postman/environments/FitCore.local.postman_environment.json');
  const prod = leerJson('postman/environments/FitCore.produccion.postman_environment.json');

  const baseLocal = local.values.find((v) => v.key === 'baseUrl');
  const baseProd = prod.values.find((v) => v.key === 'baseUrl');

  assert.ok(baseLocal?.enabled && baseLocal.value.includes('localhost'));
  assert.ok(baseProd?.enabled && baseProd.value.startsWith('https://'));
  assert.ok(baseProd.value.endsWith('/api/v1'));
});
