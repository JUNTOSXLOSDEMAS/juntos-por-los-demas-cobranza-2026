// Consulta Medica: servicio de pago unico a precio fijo que se cobra a un paciente fijo
// ("Juntos por un Caminar"). Cada consulta es un cargo con concepto a ese paciente, con una nota para
// el nombre real de quien la recibio. Los ids son los que crea prisma/sql/011-consulta-medica.sql.
// Sin dependencias de servidor: las usan las pantallas, las acciones y las pruebas.

export const CONSULTATION_PATIENT_ID = 'pac-juntos-por-un-caminar';
export const CONSULTATION_SERVICE_ID = 'svc-consulta-medica';
export const CONSULTATION_PATIENT_NAME = 'Juntos por un Caminar';

export const MAX_CONSULTATION_NOTE = 100;

const CONCEPT_PREFIX = 'Consulta médica';

// el paciente fijo no es una persona: no se edita, no se da de baja y no compra sesiones
export const CONSULTATION_PATIENT_LOCKED = 'Este registro es el paciente fijo de las consultas médicas y no se puede modificar.';

export function isConsultationPatient(patientId: string | null | undefined): boolean {
  return patientId === CONSULTATION_PATIENT_ID;
}

// concepto del cargo: "Consulta médica" o "Consulta médica - Nombre"
export function buildConsultationConcept(note?: string | null): string {
  const clean = note?.trim();
  return clean ? `${CONCEPT_PREFIX} - ${clean}` : CONCEPT_PREFIX;
}

// de un concepto de consulta saca el nombre que se anoto; sin nota regresa null
export function consultationNameFromConcept(concept: string | null | undefined): string | null {
  const text = concept?.trim();
  if (!text) return null;
  const match = /^Consulta médica(?:\s*-\s*([\s\S]*))?$/.exec(text);
  // el concepto se puede editar en el recibo: si ya no empieza igual se muestra completo
  if (!match) return text;
  return match[1]?.trim() || null;
}
