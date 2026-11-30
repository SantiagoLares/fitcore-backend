# Colección de Postman · FitCore API

Esta carpeta contiene la colección compartida del equipo y los entornos configurados con la variable `baseUrl`.

## Archivos

- `FitCore.postman_collection.json`: colección con los endpoints de la API.
- `environments/FitCore.local.postman_environment.json`: entorno local (`http://localhost:3000/api/v1`).
- `environments/FitCore.produccion.postman_environment.json`: entorno de producción (`baseUrl` del servidor desplegado).

## Cómo importar y usar

1. Abrir Postman y hacer clic en **Import**.
2. Arrastrar los tres archivos `.json` de esta carpeta (`FitCore.postman_collection.json` y los dos archivos dentro de `environments/`).
3. En el selector de entornos (esquina superior derecha), elegir **FitCore - Local** o **FitCore - Producción**.
4. Ejecutar **Auth > Login** para autenticarse: el script de la request guarda automáticamente el JWT en la variable `{{token}}` de la colección.
5. Si la URL de producción cambia, actualizar `baseUrl` en `FitCore.produccion.postman_environment.json`.
