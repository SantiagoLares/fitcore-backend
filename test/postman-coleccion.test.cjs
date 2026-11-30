const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const RUTA_COLECCION = 'postman/FitCore.postman_collection.json';
const PATRON_JWT = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const leerJson = (ruta) => JSON.parse(fs.readFileSync(ruta, 'utf8'));

function recolectarRequests(items, ruta = []) {
  const resultado = [];

  for (const item of items ?? []) {
    if (item.request) {
      resultado.push({
        nombre: [...ruta, item.name].join(' > '),
        request: item.request,
      });
    }
    if (Array.isArray(item.item)) {
      resultado.push(...recolectarRequests(item.item, [...ruta, item.name]));
    }
  }

  return resultado;
}

test('el archivo JSON de la colección existe y usa el esquema Postman v2.1', () => {
  assert.ok(fs.existsSync(RUTA_COLECCION), 'Falta postman/FitCore.postman_collection.json');

  const coleccion = leerJson(RUTA_COLECCION);

  assert.equal(typeof coleccion.info?.name, 'string');
  assert.ok(coleccion.info.name.trim().length > 0);
  assert.match(coleccion.info?.schema ?? '', /collection\/v2\.1\.0\/collection\.json$/);
  assert.ok(Array.isArray(coleccion.item) && coleccion.item.length > 0);
});

test('la colección cubre todos los módulos de la API', () => {
  const coleccion = leerJson(RUTA_COLECCION);
  const requests = recolectarRequests(coleccion.item);

  assert.ok(requests.length > 0, 'La colección no tiene requests');

  const rutas = requests.map(({ request }) =>
    typeof request.url === 'string' ? request.url : (request.url?.raw ?? ''),
  );

  const modulosEsperados = [
    '/health',
    '/auth/',
    '/dashboard',
    '/usuarios',
    '/alumnos',
    '/profesores',
    '/clases',
    '/horarios',
    '/inscripciones',
    '/cuotas',
    '/pagos',
  ];

  for (const modulo of modulosEsperados) {
    assert.ok(
      rutas.some((url) => url.includes(modulo)),
      `Falta al menos un request para el módulo ${modulo} en la colección`,
    );
  }
});

test('todos los requests usan {{baseUrl}} y no hay tokens JWT reales en variables ni headers', () => {
  const coleccion = leerJson(RUTA_COLECCION);
  const requests = recolectarRequests(coleccion.item);

  for (const { nombre, request } of requests) {
    const rawUrl = typeof request.url === 'string' ? request.url : (request.url?.raw ?? '');

    assert.ok(
      rawUrl.startsWith('{{baseUrl}}/'),
      `El request "${nombre}" debe empezar con {{baseUrl}}/ (actual: ${rawUrl})`,
    );

    for (const header of request.header ?? []) {
      const valor = String(header.value ?? '')
        .replace(/^Bearer\s+/i, '')
        .trim();
      assert.doesNotMatch(
        valor,
        PATRON_JWT,
        `El request "${nombre}" tiene un token JWT real en el header ${header.key}`,
      );
    }
  }

  for (const variable of coleccion.variable ?? []) {
    assert.doesNotMatch(
      String(variable.value ?? '').trim(),
      PATRON_JWT,
      `La variable de colección "${variable.key}" no debe tener un JWT real guardado`,
    );
  }
});

test('los entornos local y producción son JSON válidos con baseUrl configurada', () => {
  for (const ruta of [
    'postman/environments/FitCore.local.postman_environment.json',
    'postman/environments/FitCore.produccion.postman_environment.json',
  ]) {
    assert.ok(fs.existsSync(ruta), `Falta el archivo de entorno ${ruta}`);

    const entorno = leerJson(ruta);
    const baseUrl = (entorno.values ?? []).find((v) => v.key === 'baseUrl');

    assert.ok(baseUrl && baseUrl.enabled !== false && baseUrl.value, `Falta baseUrl en ${ruta}`);
  }
});
