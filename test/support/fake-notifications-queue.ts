export interface FakeAddCall {
  name: string;
  data: unknown;
  opts: unknown;
}

/**
 * Stand-in for the BullMQ `Queue` in fast tests. Records `add` calls
 * so producer behaviour (job name, payload, retry options) can be
 * asserted without a Redis server. A real queue is exercised only by
 * the opt-in Redis integration suite.
 */
export class FakeNotificationsQueue {
  readonly addCalls: FakeAddCall[] = [];
  private sequence = 0;

  async add(
    name: string,
    data: unknown,
    opts?: unknown,
  ): Promise<{ id: string }> {
    this.addCalls.push({ name, data, opts });
    this.sequence += 1;
    return { id: `fake-job-${this.sequence}` };
  }
}
