import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchMyProfiles,
  fetchMyProjects,
  savePortfolioProject,
  deletePortfolioProject,
  fetchMyServices,
  saveServiceOffering,
  deleteServiceOffering,
  uploadProjectImage,
} from '../../services/profiles/profileService';
import type { PortfolioProject, PublicProfile, ServiceOffering } from '../../types/domain';
import { generateId, isSafeImageUrl } from '../../utils/helpers';
import { SafeImage } from '../../components/common/SafeImage';
import { getUserErrorMessage } from '../../utils/exceptions';

export const ProPortfolioServicesPage: React.FC<{
  mode: 'portfolio' | 'services';
}> = ({ mode }) => {
  const { firebaseUser } = useAuth();
  const { lang, t } = useLanguage();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [services, setServices] = useState<ServiceOffering[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [imgUploadError, setImgUploadError] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Project form
  const [projTitle, setProjTitle] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projTech, setProjTech] = useState('');
  const [projClient, setProjClient] = useState('');
  const [projUrl, setProjUrl] = useState('');
  const [projImageUrl, setProjImageUrl] = useState('');

  // Service form
  const [srvTitle, setSrvTitle] = useState('');
  const [srvCat, setSrvCat] = useState('Conseil & Stratégie');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvPricing, setSrvPricing] = useState('');

  useEffect(() => {
    if (!firebaseUser) return;
    Promise.all([
      fetchMyProfiles(firebaseUser.uid),
      fetchMyProjects(firebaseUser.uid),
      fetchMyServices(firebaseUser.uid),
    ])
      .then(([profs, projs, srvs]) => {
        setProfile(profs[0] || null);
        setProjects(projs);
        setServices(srvs);
      })
      .catch((err) => {
        setErrorMsg(
          getUserErrorMessage(
            err,
            lang,
            'Impossible de charger vos réalisations et services.',
            'Unable to load your projects and services.',
          ),
        );
      })
      .finally(() => setLoading(false));
  }, [firebaseUser, lang]);

  const handleUploadProjImg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setImgUploadError('');
    setUploadingImg(true);
    try {
      const url = await uploadProjectImage(firebaseUser.uid, 'portfolio_item', file);
      setProjImageUrl(url);
    } catch (err) {
      setImgUploadError(
        getUserErrorMessage(
          err,
          lang,
          'Échec de l’importation de l’image.',
          'Image upload failed.',
        ),
      );
    } finally {
      setUploadingImg(false);
    }
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (projTitle.trim().length < 2 || projDesc.trim().length < 10) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez saisir un titre (min. 2 caractères) et une description (min. 10 caractères).'
          : 'Please enter a title (min. 2 characters) and description (min. 10 characters).',
      );
      return;
    }
    setErrorMsg('');
    const trimmedImg = projImageUrl.trim();
    if (trimmedImg && !isSafeImageUrl(trimmedImg)) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez importer une image valide (JPG, PNG, WebP, GIF) ou coller un lien https://.'
          : 'Please import a valid image file (JPG, PNG, WebP, GIF) or paste an https:// URL.',
      );
      return;
    }
    setBusy(true);
    try {
      const id = generateId('proj');
      await savePortfolioProject(
        id,
        {
          ownerUid: firebaseUser.uid,
          profileId: profile?.profileId,
          title: projTitle.trim(),
          description: projDesc.trim(),
          imageUrls: trimmedImg ? [trimmedImg] : [],
          externalUrl: projUrl.trim(),
          technologies: projTech
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
          skillsUsed: [],
          clientName: projClient.trim(),
          contribution: '',
          visibility: 'public',
          status: 'published',
        },
        true,
      );
      setProjTitle('');
      setProjDesc('');
      setProjTech('');
      setProjClient('');
      setProjUrl('');
      setProjImageUrl('');
      setProjects(await fetchMyProjects(firebaseUser.uid));
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de publier ce projet.',
          'Unable to publish this project.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (srvTitle.trim().length < 2 || srvDesc.trim().length < 10) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez saisir un intitulé (min. 2 caractères) et une description (min. 10 caractères).'
          : 'Please enter a service title (min. 2 characters) and description (min. 10 characters).',
      );
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      const id = generateId('srv');
      await saveServiceOffering(
        id,
        {
          ownerUid: firebaseUser.uid,
          profileId: profile?.profileId,
          providerName: profile?.displayName || firebaseUser.displayName || 'Prestataire',
          title: srvTitle.trim(),
          category: srvCat.trim(),
          description: srvDesc.trim(),
          pricingModel: srvPricing.trim(),
          country: profile?.country || '',
          city: profile?.city || '',
          visibility: 'public',
          status: 'published',
        },
        true,
      );
      setSrvTitle('');
      setSrvDesc('');
      setSrvPricing('');
      setServices(await fetchMyServices(firebaseUser.uid));
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de publier ce service.',
          'Unable to publish this service.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="text-sm font-medium text-slate-700">{t.common.loading}</div>;

  return (
    <div className="max-w-4xl space-y-6">
      {mode === 'portfolio' ? (
        <>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.portfolio}</h1>
          <form onSubmit={handleAddProject} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Titre du projet' : 'Project title'}
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Technologies (virgules)' : 'Technologies (comma-separated)'}
                value={projTech}
                onChange={(e) => setProjTech(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Client / Organisation' : 'Client'}
                value={projClient}
                onChange={(e) => setProjClient(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="url"
                placeholder="https://..."
                value={projUrl}
                onChange={(e) => setProjUrl(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <textarea
              rows={3}
              placeholder={lang === 'fr' ? 'Description détaillée (min 10 caractères)…' : 'Detailed description…'}
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
                <label
                  className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold border border-slate-300 rounded-lg transition-colors min-h-[40px] ${
                    uploadingImg
                      ? 'bg-slate-100 text-slate-600 cursor-wait'
                      : 'cursor-pointer hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {uploadingImg
                      ? lang === 'fr'
                        ? 'Importation…'
                        : 'Uploading…'
                      : projImageUrl
                      ? lang === 'fr'
                        ? 'Image ajoutée'
                        : 'Image ready'
                      : lang === 'fr'
                      ? 'Importer image'
                      : 'Upload image'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    disabled={uploadingImg}
                    onChange={handleUploadProjImg}
                    className="hidden"
                  />
                </label>
                {projImageUrl.startsWith('data:image/') ? (
                  <div className="w-full sm:flex-1 flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <span>
                      {lang === 'fr' ? 'Image importée depuis votre appareil' : 'Image imported from device'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setProjImageUrl('')}
                      className="font-semibold text-red-700 hover:underline shrink-0"
                    >
                      {lang === 'fr' ? 'Retirer' : 'Remove'}
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    value={projImageUrl}
                    onChange={(e) => {
                      setProjImageUrl(e.target.value);
                      if (imgUploadError) setImgUploadError('');
                    }}
                    placeholder={
                      lang === 'fr'
                        ? 'Ou lien image https://… (optionnel)'
                        : 'Or https:// image URL (optional)'
                    }
                    className="w-full sm:flex-1 sm:min-w-[200px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg disabled:opacity-60 transition-colors min-h-[40px]"
                >
                  <Plus className="w-4 h-4" />
                  {busy
                    ? lang === 'fr'
                      ? 'Publication…'
                      : 'Publishing…'
                    : lang === 'fr'
                    ? 'Publier le projet'
                    : 'Publish project'}
                </button>
              </div>
              {projImageUrl && isSafeImageUrl(projImageUrl) && (
                <div className="w-36 aspect-4/3 rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                  <SafeImage
                    src={projImageUrl}
                    alt={projTitle || 'Preview'}
                    fallbackText={projTitle || 'Projet'}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              {imgUploadError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs font-medium text-red-800">
                  {imgUploadError}
                </div>
              )}
              {errorMsg && (
                <div className="text-xs font-medium text-red-700">{errorMsg}</div>
              )}
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {projects.map((p) => (
              <div key={p.projectId} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                {p.imageUrls?.[0] && (
                  <div className="aspect-4/3 bg-slate-100">
                    <SafeImage
                      src={p.imageUrls[0]}
                      alt={p.title}
                      fallbackText={p.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-display font-semibold text-base text-[#0F172A]">{p.title}</h3>
                    <p className="text-xs text-slate-700 mt-1 line-clamp-3">{p.description}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs font-medium text-slate-700">
                    <span className="truncate">{p.technologies.join(' · ')}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg('');
                        try {
                          await deletePortfolioProject(p.projectId);
                          setProjects((prev) => prev.filter((x) => x.projectId !== p.projectId));
                        } catch (err) {
                          setErrorMsg(
                            getUserErrorMessage(
                              err,
                              lang,
                              'Impossible de supprimer ce projet.',
                              'Unable to delete this project.',
                            ),
                          );
                        }
                      }}
                      className="text-slate-600 hover:text-red-700 p-1 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.services}</h1>
          <form onSubmit={handleAddService} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Intitulé du service' : 'Service title'}
                value={srvTitle}
                onChange={(e) => setSrvTitle(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Catégorie' : 'Category'}
                value={srvCat}
                onChange={(e) => setSrvCat(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Tarification indicative' : 'Pricing model'}
                value={srvPricing}
                onChange={(e) => setSrvPricing(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <textarea
              rows={3}
              placeholder={lang === 'fr' ? 'Description de votre offre de service…' : 'Service description…'}
              value={srvDesc}
              onChange={(e) => setSrvDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              {lang === 'fr' ? 'Publier le service' : 'Publish service'}
            </button>
            {errorMsg && (
              <div className="text-xs font-medium text-red-700">{errorMsg}</div>
            )}
          </form>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {services.length === 0 ? (
              <div className="p-6 text-sm text-slate-700">{t.common.noData}</div>
            ) : (
              services.map((s) => (
                <div key={s.serviceId} className="p-4 sm:p-5 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-[#1D4ED8]">{s.category}</div>
                    <div className="font-semibold text-sm text-[#0F172A]">{s.title}</div>
                    <p className="text-xs text-slate-700 mt-1">{s.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setErrorMsg('');
                      try {
                        await deleteServiceOffering(s.serviceId);
                        setServices((prev) => prev.filter((x) => x.serviceId !== s.serviceId));
                      } catch (err) {
                        setErrorMsg(
                          getUserErrorMessage(
                            err,
                            lang,
                            'Impossible de supprimer ce service.',
                            'Unable to delete this service.',
                          ),
                        );
                      }
                    }}
                    className="text-slate-600 hover:text-red-700 p-1 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
