import { compare, hash } from 'bcryptjs';

/** Parol faqat xesh ko'rinishida saqlanadi (bcrypt). */
export function hashPassword(password: string): Promise<string> {
  return hash(password, 10);
}

export async function verifyPassword(password: string, digest: string | null | undefined): Promise<boolean> {
  if (!digest) return false;
  return compare(password, digest);
}

export const MIN_PASSWORD = 4;
