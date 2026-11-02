// Decide a quien le toca mensualidad este mes. Sin base de datos, para poder probarlo.

type PlannablePatient = {
  id: string;
  services: { agreedPrice: number; service: { isOneTime: boolean } }[];
};

export type PlannedCharge = { patientId: string; baseAmount: number };

// patients: pacientes activos; patientsWithCharge: los que ya tienen la mensualidad de este mes
export function planMonthlyCharges(patients: PlannablePatient[], patientsWithCharge: ReadonlySet<string>): PlannedCharge[] {
  const planned: PlannedCharge[] = [];
  for (const patient of patients) {
    // un servicio por paciente en este MVP; los de pago unico se cobran por paquete, no por mes
    const service = patient.services[0];
    // una beca completa ($0) no genera mensualidad en cero
    if (!service || service.service.isOneTime || service.agreedPrice <= 0) continue;
    if (patientsWithCharge.has(patient.id)) continue;
    planned.push({ patientId: patient.id, baseAmount: service.agreedPrice });
  }
  return planned;
}
