process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const jwt = require('jsonwebtoken');

const { obtenerDashboard, diaSemanaDeFecha } = require('../dist/services/dashboard.js');
const app = require('../dist/app.js').default;

const alumnos = JSON.parse(fs.readFileSync('src/mocks/alumnos.json', 'utf8'));
const profesores = JSON.parse(fs.readFileSync('src/mocks/profesores.json', 'utf8'));
const clases = JSON.parse(fs.readFileSync('src/mocks/clases.json', 'utf8'));
const horarios = JSON.parse(fs.readFileSync('src/mocks/horarios.json', 'utf8'));
const inscripciones = JSON.parse(fs.readFileSync('src/mocks/inscripciones.json', 'utf8'));
const cuotas = JSON.parse(fs.readFileSync('src/mocks/cuotas.json', 'utf8'));
const usuarios = JSON.parse(fs.readFileSync('src/mocks/usuarios.json', 'utf8'));

// 2026-11-30 es lunes: hay clases del día para Admin, Profesor 1 y Alumno 1.
const HOY = '2026-11-30';

const datos = { alumnos, profesores, clases, horarios, inscripciones, cuotas };

const usuarioPorId = (id) => usuarios.find((u) => u.id === id);

const token = (usuarioId) =>
  jwt.sign({}, 'clave-de-prueba', { subject: String(usuarioId), expiresIn: '1h' });

test('diaSemanaDeFecha convierte AAAA-MM-DD al día de semana esperado', () => {
  assert.equal(diaSemanaDeFecha('2026-11-30'), 'lunes');
  assert.equal(diaSemanaDeFecha('2026-12-01'), 'martes');
  assert.equal(diaSemanaDeFecha('2026-12-02'), 'miercoles');
  assert.equal(diaSemanaDeFecha('2026-12-06'), 'domingo');
});

test('Administración recibe estadísticas globales calculadas desde los mocks', () => {
  const resultado = obtenerDashboard(usuarioPorId(1), datos, HOY);

  const cuposOcupadosEsperados = clases.reduce((acc, clase) => acc + clase.cuposOcupados, 0);
  const cupoTotalEsperado = clases.reduce((acc, clase) => acc + clase.cupoMaximo, 0);

  assert.equal(resultado.perfil, 'Administración');
  assert.equal(resultado.fecha, HOY);
  assert.equal(resultado.diaSemana, 'lunes');
  assert.deepEqual(resultado.resumen, {
    alumnosActivos: 27,
    clasesDelDia: 10,
    cuposOcupados: cuposOcupadosEsperados,
    cupoTotal: cupoTotalEsperado,
    cuotasVencidas: 24,
  });
  assert.equal(resultado.clasesDeHoy.length, 10);
  assert.deepEqual(
    resultado.clasesDeHoy.map((c) => c.id),
    [1, 2, 3, 4, 5, 26, 27, 28, 29, 30],
  );
  assert.ok(resultado.clasesDeHoy.every((c) => c.horarios.every((h) => h.diaSemana === 'lunes')));
});

test('Profesor recibe solo estadísticas y clases de hoy de sus clases asignadas', () => {
  // Usuario 101 -> Profesor 1 (clases 1..5, todas los lunes).
  const resultado = obtenerDashboard(usuarioPorId(101), datos, HOY);

  const clasesProfesor = clases.filter((c) => c.profesor.id === 1);
  const clasesProfesorIds = new Set(clasesProfesor.map((c) => c.id));
  const alumnosActivosIds = new Set(alumnos.filter((a) => a.estado === 'activo').map((a) => a.id));
  const alumnosUnicosEnSusClases = new Set(
    inscripciones
      .filter(
        (i) =>
          i.estado === 'activa' &&
          clasesProfesorIds.has(i.clase.id) &&
          alumnosActivosIds.has(i.alumno.id),
      )
      .map((i) => i.alumno.id),
  );

  assert.equal(resultado.perfil, 'Profesor');
  assert.equal(resultado.profesorId, 1);
  assert.equal(resultado.fecha, HOY);
  assert.equal(resultado.diaSemana, 'lunes');
  assert.deepEqual(resultado.resumen, {
    alumnosActivos: alumnosUnicosEnSusClases.size,
    clasesDelDia: 5,
    cuposOcupados: 54,
    cupoTotal: 100,
  });
  assert.equal('cuotasVencidas' in resultado.resumen, false);
  assert.deepEqual(
    resultado.clasesDeHoy.map((c) => c.id),
    [1, 2, 3, 4, 5],
  );
});

test('Alumno recibe solo sus inscripciones, clases de hoy y estado de cuotas', () => {
  // Usuario 11 -> Alumno 1 (Lucía Gómez).
  const resultado = obtenerDashboard(usuarioPorId(11), datos, HOY);

  const activasEsperadas = inscripciones.filter(
    (i) => i.alumno.id === 1 && i.estado === 'activa',
  ).length;

  assert.equal(resultado.perfil, 'Alumno');
  assert.equal(resultado.alumnoId, 1);
  assert.equal(resultado.fecha, HOY);
  assert.equal(resultado.diaSemana, 'lunes');
  assert.deepEqual(resultado.resumen, {
    inscripcionesActivas: activasEsperadas,
    clasesDelDia: 2,
    cuotasVencidas: 2,
    cuotasPendientes: 1,
  });
  assert.deepEqual(
    resultado.clasesDeHoy.map((c) => c.id),
    [27, 28],
  );
});

test('un alumno o profesor sin ficha asociada recibe contadores en 0 y sin clases', () => {
  const nuevoAlumno = {
    id: 999,
    nombre: 'Sin Ficha',
    email: 'sinficha@mail.com',
    perfil: 'Alumno',
    activo: true,
  };
  const resAlumno = obtenerDashboard(nuevoAlumno, datos, HOY);

  assert.equal(resAlumno.alumnoId, null);
  assert.deepEqual(resAlumno.resumen, {
    inscripcionesActivas: 0,
    clasesDelDia: 0,
    cuotasVencidas: 0,
    cuotasPendientes: 0,
  });
  assert.deepEqual(resAlumno.clasesDeHoy, []);

  const nuevoProfe = {
    id: 998,
    nombre: 'Profe Nuevo',
    email: 'profenuevo@mail.com',
    perfil: 'Profesor',
    activo: true,
  };
  const resProfe = obtenerDashboard(nuevoProfe, datos, HOY);

  assert.equal(resProfe.profesorId, null);
  assert.deepEqual(resProfe.resumen, {
    alumnosActivos: 0,
    clasesDelDia: 0,
    cuposOcupados: 0,
    cupoTotal: 0,
  });
  assert.deepEqual(resProfe.clasesDeHoy, []);
});

test('GET /api/v1/dashboard exige autenticación y responde en formato unificado según perfil', async () => {
  const servidor = app.listen(0);
  const url = `http://localhost:${servidor.address().port}/api/v1/dashboard`;
  const pedir = (usuarioId) =>
    fetch(url, {
      headers: usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {},
    });

  try {
    // Sin token -> 401
    let res = await pedir();
    assert.equal(res.status, 401);
    assert.equal(typeof (await res.json()).error, 'string');

    // Usuario inactivo (id 13) -> 401
    res = await pedir(13);
    assert.equal(res.status, 401);

    // Administración -> 200 con { data }
    res = await pedir(1);
    let body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.perfil, 'Administración');
    assert.equal(typeof body.data.resumen.alumnosActivos, 'number');
    assert.equal(typeof body.data.resumen.clasesDelDia, 'number');
    assert.equal(typeof body.data.resumen.cuposOcupados, 'number');
    assert.equal(typeof body.data.resumen.cuotasVencidas, 'number');

    // Profesor -> 200 con { data }
    res = await pedir(101);
    body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.perfil, 'Profesor');
    assert.equal(body.data.profesorId, 1);
    assert.equal(typeof body.data.resumen.cuposOcupados, 'number');

    // Alumno -> 200 con { data }
    res = await pedir(11);
    body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.perfil, 'Alumno');
    assert.equal(body.data.alumnoId, 1);
    assert.equal(typeof body.data.resumen.cuotasVencidas, 'number');
  } finally {
    servidor.close();
  }
});
