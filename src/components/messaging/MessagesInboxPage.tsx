import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Bell,
  BellOff,
  CheckCheck,
  ExternalLink,
  Lock,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import {
  computeConversationSafetyCode,
  computePublicKeyFingerprint,
  ensureUserMessagingKeys,
  fetchPeerPublicKey,
  getCachedNotificationPrefs,
  saveMessagingNotificationPrefs,
} from '../../services/messaging/e2eeService';
import {
  getConversationPreviewText,
  getCounterpartyName,
  getMessageBodyText,
  getUnreadCountForUser,
  markConversationRead,
  sendMessageReply,
  subscribeConversationMessages,
  subscribeMyConversations,
  toggleConversationStatus,
} from '../../services/messaging/messagingService';
import { directMessageSchema } from '../../schemas/validation';
import type { Conversation, DirectMessage, PublicKeyJwk } from '../../types/domain';
import { formatFirestoreDate, getInitials } from '../../utils/helpers';
import { getUserErrorMessage, toAppException } from '../../utils/exceptions';
import {
  playMessageNotificationSound,
  unlockNotificationAudio,
} from '../../utils/notificationSound';

const AVATAR_TONES = [
  'bg-[#142B4A] text-white',
  'bg-[#1D4ED8] text-white',
  'bg-[#0F766E] text-white',
  'bg-[#B45309] text-white',
  'bg-[#4338CA] text-white',
];

const QUICK_EMOJIS = ['👋', '👍', '🤝', '✅', '🙏', '😊', '📅', '💡', '🚀', '🎯', '💼', '🎉'];

function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function toDateObj(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function getCalendarDayKey(value: unknown): string {
  const date = toDateObj(value);
  if (!date) return 'unknown';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

function formatBubbleTime(value: unknown, lang: 'fr' | 'en'): string {
  const date = toDateObj(value);
  if (!date) return '—';
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatThreadTime(
  value: unknown,
  lang: 'fr' | 'en',
  yesterdayLabel: string,
): string {
  const date = toDateObj(value);
  if (!date) return '';
  const now = new Date();
  const todayKey = getCalendarDayKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getCalendarDayKey(yesterday);
  const targetKey = getCalendarDayKey(date);

  if (targetKey === todayKey) {
    return formatBubbleTime(date, lang);
  }
  if (targetKey === yesterdayKey) {
    return yesterdayLabel;
  }
  return formatFirestoreDate(date, lang);
}

function formatDateDivider(
  value: unknown,
  lang: 'fr' | 'en',
  todayLabel: string,
  yesterdayLabel: string,
): string {
  const date = toDateObj(value);
  if (!date) return todayLabel;
  const now = new Date();
  const todayKey = getCalendarDayKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getCalendarDayKey(yesterday);
  const targetKey = getCalendarDayKey(date);

  if (targetKey === todayKey) return todayLabel;
  if (targetKey === yesterdayKey) return yesterdayLabel;
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  }).format(date);
}

interface SafetyInfoState {
  safetyCode: string | null;
  myFingerprint: string;
  peerFingerprint: string | null;
  encryptionVersion: string;
}

export const MessagesInboxPage: React.FC = () => {
  const { firebaseUser, userAccount } = useAuth();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('cid') || '');
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'open' | 'archived'>('all');
  const [threadSearch, setThreadSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [floatingAlertsEnabled, setFloatingAlertsEnabled] = useState(true);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [safetyInfo, setSafetyInfo] = useState<SafetyInfoState | null>(null);
  const [loadingSafety, setLoadingSafety] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const emojiContainerRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const paramCid = searchParams.get('cid') || '';
  const paramCidRef = useRef(paramCid);
  paramCidRef.current = paramCid;
  const markingReadKeyRef = useRef<string>('');

  useEffect(() => {
    if (!firebaseUser) return;
    const cachedPrefs = getCachedNotificationPrefs(firebaseUser.uid);
    setSoundEnabled(cachedPrefs.soundEnabled);
    setFloatingAlertsEnabled(cachedPrefs.floatingAlertsEnabled);

    let active = true;
    void ensureUserMessagingKeys(firebaseUser.uid)
      .then((identity) => {
        if (!active) return;
        setSoundEnabled(identity.soundEnabled);
        setFloatingAlertsEnabled(identity.floatingAlertsEnabled);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [firebaseUser]);

  useEffect(() => {
    if (!emojiOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (emojiContainerRef.current && !emojiContainerRef.current.contains(e.target as Node)) {
        setEmojiOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEmojiOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [emojiOpen]);

  useEffect(() => {
    if (!firebaseUser) {
      setConversations([]);
      setLoadingThreads(false);
      return;
    }

    setLoadingThreads(true);
    const unsubscribe = subscribeMyConversations(
      firebaseUser.uid,
      (list) => {
        setConversations(list);
        setLoadingThreads(false);
        const requestedCid = paramCidRef.current;
        if (requestedCid && list.some((c) => c.conversationId === requestedCid)) {
          setSelectedId(requestedCid);
        } else if (!selectedIdRef.current && list.length > 0 && window.innerWidth >= 1024) {
          setSelectedId(list[0].conversationId);
        }
      },
      (err) => {
        setLoadingThreads(false);
        showToast(
          getUserErrorMessage(
            err,
            lang,
            'Impossible de charger vos conversations.',
            'Unable to load your conversations.',
          ),
          'error',
        );
      },
    );

    return () => {
      unsubscribe();
    };
  }, [firebaseUser, lang, showToast]);

  useEffect(() => {
    if (paramCid && paramCid !== selectedIdRef.current) {
      if (conversations.some((c) => c.conversationId === paramCid)) {
        setSelectedId(paramCid);
      }
    }
  }, [paramCid, conversations]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.conversationId === selectedId) || null,
    [conversations, selectedId],
  );
  const selectedConversationRef = useRef<Conversation | null>(selectedConversation);
  selectedConversationRef.current = selectedConversation;

  useEffect(() => {
    if (!firebaseUser || !selectedId) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }

    setLoadingMessages(true);
    const unsubscribe = subscribeConversationMessages(
      selectedId,
      (list) => {
        setMessages(list);
        setLoadingMessages(false);
      },
      (err) => {
        setLoadingMessages(false);
        showToast(
          getUserErrorMessage(
            err,
            lang,
            'Impossible de charger les messages de cette conversation.',
            'Unable to load conversation messages.',
          ),
          'error',
        );
      },
      firebaseUser.uid,
      selectedConversationRef.current,
    );

    return () => {
      unsubscribe();
    };
  }, [firebaseUser, selectedId, lang, showToast]);

  useEffect(() => {
    if (!firebaseUser || !selectedConversation) return;
    const unread = getUnreadCountForUser(selectedConversation, firebaseUser.uid);
    if (unread <= 0) return;

    const readKey = `${selectedConversation.conversationId}:${unread}`;
    if (markingReadKeyRef.current === readKey) return;
    markingReadKeyRef.current = readKey;

    void markConversationRead(selectedConversation, firebaseUser.uid).catch(() => {
      markingReadKeyRef.current = '';
    });
  }, [firebaseUser, selectedConversation]);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, selectedId]);

  useEffect(() => {
    setSafetyModalOpen(false);
    setSafetyInfo(null);
    setEmojiOpen(false);
  }, [selectedId]);

  const filteredConversations = useMemo(() => {
    return conversations.filter((conv) => {
      if (statusFilter === 'open' && conv.status !== 'open') return false;
      if (statusFilter === 'archived' && conv.status !== 'archived') return false;
      if (
        statusFilter === 'unread' &&
        (!firebaseUser || getUnreadCountForUser(conv, firebaseUser.uid) <= 0)
      ) {
        return false;
      }
      if (threadSearch.trim() && firebaseUser) {
        const needle = threadSearch.trim().toLowerCase();
        const otherName = getCounterpartyName(conv, firebaseUser.uid).toLowerCase();
        const preview = getConversationPreviewText(conv);
        const hay = `${conv.subject} ${otherName} ${preview} ${conv.contextTitle || ''}`.toLowerCase();
        return hay.includes(needle);
      }
      return true;
    });
  }, [conversations, statusFilter, threadSearch, firebaseUser]);

  const unreadMessageIdsByPeer = useMemo(() => {
    if (!firebaseUser || !selectedConversation) return new Set<string>();
    const isSender = selectedConversation.senderUid === firebaseUser.uid;
    const peerUnread = isSender
      ? selectedConversation.unreadByRecipient || 0
      : selectedConversation.unreadBySender || 0;
    if (peerUnread <= 0) return new Set<string>();

    const myMessages = messages.filter((m) => m.authorUid === firebaseUser.uid);
    const tailUnread = myMessages.slice(-peerUnread);
    return new Set(tailUnread.map((m) => m.messageId));
  }, [firebaseUser, selectedConversation, messages]);

  const authorName = userAccount
    ? `${userAccount.firstName} ${userAccount.lastName}`.trim()
    : firebaseUser?.displayName || firebaseUser?.email || 'Membre Impact Connect';

  const handleSelectThread = (cid: string) => {
    setSelectedId(cid);
    setSearchParams({ cid }, { replace: true });
  };

  const handleToggleSound = async () => {
    if (!firebaseUser) return;
    const nextVal = !soundEnabled;
    setSoundEnabled(nextVal);
    if (nextVal) {
      await unlockNotificationAudio();
      void playMessageNotificationSound();
    }
    await saveMessagingNotificationPrefs(firebaseUser.uid, { soundEnabled: nextVal });
    showToast(nextVal ? t.messaging.soundOn : t.messaging.soundOff, 'info');
  };

  const handleToggleFloatingAlerts = async () => {
    if (!firebaseUser) return;
    const nextVal = !floatingAlertsEnabled;
    setFloatingAlertsEnabled(nextVal);
    await saveMessagingNotificationPrefs(firebaseUser.uid, {
      floatingAlertsEnabled: nextVal,
    });
    showToast(nextVal ? t.messaging.floatingOn : t.messaging.floatingOff, 'info');
  };

  const handleTestSound = async () => {
    await unlockNotificationAudio();
    const played = await playMessageNotificationSound();
    if (!played) {
      showToast(
        lang === 'fr'
          ? 'Audio bloqué par le navigateur. Cliquez sur la page et réessayez.'
          : 'Audio blocked by browser. Click anywhere on the page and try again.',
        'info',
      );
    }
  };

  const handleOpenSafetyModal = async () => {
    if (!firebaseUser || !selectedConversation) return;
    setSafetyModalOpen(true);
    setLoadingSafety(true);
    try {
      const myKeys = await ensureUserMessagingKeys(firebaseUser.uid);
      const isSender = selectedConversation.senderUid === firebaseUser.uid;
      const peerUid = isSender
        ? selectedConversation.recipientUid
        : selectedConversation.senderUid;
      let peerJwk: PublicKeyJwk | undefined = isSender
        ? selectedConversation.recipientPublicKeyJwk
        : selectedConversation.senderPublicKeyJwk;

      if (!peerJwk) {
        const fetched = await fetchPeerPublicKey(peerUid);
        peerJwk = fetched?.publicKeyJwk;
      }

      const [safetyCode, peerFingerprint] = await Promise.all([
        computeConversationSafetyCode(myKeys.publicKeyJwk, peerJwk),
        peerJwk ? computePublicKeyFingerprint(peerJwk) : Promise.resolve(null),
      ]);

      setSafetyInfo({
        safetyCode,
        myFingerprint: myKeys.fingerprint,
        peerFingerprint,
        encryptionVersion: selectedConversation.encryptionVersion || 'E2EE-ECDH-P256-AES256GCM-v1',
      });
    } finally {
      setLoadingSafety(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    setReplyText((prev) => `${prev}${emoji}`);
    setEmojiOpen(false);
    composerRef.current?.focus();
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedConversation) return;
    const parsed = directMessageSchema.safeParse({ body: replyText });
    if (!parsed.success) {
      showToast(toAppException(parsed.error).getUserMessage(lang), 'error');
      return;
    }

    setSending(true);
    try {
      await sendMessageReply({
        conversation: selectedConversation,
        authorUid: firebaseUser.uid,
        authorName,
        body: parsed.data.body,
      });
      setReplyText('');
      setEmojiOpen(false);
    } catch (err) {
      showToast(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’envoyer ce message.',
          'Unable to send this message.',
        ),
        'error',
      );
    } finally {
      setSending(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!selectedConversation) return;
    const nextStatus = selectedConversation.status === 'archived' ? 'open' : 'archived';
    try {
      await toggleConversationStatus(selectedConversation.conversationId, nextStatus);
      showToast(
        nextStatus === 'archived'
          ? lang === 'fr'
            ? 'Conversation archivée.'
            : 'Conversation archived.'
          : lang === 'fr'
          ? 'Conversation rouverte.'
          : 'Conversation reopened.',
        'info',
      );
    } catch (err) {
      showToast(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de mettre à jour le statut de cette conversation.',
          'Unable to update conversation status.',
        ),
        'error',
      );
    }
  };

  const getContextHref = (conv: Conversation): string | null => {
    if (!conv.contextId) return null;
    if (conv.contextType === 'profile') return `/profile/${conv.contextId}`;
    if (conv.contextType === 'company') return `/company/${conv.contextId}`;
    if (conv.contextType === 'service') return '/services';
    return null;
  };

  const totalUnread = useMemo(() => {
    if (!firebaseUser) return 0;
    return conversations.reduce((acc, c) => acc + getUnreadCountForUser(c, firebaseUser.uid), 0);
  }, [conversations, firebaseUser]);

  if (loadingThreads) {
    return <div className="text-sm font-medium text-slate-700">{t.common.loading}</div>;
  }

  const activeOtherName =
    selectedConversation && firebaseUser
      ? getCounterpartyName(selectedConversation, firebaseUser.uid)
      : selectedConversation?.recipientName || '';

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {t.messaging.inboxTitle}
            </h1>
            {totalUnread > 0 && (
              <span className="px-2 py-0.5 text-xs font-bold bg-[#2563EB] text-white rounded-md tabular-nums">
                {totalUnread} {t.messaging.unreadBadge}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>{t.messaging.e2eeActive}</span>
          </p>
        </div>

        {/* Sound & Floating Alert Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleSound()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors min-h-[40px] ${
              soundEnabled
                ? 'bg-white border-slate-300 text-[#142B4A] hover:bg-slate-50'
                : 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
            }`}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#2563EB]" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
            <span>{soundEnabled ? t.messaging.soundOn : t.messaging.soundOff}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleFloatingAlerts()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors min-h-[40px] ${
              floatingAlertsEnabled
                ? 'bg-white border-slate-300 text-[#142B4A] hover:bg-slate-50'
                : 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
            }`}
            aria-pressed={floatingAlertsEnabled}
          >
            {floatingAlertsEnabled ? (
              <Bell className="w-4 h-4 text-[#2563EB]" />
            ) : (
              <BellOff className="w-4 h-4 text-slate-500" />
            )}
            <span className="hidden sm:inline">
              {floatingAlertsEnabled ? t.messaging.floatingOn : t.messaging.floatingOff}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleTestSound()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 min-h-[40px]"
          >
            <Volume2 className="w-3.5 h-3.5 text-slate-600" />
            <span>{t.messaging.testSound}</span>
          </button>
        </div>
      </div>

      {conversations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="font-display font-semibold text-base text-[#142B4A]">
            {t.messaging.emptyInbox}
          </div>
          <p className="text-sm text-slate-700 max-w-md mx-auto">{t.messaging.emptyInboxHint}</p>
          <div className="pt-2 flex flex-wrap justify-center gap-2">
            <Link
              to="/professionals"
              className="px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68]"
            >
              {t.nav.professionals}
            </Link>
            <Link
              to="/services"
              className="px-4 py-2.5 text-xs font-semibold border border-slate-300 text-[#142B4A] rounded-lg hover:bg-slate-50"
            >
              {t.nav.services}
            </Link>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col lg:flex-row h-[calc(100dvh-12.5rem)] min-h-[540px] max-h-[780px] shadow-xs">
          {/* Left Conversation Sidebar (WhatsApp / Telegram style) */}
          <div
            className={`w-full lg:w-[350px] xl:w-[380px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white min-h-0 ${
              selectedConversation ? 'hidden lg:flex' : 'flex flex-1'
            }`}
          >
            <div className="p-3 border-b border-slate-200 space-y-2.5 bg-[#F8FAFC]">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                  placeholder={t.directories.search}
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(['all', 'unread', 'open', 'archived'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg transition-colors truncate ${
                      statusFilter === tab
                        ? 'bg-[#142B4A] text-white'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {tab === 'all'
                      ? t.messaging.allThreads
                      : tab === 'unread'
                      ? t.messaging.unreadThreads
                      : tab === 'open'
                      ? t.messaging.openThreads
                      : t.messaging.archivedThreads}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredConversations.length === 0 ? (
                <div className="p-8 text-xs text-slate-600 text-center">{t.common.noData}</div>
              ) : (
                filteredConversations.map((conv) => {
                  const isActive = selectedId === conv.conversationId;
                  const unread = firebaseUser ? getUnreadCountForUser(conv, firebaseUser.uid) : 0;
                  const otherName = firebaseUser
                    ? getCounterpartyName(conv, firebaseUser.uid)
                    : conv.recipientName;
                  const previewText = getConversationPreviewText(conv);
                  const lastWasMine = Boolean(
                    firebaseUser && conv.lastMessageSenderUid === firebaseUser.uid,
                  );
                  const peerReadLast = Boolean(
                    firebaseUser &&
                      lastWasMine &&
                      (conv.senderUid === firebaseUser.uid
                        ? (conv.unreadByRecipient || 0) === 0
                        : (conv.unreadBySender || 0) === 0),
                  );

                  return (
                    <button
                      key={conv.conversationId}
                      type="button"
                      onClick={() => handleSelectThread(conv.conversationId)}
                      className={`w-full text-left px-3.5 py-3 transition-colors flex items-center gap-3 ${
                        isActive ? 'bg-[#EFF6FF]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`w-11 h-11 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${getAvatarTone(
                          otherName,
                        )}`}
                      >
                        {getInitials(otherName)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[#142B4A] truncate">
                            {otherName}
                          </span>
                          <span
                            className={`text-[11px] shrink-0 tabular-nums ${
                              unread > 0 ? 'font-bold text-[#2563EB]' : 'text-slate-500'
                            }`}
                          >
                            {formatThreadTime(conv.updatedAt, lang, t.messaging.yesterday)}
                          </span>
                        </div>

                        <div className="text-xs font-medium text-slate-800 truncate mt-0.5">
                          {conv.subject}
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <div className="flex items-center gap-1 min-w-0 text-xs text-slate-600">
                            {lastWasMine && (
                              <CheckCheck
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  peerReadLast ? 'text-[#2563EB]' : 'text-slate-400'
                                }`}
                              />
                            )}
                            <span className="truncate">
                              {lastWasMine ? `${t.messaging.youPrefix}${previewText}` : previewText}
                            </span>
                          </div>

                          {unread > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center text-[11px] font-bold bg-[#2563EB] text-white rounded-full tabular-nums shrink-0">
                              {unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Active Thread Panel */}
          <div
            className={`flex-1 flex flex-col min-w-0 min-h-0 bg-[#EBF1F6] ${
              selectedConversation ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!selectedConversation ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#142B4A]">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#142B4A]">{t.messaging.selectThread}</p>
                <p className="text-xs text-slate-600 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t.messaging.e2eeActive}</span>
                </p>
              </div>
            ) : (
              <>
                {/* Active Chat Header */}
                <div className="px-3 sm:px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId('');
                        setSearchParams({}, { replace: true });
                      }}
                      className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-[#142B4A] shrink-0"
                      aria-label="Back to threads"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>

                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${getAvatarTone(
                        activeOtherName,
                      )}`}
                    >
                      {getInitials(activeOtherName)}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="font-display font-bold text-sm sm:text-base text-[#142B4A] truncate">
                          {activeOtherName}
                        </h2>
                        {selectedConversation.status === 'archived' && (
                          <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                            · {t.messaging.archivedBadge}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleOpenSafetyModal()}
                        className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-[#142B4A] truncate max-w-full"
                      >
                        <Lock className="w-3 h-3 text-emerald-700 shrink-0" />
                        <span className="truncate">
                          {selectedConversation.subject} · {t.messaging.e2eeActive}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleOpenSafetyModal()}
                      title={t.messaging.safetyCodeTitle}
                      aria-label={t.messaging.safetyCodeTitle}
                      className="min-h-[40px] min-w-[40px] sm:px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold border border-slate-200 bg-white text-emerald-800 rounded-xl hover:bg-emerald-50"
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      <span className="hidden xl:inline">{t.messaging.e2eeActive}</span>
                    </button>

                    {getContextHref(selectedConversation) && (
                      <Link
                        to={getContextHref(selectedConversation)!}
                        title={t.messaging.viewContext}
                        className="min-h-[40px] min-w-[40px] sm:px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold border border-slate-200 bg-white text-[#142B4A] rounded-xl hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">{t.messaging.viewContext}</span>
                      </Link>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleToggleArchive()}
                      title={
                        selectedConversation.status === 'archived'
                          ? t.messaging.reopen
                          : t.messaging.archive
                      }
                      className="min-h-[40px] min-w-[40px] sm:px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold border border-slate-200 bg-white text-slate-700 rounded-xl hover:bg-slate-50"
                    >
                      {selectedConversation.status === 'archived' ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span className="hidden md:inline">{t.messaging.reopen}</span>
                        </>
                      ) : (
                        <>
                          <Archive className="w-3.5 h-3.5" />
                          <span className="hidden md:inline">{t.messaging.archive}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Chat Messages Stream with WhatsApp/Telegram Wallpaper Canvas */}
                <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 bg-[#EBF1F6] bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px]">
                  <div className="max-w-3xl mx-auto space-y-1.5">
                    {/* E2EE Confidentiality Banner */}
                    <div className="flex justify-center pb-3">
                      <button
                        type="button"
                        onClick={() => void handleOpenSafetyModal()}
                        className="max-w-md bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#78350F] text-xs rounded-xl px-3.5 py-2 text-center leading-relaxed flex items-start gap-2 shadow-2xs transition-colors"
                      >
                        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-800" />
                        <span>{t.messaging.e2eeBanner}</span>
                      </button>
                    </div>

                    {loadingMessages ? (
                      <div className="text-center text-xs text-slate-600 py-6">
                        {t.common.loading}
                      </div>
                    ) : (
                      messages.map((msg, idx) => {
                        const isMine = firebaseUser?.uid === msg.authorUid;
                        const prevMsg = idx > 0 ? messages[idx - 1] : null;
                        const dayKey = getCalendarDayKey(msg.createdAt);
                        const prevDayKey = prevMsg ? getCalendarDayKey(prevMsg.createdAt) : '';
                        const showDateDivider = idx === 0 || dayKey !== prevDayKey;
                        const isSameSenderAsPrev =
                          !showDateDivider && prevMsg?.authorUid === msg.authorUid;
                        const isReadByPeer = isMine && !unreadMessageIdsByPeer.has(msg.messageId);
                        const bodyText = getMessageBodyText(msg);

                        return (
                          <React.Fragment key={msg.messageId}>
                            {showDateDivider && (
                              <div className="flex justify-center py-2.5">
                                <span className="px-3 py-1 rounded-lg bg-white/90 border border-slate-200/80 text-[11px] font-semibold text-slate-600 shadow-2xs">
                                  {formatDateDivider(
                                    msg.createdAt,
                                    lang,
                                    t.messaging.today,
                                    t.messaging.yesterday,
                                  )}
                                </span>
                              </div>
                            )}

                            <div
                              className={`flex flex-col ${
                                isMine ? 'items-end' : 'items-start'
                              } ${isSameSenderAsPrev ? 'pt-0.5' : 'pt-2'}`}
                            >
                              <div
                                className={`max-w-[85%] sm:max-w-[74%] px-3.5 py-2 text-sm leading-relaxed shadow-2xs break-words ${
                                  isMine
                                    ? 'bg-[#142B4A] text-white rounded-2xl rounded-br-xs'
                                    : 'bg-white border border-slate-200/80 text-[#0F172A] rounded-2xl rounded-bl-xs'
                                }`}
                              >
                                {!isMine && !isSameSenderAsPrev && (
                                  <div className="text-[11px] font-bold text-[#1D4ED8] mb-0.5">
                                    {msg.authorName}
                                  </div>
                                )}

                                <div className="whitespace-pre-line">{bodyText}</div>

                                <div
                                  className={`flex items-center justify-end gap-1 mt-1 text-[10px] tabular-nums ${
                                    isMine ? 'text-slate-300' : 'text-slate-500'
                                  }`}
                                >
                                  <span>{formatBubbleTime(msg.createdAt, lang)}</span>
                                  {isMine && (
                                    <CheckCheck
                                      className={`w-3.5 h-3.5 ${
                                        isReadByPeer ? 'text-[#38BDF8]' : 'text-slate-300/75'
                                      }`}
                                    />
                                  )}
                                </div>
                              </div>
                            </div>
                          </React.Fragment>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Bottom Chat Composer */}
                <form
                  onSubmit={handleSendReply}
                  className="px-3 sm:px-4 py-2.5 border-t border-slate-200 bg-white shrink-0 relative"
                >
                  <div className="flex items-end gap-2">
                    <div className="relative" ref={emojiContainerRef}>
                      <button
                        type="button"
                        onClick={() => setEmojiOpen((prev) => !prev)}
                        aria-label="Emoji"
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-600 hover:text-[#142B4A] hover:bg-slate-100 transition-colors"
                      >
                        <Smile className="w-5 h-5" />
                      </button>

                      {emojiOpen && (
                        <div className="absolute bottom-13 left-0 z-20 bg-white border border-slate-200 rounded-2xl shadow-xl p-2.5 grid grid-cols-6 gap-1 w-60">
                          {QUICK_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => handleInsertEmoji(emoji)}
                              className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-lg"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <textarea
                      ref={composerRef}
                      rows={1}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={t.messaging.replyPlaceholder}
                      maxLength={4000}
                      className="flex-1 px-3.5 py-2.5 text-sm bg-[#F8FAFC] border border-slate-300 rounded-2xl text-[#0F172A] focus:outline-none focus:border-[#2563EB] resize-none min-h-[44px] max-h-28"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (replyText.trim() && !sending) {
                            void handleSendReply(e);
                          }
                        }
                      }}
                    />

                    <button
                      type="submit"
                      disabled={sending || !replyText.trim()}
                      aria-label={t.messaging.sendReply}
                      className="min-w-[44px] min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-xl disabled:opacity-45 shrink-0 transition-colors"
                    >
                      <Send className="w-4 h-4" />
                      <span className="hidden sm:inline">{t.messaging.sendReply}</span>
                    </button>
                  </div>
                  <div className="hidden sm:block text-[10px] text-slate-400 mt-1 pl-12">
                    {t.messaging.composerHint}
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* E2EE Safety Code Verification Modal */}
      {safetyModalOpen && selectedConversation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
          onClick={() => setSafetyModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#F8FAFC]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-700" />
                <h3 className="font-display font-bold text-base text-[#142B4A]">
                  {t.messaging.safetyCodeTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSafetyModalOpen(false)}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                {t.messaging.safetyCodeSubtitle}
              </p>

              {loadingSafety ? (
                <div className="text-xs text-slate-600 py-4 text-center">{t.common.loading}</div>
              ) : (
                <>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      {activeOtherName}
                    </div>
                    <div className="font-mono text-lg font-bold tracking-widest text-[#142B4A] select-all">
                      {safetyInfo?.safetyCode ||
                        (lang === 'fr'
                          ? 'En attente de la clé du correspondant'
                          : 'Waiting for recipient key')}
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-3 bg-white border border-slate-200 rounded-xl">
                      <div className="font-semibold text-slate-600">{t.messaging.myFingerprint}</div>
                      <div className="font-mono text-[11px] text-[#142B4A] break-all mt-0.5">
                        {safetyInfo?.myFingerprint || '—'}
                      </div>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-xl">
                      <div className="font-semibold text-slate-600">
                        {t.messaging.peerFingerprint}
                      </div>
                      <div className="font-mono text-[11px] text-[#142B4A] break-all mt-0.5">
                        {safetyInfo?.peerFingerprint ||
                          (lang === 'fr'
                            ? 'Activée dès la prochaine connexion du destinataire'
                            : 'Activated on recipient next sign-in')}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
