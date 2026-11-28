import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Matriz de permisos de TODAS las server actions. Una action es un endpoint publico: aunque ninguna
// pantalla la llame, cualquiera con una cookie puede mandarle un POST. Esta prueba garantiza que, sin
// sesion o con un rol que no le toca, cada una se niega ANTES de tocar la base de datos.
//
// Si agregas o quitas una action, esta prueba falla hasta que la matriz de abajo la incluya.

const state = vi.hoisted(() => ({
  tocado: [] as string[],
  sesion: null as { user: { id: string; name: string; role: string } } | null,
}));

vi.mock('@/auth', () => ({ auth: async () => state.sesion }));
// cualquier acceso a prisma anota el intento y truena: una action que lo toque sin permiso no pasa
vi.mock('@/lib/prisma', () => ({
  default: new Proxy({}, {
    get(_target, prop) {
      state.tocado.push(String(prop));
      throw new Error(`prisma.${String(prop)} se uso sin permiso`);
    },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: () => { throw new Error('redirect'); },
  notFound: () => { throw new Error('notFound'); },
}));
// React.cache solo existe en el servidor de Next; aqui basta con ejecutar la funcion
vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T) => fn }));

// Roles permitidos por accion, escritos a mano a partir de la hoja "Permisos Cobranza Web" y de lo
// acordado para lo que la hoja no cubre. No se importan de src/lib/permissions.ts a proposito.
const COBRO = ['ATENCION', 'COMERCIAL', 'DIRECCION'] as const; // "Aplicar Cobro"
const TODOS = ['ATENCION', 'FINANZAS', 'COMERCIAL', 'DIRECCION', 'SISTEMAS'] as const; // "Nuevo Paciente"
const EDITAR = ['ATENCION', 'COMERCIAL', 'DIRECCION', 'SISTEMAS'] as const; // corregir datos; Finanzas solo consulta
const BAJA = ['ATENCION', 'DIRECCION', 'SISTEMAS'] as const; // "Solicitar Baja de Paciente"
const CONCILIAR = ['FINANZAS', 'DIRECCION'] as const; // "Permiso para Conciliar"
const CONFIG = ['DIRECCION', 'SISTEMAS'] as const; // Configuracion
const ANULAR = ['DIRECCION', 'SISTEMAS'] as const; // temporal, hasta el candado de Finanzas y Comercial
const CUALQUIERA = 'cualquiera'; // cualquier usuario con sesion (lecturas)
type Permiso = readonly string[] | typeof CUALQUIERA;

const MATRIZ: Record<string, Record<string, Permiso>> = {
  'consultation.actions': { registerConsultation: COBRO },
  'patient-helpers.actions': { getAllActivePatients: CUALQUIERA },
  'patient.actions': {
    getServicePrices: CUALQUIERA,
    createPatient: TODOS,
    updatePatient: EDITAR,
    updatePatientName: EDITAR,
    updatePatientStatus: BAJA,
    getPatientsWithPaymentStatus: CUALQUIERA,
    getPatientsForSuspension: CUALQUIERA,
    suspendPatients: BAJA,
    createExtraordinaryCharge: COBRO,
    cancelCharge: COBRO,
  },
  'payment.actions': {
    registerPayment: COBRO,
    getPendingTransfers: CUALQUIERA,
    approveTransfer: CONCILIAR,
    rejectTransfer: CONCILIAR,
    voidPayment: ANULAR,
    setPaymentBillingPeriod: COBRO,
    getPatientRecentPayments: CUALQUIERA,
  },
  'reconciliation.actions': {
    getReconciliationSheet: CUALQUIERA,
    saveReconciliationSheet: CONCILIAR,
  },
  'report.actions': { getAuditReportData: CUALQUIERA },
  'service.actions': {
    getServicesWithPrices: CUALQUIERA,
    createService: CONFIG,
    updateService: CONFIG,
    setServiceLateFeeExemption: CONFIG,
    setServiceOneTime: CONFIG,
    setServiceInscriptionFee: CONFIG,
    deleteService: CONFIG,
    upsertServicePrice: CONFIG,
    deactivateServicePrice: CONFIG,
    deleteServicePrice: CONFIG,
  },
  'session.actions': {
    getSessionBalances: CUALQUIERA,
    getSessionHistory: CUALQUIERA,
    buySessions: COBRO,
    registerSessionUse: COBRO,
    adjustSessions: CONFIG,
  },
  'settings.actions': {
    getSystemSettings: CUALQUIERA,
    updateSystemSettings: CONFIG,
    forceGenerateMonthlyCharges: CONFIG,
  },
  'user.actions': {
    getUsers: CONFIG,
    createUser: CONFIG,
    updateUser: CONFIG,
    unlockUser: CONFIG,
  },
};

// las cuentas que aun guardan un rol anterior a la matriz valen como su equivalente
const EQUIVALENTE: Record<string, string> = { ADMIN: 'DIRECCION', STAFF: 'ATENCION', CONTABILIDAD: 'FINANZAS' };
const ROLES = [...TODOS, ...Object.keys(EQUIVALENTE)];
const permitido = (permiso: readonly string[], rol: string) => permiso.includes(EQUIVALENTE[rol] ?? rol);
const MENSAJE_NEGADO = /permiso|sesi[oó]n/i;

type Accion = (...args: unknown[]) => Promise<unknown>;
const cargar = (archivo: string) => import(/* @vite-ignore */ `./${archivo}.ts`) as Promise<Record<string, Accion>>;

// "negada": responde error de permiso o de sesion (o lanza uno), sin haber tocado la base
async function esNegada(accion: Accion): Promise<boolean> {
  try {
    const r = await accion();
    const resultado = r as { success?: boolean; error?: string } | null;
    return resultado?.success === false && MENSAJE_NEGADO.test(resultado.error ?? '');
  } catch (error) {
    return error instanceof Error && MENSAJE_NEGADO.test(error.message);
  }
}

beforeEach(() => {
  state.tocado.length = 0;
  state.sesion = null;
});

describe('matriz de permisos de las server actions', () => {
  it('la matriz cubre cada archivo *.actions.ts y cada accion exportada', async () => {
    const dir = fileURLToPath(new URL('.', import.meta.url));
    const archivos = readdirSync(dir).filter((f) => f.endsWith('.actions.ts')).map((f) => f.replace(/\.ts$/, '')).sort();
    expect(archivos).toEqual(Object.keys(MATRIZ).sort());

    for (const archivo of archivos) {
      const exportadas = Object.keys(await cargar(archivo)).sort();
      expect(exportadas, `acciones de ${archivo}`).toEqual(Object.keys(MATRIZ[archivo]).sort());
    }
  });

  const casos = Object.entries(MATRIZ).flatMap(([archivo, acciones]) =>
    Object.entries(acciones).map(([nombre, permiso]) => ({ archivo, nombre, permiso })),
  );

  it.each(casos)('$archivo → $nombre se niega sin sesion y sin tocar la base', async ({ archivo, nombre }) => {
    state.sesion = null;
    const accion = (await cargar(archivo))[nombre];
    expect(await esNegada(accion)).toBe(true);
    expect(state.tocado).toEqual([]);
  });

  it.each(casos)('$archivo → $nombre se niega a los roles sin permiso', async ({ archivo, nombre, permiso }) => {
    const accion = (await cargar(archivo))[nombre];
    for (const rol of ROLES) {
      if (permiso === CUALQUIERA || permitido(permiso, rol)) continue;
      state.tocado.length = 0;
      state.sesion = { user: { id: 'u1', name: 'Prueba', role: rol } };
      expect(await esNegada(accion), `${nombre} con rol ${rol}`).toBe(true);
      expect(state.tocado, `${nombre} con rol ${rol} toco la base`).toEqual([]);
    }
  });

  it('Finanzas, como Contabilidad, no puede cobrar, editar pacientes ni configurar', async () => {
    const { registerPayment } = await cargar('payment.actions');
    const { updatePatient } = await cargar('patient.actions');
    const { createService } = await cargar('service.actions');
    for (const role of ['FINANZAS', 'CONTABILIDAD']) {
      state.sesion = { user: { id: 'u1', name: 'Prueba', role } };
      expect(await esNegada(() => registerPayment({})), `cobrar con ${role}`).toBe(true);
      expect(await esNegada(() => updatePatient('x', {})), `editar con ${role}`).toBe(true);
      expect(await esNegada(() => createService('X')), `configurar con ${role}`).toBe(true);
    }
    expect(state.tocado).toEqual([]);
  });

  it('una sesion sin rol o con un rol inventado se trata como sin permiso', async () => {
    const { createService } = await cargar('service.actions');
    for (const role of ['', 'SUPERADMIN', 'admin', 'direccion', 'constructor']) {
      state.sesion = { user: { id: 'u1', name: 'Prueba', role } };
      expect(await esNegada(() => createService('X')), `rol "${role}"`).toBe(true);
    }
    state.sesion = { user: { id: '', name: 'Prueba', role: 'SISTEMAS' } };
    expect(await esNegada(() => createService('X'))).toBe(true);
    expect(state.tocado).toEqual([]);
  });
});
