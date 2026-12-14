import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Users, Building2, Globe } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { SafeImage } from '../../components/common/SafeImage';

export const AboutPage: React.FC = () => {
  const { lang, t } = useLanguage();

  const pillars =
    lang === 'fr'
      ? [
          {
            icon: Users,
            title: 'Identité professionnelle unifiée',
            desc: 'Un seul compte authentifié permet de présenter un parcours salarié ou freelance, une activité d’entrepreneur, une entreprise et un engagement communautaire.',
          },
          {
            icon: Building2,
            title: 'Recrutement structuré',
            desc: 'Les entreprises publient des offres ciblées, gèrent leurs équipes de recrutement et suivent chaque candidature selon un workflow transparent.',
          },
          {
            icon: ShieldCheck,
            title: 'Protection stricte des données',
            desc: 'Séparation stricte entre données privées (e-mail, téléphone, CV) et informations publiques validées par le propriétaire du profil.',
          },
          {
            icon: Globe,
            title: 'Portée internationale et communautaire',
            desc: 'Interface bilingue français/anglais conçue pour relier talents locaux, diaspora, entreprises et réseaux professionnels communautaires.',
          },
        ]
      : [
          {
            icon: Users,
            title: 'Unified Professional Identity',
            desc: 'One authenticated account supports career profiles, entrepreneurial ventures, company administration, and optional community affiliations.',
          },
          {
            icon: Building2,
            title: 'Structured Recruitment',
            desc: 'Companies publish opportunities, delegate team permissions, and track every application from receipt to hiring decision.',
          },
          {
            icon: ShieldCheck,
            title: 'Privacy-First Architecture',
            desc: 'Strict separation between private account PII/CVs and explicitly published public profile details enforced by security rules.',
          },
          {
            icon: Globe,
            title: 'International & Community Reach',
            desc: 'Bilingual French and English experience built for cross-border professionals, business founders, and community networks.',
          },
        ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-14 space-y-10 sm:space-y-12">
      <div className="space-y-4 max-w-3xl">
        <h1 className="text-2xl sm:text-4xl font-display font-bold text-[#142B4A]">
          {lang === 'fr'
            ? 'À propos d’Impact Connect'
            : 'About Impact Connect'}
        </h1>
        <p className="text-base text-slate-800 leading-relaxed">
          {lang === 'fr'
            ? 'Impact Connect est une plateforme de mise en relation professionnelle conçue pour valoriser les compétences vérifiées, soutenir l’entrepreneuriat et faciliter le recrutement éthique.'
            : 'Impact Connect is a professional network and business directory built to showcase verified skills, empower entrepreneurs, and streamline transparent recruitment.'}
        </p>
      </div>

      <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 aspect-16/9 max-h-[420px]">
        <SafeImage
          src="/src/assets/images/hero_network_portal_1796039473912.jpg"
          alt={
            lang === 'fr'
              ? 'Professionnels et dirigeants collaborant dans un espace de travail moderne'
              : 'Professionals and company leaders collaborating in a modern workspace'
          }
          fallbackText="Impact Connect"
          className="w-full h-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F1E36]/75 via-[#0F1E36]/15 to-transparent"
        />
        <div className="absolute bottom-0 inset-x-0 p-5 sm:p-7">
          <p className="text-xs font-medium text-[#FCD34D]">
            {lang === 'fr'
              ? 'Réseau International · Talents · Communautés'
              : 'International Network · Talent · Communities'}
          </p>
          <p className="text-base sm:text-lg font-display font-semibold text-white mt-0.5 max-w-2xl">
            {lang === 'fr'
              ? 'Relier les professionnels qualifiés, les entrepreneurs et les organisations à fort impact.'
              : 'Connecting qualified professionals, entrepreneurs, and high-impact organizations worldwide.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {pillars.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
              <Icon className="w-6 h-6 text-[#1D4ED8]" />
              <h2 className="font-display font-semibold text-lg text-[#142B4A]">{item.title}</h2>
              <p className="text-sm text-slate-700 leading-relaxed">{item.desc}</p>
            </div>
          );
        })}
      </div>

      <div className="bg-[#142B4A] text-white rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display font-semibold text-lg text-white">
            {lang === 'fr' ? 'Prêt à rejoindre le réseau ?' : 'Ready to join the network?'}
          </h3>
          <p className="text-sm text-slate-100 mt-1">
            {lang === 'fr'
              ? 'Créez votre profil en quelques étapes.'
              : 'Set up your verified profile in minutes.'}
          </p>
        </div>
        <Link
          to="/register"
          className="w-full sm:w-auto text-center px-5 py-3 text-sm font-semibold bg-[#D4A64A] text-[#142B4A] rounded-lg whitespace-nowrap"
        >
          {t.nav.register}
        </Link>
      </div>
    </div>
  );
};
