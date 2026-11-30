# FitCore Backend

API REST del prototipo FitCore para gestionar usuarios, alumnos, profesores, clases, horarios, inscripciones, cuotas y pagos de un gimnasio.

Incluye autenticación con JWT, permisos por perfil, validación de datos, filtros, ordenamiento y paginación.

El prototipo trabaja con datos mock y estado en memoria. Los cambios realizados durante la ejecución se pierden al reiniciar el servidor. No requiere instalar una base de datos.

## Tecnologías

- Node.js y npm.
- TypeScript.
- Express.
- JSON Web Token (`jsonwebtoken`).
- dotenv y CORS.
- tsx para desarrollo.
- Node Test Runner para pruebas.
- ESLint y Prettier.

## Requisitos

- Node.js 22 o superior. Los tests usan `node --test` con patrones de archivos (`test/*.test.cjs`), que Node soporta desde la versión 21.
- npm.
- Git.

Comprobar las versiones instaladas:

```powershell
node --version
npm --version
git --version
```

## Instalación y ejecución local

### 1. Clonar el repositorio

Para obtener la versión de integración:

```powershell
git clone --branch develop https://github.com/SantiagoLares/fitcore-backend.git
cd fitcore-backend
```

Si ya tenés el repositorio, usá tu carpeta existente.

### 2. Instalar las dependencias

Desde la raíz del proyecto:

```powershell
npm ci
```

### 3. Configurar las variables de entorno

Crear `.env` a partir del archivo de ejemplo, sin sobrescribir uno existente:

```powershell
if (-not (Test-Path .env)) {
    Copy-Item sample.env .env
}
```

El archivo `sample.env` contiene:

```dotenv
PORT=3000
CORS_ORIGIN=http://localhost:5173
JWT_SECRET=cambiar-esta-clave
```

Generar una clave para JWT:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copiar el resultado y reemplazar `cambiar-esta-clave` en el archivo `.env`.

| Variable      | Descripción                                                                              | Configuración local           |
| ------------- | ---------------------------------------------------------------------------------------- | ----------------------------- |
| `PORT`        | Puerto HTTP del servidor. Debe ser un entero entre 1 y 65535.                            | `3000`                        |
| `CORS_ORIGIN` | Origen del frontend permitido por CORS. Sin ruta ni barra final.                         | `http://localhost:5173`       |
| `JWT_SECRET`  | Clave usada para firmar y verificar los tokens. Es obligatoria para iniciar el servidor. | Una clave generada localmente |

`.env` es un archivo local y no debe subirse al repositorio. `sample.env` documenta la configuración sin incluir secretos reales.

### 4. Iniciar el servidor

```powershell
npm run dev
```

La terminal debe permanecer abierta. El servidor informa:

```text
Fitcore API disponible en http://localhost:3000
```

La API utiliza el prefijo `/api/v1`.

### 5. Comprobar el funcionamiento

Desde otra terminal:

```powershell
Invoke-RestMethod http://localhost:3000/api/v1/health |
    ConvertTo-Json -Depth 5
```

Respuesta esperada, HTTP `200`:

```json
{
  "data": {
    "status": "ok",
    "service": "fitcore-backend"
  }
}
```

## Autenticación y usuarios de prueba

Los usuarios precargados del mock utilizan la contraseña `secreto123`.

| Perfil         | Email                          | Contraseña   |
| -------------- | ------------------------------ | ------------ |
| Administración | `admin@fitcore.com`            | `secreto123` |
| Profesor       | `federico.martinez@gmail.com`  | `secreto123` |
| Profesor       | `carolina.rodriguez@gmail.com` | `secreto123` |
| Alumno         | `lucia.gomez88@gmail.com`      | `secreto123` |

Son credenciales de demostración del prototipo.

Ejemplo de inicio de sesión en PowerShell:

```powershell
$baseUrl = "http://localhost:3000/api/v1"

$datosLogin = @{
    email = "admin@fitcore.com"
    password = "secreto123"
} | ConvertTo-Json

$sesion = Invoke-RestMethod `
    -Method Post `
    -Uri "$baseUrl/auth/login" `
    -ContentType "application/json" `
    -Body $datosLogin

$encabezados = @{
    Authorization = "Bearer $($sesion.data.token)"
}

Invoke-RestMethod `
    -Uri "$baseUrl/clases?page=1&limit=10" `
    -Headers $encabezados |
    ConvertTo-Json -Depth 10
```

Las rutas protegidas reciben el token mediante:

```text
Authorization: Bearer <token>
```

Los permisos dependen del endpoint y del perfil. Por ejemplo, las consultas de clases del perfil Profesor se restringen a sus clases asignadas.

## Endpoints

Todas las rutas de esta tabla usan el prefijo `/api/v1`.

| Ruta             | Función                                                          |
| ---------------- | ---------------------------------------------------------------- |
| `/health`        | Comprobar que el servicio está disponible.                       |
| `/auth`          | Inicio de sesión, registro y perfil del usuario.                 |
| `/usuarios`      | Gestión de usuarios.                                             |
| `/alumnos`       | Consulta y gestión de alumnos.                                   |
| `/profesores`    | Consulta y gestión de profesores.                                |
| `/clases`        | Consulta y gestión de clases y cupos.                            |
| `/horarios`      | Consulta y gestión de horarios.                                  |
| `/inscripciones` | Consulta, creación, reactivación y cancelación de inscripciones. |
| `/cuotas`        | Consulta y gestión de cuotas.                                    |
| `/pagos`         | Consulta y gestión de pagos.                                     |
| `/dashboard`     | Estadísticas de la pantalla de inicio según el perfil.           |

El detalle de métodos, cuerpos, parámetros y reglas está en el [contrato de la API](docs/contrato-api.md).

### Clases

| Método   | Ruta          | Función                                       |
| -------- | ------------- | --------------------------------------------- |
| `GET`    | `/clases`     | Listar, filtrar, ordenar y paginar.           |
| `GET`    | `/clases/:id` | Consultar una clase con sus horarios.         |
| `POST`   | `/clases`     | Crear una clase con sus horarios.             |
| `PUT`    | `/clases/:id` | Modificar los datos de una clase.             |
| `DELETE` | `/clases/:id` | Eliminar una clase sin inscripciones activas. |

Ejemplo de cuerpo para crear una clase:

```json
{
  "nombre": "Funcional mediodía",
  "tipo": "Funcional",
  "cupoMaximo": 20,
  "profesorId": 1,
  "horarios": [
    {
      "diaSemana": "lunes",
      "horaInicio": "12:00",
      "horaFin": "13:00"
    }
  ]
}
```

`profesorId` debe corresponder a un profesor disponible en los datos del servidor.

### Inscripciones

| Método   | Ruta                 | Función                                              |
| -------- | -------------------- | ---------------------------------------------------- |
| `GET`    | `/inscripciones`     | Listar inscripciones dentro del alcance del usuario. |
| `GET`    | `/inscripciones/:id` | Consultar una inscripción permitida para el usuario. |
| `POST`   | `/inscripciones`     | Crear una inscripción o reactivar una cancelada.     |
| `PATCH`  | `/inscripciones/:id` | Cambiar el estado (`activa` o `cancelada`).          |
| `DELETE` | `/inscripciones/:id` | Cancelar una inscripción y liberar el cupo.          |

De una inscripción solo se modifica el estado, con `PATCH` y el cuerpo `{ "estado": "activa" }` o `{ "estado": "cancelada" }`. Cancelar libera el cupo y reactivar lo vuelve a ocupar. No hay `PUT`: el alumno, la clase y la fecha no se editan.

El cuerpo de creación recibe solamente:

```json
{
  "alumnoId": 1,
  "claseId": 1
}
```

La fecha y el estado los determina el servidor. Una inscripción nueva devuelve `201`; la reactivación de una cancelada devuelve `200`.

La API rechaza con `409` una inscripción si la clase está llena o si el alumno ya tiene una inscripción activa en esa clase.

## Formato de respuestas

### Recurso individual

```json
{
  "data": {
    "id": 1
  }
}
```

### Listado paginado

Ejemplo ilustrativo:

```json
{
  "data": [
    {
      "id": 1
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### Error

```json
{
  "error": "Ruta no encontrada"
}
```

Las operaciones que devuelven HTTP `204` no incluyen cuerpo.

| Código | Significado habitual                        |
| ------ | ------------------------------------------- |
| `200`  | Consulta o modificación correcta.           |
| `201`  | Recurso creado.                             |
| `204`  | Operación correcta sin cuerpo de respuesta. |
| `400`  | Datos, filtros o identificadores inválidos. |
| `401`  | Sesión ausente, inválida o vencida.         |
| `403`  | El usuario no tiene permiso.                |
| `404`  | Ruta o recurso inexistente.                 |
| `409`  | Conflicto con el estado actual del recurso. |
| `500`  | Error interno del servidor.                 |

## Compilación y ejecución de la versión compilada

```powershell
npm run build
npm start
```

`npm run build` compila TypeScript en `dist`. `npm start` ejecuta `dist/server.js`.

Detener previamente el servidor de desarrollo si ambos van a utilizar el mismo puerto.

## Pruebas

```powershell
npm test
```

Compila el proyecto (muchos tests importan archivos de `dist`) y ejecuta todos los tests con Node Test Runner.

Ejecutar únicamente las validaciones de la colección de Postman:

```powershell
node --test test/postman.test.cjs
```

## Comandos disponibles

| Comando                | Función                                                |
| ---------------------- | ------------------------------------------------------ |
| `npm run dev`          | Iniciar el servidor con recarga durante el desarrollo. |
| `npm run build`        | Compilar TypeScript.                                   |
| `npm start`            | Ejecutar la versión compilada.                         |
| `npm test`             | Compilar y ejecutar todos los tests.                   |
| `npm run lint`         | Revisar el código con ESLint.                          |
| `npm run format:check` | Comprobar el formato con Prettier.                     |
| `npm run format`       | Aplicar formato a los archivos.                        |

## Postman

- [Colección compartida](postman/FitCore.postman_collection.json).
- [Entorno local](postman/environments/FitCore.local.postman_environment.json).
- [Entorno de producción](postman/environments/FitCore.produccion.postman_environment.json).
- [Instrucciones de Postman](postman/README.md).

Para utilizarla:

1. Importar la colección y los dos entornos en Postman.
2. Seleccionar `FitCore - Local` o `FitCore - Producción`.
3. Ejecutar `Auth > Login` con un usuario de prueba.
4. La request guarda el JWT en la variable de colección `token`.
5. Ejecutar las requests del módulo que se quiera probar.

Al cambiar de entorno, ejecutar Login nuevamente.

Las requests usan `{{baseUrl}}`. Cada carpeta se ejecuta en el orden en que aparece (por ejemplo, en Clases: Listar, Ver, Crear, Modificar y Eliminar), o completa con **Run folder**.

En **Usuarios, Alumnos, Clases, Cuotas y Pagos**, la request de creación guarda el ID del registro nuevo (`usuarioCreadoId`, `alumnoCreadoId`, `claseCreadaId`, `cuotaCreadaId`, `pagoCreadoId`) y las de modificación y baja usan ese registro, así no se modifican los datos de demo. En el resto de las carpetas, las modificaciones y bajas actúan sobre registros existentes y cambian los datos del entorno seleccionado (se restauran al reiniciar el servidor).

Las carpetas de Usuarios, Alumnos, Clases, Cuotas y Pagos se generan con scripts (`postman/actualizar-*.cjs` y `postman/actualizar-pagos.mjs`): para cambiarlas, editar el script y volver a ejecutarlo en lugar de editar el JSON a mano.

## Deploy

- [Health del backend en Render](https://fitcore-backend-sif7.onrender.com/api/v1/health).
- [Frontend en Netlify](https://fabulous-salmiakki-1dfc91.netlify.app).
- [Repositorio frontend](https://github.com/dr1xo/fitcore-frontend).

URL base de producción:

```text
https://fitcore-backend-sif7.onrender.com/api/v1
```

Configuración utilizada en Render:

| Campo             | Valor                                           |
| ----------------- | ----------------------------------------------- |
| Build Command     | `npm ci && npm run build`                       |
| Start Command     | `npm start`                                     |
| Health Check Path | `/api/v1/health`                                |
| `CORS_ORIGIN`     | `https://fabulous-salmiakki-1dfc91.netlify.app` |
| `JWT_SECRET`      | Clave generada y configurada en Render.         |
| `NODE_ENV`        | `production`                                    |

El servidor utiliza el puerto proporcionado por Render mediante `PORT`.

El frontend debe configurar `VITE_API_URL` con la URL base de producción, incluyendo `/api/v1`.

Las funciones disponibles en Render dependen de la versión desplegada. Los cambios presentes solamente en `develop` requieren integrarse a la rama de despliegue para estar disponibles en producción.

## Documentación y modelo de datos

- [Contrato de la API](docs/contrato-api.md).
- [Diagrama entidad-relación de FitCore](docs/DER_FitCore.png).
- [Configuración de ejemplo](sample.env).

El DER documenta el modelo de datos del proyecto. Esta versión del prototipo utiliza mocks y arreglos en memoria.

## Organización del código

| Carpeta o archivo | Contenido                                                 |
| ----------------- | --------------------------------------------------------- |
| `src/app.ts`      | Configuración de Express, middlewares y montaje de rutas. |
| `src/server.ts`   | Validación de configuración e inicio del servidor.        |
| `src/routes`      | Endpoints HTTP.                                           |
| `src/services`    | Reglas y operaciones del dominio.                         |
| `src/models`      | Interfaces de las entidades.                              |
| `src/data`        | Estado compartido en memoria.                             |
| `src/mocks`       | Datos iniciales del prototipo.                            |
| `src/http`        | Autenticación, respuestas, errores y helpers HTTP.        |
| `test`            | Pruebas automatizadas.                                    |
| `postman`         | Colección y entornos de prueba.                           |
| `docs`            | Contrato y DER.                                           |

## Problemas frecuentes

### No se puede conectar a localhost:3000

Comprobar que `npm run dev` sigue ejecutándose y que `PORT=3000`. Ejecutar `/api/v1/health` desde otra terminal.

### JWT_SECRET es obligatorio

Crear `.env` desde `sample.env`, configurar `JWT_SECRET` y reiniciar el servidor.

### La API devuelve 401

Ejecutar Login nuevamente y enviar el token mediante `Authorization: Bearer <token>`.

### La API devuelve 403

Comprobar el perfil y el alcance del usuario. Un profesor solo puede consultar sus clases y las inscripciones correspondientes.

### El navegador bloquea la conexión por CORS

Comprobar que `CORS_ORIGIN` coincide con el origen del frontend, incluyendo protocolo y puerto cuando corresponda, sin ruta ni barra final.

### La raíz del backend devuelve Ruta no encontrada

La API utiliza `/api/v1`. Para comprobar su disponibilidad, consultar `/api/v1/health`.

### Los cambios desaparecen después de reiniciar

Es el comportamiento del prototipo: los datos se mantienen en memoria y se vuelven a cargar desde los mocks al iniciar.

## Flujo de trabajo

Cada integrante trabaja en su rama `alumno/nombre` y abre un pull request hacia `develop`.

`develop` reúne los cambios del equipo. `main` se utiliza para versiones validadas y despliegues.

## Equipo

- Agustín Cepeda.
- Santiago Lares.
- Rodrigo Copreni.
- Juan Ramírez.
- Agustín Pascuali.
