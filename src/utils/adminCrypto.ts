const DEFAULT_ITERATIONS = 120_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2Hex(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export async function hashAdminPassphrase(passphrase: string): Promise<{
  accessSalt: string;
  accessHash: string;
  accessAlgorithm: 'PBKDF2-SHA256';
  accessIterations: number;
}> {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const accessHash = await derivePbkdf2Hex(passphrase, salt, DEFAULT_ITERATIONS);
  return {
    accessSalt: bytesToHex(salt),
    accessHash,
    accessAlgorithm: 'PBKDF2-SHA256',
    accessIterations: DEFAULT_ITERATIONS,
  };
}

export async function verifyAdminPassphrase(
  passphrase: string,
  accessSalt: string,
  expectedHash: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<boolean> {
  if (!passphrase || !accessSalt || !expectedHash) return false;
  if (!/^[a-f0-9]{32,64}$/i.test(accessSalt) || !/^[a-f0-9]{64,128}$/i.test(expectedHash)) {
    return false;
  }
  const safeIterations = Math.min(500_000, Math.max(100_000, iterations));
  const saltBytes = hexToBytes(accessSalt);
  const computed = await derivePbkdf2Hex(passphrase, saltBytes, safeIterations);
  return constantTimeEqualHex(computed, expectedHash);
}
