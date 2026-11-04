"use client";

import { useMemo } from 'react';
import { Edit, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SortableHead } from '@/components/table/SortableHead';
import { useTableControls } from '@/components/table/useTableControls';
import { packageLabel } from '@/lib/billing/packages';
import { formatMXN } from '@/lib/utils/format';

export type ServicePrice = {
  id: string;
  frequency: number;
  scheduleType: string;
  monthlyPrice: number;
  label: string | null;
  isActive: boolean;
};

type Props = {
  isOneTime: boolean;
  prices: ServicePrice[];
  isBusy: boolean;
  onEdit: (price: ServicePrice) => void;
  onDelete: (id: string) => void;
};

// el buscador del catalogo ya filtro las tarifas: aqui solo se ordenan
const noSearchText = () => '';

// tarifas de un servicio; cada tabla guarda su propio orden y sin elegir uno queda el del catalogo
export function ServicePriceTable({ isOneTime, prices, isBusy, onEdit, onDelete }: Props) {
  const sorters = useMemo(() => ({
    first: (p: ServicePrice) => (isOneTime ? packageLabel(p) : p.frequency),
    second: (p: ServicePrice) => (isOneTime ? p.frequency : p.scheduleType),
    price: (p: ServicePrice) => p.monthlyPrice,
  }), [isOneTime]);
  const { visible, sort, toggleSort } = useTableControls({ rows: prices, searchText: noSearchText, sorters });

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <SortableHead label={isOneTime ? 'Paquete' : 'Frecuencia'} sortKey="first" sort={sort} onSort={toggleSort} />
          <SortableHead label={isOneTime ? 'Sesiones' : 'Horario'} sortKey="second" sort={sort} onSort={toggleSort} />
          <SortableHead label={isOneTime ? 'Precio del Paquete' : 'Precio Mensual'} sortKey="price" sort={sort} onSort={toggleSort} />
          <TableHead className="text-right">Acciones</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {visible.map(p => (
          <TableRow key={p.id}>
            <TableCell className="font-medium">{isOneTime ? packageLabel(p) : `${p.frequency}x por semana`}</TableCell>
            <TableCell>{isOneTime ? `${p.frequency} sesión(es)` : `Horario ${p.scheduleType}`}</TableCell>
            <TableCell>{formatMXN(p.monthlyPrice)}</TableCell>
            <TableCell className="text-right">
              <Button variant="ghost" size="icon" aria-label="Editar tarifa" title="Editar tarifa" onClick={() => onEdit(p)}>
                <Edit className="w-4 h-4 text-slate-500" />
              </Button>
              <Button variant="ghost" size="icon" disabled={isBusy} aria-label="Eliminar tarifa" onClick={() => onDelete(p.id)} title="Eliminar tarifa">
                <Trash2 className="w-4 h-4 text-red-500" />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
