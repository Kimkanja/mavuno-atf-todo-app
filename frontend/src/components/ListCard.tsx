import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Check, ListTodo, Loader2, Pencil, Trash2, X } from 'lucide-react';
import { ListServiceError, MAX_LIST_NAME_LENGTH, type TodoList } from '../types/list';
import { validateListName } from '../services/listService';

interface ListCardProps {
  list: TodoList;
  onRename: (listId: string, nextName: string) => Promise<void>;
  onRequestDelete: (list: TodoList) => void;
  onSelect?: (list: TodoList) => void;
}

function formatUpdatedDate(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return 'Recently updated';
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function ListCard({ list, onRename, onRequestDelete, onSelect }: ListCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(list.name);
  const [isSaving, setIsSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraftName(list.name);
    }
  }, [list.name, isEditing]);

  useEffect(() => {
    if (isEditing) {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }
  }, [isEditing]);

  function startEditing() {
    setDraftName(list.name);
    setRenameError(null);
    setIsEditing(true);
  }

  function cancelEditing() {
    if (isSaving) {
      return;
    }
    setDraftName(list.name);
    setRenameError(null);
    setIsEditing(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelEditing();
    }
  }

  async function handleSaveRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRenameError(null);

    let validatedName: string;
    try {
      validatedName = validateListName(draftName);
    } catch (err) {
      if (err instanceof ListServiceError) {
        setRenameError(err.message);
      } else {
        setRenameError('Invalid list name.');
      }
      return;
    }

    if (validatedName === list.name) {
      setIsEditing(false);
      return;
    }

    setIsSaving(true);
    try {
      await onRename(list.id, validatedName);
      setIsEditing(false);
    } catch (err) {
      if (err instanceof ListServiceError) {
        setRenameError(err.message);
      } else {
        setRenameError('Could not rename this list. Please try again.');
      }
    } finally {
      setIsSaving(false);
    }
  }

  const openBadgeText =
    list.openItemCount === 1
      ? '1 open item'
      : `${list.openItemCount} open items`;

  return (
    <article
      aria-label={`List ${list.name}`}
      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300"
    >
      {isEditing ? (
        <form onSubmit={handleSaveRename} noValidate className="space-y-3">
          <div>
            <label
              htmlFor={`rename-list-${list.id}`}
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Rename list
            </label>
            <input
              ref={editInputRef}
              id={`rename-list-${list.id}`}
              type="text"
              maxLength={MAX_LIST_NAME_LENGTH + 10}
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                if (renameError) {
                  setRenameError(null);
                }
              }}
              onKeyDown={handleKeyDown}
              disabled={isSaving}
              aria-invalid={Boolean(renameError)}
              aria-describedby={renameError ? `rename-error-${list.id}` : undefined}
              className={`block min-h-[42px] w-full rounded-lg border px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 ${
                renameError
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                  : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-100'
              }`}
            />
            {renameError && (
              <p
                id={`rename-error-${list.id}`}
                role="alert"
                className="mt-1.5 text-xs font-medium text-rose-600"
              >
                {renameError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelEditing}
              disabled={isSaving}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Save name
                </>
              )}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <ListTodo className="h-4 w-4" aria-hidden="true" />
                </span>
                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(list)}
                    className="truncate text-left text-base font-semibold text-slate-900 hover:text-emerald-700 hover:underline"
                  >
                    {list.name}
                  </button>
                ) : (
                  <h2 className="truncate text-base font-semibold text-slate-900">
                    {list.name}
                  </h2>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Updated {formatUpdatedDate(list.updatedAt)}
              </p>
            </div>

            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                list.openItemCount > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {openBadgeText}
            </span>
          </div>

          <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={startEditing}
              aria-label={`Rename ${list.name}`}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Rename
            </button>
            <button
              type="button"
              onClick={() => onRequestDelete(list)}
              aria-label={`Delete ${list.name}`}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>
          </div>
        </>
      )}
    </article>
  );
}
