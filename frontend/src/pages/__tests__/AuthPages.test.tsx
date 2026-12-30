import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, User } from '@supabase/supabase-js';
import { AuthContext, type AuthContextValue } from '../../context/authContextValue';
import { Login } from '../Login';
import { Signup } from '../Signup';
import { AuthServiceError } from '../../types/auth';

const mockLoginWithEmail = vi.fn();
const mockSignUpWithEmail = vi.fn();

vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabaseConfigError: null,
}));

vi.mock('../../services/authService', async () => {
  const actual = await vi.importActual<typeof import('../../services/authService')>(
    '../../services/authService',
  );
  return {
    ...actual,
    loginWithEmail: (...args: Parameters<typeof actual.loginWithEmail>) =>
      mockLoginWithEmail(...args),
    signUpWithEmail: (...args: Parameters<typeof actual.signUpWithEmail>) =>
      mockSignUpWithEmail(...args),
  };
});

function createContextValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: null,
    session: null,
    isLoading: false,
    sessionExpiredNotice: null,
    clearSessionExpiredNotice: vi.fn(),
    syncAuthSession: vi.fn(),
    signOut: vi.fn(),
    ...overrides,
  };
}

describe('Login and Signup pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays validation errors for empty login submission', async () => {
    mockLoginWithEmail.mockRejectedValue(
      new AuthServiceError('VALIDATION_ERROR', 400, 'Please fix the highlighted fields.', {
        email: 'Email address is required.',
        password: 'Password is required.',
      }),
    );

    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={createContextValue()}>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<Login />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
  });

  it('shows expired-session banner and redirects to /dashboard after login', async () => {
    mockLoginWithEmail.mockResolvedValue({
      user: { id: 'u1', email: 'jesse@example.com' } as User,
      session: { access_token: 'tok' } as Session,
      requiresEmailConfirmation: false,
    });

    const user = userEvent.setup();
    render(
      <AuthContext.Provider
        value={createContextValue({
          sessionExpiredNotice: 'Your session expired. Please log in again.',
        })}
      >
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/dashboard" element={<div>Dashboard Route</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'Your session expired. Please log in again.',
    );

    await user.type(screen.getByLabelText('Email address'), 'jesse@example.com');
    await user.type(screen.getByLabelText('Password'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByText('Dashboard Route')).toBeInTheDocument();
    });
  });

  it('displays duplicate-account error cleanly on signup', async () => {
    mockSignUpWithEmail.mockRejectedValue(
      new AuthServiceError(
        'DUPLICATE_ACCOUNT',
        409,
        'An account with this email already exists. Please log in instead.',
        { email: 'An account with this email already exists.' },
      ),
    );

    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={createContextValue()}>
        <MemoryRouter initialEntries={['/signup']}>
          <Routes>
            <Route path="/signup" element={<Signup />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await user.type(screen.getByLabelText('Email address'), 'jesse@example.com');
    await user.type(screen.getByLabelText('Password'), 'Password123!');
    await user.type(screen.getByLabelText('Confirm password'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists. Please log in instead.',
    );
  });

  it('displays confirmation message when email verification is required on signup', async () => {
    mockSignUpWithEmail.mockResolvedValue({
      user: { id: 'u1', email: 'newuser@example.com' } as User,
      session: null,
      requiresEmailConfirmation: true,
    });

    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={createContextValue()}>
        <MemoryRouter initialEntries={['/signup']}>
          <Routes>
            <Route path="/signup" element={<Signup />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await user.type(screen.getByLabelText('Email address'), 'newuser@example.com');
    await user.type(screen.getByLabelText('Password'), 'Password123!');
    await user.type(screen.getByLabelText('Confirm password'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText('newuser@example.com')).toBeInTheDocument();
  });
});
