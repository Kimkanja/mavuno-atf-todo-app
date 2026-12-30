import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, User } from '@supabase/supabase-js';
import { AuthContext, type AuthContextValue } from '../../context/authContextValue';
import { Dashboard } from '../Dashboard';
import { ListServiceError, type TodoList } from '../../types/list';

const mockGetLists = vi.fn();
const mockCreateList = vi.fn();
const mockRenameList = vi.fn();
const mockDeleteList = vi.fn();
const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../../services/listService', async () => {
  const actual = await vi.importActual<typeof import('../../services/listService')>(
    '../../services/listService',
  );
  return {
    ...actual,
    getLists: () => mockGetLists(),
    createList: (name: string) => mockCreateList(name),
    renameList: (id: string, name: string) => mockRenameList(id, name),
    deleteList: (id: string) => mockDeleteList(id),
  };
});

const SAMPLE_LISTS: TodoList[] = [
  {
    id: 'list-1',
    userId: 'u1',
    name: 'Product Launch',
    createdAt: '2026-12-29T10:00:00Z',
    updatedAt: '2026-12-30T10:00:00Z',
    openItemCount: 3,
  },
  {
    id: 'list-2',
    userId: 'u1',
    name: 'Personal Errands',
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-29T10:00:00Z',
    openItemCount: 0,
  },
];

function renderDashboard(signOutMock = vi.fn().mockResolvedValue(undefined)) {
  const authValue: AuthContextValue = {
    user: { id: 'u1', email: 'jesse@example.com' } as User,
    session: { access_token: 'tok' } as Session,
    isLoading: false,
    sessionExpiredNotice: null,
    clearSessionExpiredNotice: vi.fn(),
    syncAuthSession: vi.fn(),
    signOut: signOutMock,
  };

  return {
    signOutMock,
    ...render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </AuthContext.Provider>,
    ),
  };
}

describe('Dashboard List Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading skeletons, handles fetch errors, and recovers on Retry', async () => {
    mockGetLists
      .mockRejectedValueOnce(new ListServiceError('NETWORK_ERROR', 503, 'Network offline'))
      .mockResolvedValueOnce(SAMPLE_LISTS);

    const user = userEvent.setup();
    renderDashboard();

    expect(await screen.findByRole('alert')).toHaveTextContent('Network offline');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Product Launch')).toBeInTheDocument();
    const productCard = screen.getByRole('article', { name: 'List Product Launch' });
    const errandsCard = screen.getByRole('article', { name: 'List Personal Errands' });
    expect(within(productCard).getByText('3 open items')).toBeInTheDocument();
    expect(within(errandsCard).getByText('0 open items')).toBeInTheDocument();
    expect(screen.getByText('2 lists')).toBeInTheDocument();
  });

  it('shows empty state when the authenticated user has no lists', async () => {
    mockGetLists.mockResolvedValue([]);
    renderDashboard();

    expect(await screen.findByRole('heading', { name: 'No lists yet' })).toBeInTheDocument();
  });

  it('validates blank names and creates a new trimmed list', async () => {
    mockGetLists.mockResolvedValue([]);
    mockCreateList.mockResolvedValue({
      id: 'list-created',
      userId: 'u1',
      name: 'Week 4 Goals',
      createdAt: '2026-12-30T12:00:00Z',
      updatedAt: '2026-12-30T12:00:00Z',
      openItemCount: 0,
    });

    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('heading', { name: 'No lists yet' });

    const input = screen.getByLabelText('New list name');
    await user.type(input, '   ');
    await user.click(screen.getByRole('button', { name: 'Create list' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('List name cannot be empty.');
    expect(mockCreateList).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, '  Week 4 Goals  ');
    await user.click(screen.getByRole('button', { name: 'Create list' }));

    expect(await screen.findByText('Week 4 Goals')).toBeInTheDocument();
    expect(mockCreateList).toHaveBeenCalledWith('Week 4 Goals');
    expect(input).toHaveValue('');
  });

  it('renames a list inline and preserves changes in state', async () => {
    mockGetLists.mockResolvedValue([SAMPLE_LISTS[0]]);
    mockRenameList.mockResolvedValue({
      ...SAMPLE_LISTS[0],
      name: 'Q1 Launch Plan',
    });

    const user = userEvent.setup();
    renderDashboard();

    await screen.findByText('Product Launch');
    await user.click(screen.getByRole('button', { name: 'Rename Product Launch' }));

    const editInput = screen.getByLabelText('Rename list');
    await user.clear(editInput);
    await user.type(editInput, 'Q1 Launch Plan');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText('Q1 Launch Plan')).toBeInTheDocument();
    expect(mockRenameList).toHaveBeenCalledWith('list-1', 'Q1 Launch Plan');
  });

  it('requires explicit modal confirmation before deleting a list and supports cancel', async () => {
    mockGetLists.mockResolvedValue([SAMPLE_LISTS[0]]);
    mockDeleteList.mockResolvedValue(undefined);

    const user = userEvent.setup();
    renderDashboard();

    await screen.findByText('Product Launch');
    await user.click(screen.getByRole('button', { name: 'Delete Product Launch' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Product Launch');
    expect(dialog).toHaveTextContent('3 open items');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockDeleteList).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Delete Product Launch' }));
    const reopenedDialog = screen.getByRole('dialog');
    await user.click(within(reopenedDialog).getByRole('button', { name: 'Delete list' }));

    await waitFor(() => {
      expect(screen.queryByText('Product Launch')).not.toBeInTheDocument();
    });
    expect(mockDeleteList).toHaveBeenCalledWith('list-1');
  });

  it('keeps delete modal open and shows error when deletion fails', async () => {
    mockGetLists.mockResolvedValue([SAMPLE_LISTS[0]]);
    mockDeleteList.mockRejectedValue(
      new ListServiceError('NETWORK_ERROR', 503, 'Connection lost while deleting.'),
    );

    const user = userEvent.setup();
    renderDashboard();

    await screen.findByText('Product Launch');
    await user.click(screen.getByRole('button', { name: 'Delete Product Launch' }));

    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete list' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Connection lost while deleting.',
    );
    expect(screen.getByText('Product Launch')).toBeInTheDocument();
  });

  it('signs out cleanly and redirects to /login', async () => {
    mockGetLists.mockResolvedValue([]);
    const user = userEvent.setup();
    const { signOutMock } = renderDashboard();

    await screen.findByRole('heading', { name: 'No lists yet' });
    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(signOutMock).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true });
    });
  });
});
