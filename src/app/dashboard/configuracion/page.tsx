import { PageHeader } from '@/components/layout/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getSystemSettings } from '@/lib/actions/settings.actions';
import { getServicesWithPrices } from '@/lib/actions/service.actions';
import { getUsers } from '@/lib/actions/user.actions';
import { RulesTab } from './components/RulesTab';
import { ServicesTab } from './components/ServicesTab';
import { UsersTab } from './components/UsersTab';

export const metadata = {
  title: 'Configuración'
};

import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { hasPermission } from '@/lib/permissions';

export default async function ConfiguracionPage() {
  const session = await auth();
  if (!hasPermission(session?.user?.role, 'settings.manage')) {
    redirect('/dashboard/cobranza');
  }
  const [settings, services, users] = await Promise.all([
    getSystemSettings(),
    getServicesWithPrices(),
    getUsers()
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configuración del Sistema"
        subtitle="Administra las reglas operativas, el catálogo de precios y el personal autorizado."
      />

      <Tabs defaultValue="tarifas" className="w-full">
        <TabsList className="grid w-full grid-cols-1 sm:grid-cols-3 group-data-horizontal/tabs:h-auto mb-8">
          <TabsTrigger value="tarifas" className="py-2">Catálogo de Tarifas</TabsTrigger>
          <TabsTrigger value="reglas" className="py-2">Reglas Operativas</TabsTrigger>
          <TabsTrigger value="usuarios" className="py-2">Cuentas de Personal</TabsTrigger>
        </TabsList>
        
        <TabsContent value="tarifas">
          <ServicesTab services={services} scheduleTypes={settings.scheduleTypes} />
        </TabsContent>
        
        <TabsContent value="reglas">
          <RulesTab settings={settings} />
        </TabsContent>
        
        <TabsContent value="usuarios">
          <UsersTab users={users} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
