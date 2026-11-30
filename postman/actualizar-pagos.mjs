import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.join(__dirname, '..');
const rutaColeccion = path.join(__dirname, 'FitCore.postman_collection.json');

function leerJson(ruta) {
  return JSON.parse(fs.readFileSync(ruta, 'utf8'));
}

function guardarJson(ruta, contenido) {
  fs.writeFileSync(ruta, `${JSON.stringify(contenido, null, 2)}\n`, 'utf8');
}

const coleccion = leerJson(rutaColeccion);
const pagos = leerJson(path.join(raiz, 'src', 'mocks', 'pagos.json'));
const cuotas = leerJson(path.join(raiz, 'src', 'mocks', 'cuotas.json'));

const pagoBase = pagos[0];
const cuotaImpaga = cuotas.find((item) => item.pago === null);

if (!pagoBase) {
  throw new Error('No se encontró ningún pago en src/mocks/pagos.json.');
}

if (!cuotaImpaga) {
  throw new Error('No se encontró ninguna cuota impaga en src/mocks/cuotas.json.');
}

function url(segmentos, query = []) {
  const habilitados = query.filter((item) => !item.disabled);
  const parametros = habilitados
    .map((item) => `${item.key}=${encodeURIComponent(item.value)}`)
    .join('&');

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

function ejemplo(req, name, code, contenido, headers = []) {
  const estados = {
    200: 'OK',
    201: 'Created',
    204: 'No Content',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    409: 'Conflict',
  };

  return {
    name,
    originalRequest: structuredClone(req),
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

const listado = request(
  'GET',
  ['pagos'],
  'Lista pagos paginados, ordenados y filtrables por alumno, fecha (o rango desde/hasta) y medio de pago. Ejecutar Auth > Login antes. Administración ve todos; Alumno solo ve los suyos.',
  undefined,
  [
    { key: 'page', value: '1' },
    { key: 'limit', value: '10' },
    { key: 'sortBy', value: 'fechaPago' },
    { key: 'order', value: 'desc' },
    { key: 'alumnoId', value: String(pagoBase.cuota.alumno.id), disabled: true },
    { key: 'fecha', value: pagoBase.fechaPago, disabled: true },
    { key: 'desde', value: '2026-08-01', disabled: true },
    { key: 'hasta', value: '2026-11-30', disabled: true },
    { key: 'medioPago', value: 'efectivo', disabled: true },
  ],
);

const detalle = request(
  'GET',
  ['pagos', '{{pagoId}}'],
  'Devuelve todos los atributos de un pago existente. Administración puede ver cualquiera; Alumno solo los propios. Requiere Login.',
);

const datosCreacion = {
  cuotaId: cuotaImpaga.id,
  monto: cuotaImpaga.monto,
  medioPago: 'efectivo',
  fechaPago: '2026-11-30',
};

const registrar = request(
  'POST',
  ['pagos'],
  'Registra un pago para una cuota impaga (solo Administración). Pasa la cuota a pagada y guarda su ID en pagoCreadoId para poder anularlo después sin ensuciar los datos.',
  datosCreacion,
);

const anular = request(
  'DELETE',
  ['pagos', '{{pagoCreadoId}}'],
  'Anula el pago de prueba creado por POST (solo Administración) y deja la cuota impaga nuevamente. Ejecutar Registrar pago antes.',
);

const datosModificacion = {
  medioPago: 'transferencia',
  fechaPago: '2026-11-29',
};

const modificar = request(
  'PATCH',
  ['pagos', '{{pagoCreadoId}}'],
  'Corrige el medio y/o la fecha del pago de prueba creado por POST (solo Administración). El monto y la cuota no se modifican: si están mal, el pago se anula y se registra de nuevo. Ejecutar Registrar pago antes.',
  datosModificacion,
);

const idEjemploCreado = Math.max(...pagos.map((p) => p.id)) + 1;
const pagoCreadoEjemplo = {
  id: idEjemploCreado,
  cuota: {
    id: cuotaImpaga.id,
    periodo: cuotaImpaga.periodo,
    alumno: { ...cuotaImpaga.alumno },
  },
  fechaPago: datosCreacion.fechaPago,
  monto: datosCreacion.monto,
  medioPago: datosCreacion.medioPago,
  registradoPor: { ...pagoBase.registradoPor },
};

const comprobarPagoCreado = evento('prerequest', [
  "const id = pm.collectionVariables.get('pagoCreadoId');",
  'if (!id || !/^[1-9]\\d*$/.test(String(id))) {',
  "  throw new Error('Ejecutá Registrar pago antes de modificarlo o anularlo.');",
  '}',
]);

const requests = [
  {
    name: 'Listar pagos',
    request: listado,
    event: [
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        'if (pm.response.code === 200) {',
        '  const body = pm.response.json();',
        "  pm.test('Devuelve data y meta', () => {",
        '    pm.expect(body.data).to.be.an("array");',
        '    pm.expect(body.meta).to.have.property("page");',
        '    pm.expect(body.meta).to.have.property("total");',
        '    pm.expect(body.meta).to.have.property("totalPages");',
        '  });',
        '}',
      ]),
    ],
    response: [
      ejemplo(listado, '200 - listado de pagos', 200, {
        data: [pagoBase],
        meta: {
          page: 1,
          limit: 10,
          total: pagos.length,
          totalPages: Math.ceil(pagos.length / 10),
        },
      }),
      ejemplo(listado, '401 - sin sesión', 401, {
        error: 'No hay sesión iniciada',
      }),
      ejemplo(listado, '403 - sin permisos (Profesor)', 403, {
        error: 'No tenés permiso para realizar esta acción',
      }),
    ],
  },
  {
    name: 'Ver pago',
    request: detalle,
    event: [
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        'if (pm.response.code === 200) {',
        '  const pago = pm.response.json().data;',
        "  pm.test('Devuelve todos los atributos del pago', () => {",
        '    pm.expect(pago).to.include.all.keys(',
        '      "id", "cuota", "fechaPago", "monto", "medioPago", "registradoPor"',
        '    );',
        '  });',
        '}',
      ]),
    ],
    response: [
      ejemplo(detalle, '200 - detalle de pago', 200, { data: pagoBase }),
      ejemplo(detalle, '400 - ID inválido', 400, {
        error: 'El ID debe ser un entero positivo',
      }),
      ejemplo(detalle, '404 - pago inexistente', 404, {
        error: 'Pago no encontrado',
      }),
    ],
  },
  {
    name: 'Registrar pago',
    request: registrar,
    event: [
      evento('prerequest', ["pm.collectionVariables.unset('pagoCreadoId');"]),
      evento('test', [
        "pm.test('Responde 201', () => pm.response.to.have.status(201));",
        'if (pm.response.code === 201) {',
        '  const pago = pm.response.json().data;',
        "  pm.collectionVariables.set('pagoCreadoId', String(pago.id));",
        "  pm.test('Registra el pago y devuelve Location', () => {",
        '    pm.expect(pago.cuota.id).to.eql(1);',
        '    pm.expect(pago.registradoPor).to.have.property("id");',
        '    pm.expect(pm.response.headers.get("Location"))',
        '      .to.eql(`/api/v1/pagos/${pago.id}`);',
        '  });',
        '}',
      ]),
    ],
    response: [
      ejemplo(
        registrar,
        '201 - pago registrado (ID ilustrativo)',
        201,
        { data: pagoCreadoEjemplo },
        [{ key: 'Location', value: `/api/v1/pagos/${idEjemploCreado}` }],
      ),
      ejemplo(registrar, '400 - datos inválidos', 400, {
        error: 'medioPago debe ser efectivo, transferencia, debito o credito',
      }),
      ejemplo(registrar, '409 - cuota ya pagada', 409, {
        error: 'La cuota ya tiene un pago registrado',
      }),
    ],
  },
  {
    name: 'Modificar pago',
    request: modificar,
    event: [
      comprobarPagoCreado,
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        'if (pm.response.code === 200) {',
        '  const pago = pm.response.json().data;',
        "  pm.test('Corrige medio y fecha sin cambiar el monto', () => {",
        `    pm.expect(pago.medioPago).to.eql("${datosModificacion.medioPago}");`,
        `    pm.expect(pago.fechaPago).to.eql("${datosModificacion.fechaPago}");`,
        `    pm.expect(pago.monto).to.eql(${datosCreacion.monto});`,
        '  });',
        '}',
      ]),
    ],
    response: [
      ejemplo(modificar, '200 - pago corregido', 200, {
        data: { ...pagoCreadoEjemplo, ...datosModificacion },
      }),
      ejemplo(modificar, '400 - campo no modificable', 400, {
        error: 'Solo se pueden modificar medioPago y fechaPago',
      }),
      ejemplo(modificar, '404 - pago inexistente', 404, {
        error: 'Pago no encontrado',
      }),
    ],
  },
  {
    name: 'Anular pago',
    request: anular,
    event: [
      comprobarPagoCreado,
      evento('test', [
        "pm.test('Responde 204', () => pm.response.to.have.status(204));",
        'if (pm.response.code === 204) {',
        "  pm.test('Respuesta sin cuerpo', () => {",
        '    pm.expect(pm.response.text()).to.eql("");',
        '  });',
        "  pm.collectionVariables.unset('pagoCreadoId');",
        '}',
      ]),
    ],
    response: [
      ejemplo(anular, '204 - pago anulado', 204),
      ejemplo(anular, '404 - pago inexistente', 404, {
        error: 'Pago no encontrado',
      }),
    ],
  },
];

let carpeta = coleccion.item.find((item) => item.name === 'Pagos');

if (!carpeta) {
  carpeta = { name: 'Pagos', item: [] };
  const indiceCuotas = coleccion.item.findIndex((item) => item.name === 'Cuotas');
  if (indiceCuotas >= 0) {
    coleccion.item.splice(indiceCuotas + 1, 0, carpeta);
  } else {
    coleccion.item.push(carpeta);
  }
}

// Los requests quedan en el orden de `requests` (Modificar tiene que ir antes de Anular);
// si la carpeta tiene otros requests agregados a mano, se conservan al final.
const nombres = new Set(requests.map((item) => item.name));

carpeta.item = [...requests, ...(carpeta.item ?? []).filter((item) => !nombres.has(item.name))];

carpeta.description =
  'TUP-249. Ejecutar Auth > Login como Administración. ' +
  'Luego: Listar pagos, Ver pago, Registrar pago, Modificar pago y Anular pago. ' +
  'De un pago solo se corrigen el medio y la fecha (PATCH); el monto y la cuota no se modifican: ' +
  'si están mal, el pago se anula con DELETE y se registra de nuevo, para conservar trazabilidad. ' +
  'Los ejemplos guardados son ilustrativos.';

carpeta.auth = {
  type: 'bearer',
  bearer: [{ key: 'token', value: '{{token}}', type: 'string' }],
};

coleccion.variable ??= [];

for (const variable of [
  { key: 'pagoId', value: String(pagoBase.id) },
  { key: 'pagoCreadoId', value: '' },
]) {
  const existente = coleccion.variable.find((item) => item.key === variable.key);

  if (existente) {
    existente.value = variable.value;
  } else {
    coleccion.variable.push(variable);
  }
}

guardarJson(rutaColeccion, coleccion);

console.log('Carpeta Pagos actualizada con los 5 endpoints, ejemplos y pruebas.');
