export const MAX_LIST_NAME_LENGTH = 100;

export type ListErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'NETWORK_ERROR'
  | 'CONFIG_ERROR'
  | 'UNKNOWN_ERROR';

export interface TodoList {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  openItemCount: number;
}

export class ListServiceError extends Error {
  readonly code: ListErrorCode;
  readonly status: number;

  constructor(code: ListErrorCode, status: number, message: string) {
    super(message);
    this.name = 'ListServiceError';
    this.code = code;
    this.status = status;
  }
}
