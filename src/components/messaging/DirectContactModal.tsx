import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, Send, CheckCircle2, MessageSquare, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import { inquirySchema } from '../../schemas/validation';
import { startOrSendInquiry } from '../../services/messaging/messagingService';
import { getPrimaryDashboardPath } from '../../utils/accountRouting';
import type { ConversationContextType, InquiryType } from '../../types/domain';
import { getUserErrorMessage, toAppException } from '../../utils/exceptions';

export interface DirectContactTarget {
  recipientUid: string;
  recipientName: string;
  contextType: ConversationContextType;
  contextId?: string;
  contextTitle?: string;
  defaultInquiryType?: InquiryType;
  defaultSubject?: string;
}

export const DirectContactModal: React.FC<{
  target: DirectContactTarget | null;
  onClose: () => void;
}> = ({ target, onClose }) => {
  const { firebaseUser, userAccount } = useAuth();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();

  const [inquiryType, setInquiryType] = useState<InquiryType>('mission');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentConversationId, setSentConversationId] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setInquiryType(target.defaultInquiryType || 'mission');
    setSubject(target.defaultSubject || (target.contextTitle ? `${target.contextTitle}` : ''));
    setMessage('');
    setError('');
    setSentConversationId(null);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const isAuthenticated = Boolean(firebaseUser);
  const cleanRecipientUid = (target.recipientUid || '').trim();
  const hasValidRecipient = /^[a-zA-Z0-9_-]{1,128}$/.test(cleanRecipientUid);
  const isSelf = Boolean(firebaseUser && firebaseUser.uid === cleanRecipientUid);
  const messagesPath = `${getPrimaryDashboardPath(userAccount?.profileTypes)}/messages`;

  const senderName = userAccount
    ? `${userAccount.firstName} ${userAccount.lastName}`.trim()
    : firebaseUser?.displayName || firebaseUser?.email || 'Membre Impact Connect';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || isSelf || !hasValidRecipient) return;
    setError('');

    const parsed = inquirySchema.safeParse({
      subject,
      inquiryType,
      message,
    });

    if (!parsed.success) {
      setError(toAppException(parsed.error).getUserMessage(lang));
      return;
    }

    setSubmitting(true);
    try {
      const cid = await startOrSendInquiry({
        senderUid: firebaseUser.uid,
        senderName,
        recipientUid: cleanRecipientUid,
        recipientName: target.recipientName,
        subject: parsed.data.subject,
        inquiryType: parsed.data.inquiryType,
        contextType: target.contextType,
        contextId: target.contextId,
        contextTitle: target.contextTitle,
        message: parsed.data.message,
      });
      setSentConversationId(cid);
      showToast(t.messaging.sentToast, 'success');
    } catch (err) {
      setError(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’envoyer le message pour le moment.',
          'Failed to send message right now.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="direct-contact-modal-title"
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#F8FAFC]">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 text-[#1D4ED8] shrink-0" />
            <h2
              id="direct-contact-modal-title"
              className="text-base font-display font-bold text-[#142B4A] truncate"
            >
              {t.messaging.modalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-slate-600">{t.messaging.recipientLabel} : </span>
              <strong className="text-[#142B4A]">{target.recipientName}</strong>
            </div>
            {target.contextTitle && (
              <div className="text-slate-600 truncate max-w-full">
                {t.messaging.contexts[target.contextType]} · {target.contextTitle}
              </div>
            )}
          </div>

          {!isAuthenticated ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <p className="text-sm text-slate-800">{t.messaging.signInPrompt}</p>
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  onClick={onClose}
                  className="inline-flex items-center justify-center px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68] min-h-[44px]"
                >
                  {t.nav.login}
                </Link>
                <Link
                  to="/register"
                  onClick={onClose}
                  className="inline-flex items-center justify-center px-4 py-2.5 text-xs font-semibold border border-slate-300 bg-white text-[#142B4A] rounded-lg hover:bg-slate-50 min-h-[44px]"
                >
                  {t.nav.register}
                </Link>
              </div>
            </div>
          ) : !hasValidRecipient ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900">
              {lang === 'fr'
                ? 'Ce destinataire ne dispose pas encore d’un compte de messagerie actif.'
                : 'This recipient does not have an active messaging account yet.'}
            </div>
          ) : isSelf ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900">
              {t.messaging.cannotMessageSelf}
            </div>
          ) : sentConversationId ? (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-sm text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">{t.messaging.sentToast}</div>
                  <p className="text-xs text-emerald-800 mt-1">
                    {lang === 'fr'
                      ? 'Vous pouvez suivre la réponse directement dans votre messagerie.'
                      : 'You can track replies directly from your workspace inbox.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 min-h-[44px]"
                >
                  {t.common.close}
                </button>
                <Link
                  to={`${messagesPath}?cid=${sentConversationId}`}
                  onClick={onClose}
                  className="inline-flex items-center px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68] min-h-[44px]"
                >
                  {lang === 'fr' ? 'Ouvrir la conversation' : 'Open conversation'}
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.messaging.inquiryTypeLabel}
                </label>
                <select
                  value={inquiryType}
                  onChange={(e) => setInquiryType(e.target.value as InquiryType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#2563EB] min-h-[44px]"
                >
                  <option value="recruitment">{t.messaging.types.recruitment}</option>
                  <option value="mission">{t.messaging.types.mission}</option>
                  <option value="advisory">{t.messaging.types.advisory}</option>
                  <option value="partnership">{t.messaging.types.partnership}</option>
                  <option value="general">{t.messaging.types.general}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.messaging.subjectLabel} *
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={t.messaging.subjectPlaceholder}
                  maxLength={180}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB] min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.messaging.messageLabel} *
                </label>
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={t.messaging.messagePlaceholder}
                  maxLength={4000}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              {error && <div className="text-xs font-medium text-red-700">{error}</div>}

              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-50/80 border border-emerald-200/80 text-xs text-emerald-900">
                <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>
                  {lang === 'fr'
                    ? 'Échange chiffré de bout en bout : seuls vous et le destinataire pourrez lire ce message.'
                    : 'End-to-end encrypted: only you and the recipient can read this message.'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 min-h-[44px]"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg disabled:opacity-60 min-h-[44px]"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submitting ? t.common.loading : t.messaging.sendButton}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
