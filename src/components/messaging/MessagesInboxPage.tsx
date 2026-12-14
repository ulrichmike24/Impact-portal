import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  MessageSquare,
  Send,
  Archive,
  RotateCcw,
  ArrowLeft,
  ExternalLink,
  Search,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import {
  fetchConversationMessages,
  fetchMyConversations,
  getCounterpartyName,
  getUnreadCountForUser,
  markConversationRead,
  sendMessageReply,
  toggleConversationStatus,
} from '../../services/messaging/messagingService';
import { directMessageSchema } from '../../schemas/validation';
import type { Conversation, DirectMessage } from '../../types/domain';
import { formatFirestoreDate } from '../../utils/helpers';
import { getUserErrorMessage, toAppException } from '../../utils/exceptions';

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

  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'archived'>('all');
  const [threadSearch, setThreadSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const loadConversations = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingThreads(true);
    try {
      const list = await fetchMyConversations(firebaseUser.uid);
      setConversations(list);
      const paramCid = searchParams.get('cid');
      if (paramCid && list.some((c) => c.conversationId === paramCid)) {
        setSelectedId(paramCid);
      } else if (!selectedIdRef.current && list.length > 0 && window.innerWidth >= 1024) {
        setSelectedId(list[0].conversationId);
      }
    } catch (err) {
      showToast(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de charger vos conversations.',
          'Unable to load your conversations.',
        ),
        'error',
      );
    } finally {
      setLoadingThreads(false);
    }
  }, [firebaseUser, searchParams, lang, showToast]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.conversationId === selectedId) || null,
    [conversations, selectedId],
  );

  useEffect(() => {
    if (!firebaseUser || !selectedConversation) {
      setMessages([]);
      return;
    }

    let active = true;
    const loadThread = async () => {
      setLoadingMessages(true);
      try {
        const list = await fetchConversationMessages(selectedConversation.conversationId);
        if (!active) return;
        setMessages(list);
        const unread = getUnreadCountForUser(selectedConversation, firebaseUser.uid);
        if (unread > 0) {
          await markConversationRead(selectedConversation, firebaseUser.uid);
          if (!active) return;
          setConversations((prev) =>
            prev.map((c) => {
              if (c.conversationId !== selectedConversation.conversationId) return c;
              return c.senderUid === firebaseUser.uid
                ? { ...c, unreadBySender: 0 }
                : { ...c, unreadByRecipient: 0 };
            }),
          );
        }
      } catch (err) {
        if (active) {
          showToast(
            getUserErrorMessage(
              err,
              lang,
              'Impossible de charger les messages de cette conversation.',
              'Unable to load conversation messages.',
            ),
            'error',
          );
        }
      } finally {
        if (active) setLoadingMessages(false);
      }
    };
    void loadThread();
    return () => {
      active = false;
    };
  }, [firebaseUser, selectedConversation, lang, showToast]);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length]);

  const filteredConversations = useMemo(() => {
    return conversations.filter((conv) => {
      if (statusFilter === 'open' && conv.status !== 'open') return false;
      if (statusFilter === 'archived' && conv.status !== 'archived') return false;
      if (threadSearch.trim() && firebaseUser) {
        const needle = threadSearch.trim().toLowerCase();
        const otherName = getCounterpartyName(conv, firebaseUser.uid).toLowerCase();
        const hay = `${conv.subject} ${otherName} ${conv.lastMessagePreview} ${conv.contextTitle || ''}`.toLowerCase();
        return hay.includes(needle);
      }
      return true;
    });
  }, [conversations, statusFilter, threadSearch, firebaseUser]);

  const authorName = userAccount
    ? `${userAccount.firstName} ${userAccount.lastName}`.trim()
    : firebaseUser?.displayName || firebaseUser?.email || 'Membre Impact Connect';

  const handleSelectThread = (cid: string) => {
    setSelectedId(cid);
    setSearchParams({ cid }, { replace: true });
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
      const sent = await sendMessageReply({
        conversation: selectedConversation,
        authorUid: firebaseUser.uid,
        authorName,
        body: parsed.data.body,
      });
      setMessages((prev) => [...prev, sent]);
      setReplyText('');
      setConversations((prev) => {
        const updated = prev.map((c) => {
          if (c.conversationId !== selectedConversation.conversationId) return c;
          const isSender = c.senderUid === firebaseUser.uid;
          return {
            ...c,
            lastMessagePreview: parsed.data.body.slice(0, 300),
            lastMessageSenderUid: firebaseUser.uid,
            unreadBySender: isSender ? 0 : (c.unreadBySender || 0) + 1,
            unreadByRecipient: isSender ? (c.unreadByRecipient || 0) + 1 : 0,
            status: 'open' as const,
            updatedAt: new Date(),
          };
        });
        return updated;
      });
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
      setConversations((prev) =>
        prev.map((c) =>
          c.conversationId === selectedConversation.conversationId ? { ...c, status: nextStatus } : c,
        ),
      );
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
            {t.messaging.inboxTitle}
          </h1>
          <p className="text-sm text-slate-700 mt-1">{t.messaging.inboxSubtitle}</p>
        </div>
        {totalUnread > 0 && (
          <div className="text-xs font-semibold text-[#1D4ED8] tabular-nums">
            {totalUnread} {t.messaging.unreadBadge}
          </div>
        )}
      </div>

      {conversations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="font-display font-semibold text-base text-[#142B4A]">
            {t.messaging.emptyInbox}
          </div>
          <p className="text-sm text-slate-700 max-w-md mx-auto">{t.messaging.emptyInboxHint}</p>
          <div className="pt-2 flex flex-wrap justify-center gap-2">
            <Link
              to="/professionals"
              className="px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68]"
            >
              {t.nav.professionals}
            </Link>
            <Link
              to="/services"
              className="px-4 py-2 text-xs font-semibold border border-slate-300 text-[#142B4A] rounded-lg hover:bg-slate-50"
            >
              {t.nav.services}
            </Link>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
          {/* Thread List */}
          <div
            className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col ${
              selectedConversation ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="p-3 border-b border-slate-200 space-y-2.5 bg-[#F8FAFC]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                  placeholder={t.directories.search}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div className="flex items-center gap-1">
                {(['all', 'open', 'archived'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`flex-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      statusFilter === tab
                        ? 'bg-[#142B4A] text-white'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {tab === 'all'
                      ? t.messaging.allThreads
                      : tab === 'open'
                      ? t.messaging.openThreads
                      : t.messaging.archivedThreads}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[520px]">
              {filteredConversations.length === 0 ? (
                <div className="p-6 text-xs text-slate-600 text-center">{t.common.noData}</div>
              ) : (
                filteredConversations.map((conv) => {
                  const isActive = selectedId === conv.conversationId;
                  const unread = firebaseUser ? getUnreadCountForUser(conv, firebaseUser.uid) : 0;
                  const otherName = firebaseUser
                    ? getCounterpartyName(conv, firebaseUser.uid)
                    : conv.recipientName;
                  return (
                    <button
                      key={conv.conversationId}
                      type="button"
                      onClick={() => handleSelectThread(conv.conversationId)}
                      className={`w-full text-left p-4 transition-colors ${
                        isActive ? 'bg-[#2563EB]/8 border-l-2 border-l-[#2563EB]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-sm text-[#142B4A] truncate">
                          {otherName}
                        </span>
                        {unread > 0 && (
                          <span className="px-2 py-0.5 text-[11px] font-bold bg-[#2563EB] text-white rounded-md tabular-nums shrink-0">
                            {unread}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                        {conv.subject}
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-1 mt-1">
                        {conv.lastMessagePreview}
                      </p>
                      <div className="text-[11px] text-slate-500 mt-1.5 flex items-center justify-between gap-2">
                        <span>{t.messaging.types[conv.inquiryType]}</span>
                        <span>{formatFirestoreDate(conv.updatedAt, lang)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Thread View */}
          <div
            className={`lg:col-span-8 flex flex-col ${
              selectedConversation ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!selectedConversation ? (
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-600">
                {t.messaging.selectThread}
              </div>
            ) : (
              <>
                <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC]">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId('');
                        setSearchParams({}, { replace: true });
                      }}
                      className="lg:hidden p-1.5 rounded-lg border border-slate-300 bg-white text-[#142B4A]"
                      aria-label="Back to threads"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="font-display font-bold text-base text-[#142B4A] truncate">
                          {firebaseUser
                            ? getCounterpartyName(selectedConversation, firebaseUser.uid)
                            : selectedConversation.recipientName}
                        </h2>
                        {selectedConversation.status === 'archived' && (
                          <span className="text-[11px] font-semibold text-slate-600">
                            · {t.messaging.archivedBadge}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-700 truncate">
                        {selectedConversation.subject} ·{' '}
                        {t.messaging.types[selectedConversation.inquiryType]}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {getContextHref(selectedConversation) && (
                      <Link
                        to={getContextHref(selectedConversation)!}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white text-[#142B4A] rounded-lg hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {t.messaging.viewContext}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleToggleArchive}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50"
                    >
                      {selectedConversation.status === 'archived' ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          {t.messaging.reopen}
                        </>
                      ) : (
                        <>
                          <Archive className="w-3.5 h-3.5" />
                          {t.messaging.archive}
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Messages stream */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 max-h-[380px] bg-white">
                  {loadingMessages ? (
                    <div className="text-xs text-slate-600">{t.common.loading}</div>
                  ) : (
                    messages.map((msg) => {
                      const isMine = firebaseUser?.uid === msg.authorUid;
                      return (
                        <div
                          key={msg.messageId}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                              isMine
                                ? 'bg-[#142B4A] text-white'
                                : 'bg-[#F8FAFC] border border-slate-200 text-[#0F172A]'
                            }`}
                          >
                            {msg.body}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 px-1">
                            {msg.authorName} · {formatFirestoreDate(msg.createdAt, lang)}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Reply composer */}
                <form
                  onSubmit={handleSendReply}
                  className="p-3 sm:p-4 border-t border-slate-200 bg-[#F8FAFC] flex items-end gap-2"
                >
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={t.messaging.replyPlaceholder}
                    maxLength={4000}
                    className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl text-[#0F172A] focus:outline-none focus:border-[#2563EB] resize-none"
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
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-xl disabled:opacity-50 min-h-[42px] shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {t.messaging.sendReply}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
