import React, { useEffect, useState } from 'react';
import { Upload, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchMyProfiles,
  saveProfile,
  updateProfilePhoto,
  uploadProfileAvatar,
} from '../../services/profiles/profileService';
import { profileSchema } from '../../schemas/validation';
import type {
  AvailabilityType,
  EmploymentType,
  ProfileType,
  PublicProfile,
  VisibilityLevel,
} from '../../types/domain';
import { calculateProfileCompletion, generateId, isSafeImageUrl, slugify } from '../../utils/helpers';
import { SafeImage } from '../../components/common/SafeImage';
import { getUserErrorMessage, toAppException } from '../../utils/exceptions';

export const ProProfileEditPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { lang, t } = useLanguage();

  const [existing, setExisting] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState('');
  const [photoImportedNotice, setPhotoImportedNotice] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [headline, setHeadline] = useState('');
  const [biography, setBiography] = useState('');
  const [country, setCountry] = useState('Cameroun');
  const [city, setCity] = useState('Yaoundé');
  const [profession, setProfession] = useState('');
  const [industry, setIndustry] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [experienceYears, setExperienceYears] = useState(0);
  const [educationLevel, setEducationLevel] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState('');
  const [availability, setAvailability] = useState<AvailabilityType>('immediate');
  const [preferredEmploymentType, setPreferredEmploymentType] = useState<EmploymentType>('full_time');
  const [languagesText, setLanguagesText] = useState('Français');
  const [profileTypes, setProfileTypes] = useState<ProfileType[]>(['professional']);
  const [isChurchMember, setIsChurchMember] = useState(false);
  const [churchCommunity, setChurchCommunity] = useState('');
  const [website, setWebsite] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [github, setGithub] = useState('');
  const [visibility, setVisibility] = useState<VisibilityLevel>('public');
  const [contactVisibility, setContactVisibility] = useState<VisibilityLevel>('private');
  const [portfolioVisibility, setPortfolioVisibility] = useState<VisibilityLevel>('public');
  const [availabilityVisibility, setAvailabilityVisibility] = useState<VisibilityLevel>('public');
  const [publicEmail, setPublicEmail] = useState('');
  const [publicPhone, setPublicPhone] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('published');

  useEffect(() => {
    if (!firebaseUser) return;
    fetchMyProfiles(firebaseUser.uid)
      .then((list) => {
        const p = list[0];
        if (p) {
          setExisting(p);
          setDisplayName(p.displayName);
          setPhotoUrl(p.photoUrl || '');
          setHeadline(p.headline);
          setBiography(p.biography || '');
          setCountry(p.country);
          setCity(p.city);
          setProfession(p.profession || '');
          setIndustry(p.industry || '');
          setSpecialization(p.specialization || '');
          setExperienceYears(p.experienceYears ?? 0);
          setEducationLevel(p.educationLevel || '');
          setEmploymentStatus(p.employmentStatus || '');
          if (p.availability) setAvailability(p.availability);
          if (p.preferredEmploymentType) setPreferredEmploymentType(p.preferredEmploymentType);
          if (p.languages?.length) setLanguagesText(p.languages.join(', '));
          if (p.profileTypes?.length) setProfileTypes(p.profileTypes);
          setIsChurchMember(Boolean(p.isChurchMember));
          setChurchCommunity(p.churchCommunity || '');
          setWebsite(p.links?.website || '');
          setLinkedin(p.links?.linkedin || '');
          setGithub(p.links?.github || '');
          setVisibility(p.visibility);
          setContactVisibility(p.contactVisibility);
          setPortfolioVisibility(p.portfolioVisibility);
          setAvailabilityVisibility(p.availabilityVisibility);
          setPublicEmail(p.publicEmail || '');
          setPublicPhone(p.publicPhone || '');
          setStatus(p.status === 'published' ? 'published' : 'draft');
        } else {
          setDisplayName(firebaseUser.displayName || '');
          if (isSafeImageUrl(firebaseUser.photoURL || undefined)) {
            setPhotoUrl(firebaseUser.photoURL || '');
          }
        }
      })
      .catch((err) => {
        setErrorMsg(
          getUserErrorMessage(
            err,
            lang,
            'Impossible de charger votre profil pour le moment.',
            'Unable to load your profile right now.',
          ),
        );
      })
      .finally(() => setLoading(false));
  }, [firebaseUser, lang]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setPhotoUploadError('');
    setPhotoImportedNotice(false);
    setUploadingPhoto(true);
    try {
      const url = await uploadProfileAvatar(firebaseUser.uid, file);
      setPhotoUrl(url);
      if (existing) {
        await updateProfilePhoto(existing.profileId, url);
        setExisting((prev) => (prev ? { ...prev, photoUrl: url } : prev));
      }
      setPhotoImportedNotice(true);
    } catch (err) {
      setPhotoUploadError(
        getUserErrorMessage(
          err,
          lang,
          'Erreur lors de l’importation de l’image.',
          'Image upload error.',
        ),
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoUploadError('');
    setPhotoImportedNotice(false);
    setPhotoUrl('');
    if (existing) {
      try {
        await updateProfilePhoto(existing.profileId, '');
        setExisting((prev) => (prev ? { ...prev, photoUrl: '' } : prev));
      } catch (err) {
        setPhotoUploadError(
          getUserErrorMessage(
            err,
            lang,
            'Impossible de retirer la photo pour le moment.',
            'Unable to remove the photo right now.',
          ),
        );
      }
    }
  };

  const toggleType = (pt: ProfileType) => {
    setProfileTypes((prev) =>
      prev.includes(pt) ? (prev.length > 1 ? prev.filter((x) => x !== pt) : prev) : [...prev, pt],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setErrorMsg('');
    setSavedBanner(false);

    const parsed = profileSchema.safeParse({
      displayName,
      headline,
      biography,
      country,
      city,
      profession,
      industry,
      specialization,
      experienceYears,
      educationLevel,
      employmentStatus,
      availability,
      preferredEmploymentType,
      isChurchMember,
      churchCommunity,
      visibility,
      contactVisibility,
      portfolioVisibility,
      availabilityVisibility,
      publicEmail,
      publicPhone,
    });

    if (!parsed.success) {
      setErrorMsg(toAppException(parsed.error).getUserMessage(lang));
      return;
    }

    const trimmedPhoto = photoUrl.trim();
    if (trimmedPhoto && !isSafeImageUrl(trimmedPhoto)) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez importer une image valide (JPG, PNG, WebP, GIF) ou coller un lien https://.'
          : 'Please import a valid image file (JPG, PNG, WebP, GIF) or paste an https:// URL.',
      );
      return;
    }

    setSaving(true);
    try {
      const isNew = !existing;
      const pid = existing?.profileId || generateId('prof');
      const completionScore = calculateProfileCompletion({
        ...parsed.data,
        skillsList: existing?.skillsList || [],
      });
      const profilePayload = {
        ownerUid: firebaseUser.uid,
        slug: existing?.slug || `${slugify(displayName) || 'profil'}-${pid.slice(-5)}`,
        displayName: parsed.data.displayName,
        photoUrl: trimmedPhoto,
        headline: parsed.data.headline,
        biography: parsed.data.biography || '',
        profileTypes,
        country: parsed.data.country,
        city: parsed.data.city,
        profession: parsed.data.profession || '',
        industry: parsed.data.industry || '',
        specialization: parsed.data.specialization || '',
        experienceYears: Number(parsed.data.experienceYears || 0),
        educationLevel: parsed.data.educationLevel || '',
        employmentStatus: parsed.data.employmentStatus || '',
        availability,
        preferredEmploymentType,
        languages: languagesText
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean),
        skillsList: existing?.skillsList || [],
        servicesTags: existing?.servicesTags || [],
        isChurchMember,
        churchCommunity: isChurchMember ? churchCommunity : '',
        links: { website, linkedin, github },
        visibility,
        contactVisibility,
        portfolioVisibility,
        availabilityVisibility,
        publicEmail: contactVisibility === 'public' ? publicEmail.trim() : '',
        publicPhone: contactVisibility === 'public' ? publicPhone.trim() : '',
        status,
        completionScore,
      };
      await saveProfile(pid, profilePayload, isNew);
      setExisting((prev) => ({
        verified: prev?.verified ?? false,
        viewsCount: prev?.viewsCount ?? 0,
        createdAt: prev?.createdAt,
        updatedAt: prev?.updatedAt,
        ...profilePayload,
        profileId: pid,
      }));
      setSavedBanner(true);
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’enregistrer votre profil pour le moment.',
          'Unable to save your profile right now.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-sm font-medium text-slate-700">{t.common.loading}</div>;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
          {t.dashboard.editProfile}
        </h1>
        <p className="text-sm text-slate-700 mt-1">
          {lang === 'fr'
            ? 'Mettez à jour votre identité publique, vos spécialisations et vos réglages de visibilité.'
            : 'Update your public identity, career details, and visibility preferences.'}
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-6">
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <SafeImage
              src={photoUrl}
              alt={displayName || 'Avatar'}
              fallbackText={displayName || 'AP'}
              variant="avatar"
              className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-300"
            />
            <div className="w-full sm:flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg transition-colors min-h-[40px] ${
                    uploadingPhoto
                      ? 'bg-slate-100 text-slate-600 cursor-wait'
                      : 'cursor-pointer hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {uploadingPhoto
                      ? lang === 'fr'
                        ? 'Importation…'
                        : 'Uploading…'
                      : lang === 'fr'
                      ? 'Changer la photo'
                      : 'Upload photo'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    disabled={uploadingPhoto}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePhoto()}
                    className="px-2.5 py-2 text-xs font-semibold text-slate-700 hover:text-red-700"
                  >
                    {lang === 'fr' ? 'Retirer' : 'Remove'}
                  </button>
                )}
              </div>
              {photoUrl.startsWith('data:image/') ? (
                <div className="px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
                  {existing
                    ? lang === 'fr'
                      ? 'Photo importée et enregistrée sur votre profil.'
                      : 'Photo uploaded and saved to your profile.'
                    : lang === 'fr'
                    ? 'Image importée depuis votre appareil. Enregistrez le profil pour la publier.'
                    : 'Image imported from your device. Save your profile to publish it.'}
                </div>
              ) : (
                <input
                  type="text"
                  value={photoUrl}
                  onChange={(e) => {
                    setPhotoUrl(e.target.value);
                    setPhotoImportedNotice(false);
                    if (photoUploadError) setPhotoUploadError('');
                  }}
                  placeholder={
                    lang === 'fr'
                      ? 'Ou collez un lien image https://… (optionnel)'
                      : 'Or paste an https:// image URL (optional)'
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              )}
            </div>
          </div>
          {photoImportedNotice && !photoUrl.startsWith('data:image/') && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs font-medium text-emerald-900">
              {existing
                ? lang === 'fr'
                  ? 'Photo importée et enregistrée sur votre profil.'
                  : 'Photo uploaded and saved to your profile.'
                : lang === 'fr'
                ? 'Photo importée avec succès. Cliquez sur Enregistrer pour appliquer.'
                : 'Photo uploaded successfully. Click Save to apply.'}
            </div>
          )}
          {photoUploadError && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs font-medium text-red-800">
              {photoUploadError}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-800 mb-2">
            {t.directories.profileType}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {profileTypes
              .filter((pt) => pt !== 'church_member')
              .map((pt) => (
                <span
                  key={pt}
                  className="px-3 py-2 text-xs font-semibold rounded-lg bg-[#142B4A] text-white"
                >
                  {t.profileTypes[pt]}
                </span>
              ))}
            <button
              type="button"
              onClick={() => toggleType('church_member')}
              className={`px-3 py-2 text-xs font-semibold rounded-lg border min-h-[38px] ${
                profileTypes.includes('church_member')
                  ? 'bg-[#142B4A] text-white border-[#142B4A]'
                  : 'bg-white text-slate-800 border-slate-300'
              }`}
            >
              {t.profileTypes.church_member}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {lang === 'fr' ? 'Nom complet / Nom affiché' : 'Display name'}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {lang === 'fr' ? 'Titre professionnel' : 'Headline'}
            </label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {t.directories.country}
            </label>
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {t.directories.city}
            </label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {lang === 'fr' ? 'Profession' : 'Profession'}
            </label>
            <input
              type="text"
              value={profession}
              onChange={(e) => setProfession(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {t.directories.industry}
            </label>
            <input
              type="text"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {t.directories.minExperience}
            </label>
            <input
              type="number"
              min={0}
              max={70}
              value={experienceYears}
              onChange={(e) => setExperienceYears(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {t.directories.availability}
            </label>
            <select
              value={availability}
              onChange={(e) => setAvailability(e.target.value as AvailabilityType)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="immediate">{t.status.immediate}</option>
              <option value="within_1_month">{t.status.within_1_month}</option>
              <option value="within_3_months">{t.status.within_3_months}</option>
              <option value="open_to_offers">{t.status.open_to_offers}</option>
              <option value="not_available">{t.status.not_available}</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-800 mb-1">
            {lang === 'fr' ? 'Biographie' : 'Biography'}
          </label>
          <textarea
            rows={4}
            value={biography}
            onChange={(e) => setBiography(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="url"
            placeholder="Website https://..."
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="url"
            placeholder="LinkedIn https://..."
            value={linkedin}
            onChange={(e) => setLinkedin(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="url"
            placeholder="GitHub https://..."
            value={github}
            onChange={(e) => setGithub(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {lang === 'fr' ? 'Statut de publication' : 'Publication status'}
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'draft' | 'published')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="published">{t.status.published}</option>
              <option value="draft">{t.status.draft}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {lang === 'fr' ? 'Visibilité du profil' : 'Profile visibility'}
            </label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as VisibilityLevel)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="public">{t.common.public}</option>
              <option value="private">{t.common.private}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {lang === 'fr' ? 'Coordonnées' : 'Contact details'}
            </label>
            <select
              value={contactVisibility}
              onChange={(e) => setContactVisibility(e.target.value as VisibilityLevel)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="private">{t.common.private}</option>
              <option value="public">{t.common.public}</option>
            </select>
          </div>
        </div>

        {contactVisibility === 'public' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'E-mail professionnel public' : 'Public contact email'}
              </label>
              <input
                type="email"
                value={publicEmail}
                onChange={(e) => setPublicEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Téléphone professionnel public' : 'Public contact phone'}
              </label>
              <input
                type="tel"
                value={publicPhone}
                onChange={(e) => setPublicPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        )}

        <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={isChurchMember}
            onChange={(e) => setIsChurchMember(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300"
          />
          <span>{t.profileTypes.church_member}</span>
        </label>
        {isChurchMember && (
          <input
            type="text"
            placeholder={lang === 'fr' ? 'Nom de la communauté / église' : 'Church / Community name'}
            value={churchCommunity}
            onChange={(e) => setChurchCommunity(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        )}

        {errorMsg && <div className="text-xs font-medium text-red-700">{errorMsg}</div>}
        {savedBanner && (
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
            <CheckCircle2 className="w-4 h-4" />
            <span>{lang === 'fr' ? 'Profil mis à jour.' : 'Profile updated.'}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg disabled:opacity-60 transition-colors min-h-[44px]"
        >
          {saving ? (lang === 'fr' ? 'Enregistrement…' : 'Saving…') : t.common.save}
        </button>
      </form>
    </div>
  );
};
