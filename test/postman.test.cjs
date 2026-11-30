const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dirPostman = path.join(__dirname, '..', 'postman');

function leerJson(rutaRelativa) {
  return JSON.parse(fs.readFileSync(path.join(dirPostman, rutaRelativa), 'utf8'));
}

test('la colección de Postman es válida y todas sus requests usan {{baseUrl}}', () => {
  const coleccion = leerJson('FitCore.postman_collection.json');

  assert.equal(
    coleccion.info.schema,
    'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  );
  assert.ok(Array.isArray(coleccion.item) && coleccion.item.length >= 8);

  const requests = coleccion.item.flatMap((carpeta) => carpeta.item ?? []);
  assert.ok(requests.length > 0);

  for (const req of requests) {
    assert.ok(
      req.request.url.raw.startsWith('{{baseUrl}}/'),
      `La request "${req.name}" debe usar {{baseUrl}}`,
    );
  }
});

test('los environments local y producción definen la variable baseUrl habilitada', () => {
  const local = leerJson('environments/FitCore.local.postman_environment.json');
  const prod = leerJson('environments/FitCore.produccion.postman_environment.json');

  for (const [env, prefijoEsperado] of [
    [local, 'http://localhost:3000/api/v1'],
    [prod, 'https://'],
  ]) {
    assert.equal(env._postman_variable_scope, 'environment');

    const baseUrl = env.values.find((item) => item.key === 'baseUrl');
    assert.ok(baseUrl, `Falta baseUrl en ${env.name}`);
    assert.equal(baseUrl.enabled, true);
    assert.ok(
      baseUrl.value.startsWith(prefijoEsperado),
      `baseUrl inválida en ${env.name}: ${baseUrl.value}`,
    );
  }
});
