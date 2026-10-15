"use client";

import { Button } from '@/components/ui/button';
import { Minus, Plus } from 'lucide-react';

type Props = {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
};

// control "- N +" para elegir una cantidad entera
export function QuantityStepper({ value, onChange, min = 1, max = 50, disabled }: Props) {
  return (
    <div className="inline-flex items-center gap-3">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Quitar uno"
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        <Minus className="w-4 h-4" />
      </Button>
      <span className="min-w-10 text-center text-2xl font-bold tabular-nums text-slate-800">{value}</span>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Agregar uno"
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <Plus className="w-4 h-4" />
      </Button>
    </div>
  );
}
