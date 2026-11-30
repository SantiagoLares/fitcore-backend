// Regenera la carpeta Cuotas de la colección de Postman (TUP-83):
// requests con descripción, scripts de prueba y ejemplos de respuesta.
// Uso (desde la raíz del back): node postman/actualizar-cuotas.cjs
const fs = require('node:fs');
const path = require('node:path');

const rutaColeccion = path.join(__dirname, 'FitCore.postman_collection.json');

function leerJson(ruta) {
    return JSON.parse(fs.readFileSync(ruta, 'utf8'));
}

function guardarJson(ruta, contenido) {
    fs.writeFileSync(ruta, `${JSON.stringify(contenido, null, 2)}\n`, 'utf8');
}

const coleccion = leerJson(rutaColeccion);
const carpeta = coleccion.item.find((item) => item.name === 'Cuotas');

if (!carpeta) {
    throw new Error('No existe la carpeta Cuotas en la colección.');
}

function url(segmentos, query = []) {
    const habilitados = query.filter((item) => !item.disabled);
    const parametros = habilitados.map((item) => `${item.key}=${item.value}`).join('&');

    return {
        raw: `{{baseUrl}}/${segmentos.join('/')}` + (parametros ? `?${parametros}` : ''),
        host: ['{{baseUrl}}'],
        path: segmentos,
        ...(query.length > 0 ? { query } : {}),
    };
}

function evento(listen, exec) {
    return {
        listen,
        script: {
            type: 'text/javascript',
            exec,
        },
    };
}

function request(method, segmentos, description, body, query) {
    return {
        method,
        header: [
            { key: 'Accept', value: 'application/json' },
            ...(body ? [{ key: 'Content-Type', value: 'application/json' }] : []),
        ],
        url: url(segmentos, query),
        description,
        ...(body
            ? {
                body: {
                    mode: 'raw',
                    raw: JSON.stringify(body, null, 2),
                    options: {
                        raw: { language: 'json' },
                    },
                },
            }
            : {}),
    };
}

function ejemplo(request, name, code, contenido, headers = []) {
    const estados = {
        200: 'OK',
        201: 'Created',
        204: 'No Content',
        400: 'Bad Request',
        404: 'Not Found',
        409: 'Conflict',
    };

    return {
        name,
        originalRequest: structuredClone(request),
        status: estados[code],
        code,
        header: [
            ...(code === 204 ? [] : [{ key: 'Content-Type', value: 'application/json' }]),
            ...headers,
        ],
        cookie: [],
        body: contenido === undefined ? '' : JSON.stringify(contenido, null, 2),
    };
}

// Datos de ejemplo (respuestas reales del back con los mocks del repo).
const lucia = { id: 1, nombre: 'Lucía', apellido: 'Gómez' };

const cuotaVencida = {
    id: 1,
    alumno: lucia,
    periodo: '2026-08',
    monto: 25000,
    fechaVencimiento: '2026-08-10',
    pago: null,
    estado: 'vencida',
};

const cuotaPagada = {
    id: 2,
    alumno: { id: 2, nombre: 'Martín', apellido: 'Fernández' },
    periodo: '2026-08',
    monto: 30000,
    fechaVencimiento: '2026-08-10',
    pago: { id: 1, fechaPago: '2026-08-03', medioPago: 'debito' },
    estado: 'pagada',
};

const cuotaCreada = {
    id: 140,
    alumno: lucia,
    periodo: '2150-07',
    monto: 25000,
    fechaVencimiento: '2150-07-10',
    pago: null,
    estado: 'pendiente',
};

const datosCuota = {
    alumnoId: 1,
    periodo: '{{periodoCuota}}',
    monto: 25000,
    fechaVencimiento: '{{periodoCuota}}-10',
};

const datosModificados = {
    monto: 27500,
    fechaVencimiento: '{{periodoCuota}}-15',
};

// 1. Listar cuotas
const listado = request(
    'GET',
    ['cuotas'],
    'Lista cuotas con paginación, filtros y orden. sortBy: id, fechaVencimiento (por defecto), periodo o monto. Filtros: alumnoId, estado (pagada, pendiente o vencida) y periodo (AAAA-MM). El estado lo calcula el servidor.',
    undefined,
    [
        { key: 'page', value: '1' },
        { key: 'limit', value: '10' },
        { key: 'sortBy', value: 'fechaVencimiento' },
        { key: 'order', value: 'asc' },
        { key: 'alumnoId', value: '1', disabled: true },
        { key: 'periodo', value: '2026-11', disabled: true },
        {
            key: 'estado',
            value: 'vencida',
            description: 'pagada, pendiente o vencida',
            disabled: true,
        },
    ],
);

const listadoDeDos = structuredClone(listado);
listadoDeDos.url = url(
    ['cuotas'],
    [
        { key: 'page', value: '1' },
        { key: 'limit', value: '2' },
        { key: 'sortBy', value: 'fechaVencimiento' },
        { key: 'order', value: 'asc' },
    ],
);

const listadoInvalido = structuredClone(listado);
listadoInvalido.url = url(['cuotas'], [{ key: 'sortBy', value: 'alumno' }]);

// 2. Ver cuota
const detalle = request(
    'GET',
    ['cuotas', '{{cuotaId}}'],
    'Detalle de una cuota por ID (variable cuotaId, por defecto 1), con el alumno, el estado calculado y el pago si está pagada. 404 si no existe.',
);

const detalleInexistente = structuredClone(detalle);
detalleInexistente.url = url(['cuotas', '9999']);

// 3. Crear cuota
const alta = request(
    'POST',
    ['cuotas'],
    'Da de alta una cuota para el alumno 1. El período se genera en el pre-request (periodoCuota, un mes de un año lejano) para que se pueda correr muchas veces sin chocar. Guarda el ID en cuotaCreadaId. 400 si el alumno no existe o algún campo es inválido; 409 si el alumno ya tiene una cuota para ese período.',
    datosCuota,
);

const altaAlumnoInexistente = structuredClone(alta);
altaAlumnoInexistente.body.raw = JSON.stringify({ ...datosCuota, alumnoId: 9999 }, null, 2);

// 4. Modificar cuota
const modificacion = request(
    'PUT',
    ['cuotas', '{{cuotaCreadaId}}'],
    'Modifica monto y fechaVencimiento de la cuota creada en Crear cuota (cuotaCreadaId), así no se tocan los datos de demo. 404 si no existe; 409 si la cuota ya está pagada.',
    datosModificados,
);

const modificacionInexistente = structuredClone(modificacion);
modificacionInexistente.url = url(['cuotas', '9999']);

const modificacionPagada = structuredClone(modificacion);
modificacionPagada.url = url(['cuotas', '2']);

// 5. Eliminar cuota
const eliminacion = request(
    'DELETE',
    ['cuotas', '{{cuotaCreadaId}}'],
    'Baja física de la cuota creada (cuotaCreadaId), así la colección no deja datos de prueba. 404 si no existe; 409 si la cuota ya está pagada.',
);

const eliminacionInexistente = structuredClone(eliminacion);
eliminacionInexistente.url = url(['cuotas', '9999']);

const eliminacionPagada = structuredClone(eliminacion);
eliminacionPagada.url = url(['cuotas', '2']);

carpeta.description =
    'TUP-83. Ejecutar antes Auth > Login. Correr la carpeta en orden: Listar, Ver, Crear, Modificar y Eliminar. Modificar y Eliminar usan la cuota recién creada, así no se tocan los datos de demo y no quedan datos de prueba. Funciona igual con el entorno Local y con Producción (Render). Los pagos de las cuotas están en la carpeta Pagos. Los ejemplos guardados son ilustrativos: IDs y período cambian en cada corrida.';

carpeta.auth = {
    type: 'bearer',
    bearer: [{ key: 'token', value: '{{token}}', type: 'string' }],
};

carpeta.item = [
    {
        name: 'Listar cuotas',
        event: [
            evento('test', [
                "pm.test('Responde 200', () => pm.response.to.have.status(200));",
                "pm.test('Devuelve data y meta', () => {",
                '  const json = pm.response.json();',
                "  pm.expect(json.data).to.be.an('array');",
                "  pm.expect(json.meta).to.have.property('total');",
                '});',
            ]),
        ],
        request: listado,
        response: [
            ejemplo(listadoDeDos, '200 - listado paginado', 200, {
                data: [cuotaVencida, cuotaPagada],
                meta: { page: 1, limit: 2, total: 139, totalPages: 70 },
            }),
            ejemplo(listadoInvalido, '400 - sortBy no permitido', 400, {
                error: 'Campo de orden no permitido',
            }),
        ],
    },
    {
        name: 'Ver cuota',
        event: [
            evento('test', [
                "pm.test('Responde 200', () => pm.response.to.have.status(200));",
                "pm.test('Devuelve la cuota pedida con su estado', () => {",
                '  const cuota = pm.response.json().data;',
                "  pm.expect(String(cuota.id)).to.eql(pm.collectionVariables.get('cuotaId'));",
                "  pm.expect(cuota).to.have.property('estado');",
                '});',
            ]),
        ],
        request: detalle,
        response: [
            ejemplo(detalle, '200 - cuota', 200, { data: cuotaVencida }),
            ejemplo(detalleInexistente, '404 - cuota inexistente', 404, {
                error: 'Cuota no encontrada',
            }),
        ],
    },
    {
        name: 'Crear cuota',
        event: [
            evento('prerequest', [
                'const anio = 2100 + Math.floor(Math.random() * 800);',
                'const mes = String(1 + Math.floor(Math.random() * 12)).padStart(2, "0");',
                "pm.collectionVariables.set('periodoCuota', `${anio}-${mes}`);",
                "pm.collectionVariables.unset('cuotaCreadaId');",
            ]),
            evento('test', [
                "pm.test('Responde 201', () => pm.response.to.have.status(201));",
                'if (pm.response.code === 201) {',
                '  const cuota = pm.response.json().data;',
                "  pm.collectionVariables.set('cuotaCreadaId', String(cuota.id));",
                "  pm.test('Queda pendiente y devuelve Location', () => {",
                "    pm.expect(cuota.estado).to.eql('pendiente');",
                "    pm.expect(cuota.periodo).to.eql(pm.collectionVariables.get('periodoCuota'));",
                "    pm.expect(pm.response.headers.get('Location')).to.eql(`/api/v1/cuotas/${cuota.id}`);",
                '  });',
                '}',
            ]),
        ],
        request: alta,
        response: [
            ejemplo(alta, '201 - cuota creada (ID ilustrativo)', 201, { data: cuotaCreada }, [
                { key: 'Location', value: '/api/v1/cuotas/140' },
            ]),
            ejemplo(altaAlumnoInexistente, '400 - alumno inexistente', 400, {
                error: 'El alumno indicado no existe',
            }),
            ejemplo(alta, '409 - el alumno ya tiene cuota en ese período', 409, {
                error: 'El alumno ya tiene una cuota para ese período',
            }),
        ],
    },
    {
        name: 'Modificar cuota',
        event: [
            evento('test', [
                "pm.test('Responde 200', () => pm.response.to.have.status(200));",
                "pm.test('Guarda el monto y el vencimiento nuevos', () => {",
                '  const cuota = pm.response.json().data;',
                '  pm.expect(cuota.monto).to.eql(27500);',
                "  pm.expect(cuota.fechaVencimiento).to.eql(`${pm.collectionVariables.get('periodoCuota')}-15`);",
                '});',
            ]),
        ],
        request: modificacion,
        response: [
            ejemplo(modificacion, '200 - cuota modificada', 200, {
                data: { ...cuotaCreada, monto: 27500, fechaVencimiento: '2150-07-15' },
            }),
            ejemplo(modificacionInexistente, '404 - cuota inexistente', 404, {
                error: 'Cuota no encontrada',
            }),
            ejemplo(modificacionPagada, '409 - cuota ya pagada', 409, {
                error: 'No se puede modificar una cuota que ya está pagada',
            }),
        ],
    },
    {
        name: 'Eliminar cuota',
        event: [evento('test', ["pm.test('Responde 204', () => pm.response.to.have.status(204));"])],
        request: eliminacion,
        response: [
            ejemplo(eliminacion, '204 - cuota eliminada', 204),
            ejemplo(eliminacionInexistente, '404 - cuota inexistente', 404, {
                error: 'Cuota no encontrada',
            }),
            ejemplo(eliminacionPagada, '409 - cuota ya pagada', 409, {
                error: 'No se puede eliminar una cuota que ya está pagada',
            }),
        ],
    },
];

// Variables de la colección que usa la carpeta (se agregan si faltan).
const variables = [
    ['cuotaId', '1'],
    ['periodoCuota', ''],
    ['cuotaCreadaId', ''],
];

coleccion.variable = coleccion.variable ?? [];

for (const [key, value] of variables) {
    if (!coleccion.variable.some((variable) => variable.key === key)) {
        coleccion.variable.push({ key, value });
    }
}

guardarJson(rutaColeccion, coleccion);
console.log('Carpeta Cuotas actualizada.');