import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { EmailField } from '../src/email-field';
import { apiRoutes } from '../src/api';

const { backend } = vi.hoisted(() => ({
  backend: vi.fn().mockRejectedValue(new Error('Synthetic backend failure')),
}));
vi.mock('../src/email-allowlist', () => ({ isEmailAllowed: () => true }));
vi.mock('../src/passkey', () => ({
  generateRegistrationOptions: backend,
  verifyRegistration: backend,
  generateAuthenticationOptions: backend,
  verifyAuthentication: backend,
  requestPasskeyRecovery: backend,
  getRecoveryRegistrationOptions: backend,
  completePasskeyRecovery: backend,
}));
vi.mock('../src/auth', () => ({
  verifyEmail: backend,
  replaceToken: backend,
  verifyLoginMagicLink: backend,
  verifyToken: backend,
  getJwtSecret: () => 'synthetic-test-secret',
  JWT_EXPIRY: '1h',
  registerWithMagicLink: backend,
  requestLoginMagicLink: backend,
}));

const emailAtLimit =
  'a'.repeat(60) +
  '@' +
  'b'.repeat(63) +
  '.' +
  'c'.repeat(63) +
  '.' +
  'd'.repeat(61) +
  '.com';
const emailOverLimit = emailAtLimit.replace('.com', 'd.com');
const routes = [
  '/register/passkey/options',
  '/register/passkey/verify',
  '/login/passkey/options',
  '/login/passkey/verify',
  '/recover/passkey',
  '/register/magic-link',
  '/login/magic-link',
];

describe('Unauthenticated email limits', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = Fastify();
    await app.register(apiRoutes, { prefix: '/api', requireTermsConsent: true });
    await app.ready();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    backend.mockClear();
  });

  it('uses a valid address at the exact 254-character boundary', () => {
    expect(emailAtLimit).toHaveLength(254);
    expect(emailOverLimit).toHaveLength(255);
    expect(EmailField.safeParse(emailAtLimit).success).toBe(true);
    expect(EmailField.safeParse(emailOverLimit).success).toBe(false);
  });

  it.each(routes)(
    'rejects an oversized email before %s reaches its backend',
    async (route) => {
      const response = await app.inject({
        method: 'POST',
        url: '/api' + route,
        payload: { email: emailOverLimit, termsAccepted: true, credential: {} },
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe('Validation failed');
      expect(backend).not.toHaveBeenCalled();
    },
  );

  it.each(routes)('allows a valid boundary email through %s', async (route) => {
    const response = await app.inject({
      method: 'POST',
      url: '/api' + route,
      payload: { email: emailAtLimit, termsAccepted: true, credential: {} },
    });
    expect(response.json().error).not.toBe('Validation failed');
    expect(backend).toHaveBeenCalledTimes(1);
    expect(backend.mock.calls[0]?.[0]).toBe(emailAtLimit);
  });
});
