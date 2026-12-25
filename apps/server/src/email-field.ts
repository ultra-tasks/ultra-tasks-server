import { z } from 'zod';

// Bound unauthenticated email identifiers before retaining passkey challenges.
export const EmailField = z
  .string()
  .email('Invalid email format')
  .max(254, 'Invalid email format');
