// Hashes and verifies passwords with scrypt (node:crypto: no dependency, a memory-hard key
// derivation). A hash carries its parameters and salt, `scrypt$N$r$p$<salt>$<key>`, so stronger
// parameters later still verify the hashes stored before them. A password is never kept or logged.
import { scrypt, randomBytes, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { AuthError } from "./AuthError.ts";

const derive = (password: string, salt: Buffer, length: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password, salt, length, options, (error, key) => (error ? reject(error) : resolve(key))));

export class PasswordHasher {
  static readonly MIN_LENGTH = 8;
  static readonly MAX_LENGTH = 1024;
  readonly #cost: number;
  readonly #blockSize = 8;
  readonly #parallelization = 1;
  readonly #keyLength = 64;

  /** `cost` is scrypt's N, a power of two; lower it only in tests. */
  constructor({ cost = 1 << 15 }: { cost?: number } = {}) {
    this.#cost = cost;
  }

  /** Refuses a password too short or too long to accept. */
  assertAcceptable(password: unknown): asserts password is string {
    if (typeof password !== "string" || password.length < PasswordHasher.MIN_LENGTH) throw AuthError.invalid(`A password needs at least ${PasswordHasher.MIN_LENGTH} characters.`);
    if (password.length > PasswordHasher.MAX_LENGTH) throw AuthError.invalid("The password is too long.");
  }

  async hash(password: string): Promise<string> {
    this.assertAcceptable(password);
    const salt = randomBytes(16);
    const key = await derive(password, salt, this.#keyLength, this.#options(this.#cost, this.#blockSize, this.#parallelization));
    return ["scrypt", this.#cost, this.#blockSize, this.#parallelization, salt.toString("base64url"), key.toString("base64url")].join("$");
  }

  async verify(password: unknown, stored: string | undefined): Promise<boolean> {
    if (typeof password !== "string" || !stored || password.length > PasswordHasher.MAX_LENGTH) return false;
    const [scheme, n, r, p, salt, key] = stored.split("$");
    if (scheme !== "scrypt" || !salt || !key) return false;
    const expected = Buffer.from(key, "base64url");
    const actual = await derive(password, Buffer.from(salt, "base64url"), expected.length, this.#options(Number(n), Number(r), Number(p)));
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  #options(N: number, r: number, p: number): ScryptOptions {
    return { N, r, p, maxmem: 256 * N * r + 1024 * 1024 };
  }
}
