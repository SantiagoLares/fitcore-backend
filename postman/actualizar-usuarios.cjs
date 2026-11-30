// Regenera la carpeta Usuarios de la colección de Postman (TUP-225):
// requests con descripción, scripts de prueba y ejemplos de respuesta.
// Uso (desde la raíz del back): node postman/actualizar-usuarios.cjs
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
const carpeta = coleccion.item.find((item) => item.name === 'Usuarios');

if (!carpeta) {
  throw new Error('No existe la carpeta Usuarios en la colección.');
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
    401: 'Unauthorized',
    403: 'Forbidden',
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

// Copia de un request con otra URL y/o otro body (para los ejemplos de error).
function variante(base, { segmentos, query, body, auth } = {}) {
  const copia = structuredClone(base);
  if (segmentos) copia.url = url(segmentos, query);
  if (body) copia.body.raw = JSON.stringify(body, null, 2);
  if (auth) copia.auth = auth;
  return copia;
}

// Datos de ejemplo (respuestas reales del back con los mocks del repo).
const ana = {
  id: 1,
  nombre: 'Ana Pérez',
  email: 'admin@fitcore.com',
  perfil: 'Administración',
  activo: true,
};

const lucia = {
  id: 11,
  nombre: 'Lucía Gómez',
  email: 'lucia.gomez88@gmail.com',
  perfil: 'Alumno',
  activo: true,
};

const usuarioCreado = {
  id: 131,
  nombre: 'Usuario Postman',
  email: 'usuario.1796062907095@mail.com',
  perfil: 'Alumno',
  activo: true,
};

const datosUsuario = {
  nombre: 'Usuario Postman',
  email: '{{emailUsuario}}',
  password: 'secreto123',
  perfil: 'Alumno',
};

const datosModificados = {
  nombre: 'Usuario Postman Editado',
  email: '{{emailUsuario}}',
  perfil: 'Alumno',
  activo: true,
};

// 1. Listar usuarios
const listado = request(
  'GET',
  ['usuarios'],
  'Lista usuarios con paginación, filtros y orden. Solo Administración (401 sin sesión, 403 con otro perfil). sortBy: nombre (por defecto), email o id. Filtros: search (nombre o email), perfil (Alumno, Profesor o Administración) y activo (true o false). Nunca devuelve la contraseña.',
  undefined,
  [
    { key: 'page', value: '1' },
    { key: 'limit', value: '10' },
    { key: 'sortBy', value: 'id' },
    { key: 'order', value: 'desc' },
    { key: 'search', value: 'gomez', disabled: true },
    {
      key: 'perfil',
      value: 'Alumno',
      description: 'Alumno, Profesor o Administración',
      disabled: true,
    },
    { key: 'activo', value: 'true', description: 'true o false', disabled: true },
  ],
);

const listadoDeDos = variante(listado, {
  segmentos: ['usuarios'],
  query: [
    { key: 'page', value: '1' },
    { key: 'limit', value: '2' },
    { key: 'sortBy', value: 'id' },
    { key: 'order', value: 'asc' },
  ],
});
const listadoInvalido = variante(listado, {
  segmentos: ['usuarios'],
  query: [{ key: 'sortBy', value: 'perfil' }],
});
const listadoSinSesion = variante(listado, { auth: { type: 'noauth' } });

// 2. Ver usuario
const detalle = request(
  'GET',
  ['usuarios', '{{usuarioId}}'],
  'Detalle de un usuario por ID (variable usuarioId, por defecto 1). 404 si no existe.',
);

const detalleInexistente = variante(detalle, { segmentos: ['usuarios', '9999'] });

// 3. Crear usuario
const alta = request(
  'POST',
  ['usuarios'],
  'Da de alta un usuario. El email único se genera en el pre-request (emailUsuario) para que se pueda correr muchas veces. Guarda el ID en usuarioCreadoId. La contraseña debe tener al menos 8 caracteres (400) y el email no puede repetirse (409).',
  datosUsuario,
);

const altaPasswordCorta = variante(alta, {
  body: { ...datosUsuario, email: 'otro@mail.com', password: 'corta' },
});
const altaEmailRepetido = variante(alta, {
  body: { ...datosUsuario, email: 'admin@fitcore.com' },
});

// 4. Modificar usuario
const modificacion = request(
  'PUT',
  ['usuarios', '{{usuarioCreadoId}}'],
  'Modifica el usuario creado en Crear usuario (usuarioCreadoId), así no se tocan los usuarios de demo. Mismos campos que el POST más activo; password es opcional. 404 si no existe; 409 si el email ya es de otro usuario o si un usuario intenta desactivarse o quitarse Administración a sí mismo.',
  datosModificados,
);

const modificacionInexistente = variante(modificacion, { segmentos: ['usuarios', '9999'] });
const modificacionEmailRepetido = variante(modificacion, {
  body: { ...datosModificados, email: 'admin@fitcore.com' },
});

// 5. Cambiar perfil
const cambioPerfil = request(
  'PATCH',
  ['usuarios', '{{usuarioCreadoId}}', 'perfil'],
  'Cambia solo el perfil (permisos) del usuario creado (usuarioCreadoId). perfil: Alumno, Profesor o Administración (otro valor → 400). 404 si no existe; 409 si un usuario intenta quitarse a sí mismo el perfil Administración.',
  { perfil: 'Profesor' },
);

const cambioPerfilInvalido = variante(cambioPerfil, { body: { perfil: 'Gerente' } });
const cambioPerfilPropio = variante(cambioPerfil, { segmentos: ['usuarios', '1', 'perfil'] });

// 6. Dar de baja usuario
const baja = request(
  'DELETE',
  ['usuarios', '{{usuarioCreadoId}}'],
  'Baja lógica del usuario creado (usuarioCreadoId): pasa a activo false y ya no puede iniciar sesión. 404 si no existe; 409 si un usuario intenta darse de baja a sí mismo.',
);

const bajaInexistente = variante(baja, { segmentos: ['usuarios', '9999'] });
const bajaPropia = variante(baja, { segmentos: ['usuarios', '1'] });

carpeta.description =
  'TUP-225. Solo Administración: ejecutar antes Auth > Login con admin@fitcore.com. Correr la carpeta en orden: Listar, Ver, Crear, Modificar, Cambiar perfil y Dar de baja. Modificar, Cambiar perfil y Dar de baja usan el usuario recién creado, así no se tocan los usuarios de demo. Funciona igual con el entorno Local y con Producción (Render). Los ejemplos guardados son ilustrativos: IDs y emails cambian en cada corrida.';

carpeta.auth = {
  type: 'bearer',
  bearer: [{ key: 'token', value: '{{token}}', type: 'string' }],
};

carpeta.item = [
  {
    name: 'Listar usuarios',
    event: [
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        "pm.test('Devuelve data y meta sin contraseñas', () => {",
        '  const json = pm.response.json();',
        "  pm.expect(json.data).to.be.an('array');",
        "  pm.expect(json.meta).to.have.property('total');",
        "  pm.expect(JSON.stringify(json.data).includes('password')).to.eql(false);",
        '});',
      ]),
    ],
    request: listado,
    response: [
      ejemplo(listadoDeDos, '200 - listado paginado', 200, {
        data: [ana, lucia],
        meta: { page: 1, limit: 2, total: 63, totalPages: 32 },
      }),
      ejemplo(listadoInvalido, '400 - sortBy no permitido', 400, {
        error: 'Campo de orden no permitido',
      }),
      ejemplo(listadoSinSesion, '401 - sin sesión', 401, { error: 'No hay sesión iniciada' }),
      ejemplo(listado, '403 - perfil distinto de Administración', 403, {
        error: 'No tenés permiso para realizar esta acción',
      }),
    ],
  },
  {
    name: 'Ver usuario',
    event: [
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        "pm.test('Devuelve el usuario pedido', () => {",
        "  pm.expect(String(pm.response.json().data.id)).to.eql(pm.collectionVariables.get('usuarioId'));",
        '});',
      ]),
    ],
    request: detalle,
    response: [
      ejemplo(detalle, '200 - usuario', 200, { data: ana }),
      ejemplo(detalleInexistente, '404 - usuario inexistente', 404, {
        error: 'Usuario no encontrado',
      }),
    ],
  },
  {
    name: 'Crear usuario',
    event: [
      evento('prerequest', [
        "pm.collectionVariables.set('emailUsuario', `usuario.${Date.now()}@mail.com`);",
        "pm.collectionVariables.unset('usuarioCreadoId');",
      ]),
      evento('test', [
        "pm.test('Responde 201', () => pm.response.to.have.status(201));",
        'if (pm.response.code === 201) {',
        '  const usuario = pm.response.json().data;',
        "  pm.collectionVariables.set('usuarioCreadoId', String(usuario.id));",
        "  pm.test('Queda activo, sin contraseña y devuelve Location', () => {",
        '    pm.expect(usuario.activo).to.eql(true);',
        "    pm.expect('password' in usuario).to.eql(false);",
        "    pm.expect(pm.response.headers.get('Location')).to.eql(`/api/v1/usuarios/${usuario.id}`);",
        '  });',
        '}',
      ]),
    ],
    request: alta,
    response: [
      ejemplo(alta, '201 - usuario creado (ID ilustrativo)', 201, { data: usuarioCreado }, [
        { key: 'Location', value: '/api/v1/usuarios/131' },
      ]),
      ejemplo(altaPasswordCorta, '400 - contraseña corta', 400, {
        error: 'password debe tener al menos 8 caracteres',
      }),
      ejemplo(altaEmailRepetido, '409 - email ya registrado', 409, {
        error: 'Ya existe un usuario con ese email',
      }),
    ],
  },
  {
    name: 'Modificar usuario',
    event: [
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        "pm.test('Guarda el nombre nuevo', () => {",
        "  pm.expect(pm.response.json().data.nombre).to.eql('Usuario Postman Editado');",
        '});',
      ]),
    ],
    request: modificacion,
    response: [
      ejemplo(modificacion, '200 - usuario modificado', 200, {
        data: { ...usuarioCreado, nombre: 'Usuario Postman Editado' },
      }),
      ejemplo(modificacionInexistente, '404 - usuario inexistente', 404, {
        error: 'Usuario no encontrado',
      }),
      ejemplo(modificacionEmailRepetido, '409 - email de otro usuario', 409, {
        error: 'Ya existe un usuario con ese email',
      }),
    ],
  },
  {
    name: 'Cambiar perfil',
    event: [
      evento('test', [
        "pm.test('Responde 200', () => pm.response.to.have.status(200));",
        "pm.test('Queda con perfil Profesor', () => {",
        "  pm.expect(pm.response.json().data.perfil).to.eql('Profesor');",
        '});',
      ]),
    ],
    request: cambioPerfil,
    response: [
      ejemplo(cambioPerfil, '200 - perfil cambiado', 200, {
        data: { ...usuarioCreado, nombre: 'Usuario Postman Editado', perfil: 'Profesor' },
      }),
      ejemplo(cambioPerfilInvalido, '400 - perfil inválido', 400, {
        error: 'perfil es obligatorio y debe ser Alumno, Profesor o Administración',
      }),
      ejemplo(cambioPerfilPropio, '409 - quitarse Administración a sí mismo', 409, {
        error: 'No podés quitarte el perfil de Administración',
      }),
    ],
  },
  {
    name: 'Dar de baja usuario',
    event: [evento('test', ["pm.test('Responde 204', () => pm.response.to.have.status(204));"])],
    request: baja,
    response: [
      ejemplo(baja, '204 - usuario dado de baja', 204),
      ejemplo(bajaInexistente, '404 - usuario inexistente', 404, {
        error: 'Usuario no encontrado',
      }),
      ejemplo(bajaPropia, '409 - darse de baja a sí mismo', 409, {
        error: 'No podés darte de baja a vos mismo',
      }),
    ],
  },
];

// Variables de la colección que usa la carpeta (se agregan si faltan).
const variables = [
  ['usuarioId', '1'],
  ['emailUsuario', ''],
  ['usuarioCreadoId', ''],
];

coleccion.variable = coleccion.variable ?? [];

for (const [key, value] of variables) {
  if (!coleccion.variable.some((variable) => variable.key === key)) {
    coleccion.variable.push({ key, value });
  }
}

guardarJson(rutaColeccion, coleccion);
console.log('Carpeta Usuarios actualizada.');
