export const PROFESSOR_ACCOUNT_NUMBER = '922609' as const;

/**
 * Valida estrictamente el número de cuenta de estudiante UNAM:
 * exactamente 9 dígitos numéricos, sin espacios, letras ni guiones.
 */
export function isValidStudentAccountNumber(raw: string): boolean {
  return /^\d{9}$/.test(raw);
}

/**
 * Excepción docente: cuenta exacta `922609`.
 */
export function isProfessorAccountNumber(raw: string): boolean {
  return raw === PROFESSOR_ACCOUNT_NUMBER;
}

/**
 * Valida formato de cuenta aceptable en el login (9 dígitos o `922609`).
 */
export function validateLoginAccountFormat(raw: string): {
  valid: boolean;
  isProfessor: boolean;
  error?: string;
} {
  if (typeof raw !== 'string' || raw.length === 0) {
    return {
      valid: false,
      isProfessor: false,
      error: 'Ingresa tu número de cuenta UNAM.',
    };
  }

  if (/\s/.test(raw)) {
    return {
      valid: false,
      isProfessor: false,
      error: 'El número de cuenta no debe contener espacios.',
    };
  }

  if (!/^\d+$/.test(raw)) {
    return {
      valid: false,
      isProfessor: false,
      error: 'El número de cuenta debe contener únicamente números.',
    };
  }

  if (isProfessorAccountNumber(raw)) {
    return { valid: true, isProfessor: true };
  }

  if (isValidStudentAccountNumber(raw)) {
    return { valid: true, isProfessor: false };
  }

  return {
    valid: false,
    isProfessor: false,
    error: 'El número de cuenta UNAM debe tener exactamente 9 dígitos numéricos.',
  };
}

/**
 * Comparación en tiempo constante para evitar ataques de temporización al validar el PIN docente.
 */
export function timingSafeStringEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);

  if (aBytes.length !== bBytes.length) {
    // Ejecutar bucle ficticio para no revelar longitud
    let diff = aBytes.length ^ bBytes.length;
    for (let i = 0; i < aBytes.length; i++) {
      diff |= aBytes[i] ^ aBytes[i];
    }
    return diff === 0;
  }

  let result = 0;
  for (let i = 0; i < aBytes.length; i++) {
    result |= aBytes[i] ^ bBytes[i];
  }
  return result === 0;
}
