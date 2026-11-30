import type { Alumno } from '../models/alumno.js';
import type { Clase } from '../models/clase.js';
import type { CuotaRegistro } from '../models/cuota.js';
import type { DiaSemana, Horario } from '../models/horario.js';
import type { Inscripcion } from '../models/inscripcion.js';
import type { Profesor } from '../models/profesor.js';
import type { Usuario } from '../models/usuario.js';
import { calcularEstado, fechaDeHoy } from './cuotas.js';

const DIAS_POR_INDICE: readonly DiaSemana[] = [
  'domingo',
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
];

export interface DashboardHorario {
  id: number;
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

export interface DashboardClaseDelDia {
  id: number;
  nombre: string;
  tipo: string;
  cupoMaximo: number;
  cuposOcupados: number;
  cuposDisponibles: number;
  profesor: Clase['profesor'];
  horarios: DashboardHorario[];
}

export interface DashboardAdmin {
  perfil: 'Administración';
  fecha: string;
  diaSemana: DiaSemana;
  resumen: {
    alumnosActivos: number;
    clasesDelDia: number;
    cuposOcupados: number;
    cupoTotal: number;
    cuotasVencidas: number;
  };
  clasesDeHoy: DashboardClaseDelDia[];
}

export interface DashboardProfesor {
  perfil: 'Profesor';
  profesorId: number | null;
  fecha: string;
  diaSemana: DiaSemana;
  resumen: {
    alumnosActivos: number;
    clasesDelDia: number;
    cuposOcupados: number;
    cupoTotal: number;
  };
  clasesDeHoy: DashboardClaseDelDia[];
}

export interface DashboardAlumno {
  perfil: 'Alumno';
  alumnoId: number | null;
  fecha: string;
  diaSemana: DiaSemana;
  resumen: {
    inscripcionesActivas: number;
    clasesDelDia: number;
    cuotasVencidas: number;
    cuotasPendientes: number;
  };
  clasesDeHoy: DashboardClaseDelDia[];
}

export type DashboardResponse = DashboardAdmin | DashboardProfesor | DashboardAlumno;

export interface DatosDashboard {
  alumnos: readonly Alumno[];
  profesores: readonly Pick<Profesor, 'id' | 'usuarioId'>[];
  clases: readonly Clase[];
  horarios: readonly Horario[];
  inscripciones: readonly Inscripcion[];
  cuotas: readonly CuotaRegistro[];
}

// Usa mediodía UTC para evitar corrimientos de fecha por zona horaria.
export function diaSemanaDeFecha(fechaIso: string): DiaSemana {
  const fecha = new Date(`${fechaIso}T12:00:00Z`);

  return DIAS_POR_INDICE[fecha.getUTCDay()];
}

function armarClasesDeHoy(
  clases: readonly Clase[],
  horarios: readonly Horario[],
  diaSemana: DiaSemana,
): DashboardClaseDelDia[] {
  const horariosPorClase = new Map<number, DashboardHorario[]>();

  for (const horario of horarios) {
    if (horario.diaSemana !== diaSemana) continue;

    const lista = horariosPorClase.get(horario.claseId) ?? [];
    lista.push({
      id: horario.id,
      diaSemana: horario.diaSemana,
      horaInicio: horario.horaInicio,
      horaFin: horario.horaFin,
    });
    horariosPorClase.set(horario.claseId, lista);
  }

  return clases
    .filter((clase) => horariosPorClase.has(clase.id))
    .map((clase) => ({
      id: clase.id,
      nombre: clase.nombre,
      tipo: clase.tipo,
      cupoMaximo: clase.cupoMaximo,
      cuposOcupados: clase.cuposOcupados,
      cuposDisponibles: clase.cuposDisponibles,
      profesor: { ...clase.profesor },
      horarios: [...(horariosPorClase.get(clase.id) ?? [])].sort((a, b) =>
        a.horaInicio.localeCompare(b.horaInicio),
      ),
    }));
}

export function obtenerDashboard(
  usuario: Usuario,
  datos: DatosDashboard,
  hoy: string = fechaDeHoy(),
): DashboardResponse {
  const diaSemana = diaSemanaDeFecha(hoy);

  if (usuario.perfil === 'Administración') {
    const clasesDeHoy = armarClasesDeHoy(datos.clases, datos.horarios, diaSemana);

    return {
      perfil: 'Administración',
      fecha: hoy,
      diaSemana,
      resumen: {
        alumnosActivos: datos.alumnos.filter((a) => a.estado === 'activo').length,
        clasesDelDia: clasesDeHoy.length,
        cuposOcupados: datos.clases.reduce((total, c) => total + c.cuposOcupados, 0),
        cupoTotal: datos.clases.reduce((total, c) => total + c.cupoMaximo, 0),
        cuotasVencidas: datos.cuotas.filter((c) => calcularEstado(c, hoy) === 'vencida').length,
      },
      clasesDeHoy,
    };
  }

  if (usuario.perfil === 'Profesor') {
    const profesor = datos.profesores.find((p) => p.usuarioId === usuario.id);
    const clasesPropias = profesor
      ? datos.clases.filter((c) => c.profesor.id === profesor.id)
      : [];
    const clasesPropiasIds = new Set(clasesPropias.map((c) => c.id));
    const alumnosActivosIds = new Set(
      datos.alumnos.filter((a) => a.estado === 'activo').map((a) => a.id),
    );
    const alumnosUnicos = new Set(
      datos.inscripciones
        .filter(
          (i) =>
            i.estado === 'activa' &&
            clasesPropiasIds.has(i.clase.id) &&
            alumnosActivosIds.has(i.alumno.id),
        )
        .map((i) => i.alumno.id),
    );
    const clasesDeHoy = armarClasesDeHoy(clasesPropias, datos.horarios, diaSemana);

    return {
      perfil: 'Profesor',
      profesorId: profesor?.id ?? null,
      fecha: hoy,
      diaSemana,
      resumen: {
        alumnosActivos: alumnosUnicos.size,
        clasesDelDia: clasesDeHoy.length,
        cuposOcupados: clasesPropias.reduce((total, c) => total + c.cuposOcupados, 0),
        cupoTotal: clasesPropias.reduce((total, c) => total + c.cupoMaximo, 0),
      },
      clasesDeHoy,
    };
  }

  const alumno = datos.alumnos.find((a) => a.usuarioId === usuario.id);
  const inscripcionesActivas = alumno
    ? datos.inscripciones.filter((i) => i.alumno.id === alumno.id && i.estado === 'activa')
    : [];
  const clasesInscriptoIds = new Set(inscripcionesActivas.map((i) => i.clase.id));
  const clasesInscripto = datos.clases.filter((c) => clasesInscriptoIds.has(c.id));
  const clasesDeHoy = armarClasesDeHoy(clasesInscripto, datos.horarios, diaSemana);
  const cuotasAlumno = alumno ? datos.cuotas.filter((c) => c.alumno.id === alumno.id) : [];

  return {
    perfil: 'Alumno',
    alumnoId: alumno?.id ?? null,
    fecha: hoy,
    diaSemana,
    resumen: {
      inscripcionesActivas: inscripcionesActivas.length,
      clasesDelDia: clasesDeHoy.length,
      cuotasVencidas: cuotasAlumno.filter((c) => calcularEstado(c, hoy) === 'vencida').length,
      cuotasPendientes: cuotasAlumno.filter((c) => calcularEstado(c, hoy) === 'pendiente').length,
    },
    clasesDeHoy,
  };
}