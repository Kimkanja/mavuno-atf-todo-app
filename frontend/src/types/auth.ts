import type { Session, User } from '@supabase/supabase-js';

export type AuthErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_CREDENTIALS'
  | 'DUPLICATE_ACCOUNT'
  | 'EMAIL_NOT_CONFIRMED'
  | 'RATE_LIMITED'
  | 'SESSION_EXPIRED'
  | 'UNAUTHORIZED'
  | 'CONFIG_ERROR'
  | 'UNKNOWN_ERROR';

export interface AuthCredentialsInput {
  email: string;
  password: string;
}

export interface SignupInput extends AuthCredentialsInput {
  confirmPassword?: string;
}

export interface AuthResult {
  user: User;
  session: Session | null;
  requiresEmailConfirmation: boolean;
}

export interface AuthFieldErrors {
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export class AuthServiceError extends Error {
  readonly code: AuthErrorCode;
  readonly status: number;
  readonly fieldErrors?: AuthFieldErrors;

  constructor(
    code: AuthErrorCode,
    status: number,
    message: string,
    fieldErrors?: AuthFieldErrors,
  ) {
    super(message);
    this.name = 'AuthServiceError';
    this.code = code;
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}
