import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { createNotification } from '../jobs/jobService';
import type {
  Conversation,
  ConversationContextType,
  DirectMessage,
  InquiryType,
} from '../../types/domain';
import { generateId } from '../../utils/helpers';
import { ConflictException, ValidationException } from '../../utils/exceptions';

const FIRESTORE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function assertValidUid(uid: string, fieldLabel: string): string {
  const trimmed = (uid || '').trim();
  if (!FIRESTORE_ID_REGEX.test(trimmed)) {
    throw new ValidationException(
      'INVALID_PARTICIPANT_UID',
      `Identifiant participant invalide (${fieldLabel}).`,
      `Invalid participant identifier (${fieldLabel}).`,
    );
  }
  return trimmed;
}

export function buildConversationId(
  uidA: string,
  uidB: string,
  contextType: ConversationContextType,
  contextId?: string,
): string {
  const [first, second] = [uidA, uidB].sort();
  const safeCtx = (contextId || 'general')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  return `${first}_${second}_${contextType}_${safeCtx}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 240);
}

function getTimestampMillis(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  return 0;
}

export function getUnreadCountForUser(conv: Conversation, uid: string): number {
  if (conv.senderUid === uid) return conv.unreadBySender || 0;
  if (conv.recipientUid === uid) return conv.unreadByRecipient || 0;
  return 0;
}

export function getCounterpartyName(conv: Conversation, uid: string): string {
  return conv.senderUid === uid ? conv.recipientName : conv.senderName;
}

function mergeAndSortConversations(
  asSenderMap: Map<string, Conversation>,
  asRecipientMap: Map<string, Conversation>,
): Conversation[] {
  const merged = new Map<string, Conversation>();
  asSenderMap.forEach((value, key) => merged.set(key, value));
  asRecipientMap.forEach((value, key) => merged.set(key, value));
  return Array.from(merged.values()).sort(
    (a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt),
  );
}

export async function fetchMyConversations(uid: string): Promise<Conversation[]> {
  const safeUid = assertValidUid(uid, 'uid');
  try {
    const [asSenderSnap, asRecipientSnap] = await Promise.all([
      getDocs(query(collection(db, 'conversations'), where('senderUid', '==', safeUid), limit(50))),
      getDocs(query(collection(db, 'conversations'), where('recipientUid', '==', safeUid), limit(50))),
    ]);

    const asSenderMap = new Map<string, Conversation>();
    asSenderSnap.docs.forEach((d) => {
      const data = d.data() as Conversation;
      asSenderMap.set(data.conversationId, data);
    });
    const asRecipientMap = new Map<string, Conversation>();
    asRecipientSnap.docs.forEach((d) => {
      const data = d.data() as Conversation;
      asRecipientMap.set(data.conversationId, data);
    });

    return mergeAndSortConversations(asSenderMap, asRecipientMap);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'conversations');
  }
}

export function subscribeMyConversations(
  uid: string,
  onUpdate: (conversations: Conversation[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const safeUid = assertValidUid(uid, 'uid');
  const asSenderMap = new Map<string, Conversation>();
  const asRecipientMap = new Map<string, Conversation>();
  let senderLoaded = false;
  let recipientLoaded = false;

  const emit = () => {
    if (!senderLoaded && !recipientLoaded) return;
    onUpdate(mergeAndSortConversations(asSenderMap, asRecipientMap));
  };

  const unsubSender = onSnapshot(
    query(collection(db, 'conversations'), where('senderUid', '==', safeUid), limit(50)),
    (snap) => {
      asSenderMap.clear();
      snap.docs.forEach((d) => {
        const data = d.data() as Conversation;
        asSenderMap.set(data.conversationId, data);
      });
      senderLoaded = true;
      emit();
    },
    (error) => {
      if (onError) onError(error);
    },
  );

  const unsubRecipient = onSnapshot(
    query(collection(db, 'conversations'), where('recipientUid', '==', safeUid), limit(50)),
    (snap) => {
      asRecipientMap.clear();
      snap.docs.forEach((d) => {
        const data = d.data() as Conversation;
        asRecipientMap.set(data.conversationId, data);
      });
      recipientLoaded = true;
      emit();
    },
    (error) => {
      if (onError) onError(error);
    },
  );

  return () => {
    unsubSender();
    unsubRecipient();
  };
}

export async function fetchTotalUnreadMessagesCount(uid: string): Promise<number> {
  const list = await fetchMyConversations(uid);
  return list.reduce((sum, conv) => sum + getUnreadCountForUser(conv, uid), 0);
}

export async function fetchConversationMessages(conversationId: string): Promise<DirectMessage[]> {
  const path = `conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DirectMessage);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeConversationMessages(
  conversationId: string,
  onUpdate: (messages: DirectMessage[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(150),
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => d.data() as DirectMessage));
    },
    (error) => {
      if (onError) onError(error);
    },
  );
}

export async function startOrSendInquiry(params: {
  senderUid: string;
  senderName: string;
  recipientUid: string;
  recipientName: string;
  subject: string;
  inquiryType: InquiryType;
  contextType: ConversationContextType;
  contextId?: string;
  contextTitle?: string;
  message: string;
}): Promise<string> {
  const senderUid = assertValidUid(params.senderUid, 'senderUid');
  const recipientUid = assertValidUid(params.recipientUid, 'recipientUid');

  if (senderUid === recipientUid) {
    throw new ConflictException(
      'CANNOT_MESSAGE_SELF',
      'Vous ne pouvez pas démarrer une conversation avec vous-même.',
      'You cannot start a conversation with yourself.',
    );
  }

  const cleanBody = params.message.trim().slice(0, 4000);
  const cleanSubject = params.subject.trim().slice(0, 180);
  if (cleanBody.length < 1 || cleanSubject.length < 2) {
    throw new ValidationException(
      'INVALID_MESSAGE_PAYLOAD',
      'L’objet (min. 2 caractères) et le message sont requis.',
      'Subject (min 2 chars) and message body are required.',
    );
  }

  const conversationId = buildConversationId(
    senderUid,
    recipientUid,
    params.contextType,
    params.contextId,
  );
  const convRef = doc(db, 'conversations', conversationId);
  const convPath = `conversations/${conversationId}`;

  try {
    const existingSnap = await getDoc(convRef);
    const cleanSenderName = params.senderName.trim().slice(0, 140) || 'Membre Impact Connect';
    const cleanRecipientName = params.recipientName.trim().slice(0, 140) || 'Membre Impact Connect';

    if (existingSnap.exists()) {
      const existingConv = existingSnap.data() as Conversation;
      const bodyWithContext =
        cleanSubject && cleanSubject !== existingConv.subject
          ? `[${cleanSubject}]\n${cleanBody}`.slice(0, 4000)
          : cleanBody;
      await sendMessageReply({
        conversation: existingConv,
        authorUid: senderUid,
        authorName: cleanSenderName,
        body: bodyWithContext,
      });
      return conversationId;
    }

    const messageId = generateId('msg');
    const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    const batch = writeBatch(db);

    const convPayload: Record<string, unknown> = {
      conversationId,
      senderUid,
      recipientUid,
      senderName: cleanSenderName,
      recipientName: cleanRecipientName,
      subject: cleanSubject,
      inquiryType: params.inquiryType,
      contextType: params.contextType,
      lastMessagePreview: cleanBody.slice(0, 300),
      lastMessageSenderUid: senderUid,
      unreadBySender: 0,
      unreadByRecipient: 1,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.contextId && params.contextId.trim()) {
      convPayload.contextId = params.contextId.trim().slice(0, 160);
    }
    if (params.contextTitle && params.contextTitle.trim()) {
      convPayload.contextTitle = params.contextTitle.trim().slice(0, 180);
    }

    batch.set(convRef, convPayload);
    batch.set(msgRef, {
      messageId,
      conversationId,
      authorUid: senderUid,
      authorName: cleanSenderName,
      conversationSenderUid: senderUid,
      conversationRecipientUid: recipientUid,
      body: cleanBody,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    void createNotification({
      recipientUid,
      type: 'direct_message',
      title: `Nouveau message : ${cleanSubject}`.slice(0, 160),
      message: `${cleanSenderName} vous a envoyé un message : "${cleanBody.slice(0, 140)}"`.slice(0, 600),
      link: `/messages?cid=${conversationId}`,
    }).catch(() => undefined);

    return conversationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, convPath);
  }
}

export async function sendMessageReply(params: {
  conversation: Conversation;
  authorUid: string;
  authorName: string;
  body: string;
}): Promise<DirectMessage> {
  const { conversation, authorName, body } = params;
  const authorUid = assertValidUid(params.authorUid, 'authorUid');
  const senderUid = assertValidUid(conversation.senderUid, 'conversation.senderUid');
  const recipientUid = assertValidUid(conversation.recipientUid, 'conversation.recipientUid');

  const cleanBody = body.trim().slice(0, 4000);
  if (cleanBody.length < 1) {
    throw new ValidationException(
      'EMPTY_MESSAGE_BODY',
      'Le message ne peut pas être vide.',
      'Message body cannot be empty.',
    );
  }

  const cleanAuthor = authorName.trim().slice(0, 140) || 'Membre Impact Connect';
  const messageId = generateId('msg');
  const convRef = doc(db, 'conversations', conversation.conversationId);
  const msgRef = doc(db, 'conversations', conversation.conversationId, 'messages', messageId);

  const isSender = senderUid === authorUid;
  const otherUid = isSender ? recipientUid : senderUid;
  const nextUnreadBySender = isSender ? 0 : Math.min(10000, (conversation.unreadBySender || 0) + 1);
  const nextUnreadByRecipient = isSender
    ? Math.min(10000, (conversation.unreadByRecipient || 0) + 1)
    : 0;

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, {
      messageId,
      conversationId: conversation.conversationId,
      authorUid,
      authorName: cleanAuthor,
      conversationSenderUid: senderUid,
      conversationRecipientUid: recipientUid,
      body: cleanBody,
      createdAt: serverTimestamp(),
    });
    batch.update(convRef, {
      lastMessagePreview: cleanBody.slice(0, 300),
      lastMessageSenderUid: authorUid,
      unreadBySender: nextUnreadBySender,
      unreadByRecipient: nextUnreadByRecipient,
      status: 'open',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    void createNotification({
      recipientUid: otherUid,
      type: 'direct_message',
      title: `Réponse : ${conversation.subject}`.slice(0, 160),
      message: `${cleanAuthor} : "${cleanBody.slice(0, 140)}"`.slice(0, 600),
      link: `/messages?cid=${conversation.conversationId}`,
    }).catch(() => undefined);

    return {
      messageId,
      conversationId: conversation.conversationId,
      authorUid,
      authorName: cleanAuthor,
      conversationSenderUid: senderUid,
      conversationRecipientUid: recipientUid,
      body: cleanBody,
      createdAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${conversation.conversationId}`);
  }
}

export async function markConversationRead(conversation: Conversation, uid: string): Promise<void> {
  const path = `conversations/${conversation.conversationId}`;
  const isSender = conversation.senderUid === uid;
  const isRecipient = conversation.recipientUid === uid;
  if (!isSender && !isRecipient) return;

  const currentUnread = isSender ? conversation.unreadBySender : conversation.unreadByRecipient;
  if (!currentUnread || currentUnread <= 0) return;

  try {
    await updateDoc(doc(db, 'conversations', conversation.conversationId), {
      ...(isSender ? { unreadBySender: 0 } : { unreadByRecipient: 0 }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleConversationStatus(
  conversationId: string,
  nextStatus: 'open' | 'archived',
): Promise<void> {
  const path = `conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
