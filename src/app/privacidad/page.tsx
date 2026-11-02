import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export const metadata: Metadata = { title: 'Aviso de privacidad' };

// campo que la fundacion debe completar o confirmar antes de publicar el aviso
function Pendiente({ children }: { children: React.ReactNode }) {
  return <span className="rounded bg-amber-100 px-1 text-amber-900">[{children}]</span>;
}

// Pagina publica (no pide sesion): el aviso debe poder leerse antes de entrar al sistema.
export default function PrivacidadPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <article className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-slate-100 bg-white p-6 text-sm leading-relaxed text-slate-700 shadow-sm sm:p-10">
        <Link href="/login" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
          <ArrowLeft className="size-3.5" aria-hidden="true" /> Regresar al inicio de sesión
        </Link>

        <header className="space-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-800">Aviso de privacidad</h1>
          <p className="text-slate-500">Sistema de Cobranza · Juntos por los Demás</p>
        </header>

        <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
          <strong>Borrador para revisión.</strong> La fundación debe confirmar el texto, completar los datos marcados <Pendiente>así</Pendiente> y,
          de preferencia, revisarlo con su asesor legal antes de darlo por definitivo.
        </p>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">1. Quién es el responsable de sus datos</h2>
          <p>
            <strong>Juntos por los Demás, A.C.</strong> (en adelante, «la Fundación»), con domicilio en <Pendiente>domicilio completo, Todos Santos, Baja California Sur</Pendiente>,
            es responsable del tratamiento de los datos personales que se capturan en este sistema, conforme a la Ley Federal de Protección de Datos Personales en
            Posesión de los Particulares y demás disposiciones aplicables.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">2. Qué datos se recaban</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>De las personas atendidas:</strong> nombre, folio o número de expediente, categoría, servicio y horario contratados, pagos, adeudos, recibos y, en caso de baja, el motivo.</li>
            <li><strong>De quien paga o apoya económicamente:</strong> nombre y los pagos o donativos registrados <Pendiente>confirmar si se capturan datos de contacto</Pendiente>.</li>
            <li><strong>Del personal que usa el sistema:</strong> nombre, usuario, rol y registros de actividad necesarios para la seguridad (por ejemplo, intentos de inicio de sesión).</li>
          </ul>
          <p>
            El servicio que recibe una persona (por ejemplo, terapias, psicología o fisioterapia) puede revelar información sobre su estado de salud, por lo que se trata como{' '}
            <strong>dato personal sensible</strong>. Este sistema <strong>no guarda diagnósticos ni expedientes clínicos</strong> <Pendiente>confirmar</Pendiente>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">3. Para qué se usan</h2>
          <p><strong>Finalidades necesarias:</strong> inscribir y dar de baja a las personas atendidas, calcular y cobrar mensualidades y paquetes, emitir recibos, dar seguimiento a adeudos y conciliar pagos.</p>
          <p>
            <strong>Finalidades adicionales:</strong> elaborar reportes y estadísticas internas de la Fundación <Pendiente>ajustar o quitar si no aplica</Pendiente>. Si no desea que se usen
            para estas finalidades, puede indicarlo con los datos de contacto de la sección 6, sin que ello afecte el servicio.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">4. Con quién se comparten</h2>
          <p>
            La Fundación no vende ni cede sus datos. Para operar el sistema utiliza proveedores que los resguardan por cuenta de la Fundación: servicios de base de datos (Supabase) y de
            alojamiento de la aplicación (Vercel). <Pendiente>Agregar, si aplica, al contador o despacho externo y a las autoridades que por ley lo requieran</Pendiente>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">5. Cómo se protegen</h2>
          <p>
            El acceso requiere usuario y contraseña, y cada persona solo puede hacer lo que su rol permite. Las cuentas se bloquean temporalmente tras varios intentos fallidos, las sesiones
            vencen solas y la comunicación viaja cifrada. Se hacen respaldos de la información <Pendiente>indicar frecuencia</Pendiente>. El sistema usa únicamente la cookie de sesión necesaria
            para entrar; no usa cookies de publicidad ni de rastreo.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">6. Sus derechos y cómo ejercerlos</h2>
          <p>
            Usted puede <strong>acceder</strong> a sus datos, <strong>rectificarlos</strong> si son inexactos, pedir que se <strong>cancelen</strong> u <strong>oponerse</strong> a su uso (derechos ARCO), así
            como <strong>revocar</strong> el consentimiento que haya dado. Para hacerlo, envíe su solicitud a <Pendiente>correo electrónico o domicilio de la persona o área responsable</Pendiente>,
            con su nombre, la forma de contactarlo, una identificación y la descripción clara de lo que solicita. La Fundación responderá en los plazos que marca la ley.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">7. Cuánto tiempo se conservan</h2>
          <p>
            Los datos se conservan mientras dure la relación con la Fundación y el tiempo necesario para cumplir obligaciones contables y legales <Pendiente>indicar plazo</Pendiente>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-800">8. Cambios a este aviso</h2>
          <p>Cualquier cambio se publicará en esta misma página. Última actualización: <Pendiente>fecha</Pendiente>.</p>
        </section>
      </article>
    </main>
  );
}
