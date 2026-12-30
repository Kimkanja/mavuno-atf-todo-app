import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, User } from '@supabase/supabase-js';

const mockSignUp = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignOut = vi.fn();
const mockGetSession = vi.fn();
const mockRefreshSession = vi.fn();
const mockOnAuthStateChange = vi.fn(() => ({
  data: { subscription: { unsubscribe: vi.fn() } },
}));

vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabaseConfigError: null,
  getSupabaseClient: () => ({
    auth: {
      signUp: mockSignUp,
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
      getSession: mockGetSession,
      refreshSession: mockRefreshSession,
      onAuthStateChange: mockOnAuthStateChange,
    },
  }),
}));

import {
  getActiveSession,
  isSessionExpired,
  loginWithEmail,
  logout,
  requireAuthenticatedUser,
  signUpWithEmail,
} from '../authService';
import { AuthServiceError } from '../../types/auth';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-123',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-12-30T10:00:00Z',
    email: 'jesse@example.com',
    identities: [{ id: 'ident-1' } as never],
    ...overrides,
  };
}

function makeSession(expiresOffsetSeconds = 3600): Session {
  return {
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    expires_in: expiresOffsetSeconds,
    expires_at: Math.floor(Date.now() / 1000) + expiresOffsetSeconds,
    token_type: 'bearer',
    user: makeUser(),
  };
}

describe('authService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects empty fields and invalid inputs during signup without calling Supabase', async () => {
    await expect(
      signUpWithEmail({ email: '   ', password: '', confirmPassword: '' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
      fieldErrors: {
        email: 'Email address is required.',
        password: 'Password is required.',
      },
    });
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('rejects short passwords and mismatched confirmation on signup', async () => {
    await expect(
      signUpWithEmail({
        email: 'Jesse@Example.com',
        password: 'short',
        confirmPassword: 'different',
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      fieldErrors: {
        password: 'Password must be at least 8 characters.',
        confirmPassword: 'Passwords do not match.',
      },
    });
  });

  it('normalizes email and signs up cleanly when session is issued immediately', async () => {
    const user = makeUser();
    const session = makeSession();
    mockSignUp.mockResolvedValue({ data: { user, session }, error: null });

    const result = await signUpWithEmail({
      email: '  Jesse@Example.com ',
      password: 'StrongPassword123!',
      confirmPassword: 'StrongPassword123!',
    });

    expect(mockSignUp).toHaveBeenCalledWith({
      email: 'jesse@example.com',
      password: 'StrongPassword123!',
    });
    expect(result.session).toEqual(session);
    expect(result.requiresEmailConfirmation).toBe(false);
  });

  it('maps obfuscated empty identities on signup to DUPLICATE_ACCOUNT (409)', async () => {
    const user = makeUser({ identities: [] });
    mockSignUp.mockResolvedValue({ data: { user, session: null }, error: null });

    await expect(
      signUpWithEmail({
        email: 'existing@example.com',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
      }),
    ).rejects.toMatchObject({
      code: 'DUPLICATE_ACCOUNT',
      status: 409,
    });
  });

  it('maps invalid login credentials to a safe 401 AuthServiceError', async () => {
    mockSignInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' },
    });

    await expect(
      loginWithEmail({ email: 'jesse@example.com', password: 'wrong-password' }),
    ).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
      status: 401,
      message: 'Incorrect email or password. Please check your credentials and try again.',
    });
  });

  it('detects expired sessions, attempts refresh, and fails closed when refresh fails', async () => {
    const expired = makeSession(-60);
    expect(isSessionExpired(expired)).toBe(true);

    mockGetSession.mockResolvedValue({ data: { session: expired }, error: null });
    mockRefreshSession.mockResolvedValue({
      data: { session: null },
      error: { message: 'Refresh token expired' },
    });
    mockSignOut.mockResolvedValue({ error: null });

    const active = await getActiveSession();
    expect(active).toBeNull();
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });

    await expect(requireAuthenticatedUser()).rejects.toBeInstanceOf(AuthServiceError);
    await expect(requireAuthenticatedUser()).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      status: 401,
    });
  });

  it('returns refreshed session when refresh succeeds', async () => {
    const expired = makeSession(-10);
    const fresh = makeSession(3600);
    mockGetSession.mockResolvedValue({ data: { session: expired }, error: null });
    mockRefreshSession.mockResolvedValue({ data: { session: fresh }, error: null });

    const active = await getActiveSession();
    expect(active).toEqual(fresh);
  });

  it('signs out locally via logout()', async () => {
    mockSignOut.mockResolvedValue({ error: null });
    await logout();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
