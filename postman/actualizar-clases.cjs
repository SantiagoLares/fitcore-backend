const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const rutaColeccion = path.join(
  __dirname,
  'FitCore.postman_collection.json',
);
const rutaProduccion = path.join(
  __dirname,
  'environments',
  'FitCore.produccion.postman_environment.json',
);

function leerJson(ruta) {
  return JSON.parse(fs.readFileSync(ruta, 'utf8'));
}

function guardarJson(ruta, contenido) {
  fs.writeFileSync(
    ruta,
    `${JSON.stringify(contenido, null, 2)}\n`,
    'utf8',
  );
}

const coleccion = leerJson(rutaColeccion);
const produccion = leerJson(rutaProduccion);
const clases = leerJson(
  path.join(raiz, 'src', 'mocks', 'clases.json'),
);

const claseBase = clases[0];

if (!claseBase?.profesor?.id) {
  throw new Error('No se encontró una clase con profesor en el mock.');
}

const carpeta = coleccion.item.find(
  (item) => item.name === 'Clases',
);

if (!carpeta) {
  throw new Error('No existe la carpeta Clases en la colección.');
}

const baseUrl = produccion.values.find(
  (variable) => variable.key === 'baseUrl',
);

if (!baseUrl) {
  throw new Error('Falta baseUrl en el entorno de producción.');
}

function url(segmentos, query = []) {
  const habilitados = query.filter((item) => !item.disabled);
  const parametros = habilitados
    .map((item) => `${item.key}=${encodeURIComponent(item.value)}`)
    .join('&');

  return {
    raw:
      `{{baseUrl}}/${segmentos.join('/')}` +
      (parametros ? `?${parametros}` : ''),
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

function ejemplo(request, name, code, contenido, headers = []) {
  const estados = {
    200: 'OK',
    201: 'Created',
    204: 'No Content',
    400: 'Bad Request',
    401: 'Unauthorized',
    404: 'Not Found',
    409: 'Conflict',
  };

  return {
    name,
    originalRequest: structuredClone(request),
    status: estados[code],
    code,
    header: [
      ...(code === 204
        ? []
        : [{ key: 'Content-Type', value: 'application/json' }]),
      ...headers,
    ],
    cookie: [],
    body:
      contenido === undefined
        ? ''
        : JSON.stringify(contenido, null, 2),
  };
}

function request(method, segmentos, description, body, query) {
  return {
    method,
    header: [
      { key: 'Accept', value: 'application/json' },
      ...(body
        ? [{ key: 'Content-Type', value: 'application/json' }]
        : []),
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

const listado = request(
  'GET',
  ['clases'],
  'Lista clases con paginación, filtros y orden. Ejecutar Auth > Login antes. Profesor solo ve sus clases asignadas.',
  undefined,
  [
    { key: 'page', value: '1' },
    { key: 'limit', value: '10' },
    { key: 'sortBy', value: 'nombre' },
    { key: 'order', value: 'asc' },
    { key: 'search', value: 'funcional', disabled: true },
    { key: 'tipo', value: 'Funcional', disabled: true },
    {
      key: 'profesorId',
      value: String(claseBase.profesor.id),
      disabled: true,
    },
    { key: 'diaSemana', value: 'lunes', disabled: true },
    { key: 'conCupo', value: 'true', disabled: true },
  ],
);

const detalle = request(
  'GET',
  ['clases', '{{claseId}}'],
  'Devuelve una clase con sus horarios. claseId identifica una clase existente del mock. Requiere Login.',
);

const datosCreacion = {
  nombre: 'Clase de prueba Postman',
  tipo: 'Funcional',
  cupoMaximo: 20,
  profesorId: claseBase.profesor.id,
  horarios: [
    {
      diaSemana: 'lunes',
      horaInicio: '12:00',
      horaFin: '13:00',
    },
    {
      diaSemana: 'miercoles',
      horaInicio: '12:00',
      horaFin: '13:00',
    },
  ],
};

const crear = request(
  'POST',
  ['clases'],
  'Crea una clase de prueba sin inscripciones. Guarda su ID en claseCreadaId para modificarla y eliminarla después.',
  datosCreacion,
);

const modificar = request(
  'PUT',
  ['clases', '{{claseCreadaId}}'],
  'Modifica únicamente la clase de prueba creada por POST. Ejecutar Crear clase antes. Los horarios no forman parte de este PUT.',
  {
    nombre: 'Clase de prueba Postman modificada',
    tipo: 'Funcional',
    cupoMaximo: 25,
    profesorId: claseBase.profesor.id,
  },
);

const eliminar = request(
  'DELETE',
  ['clases', '{{claseCreadaId}}'],
  'Elimina únicamente la clase de prueba creada por POST. No se puede eliminar una clase con inscripciones activas.',
);

const claseCreada = {
  id: 999,
  nombre: datosCreacion.nombre,
  tipo: datosCreacion.tipo,
  cupoMaximo: 20,
  cuposOcupados: 0,
  cuposDisponibles: 20,
  profesor: claseBase.profesor,
};

const claseDetalleCreada = {
  ...claseCreada,
  horarios: datosCreacion.horarios.map((horario, indice) => ({
    id: 999 + indice,
    claseId: 999,
    ...horario,
  })),
};

const comprobarClaseCreada = evento('prerequest', [
  "const id = pm.collectionVariables.get('claseCreadaId');",
  "if (!id || !/^[1-9]\\d*$/.test(String(id))) {",
  "  throw new Error('Ejecutá Crear clase antes de modificar o eliminar.');",
  '}',
]);

const requests = [
  {
    name: 'Listar clases',
    request: listado,
    event: [
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        'if (pm.response.code === 200) {',
        '  const body = pm.response.json();',
        "  pm.test('Devuelve data y meta', () => {",
        '    pm.expect(body.data).to.be.an("array");',
        '    pm.expect(body.meta).to.have.property("total");',
        '    pm.expect(body.meta).to.have.property("totalPages");',
        '  });',
        '}',
      ]),
    ],
    response: [
      ejemplo(listado, '200 - listado de ejemplo', 200, {
        data: [claseBase],
        meta: {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
        },
      }),
      ejemplo(listado, '401 - sin sesión', 401, {
        error: 'No hay sesión iniciada',
      }),
    ],
  },
  {
    name: 'Ver clase',
    request: detalle,
    event: [
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        'if (pm.response.code === 200) {',
        "  pm.test('Incluye horarios', () => {",
        '    pm.expect(pm.response.json().data.horarios).to.be.an("array");',
        '  });',
        '}',
      ]),
    ],
    response: [
      ejemplo(
        detalle,
        '200 - detalle de una clase de ejemplo',
        200,
        { data: claseDetalleCreada },
      ),
      ejemplo(detalle, '404 - clase inexistente', 404, {
        error: 'Clase no encontrada',
      }),
    ],
  },
  {
    name: 'Crear clase',
    request: crear,
    event: [
      evento('prerequest', [
        "pm.collectionVariables.unset('claseCreadaId');",
      ]),
      evento('test', [
        "pm.test('Responde 201', () => pm.response.to.have.status(201));",
        'if (pm.response.code === 201) {',
        '  const clase = pm.response.json().data;',
        "  pm.collectionVariables.set('claseCreadaId', String(clase.id));",
        "  pm.test('Crea una clase sin ocupados y devuelve Location', () => {",
        '    pm.expect(clase.cuposOcupados).to.eql(0);',
        '    pm.expect(clase.cuposDisponibles).to.eql(clase.cupoMaximo);',
        '    pm.expect(pm.response.headers.get("Location"))',
        '      .to.eql(`/api/v1/clases/${clase.id}`);',
        '  });',
        '}',
      ]),
    ],
    response: [
      ejemplo(
        crear,
        '201 - clase creada, ID ilustrativo',
        201,
        { data: claseDetalleCreada },
        [{ key: 'Location', value: '/api/v1/clases/999' }],
      ),
      ejemplo(crear, '400 - nombre obligatorio', 400, {
        error: 'nombre es obligatorio y debe ser un texto',
      }),
    ],
  },
  {
    name: 'Modificar clase',
    request: modificar,
    event: [
      comprobarClaseCreada,
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        'if (pm.response.code === 200) {',
        "  pm.test('Actualiza el cupo máximo', () => {",
        '    pm.expect(pm.response.json().data.cupoMaximo).to.eql(25);',
        '  });',
        '}',
      ]),
    ],
    response: [
      ejemplo(modificar, '200 - clase modificada', 200, {
        data: {
          ...claseCreada,
          nombre: 'Clase de prueba Postman modificada',
          cupoMaximo: 25,
          cuposDisponibles: 25,
        },
      }),
      ejemplo(modificar, '409 - cupo menor que ocupados', 409, {
        error: 'El cupo máximo no puede ser menor que los cupos ocupados',
      }),
    ],
  },
  {
    name: 'Eliminar clase',
    request: eliminar,
    event: [
      comprobarClaseCreada,
      evento('test', [
        "pm.test('Responde 204', () => pm.response.to.have.status(204));",
        'if (pm.response.code === 204) {',
        "  pm.test('Respuesta sin cuerpo', () => {",
        '    pm.expect(pm.response.text()).to.eql("");',
        '  });',
        "  pm.collectionVariables.unset('claseCreadaId');",
        '}',
      ]),
    ],
    response: [
      ejemplo(eliminar, '204 - clase eliminada', 204),
      ejemplo(eliminar, '409 - tiene inscripciones activas', 409, {
        error: 'La clase tiene inscripciones activas',
      }),
    ],
  },
];

// Actualiza las requests conocidas y conserva otras que tenga el equipo.
const porNombre = new Map(
  requests.map((item) => [item.name, item]),
);

carpeta.item = (carpeta.item ?? []).map((item) => {
  const actualizado = porNombre.get(item.name);

  if (!actualizado) return item;

  porNombre.delete(item.name);
  return actualizado;
});

carpeta.item.push(...porNombre.values());

carpeta.description =
  'TUP-59. Ejecutar Auth > Login como Administración. ' +
  'Luego: Listar clases, Ver clase, Crear clase, Modificar clase y Eliminar clase. ' +
  'Los ejemplos guardados son ilustrativos. ' +
  'POST, PUT y DELETE modifican datos en memoria del entorno seleccionado.';

carpeta.auth = {
  type: 'bearer',
  bearer: [
    { key: 'token', value: '{{token}}', type: 'string' },
  ],
};

coleccion.variable ??= [];

for (const variable of [
  { key: 'claseId', value: String(claseBase.id) },
  { key: 'claseCreadaId', value: '' },
]) {
  const existente = coleccion.variable.find(
    (item) => item.key === variable.key,
  );

  if (existente) {
    existente.value = variable.value;
  } else {
    coleccion.variable.push(variable);
  }
}

baseUrl.value =
  'https://fitcore-backend-sif7.onrender.com/api/v1';
baseUrl.enabled = true;

guardarJson(rutaColeccion, coleccion);
guardarJson(rutaProduccion, produccion);

console.log('Clases actualizadas con ejemplos y pruebas.');
console.log('URL de Render corregida.');