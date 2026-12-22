import { Controller, Get } from '@nestjs/common';

import { Public } from '../auth/public.decorator.js';

/**
 * Development/test-only routes for exercising the Phase 5 error and
 * timing paths (C5.10). The module is only imported when NODE_ENV is
 * development or test, so these routes do not exist in production.
 * They are public on purpose: the global guards would otherwise reject
 * the very 500s they exist to demonstrate.
 */
@Public()
@Controller({ path: 'diagnostics', version: '1' })
export class DiagnosticsController {
  @Get('error')
  error(): never {
    throw new Error('boom');
  }

  @Get('non-error')
  nonError(): never {
    // Deliberately a non-Error throw: the filter must still produce a
    // sanitized INTERNAL_ERROR envelope.
    throw 'unexpected';
  }

  @Get('slow')
  async slow(): Promise<{ ok: true }> {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return { ok: true };
  }
}
