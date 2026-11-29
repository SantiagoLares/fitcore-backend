import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { HttpError } from '../http/error-handler.js';
import type { Usuario } from '../models/usuario.js';

// Contraseña compartida por todos los usuarios del mock (solo para la demo).
export const PASSWORD_DEMO = 'secreto123';

const DURACION_TOKEN = '8h';
const LARGO_MINIMO_PASSWORD = 8;
const formatoEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const MENSAJE_CREDENCIALES = 'Email o contraseña incorrectos';
const MENSAJE_RECUPERACION =
  'Si el email está registrado, vas a recibir las instrucciones para recuperar la contraseña.';

// Contraseñas cifradas, guardadas aparte del usuario para no devolverlas nunca.
export type Credenciales = Map<number, string>;

// Usuario de la sesión, con el id de su perfil de alumno o profesor si lo tiene.
export interface UsuarioSesion extends Usuario {
  alumnoId?: number;
  profesorId?: number;
}

// Relación usuario → perfil, tomada de los mocks de alumnos y profesores.
export interface PerfilesAsociados {
  alumnos: { id: number; usuarioId: number }[];
  profesores: { id: number; usuarioId: number }[];
}

export interface Sesion {
  token: string;
  usuario: Usuario;
}

export function objeto(valor: unknown): Record<string, unknown> {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) {
    throw new HttpError(400, 'INVALID_BODY', 'Se espera un objeto JSON');
  }

  return valor as Record<string, unknown>;
}

export function textoObligatorio(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || valor.trim() === '') {
    throw new HttpError(400, 'INVALID_BODY', `${campo} es obligatorio y debe ser un texto`);
  }

  return valor.trim();
}

export function emailValido(valor: unknown): string {
  const email = textoObligatorio(valor, 'email').toLowerCase();

  if (!formatoEmail.test(email)) {
    throw new HttpError(400, 'INVALID_EMAIL', 'email no tiene un formato válido');
  }

  return email;
}

function passwordObligatoria(valor: unknown): string {
  if (typeof valor !== 'string' || valor === '') {
    throw new HttpError(400, 'INVALID_BODY', 'password es obligatorio y debe ser un texto');
  }

  return valor;
}

// Contraseña que se va a guardar: además de obligatoria, con un largo mínimo.
export function passwordNueva(valor: unknown): string {
  const password = passwordObligatoria(valor);

  if (password.length < LARGO_MINIMO_PASSWORD) {
    throw new HttpError(
      400,
      'INVALID_PASSWORD',
      `password debe tener al menos ${LARGO_MINIMO_PASSWORD} caracteres`,
    );
  }

  return password;
}

export function cifrarPassword(password: string): string {
  const sal = randomBytes(16).toString('hex');
  const hash = scryptSync(password, sal, 64).toString('hex');

  return `${sal}:${hash}`;
}

function passwordCoincide(password: string, guardada: string): boolean {
  const [sal, hash] = guardada.split(':');
  const esperado = Buffer.from(hash, 'hex');
  const calculado = scryptSync(password, sal, esperado.length);

  return timingSafeEqual(calculado, esperado);
}

// Todos los usuarios del mock arrancan con PASSWORD_DEMO.
export function crearCredenciales(usuarios: Usuario[]): Credenciales {
  const hashDemo = cifrarPassword(PASSWORD_DEMO);

  return new Map(usuarios.map((usuario) => [usuario.id, hashDemo]));
}

function buscarPorEmail(usuarios: Usuario[], email: string): Usuario | undefined {
  return usuarios.find((usuario) => usuario.email.toLowerCase() === email);
}

function firmarToken(usuario: Usuario): string {
  const secreto = process.env.JWT_SECRET;

  if (!secreto) {
    throw new Error('JWT_SECRET no está configurado');
  }

  return jwt.sign({ perfil: usuario.perfil }, secreto, {
    subject: String(usuario.id),
    expiresIn: DURACION_TOKEN,
  });
}

function crearSesion(usuario: Usuario): Sesion {
  return { token: firmarToken(usuario), usuario: { ...usuario } };
}

export function iniciarSesion(
  usuarios: Usuario[],
  credenciales: Credenciales,
  body: unknown,
): Sesion {
  const entrada = objeto(body);
  const email = textoObligatorio(entrada.email, 'email').toLowerCase();
  const password = passwordObligatoria(entrada.password);

  const usuario = buscarPorEmail(usuarios, email);
  const guardada = usuario ? credenciales.get(usuario.id) : undefined;

  if (!usuario || !guardada || !passwordCoincide(password, guardada) || !usuario.activo) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', MENSAJE_CREDENCIALES);
  }

  return crearSesion(usuario);
}

export function registrarUsuario(
  usuarios: Usuario[],
  credenciales: Credenciales,
  body: unknown,
): Sesion {
  const entrada = objeto(body);
  const nombre = textoObligatorio(entrada.nombre, 'nombre');
  const email = emailValido(entrada.email);
  const password = passwordNueva(entrada.password);

  if (buscarPorEmail(usuarios, email)) {
    throw new HttpError(409, 'EMAIL_TAKEN', 'Ya existe un usuario con ese email');
  }

  const usuario: Usuario = {
    id: Math.max(0, ...usuarios.map((u) => u.id)) + 1,
    nombre,
    email,
    perfil: 'Alumno',
    activo: true,
  };

  usuarios.push(usuario);
  credenciales.set(usuario.id, cifrarPassword(password));

  return crearSesion(usuario);
}

// En el prototipo no se envía ningún email: la respuesta es la misma exista o no.
export function solicitarRecuperacion(body: unknown): { mensaje: string } {
  const entrada = objeto(body);
  emailValido(entrada.email);

  return { mensaje: MENSAJE_RECUPERACION };
}

function usuarioDeSesion(usuarios: Usuario[], usuarioId: number): Usuario {
  const usuario = usuarios.find((u) => u.id === usuarioId);

  // Si el usuario ya no existe o se dio de baja, el token deja de servir.
  if (!usuario || !usuario.activo) {
    throw new HttpError(401, 'INVALID_TOKEN', 'La sesión es inválida o venció');
  }

  return usuario;
}

function conPerfilAsociado(usuario: Usuario, perfiles: PerfilesAsociados): UsuarioSesion {
  const resultado: UsuarioSesion = { ...usuario };
  const alumno = perfiles.alumnos.find((a) => a.usuarioId === usuario.id);
  const profesor = perfiles.profesores.find((p) => p.usuarioId === usuario.id);

  if (alumno) resultado.alumnoId = alumno.id;
  if (profesor) resultado.profesorId = profesor.id;

  return resultado;
}

export function obtenerPerfil(
  usuarios: Usuario[],
  perfiles: PerfilesAsociados,
  usuarioId: number,
): UsuarioSesion {
  return conPerfilAsociado(usuarioDeSesion(usuarios, usuarioId), perfiles);
}

// Solo se pueden cambiar nombre, email y password: perfil y activo se ignoran.
export function modificarPerfil(
  usuarios: Usuario[],
  credenciales: Credenciales,
  perfiles: PerfilesAsociados,
  usuarioId: number,
  body: unknown,
): UsuarioSesion {
  const usuario = usuarioDeSesion(usuarios, usuarioId);
  const entrada = objeto(body);
  const nombre = textoObligatorio(entrada.nombre, 'nombre');
  const email = emailValido(entrada.email);
  const password = entrada.password === undefined ? undefined : passwordNueva(entrada.password);

  const otro = buscarPorEmail(usuarios, email);

  if (otro && otro.id !== usuario.id) {
    throw new HttpError(409, 'EMAIL_TAKEN', 'Ya existe un usuario con ese email');
  }

  usuario.nombre = nombre;
  usuario.email = email;

  if (password !== undefined) {
    credenciales.set(usuario.id, cifrarPassword(password));
  }

  return conPerfilAsociado(usuario, perfiles);
}
