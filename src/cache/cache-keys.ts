/**
 * Centralised builders for Redis cache keys.
 *
 * Keys are never assembled ad hoc elsewhere in the application: every
 * cached resource gets one builder here so the shape stays consistent
 * (resource, version, tenant, identity) and invalidation code in later
 * checkpoints deletes exactly the keys that were written.
 *
 * The organisation id is always part of the key. That is defence in
 * depth for tenant isolation only — the service layer still verifies
 * project ownership in the database before any cache lookup.
 */
export class CacheKeys {
  static projectStatistics(orgId: string, projectId: string): string {
    assertKeySegment(orgId, 'orgId');
    assertKeySegment(projectId, 'projectId');
    return `project-stats:v1:${orgId}:${projectId}`;
  }
}

function assertKeySegment(value: string, name: string): void {
  if (typeof value !== 'string' || value.length === 0) {
    throw new RangeError(`Cache key segment "${name}" must not be empty`);
  }
}
