const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const {
  crearInscripcion,
  cancelarInscripcion,
} = require("../dist/services/inscripciones-write.js");

const {
  errorHandler,
} = require("../dist/http/error-handler.js");

function escenario(cupoMaximo = 1) {
  return {
    alumnos: [
      {
        id: 1,
        usuarioId: 11,
        dni: "40000001",
        nombre: "Ana",
        apellido: "Perez",
        email: "ana@example.com",
        telefono: "",
        fechaAlta: "2024-01-01",
        estado: "activo",
      },
      {
        id: 2,
        usuarioId: 12,
        dni: "40000002",
        nombre: "Luis",
        apellido: "Gomez",
        email: "luis@example.com",
        telefono: "",
        fechaAlta: "2024-01-01",
        estado: "activo",
      },
    ],
    clases: [
      {
        id: 1,
        nombre: "Funcional",
        tipo: "Funcional",
        cupoMaximo,
        cuposOcupados: 0,
        cuposDisponibles: cupoMaximo,
        profesor: {
          id: 1,
          nombre: "Martin",
          apellido: "Lopez",
        },
      },
    ],
    inscripciones: [],
  };
}

function inscribir(datos, alumnoId = 1) {
  return crearInscripcion(
    datos.inscripciones,
    datos.alumnos,
    datos.clases,
    { alumnoId, claseId: 1 },
  );
}

function verificarRechazo(datos, alumnoId, codigo, mensaje) {
  const anterior = structuredClone(datos);

  assert.throws(
    () => inscribir(datos, alumnoId),
    (error) => {
      assert.equal(error.status, 409);
      assert.equal(error.code, codigo);
      assert.equal(error.message, mensaje);
      return true;
    },
  );

  assert.deepEqual(datos, anterior);
}

test("rechaza una clase llena con 409 sin modificar datos", () => {
  const datos = escenario();
  inscribir(datos, 1);

  verificarRechazo(
    datos,
    2,
    "CLASS_FULL",
    "La clase no tiene cupos disponibles",
  );
});

test("rechaza un duplicado aunque todavia queden cupos", () => {
  const datos = escenario(2);
  inscribir(datos, 1);

  verificarRechazo(
    datos,
    1,
    "DUPLICATE_ENROLLMENT",
    "El alumno ya tiene una inscripción activa en esta clase",
  );

  assert.equal(datos.clases[0].cuposDisponibles, 1);
});

test("admite el ultimo cupo y rechaza la siguiente inscripcion", () => {
  const datos = escenario();

  const resultado = inscribir(datos, 1);

  assert.equal(resultado.creada, true);
  assert.equal(resultado.inscripcion.estado, "activa");
  assert.equal(datos.inscripciones.length, 1);
  assert.equal(datos.clases[0].cuposOcupados, 1);
  assert.equal(datos.clases[0].cuposDisponibles, 0);

  verificarRechazo(
    datos,
    2,
    "CLASS_FULL",
    "La clase no tiene cupos disponibles",
  );
});

test("no reactiva una cancelada si otro alumno ocupo el lugar", () => {
  const datos = escenario();

  const primera = inscribir(datos, 1);

  cancelarInscripcion(
    datos.inscripciones,
    datos.clases,
    String(primera.inscripcion.id),
  );

  inscribir(datos, 2);

  verificarRechazo(
    datos,
    1,
    "CLASS_FULL",
    "La clase no tiene cupos disponibles",
  );

  assert.equal(datos.inscripciones[0].estado, "cancelada");
});

test("reactiva con el mismo ID cuando vuelve a haber cupo", () => {
  const datos = escenario();
  const primera = inscribir(datos, 1);
  const id = primera.inscripcion.id;

  cancelarInscripcion(
    datos.inscripciones,
    datos.clases,
    String(id),
  );

  assert.equal(datos.clases[0].cuposDisponibles, 1);

  const reactivada = inscribir(datos, 1);

  assert.equal(reactivada.creada, false);
  assert.equal(reactivada.inscripcion.id, id);
  assert.equal(reactivada.inscripcion.estado, "activa");
  assert.equal(datos.inscripciones.length, 1);
  assert.equal(datos.clases[0].cuposOcupados, 1);
  assert.equal(datos.clases[0].cuposDisponibles, 0);
});

test("el rechazo por cupo se responde como HTTP 409 con mensaje claro", async () => {
  const datos = escenario();
  inscribir(datos, 1);
  const anterior = structuredClone(datos);

  // Aplicacion aislada para comprobar servicio y middleware de errores.
  const app = express();
  app.use(express.json());

  app.post("/inscripciones", (req, res) => {
    const resultado = crearInscripcion(
      datos.inscripciones,
      datos.alumnos,
      datos.clases,
      req.body,
    );

    res.status(resultado.creada ? 201 : 200).json({
      data: resultado.inscripcion,
    });
  });

  app.use(errorHandler);

  const server = await new Promise((resolve, reject) => {
    const instancia = app.listen(0, "127.0.0.1", () => {
      resolve(instancia);
    });
    instancia.once("error", reject);
  });

  try {
    const respuesta = await fetch(
      `http://127.0.0.1:${server.address().port}/inscripciones`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alumnoId: 2, claseId: 1 }),
        signal: AbortSignal.timeout(10000),
      },
    );

    assert.equal(respuesta.status, 409);
    assert.deepEqual(await respuesta.json(), {
      error: "La clase no tiene cupos disponibles",
    });
    assert.deepEqual(datos, anterior);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});