process.env.JWT_SECRET = 'clave-de-prueba';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { verificarInscripcionPropia } = require('../dist/services/inscripciones.js');
const app = require('../dist/app.js').default;
const inscripcionesMock = require('../dist/mocks/inscripciones.json');
const alumnosMock = require('../dist/mocks/alumnos.json');
const clasesMock = require('../dist/mocks/clases.json');

const ADMIN = 1;
const PROFESOR = 101;
const LUCIA = 11; // usuario de la alumna Lucía Gómez

function errorHttp(status) {
  return (error) => {
    assert.equal(error.status, status);
    return true;
  };
}

// Una clase con cupo en la que el alumno nunca estuvo inscripto.
function claseLibrePara(alumnoId) {
  return clasesMock.find(
    (clase) =>
      clase.cuposDisponibles > 0 &&
      !inscripcionesMock.some((i) => i.alumno.id === alumnoId && i.clase.id === clase.id),
  );
}

test('verificarInscripcionPropia: el alumno solo puede usar su propio alumnoId', () => {
  assert.doesNotThrow(() =>
    verificarInscripcionPropia({ alumnoId: 1 }, { alumnoId: 1, claseId: 2 }),
  );
  assert.throws(
    () => verificarInscripcionPropia({ alumnoId: 1 }, { alumnoId: 2, claseId: 2 }),
    errorHttp(403),
  );
  // Administración no tiene restricción.
  assert.doesNotThrow(() => verificarInscripcionPropia(undefined, { alumnoId: 2, claseId: 2 }));
  // Si alumnoId no es un número, lo rechaza después la validación del alta (400).
  assert.doesNotThrow(() => verificarInscripcionPropia({ alumnoId: 1 }, { claseId: 2 }));
  assert.doesNotThrow(() => verificarInscripcionPropia({ alumnoId: 1 }, null));
});

test('POST y DELETE /api/v1/inscripciones aplican los permisos del contrato', async () => {
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/v1/inscripciones`;
  const token = (id) => jwt.sign({}, 'clave-de-prueba', { subject: String(id), expiresIn: '1h' });
  const pedir = (metodo, ruta, { usuarioId, body } = {}) =>
    fetch(`${base}${ruta}`, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(usuarioId ? { Authorization: `Bearer ${token(usuarioId)}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  const lucia = alumnosMock.find((a) => a.usuarioId === LUCIA);
  const otroAlumno = alumnosMock.find((a) => a.id !== lucia.id && a.estado === 'activo');
  const claseLucia = claseLibrePara(lucia.id);
  const claseOtro = claseLibrePara(otroAlumno.id);
  const ajena = inscripcionesMock.find((i) => i.alumno.id !== lucia.id && i.estado === 'activa');

  try {
    // Sin sesión.
    let res = await pedir('POST', '', { body: { alumnoId: lucia.id, claseId: claseLucia.id } });
    assert.equal(res.status, 401);
    res = await pedir('DELETE', `/${ajena.id}`);
    assert.equal(res.status, 401);

    // Profesor: no puede inscribir ni cancelar.
    res = await pedir('POST', '', {
      usuarioId: PROFESOR,
      body: { alumnoId: lucia.id, claseId: claseLucia.id },
    });
    assert.equal(res.status, 403);
    res = await pedir('DELETE', `/${ajena.id}`, { usuarioId: PROFESOR });
    assert.equal(res.status, 403);

    // Alumno: no puede inscribir a otro ni cancelar una ajena.
    res = await pedir('POST', '', {
      usuarioId: LUCIA,
      body: { alumnoId: otroAlumno.id, claseId: claseOtro.id },
    });
    assert.equal(res.status, 403);
    res = await pedir('DELETE', `/${ajena.id}`, { usuarioId: LUCIA });
    assert.equal(res.status, 403);

    // Alumno: se inscribe a sí mismo y cancela lo suyo.
    res = await pedir('POST', '', {
      usuarioId: LUCIA,
      body: { alumnoId: lucia.id, claseId: claseLucia.id },
    });
    const propia = (await res.json()).data;
    assert.equal(res.status, 201);
    assert.equal(propia.alumno.id, lucia.id);
    assert.equal(propia.estado, 'activa');

    res = await pedir('DELETE', `/${propia.id}`, { usuarioId: LUCIA });
    assert.equal(res.status, 204);

    // Volver a inscribirse reactiva la cancelada (200).
    res = await pedir('POST', '', {
      usuarioId: LUCIA,
      body: { alumnoId: lucia.id, claseId: claseLucia.id },
    });
    assert.equal(res.status, 200);

    // Errores de datos siguen siendo 400 aunque la sesión sea de alumno.
    res = await pedir('POST', '', { usuarioId: LUCIA, body: { claseId: claseLucia.id } });
    assert.equal(res.status, 400);

    // Administración: inscribe y cancela a cualquiera.
    res = await pedir('POST', '', {
      usuarioId: ADMIN,
      body: { alumnoId: otroAlumno.id, claseId: claseOtro.id },
    });
    const deOtro = (await res.json()).data;
    assert.equal(res.status, 201);

    res = await pedir('DELETE', `/${deOtro.id}`, { usuarioId: ADMIN });
    assert.equal(res.status, 204);

    res = await pedir('DELETE', '/999999', { usuarioId: ADMIN });
    assert.equal(res.status, 404);
  } finally {
    servidor.close();
  }
});
