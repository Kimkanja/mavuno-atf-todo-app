import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Session, User } from '@supabase/supabase-js';
import { AuthContext, type AuthContextValue } from '../../context/authContextValue';
import { ProtectedRoute, PublicOnlyRoute } from '../ProtectedRoute';

function renderWithAuth(authValue: Partial<AuthContextValue>, initialEntry: string) {
  const value: AuthContextValue = {
    user: null,
    session: null,
    isLoading: false,
    sessionExpiredNotice: null,
    clearSessionExpiredNotice: vi.fn(),
    syncAuthSession: vi.fn(),
    signOut: vi.fn(),
    ...authValue,
  };

  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<div>Login Page</div>} />
            <Route path="/signup" element={<div>Signup Page</div>} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<div>Protected Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('ProtectedRoute and PublicOnlyRoute', () => {
  it('redirects unauthenticated visitors from /dashboard to /login', () => {
    renderWithAuth({ user: null, session: null, isLoading: false }, '/dashboard');
    expect(screen.getByText('Login Page')).toBeInTheDocument();
    expect(screen.queryByText('Protected Dashboard')).not.toBeInTheDocument();
  });

  it('shows session verification status while loading on page refresh', () => {
    renderWithAuth({ isLoading: true }, '/dashboard');
    expect(screen.getByRole('status')).toHaveTextContent('Verifying your session');
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument();
    expect(screen.queryByText('Protected Dashboard')).not.toBeInTheDocument();
  });

  it('renders protected content for authenticated users', () => {
    renderWithAuth(
      {
        user: { id: 'u1', email: 'jesse@example.com' } as User,
        session: { access_token: 'tok' } as Session,
        isLoading: false,
      },
      '/dashboard',
    );
    expect(screen.getByText('Protected Dashboard')).toBeInTheDocument();
  });

  it('redirects authenticated users away from /login to /dashboard', () => {
    renderWithAuth(
      {
        user: { id: 'u1', email: 'jesse@example.com' } as User,
        session: { access_token: 'tok' } as Session,
        isLoading: false,
      },
      '/login',
    );
    expect(screen.getByText('Protected Dashboard')).toBeInTheDocument();
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument();
  });
});
