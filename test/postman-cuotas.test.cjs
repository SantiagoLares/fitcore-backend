const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const leerJson = (ruta) => JSON.parse(fs.readFileSync(ruta, 'utf8'));

function carpetaCuotas() {
    const coleccion = leerJson('postman/FitCore.postman_collection.json');
    const carpeta = coleccion.item.find((item) => item.name === 'Cuotas');
    assert.ok(carpeta, 'Debe existir la carpeta Cuotas en la colección');
    return { coleccion, carpeta };
}

test('la colección incluye la carpeta Cuotas con auth Bearer y los 5 endpoints', () => {
    const { coleccion, carpeta } = carpetaCuotas();

    assert.equal(carpeta.auth?.type, 'bearer');
    assert.ok(
        carpeta.auth.bearer.some((param) => param.key === 'token' && param.value === '{{token}}'),
        'La carpeta Cuotas debe usar {{token}}',
    );

    const esperados = [
        ['Listar cuotas', 'GET', '{{baseUrl}}/cuotas?'],
        ['Ver cuota', 'GET', '{{baseUrl}}/cuotas/{{cuotaId}}'],
        ['Crear cuota', 'POST', '{{baseUrl}}/cuotas'],
        ['Modificar cuota', 'PUT', '{{baseUrl}}/cuotas/{{cuotaCreadaId}}'],
        ['Eliminar cuota', 'DELETE', '{{baseUrl}}/cuotas/{{cuotaCreadaId}}'],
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
    assert.match(String(variables.get('cuotaId') ?? ''), /^[1-9]\d*$/);
    for (const clave of ['periodoCuota', 'cuotaCreadaId']) {
        assert.equal(variables.has(clave), true, `Falta la variable ${clave}`);
    }
});

test('cada request de Cuotas incluye ejemplos de respuesta de éxito y error', () => {
    const { carpeta } = carpetaCuotas();

    const codigosPorRequest = {
        'Listar cuotas': [200, 400],
        'Ver cuota': [200, 404],
        'Crear cuota': [201, 400, 409],
        'Modificar cuota': [200, 404, 409],
        'Eliminar cuota': [204, 404, 409],
    };

    for (const [nombre, codigosEsperados] of Object.entries(codigosPorRequest)) {
        const req = carpeta.item.find((item) => item.name === nombre);
        const codigos = (req.response ?? []).map((ej) => ej.code);

        assert.deepEqual(codigos, codigosEsperados, `Ejemplos de "${nombre}"`);
    }
});

test('Crear cuota manda el body del contrato y guarda cuotaCreadaId', () => {
    const { carpeta } = carpetaCuotas();
    const crear = carpeta.item.find((item) => item.name === 'Crear cuota');

    const body = JSON.parse(crear.request.body.raw);
    assert.deepEqual(Object.keys(body).sort(), ['alumnoId', 'fechaVencimiento', 'monto', 'periodo']);
    assert.equal(body.periodo, '{{periodoCuota}}');

    const scripts = crear.event.flatMap((ev) => ev.script.exec).join('\n');
    assert.match(scripts, /set\('periodoCuota'/);
    assert.match(scripts, /set\('cuotaCreadaId'/);
});