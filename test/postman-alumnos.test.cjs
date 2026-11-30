const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const leerJson = (ruta) => JSON.parse(fs.readFileSync(ruta, 'utf8'));

function carpetaAlumnos() {
    const coleccion = leerJson('postman/FitCore.postman_collection.json');
    const carpeta = coleccion.item.find((item) => item.name === 'Alumnos');
    assert.ok(carpeta, 'Debe existir la carpeta Alumnos en la colección');
    return { coleccion, carpeta };
}

test('la colección incluye la carpeta Alumnos con auth Bearer y los 6 requests', () => {
    const { coleccion, carpeta } = carpetaAlumnos();

    assert.equal(carpeta.auth?.type, 'bearer');
    assert.ok(
        carpeta.auth.bearer.some((param) => param.key === 'token' && param.value === '{{token}}'),
        'La carpeta Alumnos debe usar {{token}}',
    );

    const esperados = [
        ['Listar alumnos', 'GET', '{{baseUrl}}/alumnos?'],
        ['Ver alumno', 'GET', '{{baseUrl}}/alumnos/{{alumnoId}}'],
        ['Crear usuario para el alumno', 'POST', '{{baseUrl}}/usuarios'],
        ['Crear alumno', 'POST', '{{baseUrl}}/alumnos'],
        ['Modificar alumno', 'PUT', '{{baseUrl}}/alumnos/{{alumnoCreadoId}}'],
        ['Dar de baja alumno', 'DELETE', '{{baseUrl}}/alumnos/{{alumnoCreadoId}}'],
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
    assert.match(String(variables.get('alumnoId') ?? ''), /^[1-9]\d*$/);
    for (const clave of ['emailAlumno', 'usuarioAlumnoId', 'dniAlumno', 'alumnoCreadoId']) {
        assert.equal(variables.has(clave), true, `Falta la variable ${clave}`);
    }
});

test('cada request de Alumnos incluye ejemplos de respuesta de éxito y error', () => {
    const { carpeta } = carpetaAlumnos();

    const codigosPorRequest = {
        'Listar alumnos': [200, 400],
        'Ver alumno': [200, 404],
        'Crear usuario para el alumno': [201],
        'Crear alumno': [201, 400, 409],
        'Modificar alumno': [200, 404, 409],
        'Dar de baja alumno': [204, 404],
    };

    for (const [nombre, codigosEsperados] of Object.entries(codigosPorRequest)) {
        const req = carpeta.item.find((item) => item.name === nombre);
        const codigos = (req.response ?? []).map((ej) => ej.code);

        assert.deepEqual(codigos, codigosEsperados, `Ejemplos de "${nombre}"`);
    }
});

test('Crear alumno manda usuarioId como número y guarda alumnoCreadoId', () => {
    const { carpeta } = carpetaAlumnos();
    const crear = carpeta.item.find((item) => item.name === 'Crear alumno');

    assert.match(crear.request.body.raw, /"usuarioId": \{\{usuarioAlumnoId\}\},/);
    assert.match(crear.request.body.raw, /"dni": "\{\{dniAlumno\}\}"/);

    const scripts = crear.event.flatMap((ev) => ev.script.exec).join('\n');
    assert.match(scripts, /set\('dniAlumno'/);
    assert.match(scripts, /set\('alumnoCreadoId'/);
});