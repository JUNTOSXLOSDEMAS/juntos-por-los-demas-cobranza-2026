import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { generateMonthlyCharges } from '@/lib/billing/monthly-charges';
import { logActionError } from '@/lib/utils/errors';

export const dynamic = 'force-dynamic';
// con muchos pacientes la generacion puede pasar del limite normal de una funcion
export const maxDuration = 60;

// compara sin que el tiempo de respuesta delate cuantos caracteres coinciden
function isValidBearer(header: string | null, secret: string): boolean {
  const received = Buffer.from(header ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(request: Request) {
  // sin CRON_SECRET configurado la ruta queda cerrada; Vercel Cron manda el secreto en el header
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('CRON_SECRET no esta configurado: no se generan mensualidades automaticas.');
  }
  const authHeader = request.headers.get('authorization');
  if (!secret || !isValidBearer(authHeader, secret)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  try {
    const { createdCount, currentMonth, currentYear } = await generateMonthlyCharges();
    return NextResponse.json({
      success: true,
      message: `Proceso completado. Se generaron ${createdCount} cargos nuevos para ${currentMonth}/${currentYear}.`
    });
  } catch (error) {
    logActionError('Error en cron generate-charges', error);
    return NextResponse.json({ success: false, error: 'Error interno del servidor' }, { status: 500 });
  }
}
