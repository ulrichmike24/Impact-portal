import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { contactSchema } from '../../schemas/validation';
import { submitContactMessage } from '../../services/admin/adminService';
import { getUserErrorMessage, toAppException } from '../../utils/exceptions';

export const ContactPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { lang, t } = useLanguage();
  const [name, setName] = useState(firebaseUser?.displayName || '');
  const [email, setEmail] = useState(firebaseUser?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isAuthenticated = Boolean(firebaseUser);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) return;
    setError('');
    const parsed = contactSchema.safeParse({ name, email, subject, message });
    if (!parsed.success) {
      setError(toAppException(parsed.error).getUserMessage(lang));
      return;
    }
    setSubmitting(true);
    try {
      await submitContactMessage(parsed.data);
      setSent(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’envoyer votre message pour le moment.',
          'Unable to send your message right now.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-14 space-y-6 sm:space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#142B4A]">{t.nav.contact}</h1>
        <p className="text-sm text-slate-700 mt-1">
          {lang === 'fr'
            ? 'Une question sur la vérification, les partenariats ou le support technique ? Écrivez-nous.'
            : 'Questions about verification, partnerships, or support? Send our team a message.'}
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8">
        {!isAuthenticated ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 leading-relaxed">
              {lang === 'fr'
                ? 'Connectez-vous ou créez un compte avant d’écrire à l’équipe.'
                : 'Sign in or create an account before contacting the team.'}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/login"
                className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg min-h-[44px]"
              >
                {t.nav.login}
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-[#142B4A] border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[44px]"
              >
                {t.nav.register}
              </Link>
            </div>
          </div>
        ) : sent ? (
          <div className="flex items-center gap-3 text-emerald-800 text-sm font-medium">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>
              {lang === 'fr'
                ? 'Message envoyé avec succès. Notre équipe vous répondra sous peu.'
                : 'Message sent successfully. Our team will follow up shortly.'}
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Nom complet' : 'Full name'}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.auth.email}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Objet' : 'Subject'}
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">Message</label>
              <textarea
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            {error && <div className="text-xs font-medium text-red-700">{error}</div>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg disabled:opacity-60 min-h-[44px]"
            >
              {submitting ? t.common.loading : t.common.submit}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
