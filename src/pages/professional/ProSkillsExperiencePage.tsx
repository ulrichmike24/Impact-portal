import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchMyProfiles,
  fetchProfileSkills,
  upsertProfileSkill,
  deleteProfileSkill,
  fetchExperiences,
  upsertExperience,
  deleteExperience,
  fetchEducations,
  upsertEducation,
  deleteEducation,
  fetchCertifications,
  upsertCertification,
  deleteCertification,
  fetchMyProjects,
  syncProfileCompletionAndSkills,
} from '../../services/profiles/profileService';
import type {
  PublicProfile,
  ProfileSkill,
  ExperienceItem,
  EducationItem,
  CertificationItem,
  SkillLevel,
} from '../../types/domain';
import { calculateProfileCompletion, generateId } from '../../utils/helpers';
import { getUserErrorMessage } from '../../utils/exceptions';

export const ProSkillsExperiencePage: React.FC<{
  section: 'skills' | 'experience' | 'education';
}> = ({ section }) => {
  const { firebaseUser } = useAuth();
  const { lang, t } = useLanguage();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [skills, setSkills] = useState<ProfileSkill[]>([]);
  const [experiences, setExperiences] = useState<ExperienceItem[]>([]);
  const [educations, setEducations] = useState<EducationItem[]>([]);
  const [certifications, setCertifications] = useState<CertificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Forms
  const [skName, setSkName] = useState('');
  const [skCat, setSkCat] = useState('Ingénierie');
  const [skLevel, setSkLevel] = useState<SkillLevel>('advanced');
  const [skYears, setSkYears] = useState(3);

  const [expCompany, setExpCompany] = useState('');
  const [expTitle, setExpTitle] = useState('');
  const [expStart, setExpStart] = useState('2023-01');
  const [expEnd, setExpEnd] = useState('');
  const [expCurrent, setExpCurrent] = useState(true);
  const [expResp, setExpResp] = useState('');

  const [eduInst, setEduInst] = useState('');
  const [eduDeg, setEduDeg] = useState('');
  const [eduStart, setEduStart] = useState('2019-09');
  const [eduEnd, setEduEnd] = useState('2022-06');

  const [certName, setCertName] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certDate, setCertDate] = useState('2025-04');

  const loadAll = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const profs = await fetchMyProfiles(firebaseUser.uid);
      const p = profs[0] || null;
      setProfile(p);
      if (p) {
        const [sk, ex, ed, ct] = await Promise.all([
          fetchProfileSkills(p.profileId, firebaseUser.uid),
          fetchExperiences(p.profileId, firebaseUser.uid),
          fetchEducations(p.profileId, firebaseUser.uid),
          fetchCertifications(p.profileId, firebaseUser.uid),
        ]);
        setSkills(sk);
        setExperiences(ex);
        setEducations(ed);
        setCertifications(ct);
      }
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de charger vos compétences et parcours.',
          'Unable to load your skills and experience.',
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [firebaseUser]);

  const syncSkillsToProfile = async (
    nextSkills: ProfileSkill[],
    nextExpCount = experiences.length,
    nextEduCount = educations.length,
  ) => {
    if (!profile || !firebaseUser) return;
    const projs = await fetchMyProjects(firebaseUser.uid);
    const skillNames = nextSkills.map((s) => s.name).slice(0, 40);
    const completionScore = calculateProfileCompletion(
      { ...profile, skillsList: skillNames },
      {
        skills: nextSkills.length,
        experiences: nextExpCount,
        educations: nextEduCount,
        projects: projs.length,
      },
    );
    await syncProfileCompletionAndSkills(profile.profileId, {
      completionScore,
      skillsList: skillNames,
    });
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (skName.trim().length < 2) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez saisir le nom de la compétence (min. 2 caractères).'
          : 'Please enter a skill name (min. 2 characters).',
      );
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      const id = generateId('sk');
      await upsertProfileSkill(
        id,
        {
          profileId: profile.profileId,
          ownerUid: firebaseUser.uid,
          name: skName.trim(),
          category: skCat.trim() || 'Général',
          level: skLevel,
          years: Number(skYears) || 0,
          visibility: 'public',
        },
        true,
      );
      setSkName('');
      const updated = await fetchProfileSkills(profile.profileId, firebaseUser.uid);
      setSkills(updated);
      await syncSkillsToProfile(updated);
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’ajouter cette compétence.',
          'Unable to add this skill.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSkill = async (id: string) => {
    if (!firebaseUser || !profile) return;
    setErrorMsg('');
    try {
      await deleteProfileSkill(id);
      const updated = skills.filter((s) => s.recordId !== id);
      setSkills(updated);
      await syncSkillsToProfile(updated);
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de supprimer cette compétence.',
          'Unable to delete this skill.',
        ),
      );
    }
  };

  const handleAddExp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (expCompany.trim().length < 2 || expTitle.trim().length < 2) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez renseigner l’entreprise et l’intitulé du poste (min. 2 caractères).'
          : 'Please enter the company name and job title (min. 2 characters).',
      );
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      await upsertExperience(
        generateId('exp'),
        {
          profileId: profile.profileId,
          ownerUid: firebaseUser.uid,
          companyName: expCompany.trim(),
          jobTitle: expTitle.trim(),
          employmentType: 'full_time',
          startDate: expStart,
          endDate: expCurrent ? '' : expEnd,
          currentPosition: expCurrent,
          responsibilities: expResp,
          achievements: '',
          visibility: 'public',
        },
        true,
      );
      setExpCompany('');
      setExpTitle('');
      setExpResp('');
      const updatedExp = await fetchExperiences(profile.profileId, firebaseUser.uid);
      setExperiences(updatedExp);
      await syncSkillsToProfile(skills, updatedExp.length, educations.length);
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’ajouter cette expérience.',
          'Unable to add this experience.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddEdu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (eduInst.trim().length < 2 || eduDeg.trim().length < 2) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez renseigner l’établissement et le diplôme (min. 2 caractères).'
          : 'Please enter the institution and degree (min. 2 characters).',
      );
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      await upsertEducation(
        generateId('edu'),
        {
          profileId: profile.profileId,
          ownerUid: firebaseUser.uid,
          institution: eduInst.trim(),
          degree: eduDeg.trim(),
          fieldOfStudy: '',
          startDate: eduStart,
          endDate: eduEnd,
          visibility: 'public',
        },
        true,
      );
      setEduInst('');
      setEduDeg('');
      const updatedEdu = await fetchEducations(profile.profileId, firebaseUser.uid);
      setEducations(updatedEdu);
      await syncSkillsToProfile(skills, experiences.length, updatedEdu.length);
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’ajouter cette formation.',
          'Unable to add this education record.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (certName.trim().length < 2 || certIssuer.trim().length < 2) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez renseigner le nom de la certification et l’organisme (min. 2 caractères).'
          : 'Please enter the certification name and issuer (min. 2 characters).',
      );
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      await upsertCertification(
        generateId('cert'),
        {
          profileId: profile.profileId,
          ownerUid: firebaseUser.uid,
          name: certName.trim(),
          issuer: certIssuer.trim(),
          issueDate: certDate,
          credentialUrl: '',
          visibility: 'public',
        },
        true,
      );
      setCertName('');
      setCertIssuer('');
      setCertifications(await fetchCertifications(profile.profileId, firebaseUser.uid));
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’ajouter cette certification.',
          'Unable to add this certification.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="text-sm font-medium text-slate-700">{t.common.loading}</div>;

  if (!profile) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 text-sm text-slate-700">
        {lang === 'fr'
          ? 'Veuillez d’abord créer votre profil dans « Modifier le profil ».'
          : 'Please create your base profile under Edit Profile first.'}
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {errorMsg && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}
      {section === 'skills' && (
        <>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.skills}</h1>
          <form onSubmit={handleAddSkill} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input
              type="text"
              placeholder={lang === 'fr' ? 'Compétence' : 'Skill'}
              value={skName}
              onChange={(e) => setSkName(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
            <input
              type="text"
              placeholder={lang === 'fr' ? 'Catégorie' : 'Category'}
              value={skCat}
              onChange={(e) => setSkCat(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
            <select
              value={skLevel}
              onChange={(e) => setSkLevel(e.target.value as SkillLevel)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="beginner">{t.status.beginner}</option>
              <option value="intermediate">{t.status.intermediate}</option>
              <option value="advanced">{t.status.advanced}</option>
              <option value="expert">{t.status.expert}</option>
            </select>
            <input
              type="number"
              min={0}
              max={60}
              value={skYears}
              onChange={(e) => setSkYears(Number(e.target.value))}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              {t.common.add}
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {skills.length === 0 ? (
              <div className="p-6 text-sm text-slate-700">{t.common.noData}</div>
            ) : (
              skills.map((s) => (
                <div key={s.recordId} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <span className="font-semibold text-[#0F172A]">{s.name}</span>
                    <span className="text-slate-700 ml-2">
                      · {s.category} · {t.status[s.level]} · {s.years} ans
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSkill(s.recordId)}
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

      {section === 'experience' && (
        <>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.experience}</h1>
          <form onSubmit={handleAddExp} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Entreprise' : 'Company'}
                value={expCompany}
                onChange={(e) => setExpCompany(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Poste' : 'Job Title'}
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder="YYYY-MM"
                value={expStart}
                onChange={(e) => setExpStart(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                <input
                  type="text"
                  placeholder="YYYY-MM"
                  disabled={expCurrent}
                  value={expEnd}
                  onChange={(e) => setExpEnd(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
                <label className="text-xs font-medium text-slate-800 flex items-center gap-1.5 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={expCurrent}
                    onChange={(e) => setExpCurrent(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  <span>{lang === 'fr' ? 'Actuel' : 'Current'}</span>
                </label>
              </div>
            </div>
            <textarea
              rows={2}
              placeholder={lang === 'fr' ? 'Responsabilités…' : 'Responsibilities…'}
              value={expResp}
              onChange={(e) => setExpResp(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              {t.common.add}
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {experiences.length === 0 ? (
              <div className="p-6 text-sm text-slate-700">{t.common.noData}</div>
            ) : (
              experiences.map((ex) => (
                <div key={ex.experienceId} className="p-4 sm:p-5 flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{ex.jobTitle}</div>
                    <div className="text-xs font-semibold text-[#1D4ED8]">{ex.companyName}</div>
                    <div className="text-xs font-medium text-slate-700 mt-0.5">
                      {ex.startDate} – {ex.currentPosition ? 'Présent' : ex.endDate}
                    </div>
                    {ex.responsibilities && (
                      <p className="text-xs text-slate-700 mt-1.5">{ex.responsibilities}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setErrorMsg('');
                      try {
                        await deleteExperience(ex.experienceId);
                        setExperiences((prev) => prev.filter((x) => x.experienceId !== ex.experienceId));
                      } catch (err) {
                        setErrorMsg(
                          getUserErrorMessage(
                            err,
                            lang,
                            'Impossible de supprimer cette expérience.',
                            'Unable to delete this experience.',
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

      {section === 'education' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.education}</h1>
            <form onSubmit={handleAddEdu} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Établissement' : 'Institution'}
                value={eduInst}
                onChange={(e) => setEduInst(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Diplôme' : 'Degree'}
                value={eduDeg}
                onChange={(e) => setEduDeg(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder="2019 – 2022"
                value={eduStart}
                onChange={(e) => setEduStart(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                {t.common.add}
              </button>
            </form>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {educations.length === 0 ? (
                <div className="p-5 text-sm text-slate-700">{t.common.noData}</div>
              ) : (
                educations.map((ed) => (
                  <div key={ed.educationId} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-sm text-[#0F172A]">
                    <span>
                      <strong>{ed.degree}</strong> · {ed.institution}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg('');
                        try {
                          await deleteEducation(ed.educationId);
                          setEducations((p) => p.filter((x) => x.educationId !== ed.educationId));
                        } catch (err) {
                          setErrorMsg(
                            getUserErrorMessage(
                              err,
                              lang,
                              'Impossible de supprimer cette formation.',
                              'Unable to delete this education record.',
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
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Certifications' : 'Certifications'}
            </h2>
            <form onSubmit={handleAddCert} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Certification' : 'Certification'}
                value={certName}
                onChange={(e) => setCertName(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Organisme' : 'Issuer'}
                value={certIssuer}
                onChange={(e) => setCertIssuer(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                placeholder="YYYY-MM"
                value={certDate}
                onChange={(e) => setCertDate(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                {t.common.add}
              </button>
            </form>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {certifications.length === 0 ? (
                <div className="p-5 text-sm text-slate-700">{t.common.noData}</div>
              ) : (
                certifications.map((ct) => (
                  <div key={ct.certificationId} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-sm text-[#0F172A]">
                    <span>
                      <strong>{ct.name}</strong> · {ct.issuer}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg('');
                        try {
                          await deleteCertification(ct.certificationId);
                          setCertifications((p) => p.filter((x) => x.certificationId !== ct.certificationId));
                        } catch (err) {
                          setErrorMsg(
                            getUserErrorMessage(
                              err,
                              lang,
                              'Impossible de supprimer cette certification.',
                              'Unable to delete this certification.',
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
          </div>
        </div>
      )}
    </div>
  );
};
