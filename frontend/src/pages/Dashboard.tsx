import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckSquare, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/authContextValue';

export function Dashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleLogout() {
    setIsSigningOut(true);
    try {
      await signOut();
      navigate('/login', { replace: true });
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <CheckSquare className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-lg font-bold text-slate-900">Mavuno To-Do</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-600 sm:inline">{user?.email}</span>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isSigningOut}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {isSigningOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-2 text-emerald-700">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-semibold">Authenticated session active</span>
          </div>
          <h1 className="mt-2 text-xl font-bold text-slate-900">
            Signed in as {user?.email}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Your lists workspace is protected by session persistence and row-level security.
          </p>
        </div>
      </main>
    </div>
  );
}
