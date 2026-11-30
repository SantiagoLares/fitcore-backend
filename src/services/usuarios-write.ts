import { HttpError } from '../http/error-handler.js';
import {
  cifrarPassword,
  emailValido,
  objeto,
  passwordNueva,
  textoObligatorio,
  type Credenciales,
} from './auth.js';
import type { PerfilUsuario, Usuario } from '../models/usuario.js';

const perfiles: PerfilUsuario[] = ['Alumno', 'Profesor', 'Administración'];

interface DatosUsuario {
  nombre: string;
  email: string;
  perfil: PerfilUsuario;
}

function leerId(id: unknown): number {
  if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new HttpError(400, 'INVALID_ID', 'El ID debe ser un entero positivo');
  }

  return Number(id);
}

function buscarUsuario(usuarios: Usuario[], id: unknown): Usuario {
  const numero = leerId(id);
  const usuario = usuarios.find((item) => item.id === numero);

  if (!usuario) {
    throw new HttpError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
  }

  return usuario;
}

function perfilValido(valor: unknown): PerfilUsuario {
  if (!perfiles.includes(valor as PerfilUsuario)) {
    throw new HttpError(
      400,
      'INVALID_BODY',
      'perfil es obligatorio y debe ser Alumno, Profesor o Administración',
    );
  }

  return valor as PerfilUsuario;
}

function activoValido(valor: unknown): boolean {
  if (typeof valor !== 'boolean') {
    throw new HttpError(400, 'INVALID_BODY', 'activo es obligatorio y debe ser true o false');
  }

  return valor;
}

function validarDatos(entrada: Record<string, unknown>): DatosUsuario {
  return {
    nombre: textoObligatorio(entrada.nombre, 'nombre'),
    email: emailValido(entrada.email),
    perfil: perfilValido(entrada.perfil),
  };
}

function verificarEmailLibre(usuarios: readonly Usuario[], email: string, exceptoId?: number) {
  const otro = usuarios.find((u) => u.email.toLowerCase() === email && u.id !== exceptoId);

  if (otro) {
    throw new HttpError(409, 'EMAIL_TAKEN', 'Ya existe un usuario con ese email');
  }
}

// POST /usuarios: todos los campos obligatorios; el servidor asigna activo: true.
export function crearUsuario(
  usuarios: Usuario[],
  credenciales: Credenciales,
  body: unknown,
): Usuario {
  const entrada = objeto(body);
  const datos = validarDatos(entrada);
  const password = passwordNueva(entrada.password);

  verificarEmailLibre(usuarios, datos.email);

  const usuario: Usuario = {
    id: Math.max(0, ...usuarios.map((u) => u.id)) + 1,
    ...datos,
    activo: true,
  };

  usuarios.push(usuario);
  credenciales.set(usuario.id, cifrarPassword(password));

  return { ...usuario };
}

// PUT /usuarios/:id: los mismos campos que el POST más activo; password es opcional.
export function modificarUsuario(
  usuarios: Usuario[],
  credenciales: Credenciales,
  sesionId: number,
  id: unknown,
  body: unknown,
): Usuario {
  const usuario = buscarUsuario(usuarios, id);
  const entrada = objeto(body);
  const datos = validarDatos(entrada);
  const activo = activoValido(entrada.activo);
  const password = entrada.password === undefined ? undefined : passwordNueva(entrada.password);

  verificarEmailLibre(usuarios, datos.email, usuario.id);

  // Para que nadie se quede afuera del sistema por error.
  if (usuario.id === sesionId && (!activo || datos.perfil !== 'Administración')) {
    throw new HttpError(
      409,
      'SELF_LOCKOUT',
      'No podés desactivarte ni quitarte el perfil de Administración',
    );
  }

  Object.assign(usuario, datos, { activo });

  if (password !== undefined) {
    credenciales.set(usuario.id, cifrarPassword(password));
  }

  return { ...usuario };
}

// PATCH /usuarios/:id/perfil: cambia solo el perfil (permisos).
export function cambiarPerfil(
  usuarios: Usuario[],
  sesionId: number,
  id: unknown,
  body: unknown,
): Usuario {
  const usuario = buscarUsuario(usuarios, id);
  const perfil = perfilValido(objeto(body).perfil);

  if (usuario.id === sesionId && perfil !== 'Administración') {
    throw new HttpError(409, 'SELF_LOCKOUT', 'No podés quitarte el perfil de Administración');
  }

  usuario.perfil = perfil;

  return { ...usuario };
}

// DELETE /usuarios/:id: baja lógica (activo: false). Nadie puede darse de baja a sí mismo.
export function darDeBajaUsuario(usuarios: Usuario[], sesionId: number, id: unknown): void {
  const usuario = buscarUsuario(usuarios, id);

  if (usuario.id === sesionId) {
    throw new HttpError(409, 'SELF_DELETE', 'No podés darte de baja a vos mismo');
  }

  usuario.activo = false;
}
