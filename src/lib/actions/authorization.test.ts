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

const ADMIN = ['ADMIN'] as const;
const ESCRITURA = ['ADMIN', 'STAFF'] as const; // Staff y Admin; Contabilidad solo consulta
const CUALQUIERA = 'cualquiera'; // cualquier usuario con sesion (lecturas)
type Permiso = readonly string[] | typeof CUALQUIERA;

const MATRIZ: Record<string, Record<string, Permiso>> = {
  'consultation.actions': { registerConsultation: ESCRITURA },
  'patient-helpers.actions': { getAllActivePatients: CUALQUIERA },
  'patient.actions': {
    getServicePrices: CUALQUIERA,
    createPatient: ESCRITURA,
    updatePatient: ESCRITURA,
    updatePatientStatus: ESCRITURA,
    getPatientsWithPaymentStatus: CUALQUIERA,
    getPatientsForSuspension: CUALQUIERA,
    suspendPatients: ESCRITURA,
    createExtraordinaryCharge: ESCRITURA,
    cancelCharge: ESCRITURA,
  },
  'payment.actions': {
    registerPayment: ESCRITURA,
    getPendingTransfers: CUALQUIERA,
    approveTransfer: ESCRITURA,
    rejectTransfer: ESCRITURA,
    voidPayment: ADMIN,
    setPaymentBillingPeriod: ESCRITURA,
    getPatientRecentPayments: CUALQUIERA,
  },
  'reconciliation.actions': {
    getReconciliationSheet: CUALQUIERA,
    saveReconciliationSheet: ESCRITURA,
  },
  'report.actions': { getAuditReportData: CUALQUIERA },
  'service.actions': {
    getServicesWithPrices: CUALQUIERA,
    createService: ADMIN,
    updateService: ADMIN,
    setServiceLateFeeExemption: ADMIN,
    setServiceOneTime: ADMIN,
    setServiceInscriptionFee: ADMIN,
    deleteService: ADMIN,
    upsertServicePrice: ADMIN,
    deactivateServicePrice: ADMIN,
    deleteServicePrice: ADMIN,
  },
  'session.actions': {
    getSessionBalances: CUALQUIERA,
    getSessionHistory: CUALQUIERA,
    buySessions: ESCRITURA,
    registerSessionUse: ESCRITURA,
    adjustSessions: ADMIN,
  },
  'settings.actions': {
    getSystemSettings: CUALQUIERA,
    updateSystemSettings: ADMIN,
    forceGenerateMonthlyCharges: ADMIN,
  },
  'user.actions': {
    getUsers: ADMIN,
    createUser: ADMIN,
    updateUser: ADMIN,
    unlockUser: ADMIN,
  },
};

const ROLES = ['ADMIN', 'STAFF', 'CONTABILIDAD'] as const;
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
      if (permiso === CUALQUIERA || permiso.includes(rol)) continue;
      state.tocado.length = 0;
      state.sesion = { user: { id: 'u1', name: 'Prueba', role: rol } };
      expect(await esNegada(accion), `${nombre} con rol ${rol}`).toBe(true);
      expect(state.tocado, `${nombre} con rol ${rol} toco la base`).toEqual([]);
    }
  });

  it('una sesion sin rol o con un rol inventado se trata como sin permiso', async () => {
    const { createService } = await cargar('service.actions');
    for (const role of ['', 'SUPERADMIN', 'admin']) {
      state.sesion = { user: { id: 'u1', name: 'Prueba', role } };
      expect(await esNegada(() => createService('X')), `rol "${role}"`).toBe(true);
    }
    state.sesion = { user: { id: '', name: 'Prueba', role: 'ADMIN' } };
    expect(await esNegada(() => createService('X'))).toBe(true);
    expect(state.tocado).toEqual([]);
  });
});
