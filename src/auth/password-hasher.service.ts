import { Injectable, OnModuleInit } from '@nestjs/common';
import * as argon2 from 'argon2';

/**
 * Argon2id baseline: 19 MiB memory, 2 iterations, 1 lane, 32-byte output.
 * The encoded PHC string contains the parameters, random salt, and digest.
 */
export const ARGON2ID_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

@Injectable()
export class PasswordHasher implements OnModuleInit {
  private dummyHashPromise?: Promise<string>;

  async onModuleInit(): Promise<void> {
    // Prepare this once at startup so the first unknown-email request does not
    // pay an extra hash-generation cost compared with later requests.
    this.dummyHashPromise ??= this.hash(
      'taskflow-dummy-password-that-is-never-used-for-an-account',
    );
    await this.dummyHashPromise;
  }

  hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2ID_OPTIONS);
  }

  verify(encodedHash: string, password: string): Promise<boolean> {
    return argon2.verify(encodedHash, password);
  }

  async verifyDummy(password: string): Promise<void> {
    this.dummyHashPromise ??= this.hash(
      'taskflow-dummy-password-that-is-never-used-for-an-account',
    );
    await this.verify(await this.dummyHashPromise, password);
  }
}
