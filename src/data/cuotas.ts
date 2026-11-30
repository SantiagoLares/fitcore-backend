import cuotasMock from '../mocks/cuotas.json';
import pagosMock from '../mocks/pagos.json';
import type { CuotaRegistro } from '../models/cuota.js';
import type { Pago } from '../models/pago.js';

// Estado en memoria compartido entre Cuotas y Pagos.
export const cuotas: CuotaRegistro[] = structuredClone(cuotasMock) as CuotaRegistro[];
export const pagos: Pago[] = structuredClone(pagosMock) as Pago[];
