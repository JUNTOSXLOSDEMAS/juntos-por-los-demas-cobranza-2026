import { filterRows, normalizeText } from '@/components/table/useTableControls';
import { packageLabel } from '@/lib/billing/packages';
import { formatMXN } from '@/lib/utils/format';

type CatalogPrice = {
  frequency: number;
  scheduleType: string;
  monthlyPrice: number;
  label: string | null;
};

type CatalogService<P extends CatalogPrice> = {
  name: string;
  isOneTime: boolean;
  prices: P[];
};

// lo mismo que se ve en la fila, mas el monto sin formato: se busca 1500 o $1,500.00
function priceText(service: { isOneTime: boolean }, price: CatalogPrice): string {
  const detail = service.isOneTime
    ? `${packageLabel(price)} ${price.frequency} sesión sesiones`
    : `${price.frequency}x por semana Horario ${price.scheduleType}`;
  return `${detail} ${price.monthlyPrice} ${formatMXN(price.monthlyPrice)}`;
}

// Cada palabra debe iniciar un dato de la tarifa, para que "horario b" no traiga la B de "caballo" ni
// "horario a" la A de "semana". Del nombre del servicio sirve cualquier parte, desde dos letras.
function matchesPrice(serviceName: string, text: string, query: string): boolean {
  const name = normalizeText(serviceName);
  const words = normalizeText(text).split(/\s+/);
  return normalizeText(query).split(/\s+/).every(word =>
    words.some(item => item.startsWith(word)) || (word.length > 1 && name.includes(word))
  );
}

// Si la busqueda coincide con el nombre del servicio se ven todas sus tarifas; si no, solo las que
// coinciden, y asi "fisio 500" encuentra esa tarifa de ese servicio.
export function filterCatalog<P extends CatalogPrice, S extends CatalogService<P>>(services: S[], query: string): S[] {
  return services.flatMap(service => {
    if (filterRows([service], query, s => s.name).length > 0) return [service];
    const prices = service.prices.filter(price => matchesPrice(service.name, priceText(service, price), query));
    return prices.length > 0 ? [{ ...service, prices }] : [];
  });
}
