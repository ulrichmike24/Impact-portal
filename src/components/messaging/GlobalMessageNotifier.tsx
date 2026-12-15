import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock, MessageSquare, Send, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  ensureUserMessagingKeys,
  getCachedNotificationPrefs,
  type NotificationSoundPrefs,
} from '../../services/messaging/e2eeService';
import {
  getConversationPreviewText,
  getCounterpartyName,
  getUnreadCountForUser,
  subscribeMyConversations,
} from '../../services/messaging/messagingService';
import type { Conversation } from '../../types/domain';
import { getPrimaryDashboardPath } from '../../utils/accountRouting';
import { getInitials } from '../../utils/helpers';
import {
  attachAudioUnlockListeners,
  playMessageNotificationSound,
} from '../../utils/notificationSound';

interface FloatingAlert {
  id: string;
  conversationId: string;
  senderName: string;
  subject: string;
  previewText: string;
  unreadCount: number;
  receivedAt: number;
  isEncrypted: boolean;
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

const AUTO_DISMISS_MS = 7500;
const MAX_VISIBLE_ALERTS = 3;

export const GlobalMessageNotifier: React.FC = () => {
  const { firebaseUser, userAccount } = useAuth();
  const { lang } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  const [alerts, setAlerts] = useState<FloatingAlert[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const prefsRef = useRef<NotificationSoundPrefs>({
    soundEnabled: true,
    floatingAlertsEnabled: true,
  });
  const locationRef = useRef({ pathname: location.pathname, search: location.search });
  locationRef.current = { pathname: location.pathname, search: location.search };

  const baselineLoadedRef = useRef(false);
  const seenUpdatedAtRef = useRef<Map<string, number>>(new Map());
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissAlert = useCallback((conversationId: string) => {
    const existingTimer = timersRef.current.get(conversationId);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(conversationId);
    }
    setAlerts((prev) => prev.filter((item) => item.conversationId !== conversationId));
  }, []);

  const scheduleDismiss = useCallback(
    (conversationId: string) => {
      const existing = timersRef.current.get(conversationId);
      if (existing) window.clearTimeout(existing);
      const timerId = window.setTimeout(() => {
        dismissAlert(conversationId);
      }, AUTO_DISMISS_MS);
      timersRef.current.set(conversationId, timerId);
    },
    [dismissAlert],
  );

  useEffect(() => {
    const detach = attachAudioUnlockListeners();
    return () => {
      detach();
    };
  }, []);

  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid) {
      baselineLoadedRef.current = false;
      seenUpdatedAtRef.current.clear();
      setAlerts([]);
      return;
    }

    prefsRef.current = getCachedNotificationPrefs(uid);
    let active = true;
    void ensureUserMessagingKeys(uid)
      .then((identity) => {
        if (!active) return;
        prefsRef.current = {
          soundEnabled: identity.soundEnabled,
          floatingAlertsEnabled: identity.floatingAlertsEnabled,
        };
      })
      .catch(() => undefined);

    const onPrefsUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ uid?: string; soundEnabled?: boolean; floatingAlertsEnabled?: boolean }>).detail;
      if (!detail || detail.uid !== uid) return;
      prefsRef.current = {
        soundEnabled: detail.soundEnabled !== false,
        floatingAlertsEnabled: detail.floatingAlertsEnabled !== false,
      };
    };

    window.addEventListener('ic:messaging-prefs-updated', onPrefsUpdated);
    return () => {
      active = false;
      window.removeEventListener('ic:messaging-prefs-updated', onPrefsUpdated);
    };
  }, [firebaseUser?.uid]);

  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid) return;

    baselineLoadedRef.current = false;
    seenUpdatedAtRef.current.clear();

    const unsubscribe = subscribeMyConversations(
      uid,
      (list: Conversation[]) => {
        if (!baselineLoadedRef.current) {
          baselineLoadedRef.current = true;
          list.forEach((conv) => {
            seenUpdatedAtRef.current.set(conv.conversationId, getTimestampMillis(conv.updatedAt));
          });
          return;
        }

        const currentLoc = locationRef.current;
        const isOnMessagesPage = currentLoc.pathname.endsWith('/messages');
        const activeCid = isOnMessagesPage
          ? new URLSearchParams(currentLoc.search).get('cid') || ''
          : '';
        const isPageVisible =
          typeof document === 'undefined' || document.visibilityState === 'visible';

        let playedSoundThisBatch = false;

        list.forEach((conv) => {
          const prevTs = seenUpdatedAtRef.current.get(conv.conversationId);
          const nextTs = getTimestampMillis(conv.updatedAt);
          const isNewThread = prevTs === undefined;
          const isUpdatedThread = prevTs !== undefined && nextTs > prevTs;

          seenUpdatedAtRef.current.set(conv.conversationId, nextTs);

          if (!isNewThread && !isUpdatedThread) return;

          const unread = getUnreadCountForUser(conv, uid);
          const sentByOther = conv.lastMessageSenderUid !== uid;
          if (!sentByOther || unread <= 0) return;

          const viewingThisConversation =
            isOnMessagesPage && activeCid === conv.conversationId && isPageVisible;
          if (viewingThisConversation) return;

          if (prefsRef.current.soundEnabled && !playedSoundThisBatch) {
            playedSoundThisBatch = true;
            void playMessageNotificationSound();
          }

          if (prefsRef.current.floatingAlertsEnabled) {
            const senderName = getCounterpartyName(conv, uid);
            const previewText = getConversationPreviewText(conv);
            const alertItem: FloatingAlert = {
              id: `${conv.conversationId}_${nextTs || Date.now()}`,
              conversationId: conv.conversationId,
              senderName,
              subject: conv.subject,
              previewText,
              unreadCount: unread,
              receivedAt: Date.now(),
              isEncrypted: Boolean(conv.isEncrypted),
            };

            setAlerts((prev) => {
              const withoutSame = prev.filter(
                (item) => item.conversationId !== conv.conversationId,
              );
              return [alertItem, ...withoutSame].slice(0, MAX_VISIBLE_ALERTS);
            });
            scheduleDismiss(conv.conversationId);
          }
        });
      },
      () => undefined,
    );

    return () => {
      unsubscribe();
      timersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      timersRef.current.clear();
    };
  }, [firebaseUser?.uid, scheduleDismiss]);

  useEffect(() => {
    if (!location.pathname.endsWith('/messages')) return;
    const activeCid = new URLSearchParams(location.search).get('cid');
    if (activeCid) {
      dismissAlert(activeCid);
    }
  }, [location.pathname, location.search, dismissAlert]);

  if (!firebaseUser || alerts.length === 0) return null;

  const messagesBasePath = `${getPrimaryDashboardPath(userAccount?.profileTypes)}/messages`;

  const handleOpenConversation = (conversationId: string) => {
    dismissAlert(conversationId);
    navigate(`${messagesBasePath}?cid=${encodeURIComponent(conversationId)}`);
  };

  return (
    <div
      className="fixed top-16 sm:top-20 right-3 left-3 sm:left-auto sm:right-5 z-[60] sm:w-[372px] flex flex-col gap-2.5 pointer-events-none"
      role="region"
      aria-label={lang === 'fr' ? 'Notifications de messages' : 'Message notifications'}
    >
      {alerts.map((alert) => {
        const isPaused = hoveredId === alert.conversationId;
        return (
          <div
            key={alert.id}
            onMouseEnter={() => {
              setHoveredId(alert.conversationId);
              const existing = timersRef.current.get(alert.conversationId);
              if (existing) window.clearTimeout(existing);
            }}
            onMouseLeave={() => {
              setHoveredId(null);
              if (!isPaused) {
                scheduleDismiss(alert.conversationId);
              } else {
                scheduleDismiss(alert.conversationId);
              }
            }}
            className="pointer-events-auto bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden transition-all duration-200"
          >
            <div className="h-1 bg-[#142B4A]" />
            <div className="p-3.5 sm:p-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[#142B4A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {getInitials(alert.senderName)}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-display font-bold text-sm text-[#142B4A] truncate">
                        {alert.senderName}
                      </span>
                      {alert.isEncrypted && (
                        <Lock
                          className="w-3 h-3 text-emerald-700 shrink-0"
                          aria-label={lang === 'fr' ? 'Chiffré de bout en bout' : 'End-to-end encrypted'}
                        />
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 shrink-0 tabular-nums">
                      {lang === 'fr' ? 'À l’instant' : 'Just now'}
                    </span>
                  </div>

                  <div className="text-xs font-semibold text-[#1D4ED8] truncate mt-0.5">
                    {alert.subject}
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed line-clamp-2 mt-1">
                    {alert.previewText}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => dismissAlert(alert.conversationId)}
                  aria-label={lang === 'fr' ? 'Fermer la notification' : 'Dismiss notification'}
                  className="min-w-[32px] min-h-[32px] -mr-1 -mt-1 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <MessageSquare className="w-3.5 h-3.5 text-[#142B4A]" />
                  {alert.unreadCount}{' '}
                  {lang === 'fr'
                    ? alert.unreadCount > 1
                      ? 'messages non lus'
                      : 'message non lu'
                    : alert.unreadCount > 1
                    ? 'unread messages'
                    : 'unread message'}
                </span>

                <button
                  type="button"
                  onClick={() => handleOpenConversation(alert.conversationId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg transition-colors min-h-[34px]"
                >
                  <Send className="w-3 h-3" />
                  {lang === 'fr' ? 'Répondre' : 'Reply'}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
