import { getSupabaseClient } from '../lib/supabase';
import { AuthServiceError } from '../types/auth';
import {
  ListServiceError,
  MAX_LIST_NAME_LENGTH,
  type TodoList,
} from '../types/list';
import { requireAuthenticatedUser } from './authService';

interface ListRow {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  updated_at: string;
  open_item_count?: number | string | null;
  todos?: Array<{ id: string; is_completed: boolean }> | null;
}

export function validateListName(rawName: string): string {
  const trimmed = (rawName ?? '').trim();

  if (!trimmed) {
    throw new ListServiceError('VALIDATION_ERROR', 400, 'List name cannot be empty.');
  }

  if (trimmed.length > MAX_LIST_NAME_LENGTH) {
    throw new ListServiceError(
      'VALIDATION_ERROR',
      400,
      `List name must be ${MAX_LIST_NAME_LENGTH} characters or fewer.`,
    );
  }

  return trimmed;
}

function validateListId(listId: string): string {
  const trimmed = (listId ?? '').trim();
  if (!trimmed) {
    throw new ListServiceError('VALIDATION_ERROR', 400, 'A valid list ID is required.');
  }
  return trimmed;
}

function mapTodoListRow(row: ListRow): TodoList {
  let openItemCount = 0;

  if (row.open_item_count !== undefined && row.open_item_count !== null) {
    openItemCount = Math.max(0, Number(row.open_item_count) || 0);
  } else if (Array.isArray(row.todos)) {
    openItemCount = row.todos.filter((item) => item && !item.is_completed).length;
  }

  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    openItemCount,
  };
}

export function mapListServiceError(error: unknown): ListServiceError {
  if (error instanceof ListServiceError) {
    return error;
  }

  if (error instanceof AuthServiceError) {
    if (error.code === 'CONFIG_ERROR') {
      return new ListServiceError('CONFIG_ERROR', 500, error.message);
    }
    return new ListServiceError('UNAUTHORIZED', 401, error.message);
  }

  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const rawMessage =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status) || 500
      : 500;
  const lower = rawMessage.toLowerCase();

  if (status === 401 || rawCode === 'PGRST301' || lower.includes('jwt expired')) {
    return new ListServiceError(
      'UNAUTHORIZED',
      401,
      'Your session has expired or you are not signed in. Please log in to continue.',
    );
  }

  if (rawCode === '42501' || status === 403 || lower.includes('row-level security')) {
    return new ListServiceError(
      'FORBIDDEN',
      403,
      'You do not have permission to perform this action on this list.',
    );
  }

  if (rawCode === 'PGRST116') {
    return new ListServiceError(
      'NOT_FOUND',
      404,
      'This list could not be found or is no longer available.',
    );
  }

  if (rawCode === '23514') {
    return new ListServiceError(
      'VALIDATION_ERROR',
      400,
      `List name must be between 1 and ${MAX_LIST_NAME_LENGTH} characters.`,
    );
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return new ListServiceError(
      'NETWORK_ERROR',
      503,
      'Unable to connect to the server. Please check your internet connection and retry.',
    );
  }

  return new ListServiceError(
    'UNKNOWN_ERROR',
    status >= 400 ? status : 500,
    'Something went wrong while updating your lists. Please try again.',
  );
}

/**
 * Fetches all lists owned by the authenticated user along with accurate
 * open (incomplete) item counts in a single database query (no N+1).
 */
export async function getLists(): Promise<TodoList[]> {
  try {
    const { user } = await requireAuthenticatedUser();
    const supabase = getSupabaseClient();

    const { data, error } = await supabase.rpc('get_lists_with_open_counts');

    if (!error) {
      return ((data ?? []) as ListRow[]).map(mapTodoListRow);
    }

    // Controlled fallback only if the RPC function has not been migrated yet:
    // still uses a single batched PostgREST query with explicit user_id scoping + RLS.
    if (error.code === 'PGRST202' || error.code === '42883') {
      const fallback = await supabase
        .from('lists')
        .select('id, user_id, name, created_at, updated_at, todos(id, is_completed)')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .order('created_at', { ascending: false });

      if (fallback.error) {
        throw mapListServiceError(fallback.error);
      }

      return ((fallback.data ?? []) as ListRow[]).map(mapTodoListRow);
    }

    throw mapListServiceError(error);
  } catch (err) {
    throw mapListServiceError(err);
  }
}

/**
 * Creates a new list bound strictly to the authenticated session user.
 * Never accepts a client-supplied userId.
 */
export async function createList(rawName: string): Promise<TodoList> {
  const name = validateListName(rawName);

  try {
    const { user } = await requireAuthenticatedUser();
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from('lists')
      .insert({
        name,
        user_id: user.id,
      })
      .select('id, user_id, name, created_at, updated_at')
      .single();

    if (error) {
      throw mapListServiceError(error);
    }

    if (!data) {
      throw new ListServiceError(
        'UNKNOWN_ERROR',
        500,
        'List creation did not return the saved record.',
      );
    }

    return mapTodoListRow({ ...(data as ListRow), open_item_count: 0 });
  } catch (err) {
    throw mapListServiceError(err);
  }
}

/**
 * Renames an existing list owned by the authenticated session user.
 */
export async function renameList(listId: string, rawName: string): Promise<TodoList> {
  const validId = validateListId(listId);
  const name = validateListName(rawName);

  try {
    const { user } = await requireAuthenticatedUser();
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from('lists')
      .update({ name })
      .eq('id', validId)
      .eq('user_id', user.id)
      .select('id, user_id, name, created_at, updated_at, todos(id, is_completed)')
      .maybeSingle();

    if (error) {
      throw mapListServiceError(error);
    }

    if (!data) {
      throw new ListServiceError(
        'NOT_FOUND',
        404,
        'List could not be found or you do not have permission to rename it.',
      );
    }

    return mapTodoListRow(data as ListRow);
  } catch (err) {
    throw mapListServiceError(err);
  }
}

/**
 * Permanently deletes a list owned by the authenticated user.
 * Child todos cascade in PostgreSQL via ON DELETE CASCADE.
 */
export async function deleteList(listId: string): Promise<void> {
  const validId = validateListId(listId);

  try {
    const { user } = await requireAuthenticatedUser();
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from('lists')
      .delete()
      .eq('id', validId)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      throw mapListServiceError(error);
    }

    if (!data) {
      throw new ListServiceError(
        'NOT_FOUND',
        404,
        'List could not be found or you do not have permission to delete it.',
      );
    }
  } catch (err) {
    throw mapListServiceError(err);
  }
}
