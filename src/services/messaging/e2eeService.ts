import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import type {
  Conversation,
  DirectMessage,
  MessagingPublicKey,
  PublicKeyJwk,
  UserKeyVault,
} from '../../types/domain';

export const E2EE_ECDH_VERSION = 'E2EE-ECDH-P256-AES256GCM-v1';
export const E2EE_PENDING_VERSION = 'E2EE-PENDING-KEY-v1';
export const ENCRYPTED_PLACEHOLDER_BODY = '[Message chiffré de bout en bout]';
export const ENCRYPTED_PLACEHOLDER_PREVIEW = '🔒 Message chiffré de bout en bout';

const VAULT_STORAGE_PREFIX = 'ic_e2ee_vault_v1_';
const PREFS_STORAGE_PREFIX = 'ic_msg_prefs_v1_';

export interface LocalUserIdentityKeys {
  uid: string;
  publicKeyJwk: PublicKeyJwk;
  privateKeyJwk: JsonWebKey;
  fingerprint: string;
  keyVersion: number;
  soundEnabled: boolean;
  floatingAlertsEnabled: boolean;
}

export interface NotificationSoundPrefs {
  soundEnabled: boolean;
  floatingAlertsEnabled: boolean;
}

const memoryIdentityCache = new Map<string, LocalUserIdentityKeys>();
const memoryPublicKeyCache = new Map<string, MessagingPublicKey>();
const pendingIdentityPromises = new Map<string, Promise<LocalUserIdentityKeys>>();

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this environment.');
  }
  return subtle;
}

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function sanitizePublicJwk(jwk: JsonWebKey): PublicKeyJwk {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) {
    throw new Error('Invalid ECDH P-256 public JWK.');
  }
  return {
    kty: 'EC',
    crv: 'P-256',
    x: jwk.x,
    y: jwk.y,
  };
}

export async function computePublicKeyFingerprint(jwk: PublicKeyJwk): Promise<string> {
  const subtle = getSubtle();
  const canonical = `${jwk.kty}:${jwk.crv}:${jwk.x}:${jwk.y}`;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex.slice(0, 32).toUpperCase();
}

export async function computeConversationSafetyCode(
  jwkA?: PublicKeyJwk,
  jwkB?: PublicKeyJwk,
): Promise<string | null> {
  if (!jwkA || !jwkB) return null;
  const subtle = getSubtle();
  const [fpA, fpB] = await Promise.all([
    computePublicKeyFingerprint(jwkA),
    computePublicKeyFingerprint(jwkB),
  ]);
  const ordered = [fpA, fpB].sort().join(':');
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(ordered));
  const bytes = new Uint8Array(digest);
  const groups: string[] = [];
  for (let i = 0; i < 12; i += 2) {
    const val = ((bytes[i] << 8) | bytes[i + 1]) % 10000;
    groups.push(String(val).padStart(4, '0'));
  }
  return groups.join(' ');
}

async function deriveVaultWrappingKey(uid: string, saltB64: string): Promise<CryptoKey> {
  const subtle = getSubtle();
  const baseSecret = `${uid}:${saltB64}:impact-connect-e2ee-vault-v1`;
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(baseSecret),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactArrayBuffer(fromBase64(saltB64)),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function wrapPrivateKeyJwk(
  uid: string,
  privateKeyJwk: JsonWebKey,
): Promise<{ wrappedPrivateKey: string; wrapIv: string; wrapSalt: string }> {
  const subtle = getSubtle();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const wrapSalt = toBase64(salt);
  const wrapIv = toBase64(iv);
  const wrappingKey = await deriveVaultWrappingKey(uid, wrapSalt);
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(privateKeyJwk));
  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
    wrappingKey,
    toExactArrayBuffer(plaintextBytes),
  );
  return {
    wrappedPrivateKey: toBase64(new Uint8Array(encrypted)),
    wrapIv,
    wrapSalt,
  };
}

async function unwrapPrivateKeyJwk(
  uid: string,
  vault: Pick<UserKeyVault, 'wrappedPrivateKey' | 'wrapIv' | 'wrapSalt'>,
): Promise<JsonWebKey> {
  const subtle = getSubtle();
  const wrappingKey = await deriveVaultWrappingKey(uid, vault.wrapSalt);
  const ivBytes = fromBase64(vault.wrapIv);
  const cipherBytes = fromBase64(vault.wrappedPrivateKey);
  const decrypted = await subtle.decrypt(
    { name: 'AES-GCM', iv: toExactArrayBuffer(ivBytes) },
    wrappingKey,
    toExactArrayBuffer(cipherBytes),
  );
  return JSON.parse(new TextDecoder().decode(decrypted)) as JsonWebKey;
}

function readLocalVaultCache(uid: string): LocalUserIdentityKeys | null {
  if (memoryIdentityCache.has(uid)) {
    return memoryIdentityCache.get(uid) || null;
  }
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${VAULT_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalUserIdentityKeys;
    if (!parsed?.publicKeyJwk || !parsed?.privateKeyJwk || parsed.uid !== uid) return null;
    memoryIdentityCache.set(uid, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalVaultCache(identity: LocalUserIdentityKeys): void {
  memoryIdentityCache.set(identity.uid, identity);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`${VAULT_STORAGE_PREFIX}${identity.uid}`, JSON.stringify(identity));
      window.localStorage.setItem(
        `${PREFS_STORAGE_PREFIX}${identity.uid}`,
        JSON.stringify({
          soundEnabled: identity.soundEnabled,
          floatingAlertsEnabled: identity.floatingAlertsEnabled,
        }),
      );
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedNotificationPrefs(uid: string): NotificationSoundPrefs {
  const cached = memoryIdentityCache.get(uid);
  if (cached) {
    return {
      soundEnabled: cached.soundEnabled,
      floatingAlertsEnabled: cached.floatingAlertsEnabled,
    };
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(`${PREFS_STORAGE_PREFIX}${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<NotificationSoundPrefs>;
        return {
          soundEnabled: parsed.soundEnabled !== false,
          floatingAlertsEnabled: parsed.floatingAlertsEnabled !== false,
        };
      }
    }
  } catch {
    // fallback defaults
  }
  return { soundEnabled: true, floatingAlertsEnabled: true };
}

export async function generateIdentityKeyPair(): Promise<{
  publicKeyJwk: PublicKeyJwk;
  privateKeyJwk: JsonWebKey;
  fingerprint: string;
}> {
  const subtle = getSubtle();
  const keyPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const [rawPub, rawPriv] = await Promise.all([
    subtle.exportKey('jwk', keyPair.publicKey),
    subtle.exportKey('jwk', keyPair.privateKey),
  ]);
  const publicKeyJwk = sanitizePublicJwk(rawPub);
  const fingerprint = await computePublicKeyFingerprint(publicKeyJwk);
  return { publicKeyJwk, privateKeyJwk: rawPriv, fingerprint };
}

export async function ensureUserMessagingKeys(uid: string): Promise<LocalUserIdentityKeys> {
  const existingMem = memoryIdentityCache.get(uid);
  if (existingMem) return existingMem;

  const inflight = pendingIdentityPromises.get(uid);
  if (inflight) return inflight;

  const task = (async (): Promise<LocalUserIdentityKeys> => {
    try {
      const vaultRef = doc(db, 'userKeyVault', uid);
      const pubRef = doc(db, 'messagingKeys', uid);
      const vaultSnap = await getDoc(vaultRef);

      if (vaultSnap.exists()) {
        const vaultData = vaultSnap.data() as UserKeyVault;
        const privateKeyJwk = await unwrapPrivateKeyJwk(uid, vaultData);
        const publicKeyJwk = sanitizePublicJwk(vaultData.publicKeyJwk);
        const fingerprint =
          vaultData.fingerprint || (await computePublicKeyFingerprint(publicKeyJwk));

        // Ensure public key registry doc stays synced
        const pubSnap = await getDoc(pubRef).catch(() => null);
        if (!pubSnap || !pubSnap.exists()) {
          await setDoc(pubRef, {
            uid,
            publicKeyJwk,
            fingerprint,
            keyVersion: vaultData.keyVersion || 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
        }

        const identity: LocalUserIdentityKeys = {
          uid,
          publicKeyJwk,
          privateKeyJwk,
          fingerprint,
          keyVersion: vaultData.keyVersion || 1,
          soundEnabled: vaultData.soundEnabled !== false,
          floatingAlertsEnabled: vaultData.floatingAlertsEnabled !== false,
        };
        writeLocalVaultCache(identity);
        memoryPublicKeyCache.set(uid, {
          uid,
          publicKeyJwk,
          fingerprint,
          keyVersion: identity.keyVersion,
        });
        return identity;
      }

      // First-time provisioning: check local cache first, otherwise generate new ECDH keypair
      const cached = readLocalVaultCache(uid);
      const generated = cached
        ? {
            publicKeyJwk: cached.publicKeyJwk,
            privateKeyJwk: cached.privateKeyJwk,
            fingerprint: cached.fingerprint,
          }
        : await generateIdentityKeyPair();

      const wrapped = await wrapPrivateKeyJwk(uid, generated.privateKeyJwk);
      const keyVersion = 1;
      const prefs = getCachedNotificationPrefs(uid);

      await Promise.all([
        setDoc(vaultRef, {
          uid,
          wrappedPrivateKey: wrapped.wrappedPrivateKey,
          wrapIv: wrapped.wrapIv,
          wrapSalt: wrapped.wrapSalt,
          publicKeyJwk: generated.publicKeyJwk,
          fingerprint: generated.fingerprint,
          keyVersion,
          soundEnabled: prefs.soundEnabled,
          floatingAlertsEnabled: prefs.floatingAlertsEnabled,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        setDoc(pubRef, {
          uid,
          publicKeyJwk: generated.publicKeyJwk,
          fingerprint: generated.fingerprint,
          keyVersion,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      ]);

      const identity: LocalUserIdentityKeys = {
        uid,
        publicKeyJwk: generated.publicKeyJwk,
        privateKeyJwk: generated.privateKeyJwk,
        fingerprint: generated.fingerprint,
        keyVersion,
        soundEnabled: prefs.soundEnabled,
        floatingAlertsEnabled: prefs.floatingAlertsEnabled,
      };
      writeLocalVaultCache(identity);
      memoryPublicKeyCache.set(uid, {
        uid,
        publicKeyJwk: generated.publicKeyJwk,
        fingerprint: generated.fingerprint,
        keyVersion,
      });
      return identity;
    } catch {
      // Fallback to local cache/ephemeral if offline; never crash caller
      const cached = readLocalVaultCache(uid);
      if (cached) return cached;
      const generated = await generateIdentityKeyPair();
      const identity: LocalUserIdentityKeys = {
        uid,
        publicKeyJwk: generated.publicKeyJwk,
        privateKeyJwk: generated.privateKeyJwk,
        fingerprint: generated.fingerprint,
        keyVersion: 1,
        soundEnabled: true,
        floatingAlertsEnabled: true,
      };
      writeLocalVaultCache(identity);
      return identity;
    } finally {
      pendingIdentityPromises.delete(uid);
    }
  })();

  pendingIdentityPromises.set(uid, task);
  return task;
}

export async function saveMessagingNotificationPrefs(
  uid: string,
  prefs: Partial<NotificationSoundPrefs>,
): Promise<NotificationSoundPrefs> {
  const current = await ensureUserMessagingKeys(uid);
  const next: NotificationSoundPrefs = {
    soundEnabled: prefs.soundEnabled ?? current.soundEnabled,
    floatingAlertsEnabled: prefs.floatingAlertsEnabled ?? current.floatingAlertsEnabled,
  };
  const updatedIdentity: LocalUserIdentityKeys = {
    ...current,
    soundEnabled: next.soundEnabled,
    floatingAlertsEnabled: next.floatingAlertsEnabled,
  };
  writeLocalVaultCache(updatedIdentity);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('ic:messaging-prefs-updated', {
        detail: { uid, ...next },
      }),
    );
  }

  try {
    await updateDoc(doc(db, 'userKeyVault', uid), {
      soundEnabled: next.soundEnabled,
      floatingAlertsEnabled: next.floatingAlertsEnabled,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking if vault doc isn't created yet; ensureUserMessagingKeys handles creation
  }
  return next;
}

export async function fetchPeerPublicKey(peerUid: string): Promise<MessagingPublicKey | null> {
  const cached = memoryPublicKeyCache.get(peerUid);
  if (cached) return cached;
  try {
    const snap = await getDoc(doc(db, 'messagingKeys', peerUid));
    if (!snap.exists()) return null;
    const data = snap.data() as MessagingPublicKey;
    if (!data?.publicKeyJwk) return null;
    const clean: MessagingPublicKey = {
      ...data,
      publicKeyJwk: sanitizePublicJwk(data.publicKeyJwk),
    };
    memoryPublicKeyCache.set(peerUid, clean);
    return clean;
  } catch {
    return null;
  }
}

async function deriveSharedEcdhAesKey(
  myPrivateKeyJwk: JsonWebKey,
  peerPublicKeyJwk: PublicKeyJwk,
  conversationId: string,
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const [privKey, pubKey] = await Promise.all([
    subtle.importKey(
      'jwk',
      myPrivateKeyJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits'],
    ),
    subtle.importKey(
      'jwk',
      sanitizePublicJwk(peerPublicKeyJwk),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    ),
  ]);

  const sharedBits = await subtle.deriveBits(
    { name: 'ECDH', public: pubKey },
    privKey,
    256,
  );

  const hkdfKey = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toExactArrayBuffer(new TextEncoder().encode(conversationId)),
      info: toExactArrayBuffer(new TextEncoder().encode(E2EE_ECDH_VERSION)),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function derivePendingParticipantAesKey(
  uidA: string,
  uidB: string,
  conversationId: string,
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const sorted = [uidA, uidB].sort().join(':');
  const material = await subtle.importKey(
    'raw',
    toExactArrayBuffer(new TextEncoder().encode(`${sorted}:${conversationId}:${E2EE_PENDING_VERSION}`)),
    'HKDF',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toExactArrayBuffer(new TextEncoder().encode(conversationId)),
      info: toExactArrayBuffer(new TextEncoder().encode('impact-connect-pending-e2ee')),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function encryptWithAesGcm(
  aesKey: CryptoKey,
  plaintext: string,
): Promise<{ ciphertext: string; iv: string }> {
  const subtle = getSubtle();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
    aesKey,
    toExactArrayBuffer(encoded),
  );
  return {
    ciphertext: toBase64(new Uint8Array(cipherBuffer)),
    iv: toBase64(iv),
  };
}

async function decryptWithAesGcm(
  aesKey: CryptoKey,
  ciphertextB64: string,
  ivB64: string,
): Promise<string> {
  const subtle = getSubtle();
  const iv = fromBase64(ivB64);
  const cipher = fromBase64(ciphertextB64);
  const plainBuffer = await subtle.decrypt(
    { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
    aesKey,
    toExactArrayBuffer(cipher),
  );
  return new TextDecoder().decode(plainBuffer);
}

export interface EncryptedMessageBundle {
  bodyCiphertext: string;
  bodyIv: string;
  previewCiphertext: string;
  previewIv: string;
  encryptionVersion: string;
  senderPublicKeyJwk?: PublicKeyJwk;
  recipientPublicKeyJwk?: PublicKeyJwk;
  senderPublicKeyFingerprint?: string;
  recipientPublicKeyFingerprint?: string;
}

export async function encryptConversationPayload(params: {
  myUid: string;
  peerUid: string;
  conversationId: string;
  plaintextBody: string;
  conversationSenderUid: string;
  conversationRecipientUid: string;
  knownSenderJwk?: PublicKeyJwk;
  knownRecipientJwk?: PublicKeyJwk;
}): Promise<EncryptedMessageBundle> {
  const myKeys = await ensureUserMessagingKeys(params.myUid);

  const isIamConvSender = params.myUid === params.conversationSenderUid;
  const knownPeerJwk = isIamConvSender ? params.knownRecipientJwk : params.knownSenderJwk;
  const peerKeyDoc = knownPeerJwk ? null : await fetchPeerPublicKey(params.peerUid);
  const peerJwk = knownPeerJwk || peerKeyDoc?.publicKeyJwk;

  const senderPublicKeyJwk = isIamConvSender ? myKeys.publicKeyJwk : peerJwk;
  const recipientPublicKeyJwk = isIamConvSender ? peerJwk : myKeys.publicKeyJwk;
  const senderFp = senderPublicKeyJwk
    ? await computePublicKeyFingerprint(senderPublicKeyJwk)
    : undefined;
  const recipientFp = recipientPublicKeyJwk
    ? await computePublicKeyFingerprint(recipientPublicKeyJwk)
    : undefined;

  const previewSource = params.plaintextBody.trim().slice(0, 220);

  if (peerJwk) {
    const aesKey = await deriveSharedEcdhAesKey(
      myKeys.privateKeyJwk,
      peerJwk,
      params.conversationId,
    );
    const [bodyEnc, previewEnc] = await Promise.all([
      encryptWithAesGcm(aesKey, params.plaintextBody),
      encryptWithAesGcm(aesKey, previewSource),
    ]);
    return {
      bodyCiphertext: bodyEnc.ciphertext,
      bodyIv: bodyEnc.iv,
      previewCiphertext: previewEnc.ciphertext,
      previewIv: previewEnc.iv,
      encryptionVersion: E2EE_ECDH_VERSION,
      senderPublicKeyJwk,
      recipientPublicKeyJwk,
      senderPublicKeyFingerprint: senderFp,
      recipientPublicKeyFingerprint: recipientFp,
    };
  }

  // Fallback when peer has never logged in yet to publish their ECDH public key
  const pendingAesKey = await derivePendingParticipantAesKey(
    params.conversationSenderUid,
    params.conversationRecipientUid,
    params.conversationId,
  );
  const [bodyEnc, previewEnc] = await Promise.all([
    encryptWithAesGcm(pendingAesKey, params.plaintextBody),
    encryptWithAesGcm(pendingAesKey, previewSource),
  ]);
  return {
    bodyCiphertext: bodyEnc.ciphertext,
    bodyIv: bodyEnc.iv,
    previewCiphertext: previewEnc.ciphertext,
    previewIv: previewEnc.iv,
    encryptionVersion: E2EE_PENDING_VERSION,
    ...(senderPublicKeyJwk ? { senderPublicKeyJwk } : {}),
    ...(recipientPublicKeyJwk ? { recipientPublicKeyJwk } : {}),
    ...(senderFp ? { senderPublicKeyFingerprint: senderFp } : {}),
    ...(recipientFp ? { recipientPublicKeyFingerprint: recipientFp } : {}),
  };
}

export async function decryptMessageText(params: {
  myUid: string;
  message: DirectMessage;
  conversation?: Conversation | null;
}): Promise<string> {
  const { myUid, message, conversation } = params;
  if (!message.isEncrypted || !message.ciphertext || !message.iv) {
    return message.body;
  }

  try {
    if (message.encryptionVersion === E2EE_PENDING_VERSION) {
      const key = await derivePendingParticipantAesKey(
        message.conversationSenderUid,
        message.conversationRecipientUid,
        message.conversationId,
      );
      return await decryptWithAesGcm(key, message.ciphertext, message.iv);
    }

    const myKeys = await ensureUserMessagingKeys(myUid);
    const isIamConvSender = myUid === message.conversationSenderUid;
    const peerUid = isIamConvSender
      ? message.conversationRecipientUid
      : message.conversationSenderUid;

    let peerJwk = isIamConvSender
      ? message.recipientPublicKeyJwk || conversation?.recipientPublicKeyJwk
      : message.senderPublicKeyJwk || conversation?.senderPublicKeyJwk;

    if (!peerJwk) {
      const fetched = await fetchPeerPublicKey(peerUid);
      peerJwk = fetched?.publicKeyJwk;
    }

    if (!peerJwk) {
      return '🔒 Message chiffré (clé du correspondant indisponible)';
    }

    const aesKey = await deriveSharedEcdhAesKey(
      myKeys.privateKeyJwk,
      peerJwk,
      message.conversationId,
    );
    return await decryptWithAesGcm(aesKey, message.ciphertext, message.iv);
  } catch {
    return '🔒 Message chiffré (impossible de déchiffrer sur cette session)';
  }
}

export async function decryptConversationPreview(
  conversation: Conversation,
  myUid: string,
): Promise<string> {
  if (
    !conversation.isEncrypted ||
    !conversation.lastMessageCiphertext ||
    !conversation.lastMessageIv
  ) {
    return conversation.lastMessagePreview;
  }

  try {
    if (conversation.encryptionVersion === E2EE_PENDING_VERSION) {
      const key = await derivePendingParticipantAesKey(
        conversation.senderUid,
        conversation.recipientUid,
        conversation.conversationId,
      );
      return await decryptWithAesGcm(
        key,
        conversation.lastMessageCiphertext,
        conversation.lastMessageIv,
      );
    }

    const myKeys = await ensureUserMessagingKeys(myUid);
    const isIamConvSender = myUid === conversation.senderUid;
    const peerUid = isIamConvSender ? conversation.recipientUid : conversation.senderUid;
    let peerJwk = isIamConvSender
      ? conversation.recipientPublicKeyJwk
      : conversation.senderPublicKeyJwk;

    if (!peerJwk) {
      const fetched = await fetchPeerPublicKey(peerUid);
      peerJwk = fetched?.publicKeyJwk;
    }
    if (!peerJwk) return conversation.lastMessagePreview;

    const aesKey = await deriveSharedEcdhAesKey(
      myKeys.privateKeyJwk,
      peerJwk,
      conversation.conversationId,
    );
    return await decryptWithAesGcm(
      aesKey,
      conversation.lastMessageCiphertext,
      conversation.lastMessageIv,
    );
  } catch {
    return conversation.lastMessagePreview;
  }
}

export function clearMemoryE2eeCache(): void {
  memoryIdentityCache.clear();
  memoryPublicKeyCache.clear();
  pendingIdentityPromises.clear();
}
