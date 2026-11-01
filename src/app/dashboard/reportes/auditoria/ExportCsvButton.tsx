"use client";

import { Button } from '@/components/ui/button';
import { Download } from 'lucide-react';
import type { getAuditReportData } from '@/lib/actions/report.actions';
import { toCsv } from '@/lib/utils/csv';
import { chargeStatusText } from '@/lib/utils/labels';

type Props = {
  data: Awaited<ReturnType<typeof getAuditReportData>>;
  filename: string;
};

export function ExportCsvButton({ data, filename }: Props) {
  const handleExport = () => {
    if (data.length === 0) return;

    const headers = [
      'Semana',
      'Mes de facturación',
      'Área',
      'Folio',
      'Nombre',
      'Servicio',
      'VxS',
      'Pago',
      'Precio de Lista',
      'Inscripción/Recargo',
      'Descuento',
      'Recargos',
      'Comentarios',
      'Estado'
    ];

    // todas las celdas llevan comillas escapadas y las que parecen formula van con apostrofo (ver toCsv)
    const csvContent = toCsv(headers, data.map(row => [
      row.semanaDePago,
      row.mesFactura,
      row.area,
      row.folio,
      row.nombre,
      row.servicio,
      row.vxs,
      row.pago,
      row.precioDeLista,
      row.inscripcionORecargo,
      row.descuento,
      row.recargos,
      row.comentarios,
      chargeStatusText(row.estado)
    ]));

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <Button onClick={handleExport} disabled={data.length === 0} title={data.length === 0 ? 'No hay datos para exportar' : undefined} className="bg-green-600 hover:bg-green-700 text-white gap-2">
      <Download className="w-4 h-4" />
      Exportar CSV
    </Button>
  );
}
