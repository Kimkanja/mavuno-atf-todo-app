import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthServiceError } from '../../types/auth';

const mockRequireAuthenticatedUser = vi.fn();
const mockRpc = vi.fn();
const mockFrom = vi.fn();

vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabaseConfigError: null,
  getSupabaseClient: () => ({
    rpc: mockRpc,
    from: mockFrom,
  }),
}));

vi.mock('../authService', async () => {
  const actual = await vi.importActual<typeof import('../authService')>(
    '../authService',
  );
  return {
    ...actual,
    requireAuthenticatedUser: () => mockRequireAuthenticatedUser(),
  };
});

import {
  createList,
  deleteList,
  getLists,
  renameList,
  validateListName,
} from '../listService';

const AUTH_USER = {
  user: { id: 'user-owner-1', email: 'jesse@example.com' },
  session: { access_token: 'valid-token' },
};

describe('listService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuthenticatedUser.mockResolvedValue(AUTH_USER);
  });

  it('validates and trims list names and rejects blank or oversized names', () => {
    expect(validateListName('  Groceries  ')).toBe('Groceries');
    expect(() => validateListName('   ')).toThrow('List name cannot be empty.');
    expect(() => validateListName('a'.repeat(101))).toThrow(
      'List name must be 100 characters or fewer.',
    );
  });

  it('fails closed with 401 UNAUTHORIZED when unauthenticated on all CRUD methods', async () => {
    mockRequireAuthenticatedUser.mockRejectedValue(
      new AuthServiceError('UNAUTHORIZED', 401, 'Not signed in'),
    );

    await expect(getLists()).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    await expect(createList('Work')).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    await expect(renameList('list-1', 'Updated')).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      status: 401,
    });
    await expect(deleteList('list-1')).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      status: 401,
    });

    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('fetches scoped lists with open counts via single RPC call', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: 'list-1',
          user_id: 'user-owner-1',
          name: 'Sprint Tasks',
          created_at: '2026-12-30T10:00:00Z',
          updated_at: '2026-12-30T10:05:00Z',
          open_item_count: 3,
        },
        {
          id: 'list-2',
          user_id: 'user-owner-1',
          name: 'Completed Archive',
          created_at: '2026-12-29T10:00:00Z',
          updated_at: '2026-12-29T10:00:00Z',
          open_item_count: 0,
        },
      ],
      error: null,
    });

    const lists = await getLists();

    expect(mockRpc).toHaveBeenCalledWith('get_lists_with_open_counts');
    expect(lists).toHaveLength(2);
    expect(lists[0]).toMatchObject({
      id: 'list-1',
      name: 'Sprint Tasks',
      openItemCount: 3,
    });
    expect(lists[1].openItemCount).toBe(0);
  });

  it('falls back to a single batched lists+todos select only when RPC is absent (PGRST202)', async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Function not found' },
    });

    const orderSecond = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'list-1',
          user_id: 'user-owner-1',
          name: 'Errands',
          created_at: '2026-12-30T10:00:00Z',
          updated_at: '2026-12-30T10:00:00Z',
          todos: [
            { id: 't1', is_completed: false },
            { id: 't2', is_completed: true },
            { id: 't3', is_completed: false },
          ],
        },
      ],
      error: null,
    });
    const orderFirst = vi.fn().mockReturnValue({ order: orderSecond });
    const eqUser = vi.fn().mockReturnValue({ order: orderFirst });
    const selectMock = vi.fn().mockReturnValue({ eq: eqUser });
    mockFrom.mockReturnValue({ select: selectMock });

    const lists = await getLists();

    expect(mockFrom).toHaveBeenCalledWith('lists');
    expect(eqUser).toHaveBeenCalledWith('user_id', 'user-owner-1');
    expect(lists[0].openItemCount).toBe(2);
  });

  it('creates a list using session user.id and trimmed name', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: {
        id: 'list-new',
        user_id: 'user-owner-1',
        name: 'Launch Prep',
        created_at: '2026-12-30T11:00:00Z',
        updated_at: '2026-12-30T11:00:00Z',
      },
      error: null,
    });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const insertMock = vi.fn().mockReturnValue({ select: selectMock });
    mockFrom.mockReturnValue({ insert: insertMock });

    const created = await createList('  Launch Prep  ');

    expect(insertMock).toHaveBeenCalledWith({
      name: 'Launch Prep',
      user_id: 'user-owner-1',
    });
    expect(created).toMatchObject({
      id: 'list-new',
      name: 'Launch Prep',
      openItemCount: 0,
    });
  });

  it('enforces ownership on renameList and throws 404 when no matching owned row exists', async () => {
    const maybeSingleMock = vi.fn().mockResolvedValue({ data: null, error: null });
    const selectMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
    const eqUserMock = vi.fn().mockReturnValue({ select: selectMock });
    const eqIdMock = vi.fn().mockReturnValue({ eq: eqUserMock });
    const updateMock = vi.fn().mockReturnValue({ eq: eqIdMock });
    mockFrom.mockReturnValue({ update: updateMock });

    await expect(renameList('foreign-list-id', 'Hijacked')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(eqIdMock).toHaveBeenCalledWith('id', 'foreign-list-id');
    expect(eqUserMock).toHaveBeenCalledWith('user_id', 'user-owner-1');
  });

  it('enforces ownership on deleteList and throws 404 when no matching owned row exists', async () => {
    const maybeSingleMock = vi.fn().mockResolvedValue({ data: null, error: null });
    const selectMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
    const eqUserMock = vi.fn().mockReturnValue({ select: selectMock });
    const eqIdMock = vi.fn().mockReturnValue({ eq: eqUserMock });
    const deleteMock = vi.fn().mockReturnValue({ eq: eqIdMock });
    mockFrom.mockReturnValue({ delete: deleteMock });

    await expect(deleteList('foreign-list-id')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(eqIdMock).toHaveBeenCalledWith('id', 'foreign-list-id');
    expect(eqUserMock).toHaveBeenCalledWith('user_id', 'user-owner-1');
  });
});
