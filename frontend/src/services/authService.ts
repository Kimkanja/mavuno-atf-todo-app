import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured, supabaseConfigError } from '../lib/supabase';
import {
  AuthServiceError,
  type AuthCredentialsInput,
  type AuthFieldErrors,
  type AuthResult,
  type SignupInput,
} from '../types/auth';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

export function validateSignupInput(input: SignupInput): {
  email: string;
  password: string;
} {
  const email = normalizeEmail(input.email ?? '');
  const password = input.password ?? '';
  const fieldErrors: AuthFieldErrors = {};

  if (!email) {
    fieldErrors.email = 'Email address is required.';
  } else if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    fieldErrors.email = 'Enter a valid email address.';
  }

  if (!password) {
    fieldErrors.password = 'Password is required.';
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    fieldErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  } else if (password.length > MAX_PASSWORD_LENGTH) {
    fieldErrors.password = `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  }

  if (input.confirmPassword !== undefined && password !== input.confirmPassword) {
    fieldErrors.confirmPassword = 'Passwords do not match.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new AuthServiceError(
      'VALIDATION_ERROR',
      400,
      'Please fix the highlighted fields before continuing.',
      fieldErrors,
    );
  }

  return { email, password };
}

export function validateLoginInput(input: AuthCredentialsInput): {
  email: string;
  password: string;
} {
  const email = normalizeEmail(input.email ?? '');
  const password = input.password ?? '';
  const fieldErrors: AuthFieldErrors = {};

  if (!email) {
    fieldErrors.email = 'Email address is required.';
  } else if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    fieldErrors.email = 'Enter a valid email address.';
  }

  if (!password) {
    fieldErrors.password = 'Password is required.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new AuthServiceError(
      'VALIDATION_ERROR',
      400,
      'Please fix the highlighted fields before continuing.',
      fieldErrors,
    );
  }

  return { email, password };
}

function assertConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new AuthServiceError(
      'CONFIG_ERROR',
      500,
      supabaseConfigError ?? 'Authentication service is not configured.',
    );
  }
}

export function mapSupabaseAuthError(error: unknown): AuthServiceError {
  if (error instanceof AuthServiceError) {
    return error;
  }

  const rawMessage =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status) || 500
      : 500;

  const lower = rawMessage.toLowerCase();

  if (
    rawCode === 'user_already_exists' ||
    rawCode === 'email_exists' ||
    rawCode === '23505' ||
    lower.includes('already registered') ||
    lower.includes('already exists')
  ) {
    return new AuthServiceError(
      'DUPLICATE_ACCOUNT',
      409,
      'An account with this email already exists. Please log in instead.',
      { email: 'An account with this email already exists.' },
    );
  }

  if (
    rawCode === 'invalid_credentials' ||
    lower.includes('invalid login credentials') ||
    lower.includes('invalid email or password')
  ) {
    return new AuthServiceError(
      'INVALID_CREDENTIALS',
      401,
      'Incorrect email or password. Please check your credentials and try again.',
    );
  }

  if (
    rawCode === 'email_not_confirmed' ||
    lower.includes('email not confirmed')
  ) {
    return new AuthServiceError(
      'EMAIL_NOT_CONFIRMED',
      403,
      'Please verify your email address via the confirmation link before logging in.',
    );
  }

  if (
    status === 429 ||
    rawCode === 'over_email_send_rate_limit' ||
    rawCode === 'over_request_rate_limit' ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return new AuthServiceError(
      'RATE_LIMITED',
      429,
      'Too many authentication attempts. Please wait a moment and try again.',
    );
  }

  if (
    lower.includes('jwt expired') ||
    lower.includes('session_not_found') ||
    rawCode === 'session_expired'
  ) {
    return new AuthServiceError(
      'SESSION_EXPIRED',
      401,
      'Your session has expired. Please log in again.',
    );
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return new AuthServiceError(
      'UNKNOWN_ERROR',
      503,
      'Unable to reach the authentication server. Check your internet connection and try again.',
    );
  }

  return new AuthServiceError(
    'UNKNOWN_ERROR',
    status >= 400 ? status : 500,
    'Authentication could not be completed. Please try again.',
  );
}

export function isSessionExpired(session: Session | null, nowMs = Date.now()): boolean {
  if (!session) {
    return true;
  }
  if (!session.expires_at) {
    return false;
  }
  return session.expires_at * 1000 <= nowMs;
}

/**
 * Registers a new user via Supabase Auth (server-side password hashing).
 */
export async function signUpWithEmail(input: SignupInput): Promise<AuthResult> {
  const { email, password } = validateSignupInput(input);
  assertConfigured();

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (error) {
      throw mapSupabaseAuthError(error);
    }

    if (!data.user) {
      throw new AuthServiceError(
        'UNKNOWN_ERROR',
        500,
        'Account registration could not be completed. Please try again.',
      );
    }

    // Supabase obfuscates duplicate emails when email confirmation is enabled by
    // returning a user object with an empty identities array and no session.
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new AuthServiceError(
        'DUPLICATE_ACCOUNT',
        409,
        'An account with this email already exists. Please log in instead.',
        { email: 'An account with this email already exists.' },
      );
    }

    return {
      user: data.user,
      session: data.session ?? null,
      requiresEmailConfirmation: !data.session,
    };
  } catch (err) {
    throw mapSupabaseAuthError(err);
  }
}

/**
 * Authenticates an existing user and establishes a persistent session.
 */
export async function loginWithEmail(input: AuthCredentialsInput): Promise<AuthResult> {
  const { email, password } = validateLoginInput(input);
  assertConfigured();

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      throw mapSupabaseAuthError(error);
    }

    if (!data.user || !data.session) {
      throw new AuthServiceError(
        'INVALID_CREDENTIALS',
        401,
        'Incorrect email or password. Please check your credentials and try again.',
      );
    }

    return {
      user: data.user,
      session: data.session,
      requiresEmailConfirmation: false,
    };
  } catch (err) {
    throw mapSupabaseAuthError(err);
  }
}

/**
 * Signs the current user out and clears local session persistence.
 */
export async function logout(): Promise<void> {
  if (!isSupabaseConfigured) {
    return;
  }

  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      throw mapSupabaseAuthError(error);
    }
  } catch (err) {
    throw mapSupabaseAuthError(err);
  }
}

/**
 * Resolves the active session, refreshing it if expired or clearing it if invalid.
 */
export async function getActiveSession(): Promise<Session | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    return null;
  }

  if (!isSessionExpired(data.session)) {
    return data.session;
  }

  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError || !refreshed.session || isSessionExpired(refreshed.session)) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return null;
  }

  return refreshed.session;
}

/**
 * Verifies an active authenticated user before protected API/database calls.
 * Fails closed with 401 UNAUTHORIZED when unauthenticated or expired.
 */
export async function requireAuthenticatedUser(): Promise<{
  session: Session;
  user: User;
}> {
  assertConfigured();
  const session = await getActiveSession();

  if (!session || !session.user) {
    throw new AuthServiceError(
      'UNAUTHORIZED',
      401,
      'Your session has expired or you are not signed in. Please log in to continue.',
    );
  }

  return {
    session,
    user: session.user,
  };
}

export function subscribeToAuthChanges(
  handler: (event: AuthChangeEvent, session: Session | null) => void,
): () => void {
  if (!isSupabaseConfigured) {
    return () => undefined;
  }

  const supabase = getSupabaseClient();
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event, session) => {
    handler(event, session);
  });

  return () => {
    subscription.unsubscribe();
  };
}
