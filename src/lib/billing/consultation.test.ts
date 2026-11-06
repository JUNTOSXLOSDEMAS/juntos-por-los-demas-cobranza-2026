import { describe, expect, it } from 'vitest';
import {
  buildConsultationConcept,
  consultationNameFromConcept,
  CONSULTATION_PATIENT_ID,
  isConsultationPatient,
} from './consultation';

describe('buildConsultationConcept', () => {
  it('sin nota es solo Consulta médica', () => {
    expect(buildConsultationConcept()).toBe('Consulta médica');
    expect(buildConsultationConcept('')).toBe('Consulta médica');
    expect(buildConsultationConcept('   ')).toBe('Consulta médica');
    expect(buildConsultationConcept(null)).toBe('Consulta médica');
  });

  it('con nota agrega el nombre', () => {
    expect(buildConsultationConcept('  María López ')).toBe('Consulta médica - María López');
  });
});

describe('consultationNameFromConcept', () => {
  it('recupera el nombre anotado', () => {
    expect(consultationNameFromConcept('Consulta médica - María López')).toBe('María López');
  });

  it('sin nota regresa null', () => {
    expect(consultationNameFromConcept('Consulta médica')).toBeNull();
    expect(consultationNameFromConcept('Consulta médica - ')).toBeNull();
    expect(consultationNameFromConcept(null)).toBeNull();
    expect(consultationNameFromConcept(undefined)).toBeNull();
  });

  it('un concepto editado en el recibo se muestra completo', () => {
    expect(consultationNameFromConcept('Consulta de seguimiento')).toBe('Consulta de seguimiento');
  });

  it('ida y vuelta con buildConsultationConcept', () => {
    expect(consultationNameFromConcept(buildConsultationConcept('Luis Mendoza'))).toBe('Luis Mendoza');
  });
});

describe('isConsultationPatient', () => {
  it('reconoce solo al paciente fijo', () => {
    expect(isConsultationPatient(CONSULTATION_PATIENT_ID)).toBe(true);
    expect(isConsultationPatient('otro-paciente')).toBe(false);
    expect(isConsultationPatient(null)).toBe(false);
    expect(isConsultationPatient(undefined)).toBe(false);
  });
});
