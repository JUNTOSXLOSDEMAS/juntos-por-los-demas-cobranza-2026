import { NextResponse } from 'next/server';
import { generateMonthlyCharges } from '@/lib/billing/monthly-charges';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  // sin CRON_SECRET configurado la ruta queda cerrada; Vercel Cron manda el secreto en el header
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('CRON_SECRET no esta configurado: no se generan mensualidades automaticas.');
  }
  const authHeader = request.headers.get('authorization');
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  try {
    const { createdCount, currentMonth, currentYear } = await generateMonthlyCharges();
    return NextResponse.json({
      success: true,
      message: `Proceso completado. Se generaron ${createdCount} cargos nuevos para ${currentMonth}/${currentYear}.`
    });
  } catch (error) {
    console.error('Error en cron generate-charges:', error);
    return NextResponse.json({ success: false, error: 'Error interno del servidor' }, { status: 500 });
  }
}
