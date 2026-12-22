import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';

export interface RequestContextStore {
  requestId: string;
  userId?: string;
  orgId?: string;
}

/**
 * The single AsyncLocalStorage instance for request-scoped context.
 * One store object is created per request by the request-id middleware;
 * downstream code (guards, services, filters) reads and mutates that same
 * object, so values set after authentication are visible to later logs
 * in the same asynchronous execution chain.
 */
export const requestContextStorage =
  new AsyncLocalStorage<RequestContextStore>();

export function getRequestContext(): RequestContextStore | undefined {
  return requestContextStorage.getStore();
}

@Injectable()
export class RequestContextService {
  getStore(): RequestContextStore | undefined {
    return requestContextStorage.getStore();
  }

  getRequestId(): string | undefined {
    return requestContextStorage.getStore()?.requestId;
  }

  setUser(userId: string, orgId: string): void {
    const store = requestContextStorage.getStore();
    if (store) {
      store.userId = userId;
      store.orgId = orgId;
    }
  }
}
