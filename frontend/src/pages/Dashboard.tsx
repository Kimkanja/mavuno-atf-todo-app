import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckSquare,
  FolderPlus,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ListCard } from '../components/ListCard';
import { useAuth } from '../context/authContextValue';
import {
  createList,
  deleteList,
  getLists,
  renameList,
  validateListName,
} from '../services/listService';
import {
  ListServiceError,
  MAX_LIST_NAME_LENGTH,
  type TodoList,
} from '../types/list';

export function Dashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const [lists, setLists] = useState<TodoList[]>([]);
  const [isLoadingLists, setIsLoadingLists] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [newListName, setNewListName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [listToDelete, setListToDelete] = useState<TodoList | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [isSigningOut, setIsSigningOut] = useState(false);

  const createInputRef = useRef<HTMLInputElement>(null);

  const handleUnauthorized = useCallback(async () => {
    await signOut();
    navigate('/login?reason=expired', { replace: true });
  }, [navigate, signOut]);

  const loadLists = useCallback(async () => {
    setIsLoadingLists(true);
    setFetchError(null);

    try {
      const items = await getLists();
      setLists(items);
    } catch (err) {
      if (err instanceof ListServiceError && err.code === 'UNAUTHORIZED') {
        await handleUnauthorized();
        return;
      }
      const message =
        err instanceof ListServiceError
          ? err.message
          : 'Unable to load your lists right now. Please retry.';
      setFetchError(message);
    } finally {
      setIsLoadingLists(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  async function handleCreateList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);

    let validatedName: string;
    try {
      validatedName = validateListName(newListName);
    } catch (err) {
      setCreateError(
        err instanceof ListServiceError ? err.message : 'Enter a valid list name.',
      );
      return;
    }

    setIsCreating(true);
    try {
      const created = await createList(validatedName);
      setLists((prev) => [created, ...prev]);
      setNewListName('');
    } catch (err) {
      if (err instanceof ListServiceError && err.code === 'UNAUTHORIZED') {
        await handleUnauthorized();
        return;
      }
      setCreateError(
        err instanceof ListServiceError
          ? err.message
          : 'Could not create the list. Please try again.',
      );
    } finally {
      setIsCreating(false);
    }
  }

  async function handleRenameList(listId: string, nextName: string) {
    try {
      const updated = await renameList(listId, nextName);
      setLists((prev) =>
        prev.map((item) => (item.id === listId ? updated : item)),
      );
    } catch (err) {
      if (err instanceof ListServiceError && err.code === 'UNAUTHORIZED') {
        await handleUnauthorized();
        return;
      }
      throw err;
    }
  }

  function handleRequestDelete(list: TodoList) {
    setDeleteError(null);
    setListToDelete(list);
  }

  function handleCancelDelete() {
    if (isDeleting) {
      return;
    }
    setDeleteError(null);
    setListToDelete(null);
  }

  async function handleConfirmDelete() {
    if (!listToDelete) {
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteList(listToDelete.id);
      setLists((prev) => prev.filter((item) => item.id !== listToDelete.id));
      setListToDelete(null);
    } catch (err) {
      if (err instanceof ListServiceError && err.code === 'UNAUTHORIZED') {
        setListToDelete(null);
        await handleUnauthorized();
        return;
      }
      setDeleteError(
        err instanceof ListServiceError
          ? err.message
          : 'Could not delete this list. Please try again.',
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleLogout() {
    setIsSigningOut(true);
    try {
      await signOut();
      navigate('/login', { replace: true });
    } finally {
      setIsSigningOut(false);
    }
  }

  const totalOpenItems = lists.reduce((sum, item) => sum + item.openItemCount, 0);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs">
              <CheckSquare className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">
                Mavuno To-Do
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {user?.email && (
              <span
                title={user.email}
                className="hidden max-w-[220px] truncate rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 sm:inline-block"
              >
                {user.email}
              </span>
            )}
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

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <section className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Your Lists
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Create, rename, and organize your private to-do lists.
            </p>
          </div>

          {!isLoadingLists && !fetchError && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
                {lists.length} {lists.length === 1 ? 'list' : 'lists'}
              </span>
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                {totalOpenItems} open {totalOpenItems === 1 ? 'item' : 'items'}
              </span>
              <button
                type="button"
                onClick={() => void loadLists()}
                aria-label="Refresh lists"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </button>
            </div>
          )}
        </section>

        <section
          aria-label="Create a new list"
          className="mb-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <form
            onSubmit={handleCreateList}
            noValidate
            className="flex flex-col gap-3 sm:flex-row sm:items-start"
          >
            <div className="flex-1">
              <label htmlFor="new-list-name" className="sr-only">
                New list name
              </label>
              <input
                ref={createInputRef}
                id="new-list-name"
                name="name"
                type="text"
                maxLength={MAX_LIST_NAME_LENGTH + 10}
                value={newListName}
                onChange={(e) => {
                  setNewListName(e.target.value);
                  if (createError) {
                    setCreateError(null);
                  }
                }}
                placeholder="Create a new list (e.g. Sprint Launch, Groceries)…"
                disabled={isCreating}
                aria-invalid={Boolean(createError)}
                aria-describedby={createError ? 'create-list-error' : undefined}
                className={`block min-h-[44px] w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  createError
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                    : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-100'
                }`}
              />
              {createError && (
                <p
                  id="create-list-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-rose-600"
                >
                  {createError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCreating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Creating…
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create list
                </>
              )}
            </button>
          </form>
        </section>

        {isLoadingLists ? (
          <section
            role="status"
            aria-live="polite"
            aria-label="Loading lists"
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            <span className="sr-only">Loading your lists…</span>
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="flex items-center justify-between">
                  <div className="h-5 w-44 rounded bg-slate-200" />
                  <div className="h-6 w-20 rounded-full bg-slate-200" />
                </div>
                <div className="mt-4 h-3 w-28 rounded bg-slate-100" />
                <div className="mt-7 flex justify-end gap-2">
                  <div className="h-8 w-20 rounded-lg bg-slate-100" />
                  <div className="h-8 w-20 rounded-lg bg-slate-100" />
                </div>
              </div>
            ))}
          </section>
        ) : fetchError ? (
          <section
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center"
          >
            <AlertCircle
              className="mx-auto h-8 w-8 text-rose-600"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-base font-semibold text-rose-900">
              Unable to load your lists
            </h2>
            <p className="mt-1 text-sm text-rose-700">{fetchError}</p>
            <button
              type="button"
              onClick={() => void loadLists()}
              className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          </section>
        ) : lists.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <FolderPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              No lists yet
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
              Create your first to-do list above to start tracking tasks with open-item counts.
            </p>
            <button
              type="button"
              onClick={() => createInputRef.current?.focus()}
              className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-emerald-600 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create your first list
            </button>
          </section>
        ) : (
          <section
            aria-label="Your to-do lists"
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            {lists.map((list) => (
              <ListCard
                key={list.id}
                list={list}
                onRename={handleRenameList}
                onRequestDelete={handleRequestDelete}
              />
            ))}
          </section>
        )}
      </main>

      <ConfirmDeleteModal
        list={listToDelete}
        isDeleting={isDeleting}
        errorMessage={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={handleCancelDelete}
      />
    </div>
  );
}
