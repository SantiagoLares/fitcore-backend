// Regenera la carpeta Alumnos de la colección de Postman (TUP-36):
// requests con descripción, scripts de prueba y ejemplos de respuesta.
// Uso (desde la raíz del back): node postman/actualizar-alumnos.cjs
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
const carpeta = coleccion.item.find((item) => item.name === 'Alumnos');

if (!carpeta) {
    throw new Error('No existe la carpeta Alumnos en la colección.');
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

// JSON del body. Las variables numéricas van sin comillas para que el back reciba un número.
function cuerpo(body) {
    return JSON.stringify(body, null, 2).replace('"{{usuarioAlumnoId}}"', '{{usuarioAlumnoId}}');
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
                    raw: cuerpo(body),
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
const lucia = {
    id: 1,
    usuarioId: 11,
    dni: '43396013',
    nombre: 'Lucía',
    apellido: 'Gómez',
    email: 'lucia.gomez88@gmail.com',
    telefono: '2916501511',
    fechaAlta: '2024-03-04',
    estado: 'activo',
};

const candela = {
    id: 17,
    usuarioId: 27,
    dni: '43602997',
    nombre: 'Candela',
    apellido: 'Aguirre',
    email: 'candela.aguirre95@yahoo.com.ar',
    telefono: '2914521091',
    fechaAlta: '2025-07-19',
    estado: 'activo',
};

const julieta = {
    id: 9,
    usuarioId: 19,
    dni: '44809666',
    nombre: 'Julieta',
    apellido: 'Álvarez',
    email: 'alvarez.julieta@gmail.com',
    telefono: '2916730030',
    fechaAlta: '2024-11-11',
    estado: 'activo',
};

const datosAlumno = {
    usuarioId: '{{usuarioAlumnoId}}',
    dni: '{{dniAlumno}}',
    nombre: 'Juan',
    apellido: 'Gómez',
    email: 'juan.gomez@mail.com',
    telefono: '2915551234',
};

const alumnoCreado = {
    id: 33,
    usuarioId: 131,
    dni: '59525419',
    nombre: 'Juan',
    apellido: 'Gómez',
    email: 'juan.gomez@mail.com',
    telefono: '2915551234',
    fechaAlta: '2026-11-30',
    estado: 'activo',
};

// 1. Listar alumnos
const listado = request(
    'GET',
    ['alumnos'],
    'Lista alumnos con paginación, filtros y orden. sortBy: id, apellido (por defecto), nombre, dni o fechaAlta. Filtros: search (nombre, apellido, DNI o email), nombre, dni, email y estado (activo o baja). Sin filtro de estado devuelve todos.',
    undefined,
    [
        { key: 'page', value: '1' },
        { key: 'limit', value: '10' },
        { key: 'sortBy', value: 'apellido' },
        { key: 'order', value: 'asc' },
        { key: 'search', value: 'gomez', disabled: true },
        { key: 'estado', value: 'activo', description: 'activo o baja', disabled: true },
    ],
);

const listadoDeDos = structuredClone(listado);
listadoDeDos.url = url(
    ['alumnos'],
    [
        { key: 'page', value: '1' },
        { key: 'limit', value: '2' },
        { key: 'sortBy', value: 'apellido' },
        { key: 'order', value: 'asc' },
    ],
);

const listadoInvalido = structuredClone(listado);
listadoInvalido.url = url(['alumnos'], [{ key: 'sortBy', value: 'edad' }]);

// 2. Ver alumno
const detalle = request(
    'GET',
    ['alumnos', '{{alumnoId}}'],
    'Detalle de un alumno por ID (variable alumnoId, por defecto 1). 404 si no existe.',
);

const detalleInexistente = structuredClone(detalle);
detalleInexistente.url = url(['alumnos', '9999']);

// 3. Crear usuario para el alumno
const usuarioNuevo = request(
    'POST',
    ['usuarios'],
    'Paso previo a Crear alumno: crea un usuario con perfil Alumno (el email único se genera en el pre-request, variable emailAlumno) y guarda su ID en usuarioAlumnoId. Requiere Auth > Login como Administración.',
    {
        nombre: 'Alumno Postman',
        email: '{{emailAlumno}}',
        password: 'secreto123',
        perfil: 'Alumno',
    },
);

// 4. Crear alumno
const alta = request(
    'POST',
    ['alumnos'],
    'Da de alta un alumno para el usuario creado en el paso anterior (usuarioAlumnoId). El DNI se genera en el pre-request (dniAlumno) para que se pueda correr muchas veces. Guarda el ID en alumnoCreadoId. 400 si el usuario no existe o no tiene perfil Alumno; 409 si el DNI ya existe o el usuario ya tiene alumno.',
    datosAlumno,
);

const altaUsuarioInvalido = structuredClone(alta);
altaUsuarioInvalido.body.raw = JSON.stringify({ ...datosAlumno, usuarioId: 1 }, null, 2);

const altaDniRepetido = structuredClone(alta);
altaDniRepetido.body.raw = cuerpo({ ...datosAlumno, dni: '43396013' });

// 5. Modificar alumno
const datosModificados = { ...datosAlumno, telefono: '2914440000', estado: 'activo' };

const modificacion = request(
    'PUT',
    ['alumnos', '{{alumnoCreadoId}}'],
    'Modifica el alumno creado en Crear alumno (alumnoCreadoId), así no se tocan los datos de demo. Mismos campos que el POST más estado (permite reactivar). 404 si no existe; 409 si el DNI ya es de otro alumno.',
    datosModificados,
);

const modificacionInexistente = structuredClone(modificacion);
modificacionInexistente.url = url(['alumnos', '9999']);

const modificacionDniRepetido = structuredClone(modificacion);
modificacionDniRepetido.body.raw = cuerpo({ ...datosModificados, dni: '43396013' });

// 6. Dar de baja alumno
const baja = request(
    'DELETE',
    ['alumnos', '{{alumnoCreadoId}}'],
    'Baja lógica del alumno creado (alumnoCreadoId): pasa a estado baja y se cancelan sus inscripciones activas. Se conservan cuotas y pagos. 404 si no existe.',
);

const bajaInexistente = structuredClone(baja);
bajaInexistente.url = url(['alumnos', '9999']);

carpeta.description =
    'TUP-36. Ejecutar antes Auth > Login como Administración. Correr la carpeta en orden: Listar, Ver, Crear usuario para el alumno, Crear alumno, Modificar y Dar de baja. Modificar y Dar de baja usan el alumno recién creado, así no se tocan los datos de demo. Funciona igual con el entorno Local y con Producción (Render). Los ejemplos guardados son ilustrativos: IDs y DNI cambian en cada corrida.';

carpeta.auth = {
    type: 'bearer',
    bearer: [{ key: 'token', value: '{{token}}', type: 'string' }],
};

carpeta.item = [
    {
        name: 'Listar alumnos',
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
                data: [candela, julieta],
                meta: { page: 1, limit: 2, total: 32, totalPages: 16 },
            }),
            ejemplo(listadoInvalido, '400 - sortBy no permitido', 400, {
                error: 'Campo de orden no permitido',
            }),
        ],
    },
    {
        name: 'Ver alumno',
        event: [
            evento('test', [
                "pm.test('Responde 200', () => pm.response.to.have.status(200));",
                "pm.test('Devuelve el alumno pedido', () => {",
                "  pm.expect(String(pm.response.json().data.id)).to.eql(pm.collectionVariables.get('alumnoId'));",
                '});',
            ]),
        ],
        request: detalle,
        response: [
            ejemplo(detalle, '200 - alumno', 200, { data: lucia }),
            ejemplo(detalleInexistente, '404 - alumno inexistente', 404, {
                error: 'Alumno no encontrado',
            }),
        ],
    },
    {
        name: 'Crear usuario para el alumno',
        event: [
            evento('prerequest', [
                "pm.collectionVariables.set('emailAlumno', `alumno.${Date.now()}@mail.com`);",
                "pm.collectionVariables.unset('usuarioAlumnoId');",
            ]),
            evento('test', [
                "pm.test('Responde 201', () => pm.response.to.have.status(201));",
                'if (pm.response.code === 201) {',
                "  pm.collectionVariables.set('usuarioAlumnoId', String(pm.response.json().data.id));",
                '}',
            ]),
        ],
        request: usuarioNuevo,
        response: [
            ejemplo(
                usuarioNuevo,
                '201 - usuario con perfil Alumno (ID ilustrativo)',
                201,
                {
                    data: {
                        id: 131,
                        nombre: 'Alumno Postman',
                        email: 'alumno.1796059525352@mail.com',
                        perfil: 'Alumno',
                        activo: true,
                    },
                },
                [{ key: 'Location', value: '/api/v1/usuarios/131' }],
            ),
        ],
    },
    {
        name: 'Crear alumno',
        event: [
            evento('prerequest', [
                "pm.collectionVariables.set('dniAlumno', String(Date.now()).slice(-8));",
                "pm.collectionVariables.unset('alumnoCreadoId');",
            ]),
            evento('test', [
                "pm.test('Responde 201', () => pm.response.to.have.status(201));",
                'if (pm.response.code === 201) {',
                '  const alumno = pm.response.json().data;',
                "  pm.collectionVariables.set('alumnoCreadoId', String(alumno.id));",
                "  pm.test('Queda activo y devuelve Location', () => {",
                "    pm.expect(alumno.estado).to.eql('activo');",
                "    pm.expect(pm.response.headers.get('Location')).to.eql(`/api/v1/alumnos/${alumno.id}`);",
                '  });',
                '}',
            ]),
        ],
        request: alta,
        response: [
            ejemplo(alta, '201 - alumno creado (ID ilustrativo)', 201, { data: alumnoCreado }, [
                { key: 'Location', value: '/api/v1/alumnos/33' },
            ]),
            ejemplo(altaUsuarioInvalido, '400 - usuario sin perfil Alumno', 400, {
                error: 'El usuario debe existir y tener perfil Alumno',
            }),
            ejemplo(altaDniRepetido, '409 - DNI ya registrado', 409, {
                error: 'El DNI ya está registrado',
            }),
        ],
    },
    {
        name: 'Modificar alumno',
        event: [
            evento('test', [
                "pm.test('Responde 200', () => pm.response.to.have.status(200));",
                "pm.test('Guarda el teléfono nuevo', () => {",
                "  pm.expect(pm.response.json().data.telefono).to.eql('2914440000');",
                '});',
            ]),
        ],
        request: modificacion,
        response: [
            ejemplo(modificacion, '200 - alumno modificado', 200, {
                data: { ...alumnoCreado, telefono: '2914440000' },
            }),
            ejemplo(modificacionInexistente, '404 - alumno inexistente', 404, {
                error: 'Alumno no encontrado',
            }),
            ejemplo(modificacionDniRepetido, '409 - DNI de otro alumno', 409, {
                error: 'El DNI ya está registrado',
            }),
        ],
    },
    {
        name: 'Dar de baja alumno',
        event: [evento('test', ["pm.test('Responde 204', () => pm.response.to.have.status(204));"])],
        request: baja,
        response: [
            ejemplo(baja, '204 - alumno dado de baja', 204),
            ejemplo(bajaInexistente, '404 - alumno inexistente', 404, {
                error: 'Alumno no encontrado',
            }),
        ],
    },
];

// Variables de la colección que usa la carpeta (se agregan si faltan).
const variables = [
    ['alumnoId', '1'],
    ['emailAlumno', ''],
    ['usuarioAlumnoId', ''],
    ['dniAlumno', ''],
    ['alumnoCreadoId', ''],
];

coleccion.variable = coleccion.variable ?? [];

for (const [key, value] of variables) {
    if (!coleccion.variable.some((variable) => variable.key === key)) {
        coleccion.variable.push({ key, value });
    }
}

guardarJson(rutaColeccion, coleccion);
console.log('Carpeta Alumnos actualizada.');