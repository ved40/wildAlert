import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, getBrowserLocation } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLang } from '../i18n.jsx';
import { createClientReportId, queueReport } from '../utils/offlineQueue.js';
import { SPECIES, speciesLabel } from '../constants.js';
import { MapPicker } from '../components/MapView.jsx';
import { ErrorNote, SeverityBadge } from '../components/Badges.jsx';
import FieldError from '../components/FieldError.jsx';
import CameraCapture from '../components/CameraCapture.jsx';
import {
  AlertTriangleIcon,
  CameraIcon,
  CheckIcon,
  CrosshairIcon,
  RefreshIcon,
  ScanIcon,
  ShieldCheckIcon,
  SpeciesIcon,
  TrashIcon,
  UploadIcon,
} from '../components/Icons.jsx';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_MB = 5;
const MAX_BYTES = MAX_PHOTO_MB * 1024 * 1024;

/** Shrink oversized mobile gallery photos so they fit cleanly under the 5 MB upload cap. */
async function prepareImageFile(file) {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Please choose a JPEG, PNG or WebP photo.');
  }
  if (file.size <= MAX_BYTES) return file;

  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error(`Photo is too large (max ${MAX_PHOTO_MB} MB).`);

  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob || blob.size > MAX_BYTES) {
      throw new Error(`Photo is too large (max ${MAX_PHOTO_MB} MB).`);
    }
    return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' });
  } finally {
    bitmap.close?.();
  }
}

export default function Report() {
  const { user } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const analyzeReqRef = useRef(0);

  const [species, setSpecies] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [aiNotice, setAiNotice] = useState('');

  const [location, setLocation] = useState(null);
  const [address, setAddress] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [shareContact, setShareContact] = useState(false);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [error, setError] = useState('');
  const [fe, setFe] = useState({});

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  async function runAiAnalysis(file, currentDesc = description) {
    if (!file) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAiNotice('Offline — visual scan skipped. Your photo is saved and will be triaged when sent.');
      return;
    }
    const reqId = ++analyzeReqRef.current;
    setAnalyzing(true);
    setAiNotice('');
    try {
      const fd = new FormData();
      fd.append('photo', file);
      if (currentDesc.trim()) fd.append('description', currentDesc.trim());
      const res = await api.analyzePhoto(fd);
      if (reqId !== analyzeReqRef.current) return;

      if (!res.available) {
        setAiResult(null);
        setAiNotice(res.reason || 'Visual triage is not configured on this server.');
        return;
      }

      setAiResult(res);
      if (res.animalDetected && res.detectedCategory) {
        setSpecies((prev) => prev || res.detectedCategory);
      }
      if (res.suggestedDescription) {
        setDescription((prev) => (prev.trim() ? prev : res.suggestedDescription));
      }
    } catch (err) {
      if (reqId !== analyzeReqRef.current) return;
      setAiNotice(err.message || 'Could not analyze photo right now.');
    } finally {
      if (reqId === analyzeReqRef.current) setAnalyzing(false);
    }
  }

  async function applyPhoto(rawFile) {
    setError('');
    setAiNotice('');
    try {
      const file = await prepareImageFile(rawFile);
      setPhoto(file);
      setPreview(URL.createObjectURL(file));
      setAiResult(null);
      await runAiAnalysis(file);
    } catch (err) {
      setError(err.message);
    }
  }

  async function onFilePicked(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await applyPhoto(file);
  }

  function clearPhoto() {
    analyzeReqRef.current++;
    setPhoto(null);
    setPreview('');
    setAiResult(null);
    setAiNotice('');
    setAnalyzing(false);
  }

  async function locate() {
    setLocating(true);
    setError('');
    try {
      setLocation(await getBrowserLocation());
    } catch (e) {
      setError(e.message);
    } finally {
      setLocating(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    const errs = {};
    if (!species) errs.species = 'Please choose what kind of animal it is';
    if (!location) errs.lat = 'Please share your location or drop a pin on the map';
    if (description.trim().length < 5 && !photo) errs.description = 'Describe what you see (a few words) or add a photo';
    if (shareContact) {
      if (reporterName.trim().length < 2) errs.reporterName = 'Enter your name';
      const digits = reporterPhone.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) errs.reporterPhone = 'Enter a phone number with 7 to 15 digits';
    }
    setFe(errs);
    if (Object.keys(errs).length) return setError('Please fix the highlighted fields.');

    const clientReportId = createClientReportId();
    const fd = new FormData();
    fd.append('clientReportId', clientReportId);
    fd.append('species', species);
    fd.append('description', description);
    fd.append('lat', location.lat);
    fd.append('lng', location.lng);
    fd.append('address', address);
    fd.append('shareContact', String(shareContact));
    if (shareContact) {
      fd.append('reporterName', reporterName);
      fd.append('reporterPhone', reporterPhone);
    }
    if (photo) fd.append('photo', photo);

    setSubmitting(true);
    setOfflineSaved(false);

    const fields = {
      clientReportId,
      species,
      description,
      lat: location.lat,
      lng: location.lng,
      address,
      shareContact: String(shareContact),
      ...(shareContact ? { reporterName, reporterPhone } : {}),
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        await queueReport({ fields, photo });
        setOfflineSaved(true);
        setSpecies('');
        setDescription('');
        clearPhoto();
        setLocation(null);
        setAddress('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (qErr) {
        setError(qErr.message || 'Could not save report offline.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    try {
      const res = await api.report(fd);
      try {
        const prev = JSON.parse(localStorage.getItem('wildalert_reports') || '[]');
        localStorage.setItem('wildalert_reports', JSON.stringify([res.trackingCode, ...prev].slice(0, 10)));
      } catch {
        /* storage unavailable — the code is still shown on the next page */
      }
      navigate(`/track/${res.trackingCode}`, { state: { justReported: true, alerted: res.respondersAlerted } });
    } catch (err) {
      if (err.status === 0) {
        try {
          await queueReport({ fields, photo });
          setOfflineSaved(true);
          setSpecies('');
          setDescription('');
          clearPhoto();
          setLocation(null);
          setAddress('');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        } catch {
          /* fall through to network error */
        }
      }
      setFe(err.fieldErrors || {});
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const readySpecies = Boolean(species);
  const readyDetails = Boolean(photo || description.trim().length >= 5);
  const readyLocation = Boolean(location);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-7 max-w-2xl sm:mb-9">
        <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-forest-200 bg-forest-50 px-3 py-1 text-xs font-semibold text-forest-800">
          <span className="h-1.5 w-1.5 rounded-full bg-forest-600" />
          {t('report_badge')}
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
          {t('report_title')}
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-stone-600 sm:text-base">
          {t('report_sub')}
        </p>
        {user ? (
          <p className="mt-3 inline-flex items-center gap-2 rounded-lg border border-forest-200 bg-forest-50 px-3 py-1.5 text-xs font-medium text-forest-900">
            <CheckIcon className="h-3.5 w-3.5 text-forest-700" />
            Signed in as <strong>{user.name}</strong> — this report will be credited to your personal impact.
          </p>
        ) : (
          <p className="mt-3 text-xs text-stone-500">
            Reporting anonymously (no account needed). Want to track your rescues?{' '}
            <Link to="/login" className="font-medium text-forest-800 underline underline-offset-2">{t('nav_signin')}</Link> or{' '}
            <Link to="/register?role=reporter" className="font-medium text-forest-800 underline underline-offset-2">{t('nav_signup')}</Link>.
          </p>
        )}
      </div>

      {offlineSaved && (
        <div role="status" className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <p className="font-semibold">{t('offline_saved_title')}</p>
          <p className="mt-1 text-sm">{t('offline_saved_body')}</p>
        </div>
      )}

      {cameraOpen && (
        <CameraCapture
          onCapture={(file) => {
            setCameraOpen(false);
            applyPhoto(file);
          }}
          onClose={() => setCameraOpen(false)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_310px] lg:items-start">
        <form onSubmit={submit} className="space-y-5 sm:space-y-6" noValidate>
          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="section-step">01</span>
                <h2 className="text-base font-semibold text-stone-900">{t('step_photo')}</h2>
              </div>
              <span className="text-xs font-medium text-stone-500">Optional · speeds up dispatch</span>
            </div>

            <input
              ref={fileInputRef}
              id="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={onFilePicked}
              className="hidden"
            />

            {!preview ? (
              <div className="rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] p-4 sm:p-5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="btn-primary min-h-[48px] w-full"
                  >
                    <CameraIcon className="h-4 w-4" />
                    {t('btn_take_photo')}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-secondary min-h-[48px] w-full"
                  >
                    <UploadIcon className="h-4 w-4" />
                    {t('btn_upload_photo')}
                  </button>
                </div>
                <p className="mt-3 text-center text-xs text-stone-500">
                  Keep a safe distance — zoom from afar and never approach distressed or venomous wildlife.
                </p>
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-[#E5E0D5] bg-[#FAF9F5] p-3.5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <img
                    src={preview}
                    alt="Selected animal"
                    className="h-48 w-full rounded-lg border border-stone-200 bg-stone-100 object-cover sm:h-32 sm:w-44"
                  />
                  <div className="flex flex-1 flex-col justify-between gap-3">
                    <div className="text-xs text-stone-500">
                      EXIF & GPS metadata are stripped automatically before storage.
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setCameraOpen(true)}
                        className="btn-secondary !min-h-[36px] !px-3 !py-1 text-xs"
                      >
                        <CameraIcon className="h-3.5 w-3.5" />
                        Retake
                      </button>
                      <button
                        type="button"
                        onClick={() => runAiAnalysis(photo)}
                        disabled={analyzing}
                        className="btn-secondary !min-h-[36px] !px-3 !py-1 text-xs"
                      >
                        <RefreshIcon className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                        {analyzing ? 'Scanning…' : 'Re-scan photo'}
                      </button>
                      <button
                        type="button"
                        onClick={clearPhoto}
                        className="btn-secondary !min-h-[36px] !border-red-200 !px-3 !py-1 text-xs !text-red-700 hover:!bg-red-50"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                </div>

                {analyzing && (
                  <div className="flex items-center gap-2.5 rounded-lg border border-forest-200 bg-white px-3.5 py-2.5 text-sm text-stone-700">
                    <ScanIcon className="h-4 w-4 animate-pulse text-forest-700" />
                    <span>Scanning photo for species, safety hazards, and urgency…</span>
                  </div>
                )}

                {aiNotice && !analyzing && (
                  <p className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-600">
                    {aiNotice}
                  </p>
                )}

                {aiResult && !analyzing && (
                  <div className="space-y-3 rounded-xl border border-forest-200/90 bg-white p-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-forest-700">
                          Visual triage readout
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
                            <SpeciesIcon species={aiResult.detectedCategory} className="h-4 w-4 text-forest-700" />
                            {aiResult.animalDetected
                              ? speciesLabel(aiResult.detectedCategory)
                              : 'Animal unclear'}
                          </span>
                          {aiResult.suspectedSpecies && (
                            <span className="rounded-md bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700">
                              {aiResult.suspectedSpecies}
                            </span>
                          )}
                          <span className="font-mono text-[11px] text-stone-500">
                            {Math.round((aiResult.confidence || 0.5) * 100)}% match
                          </span>
                        </div>
                      </div>
                      <SeverityBadge severity={aiResult.severity} />
                    </div>

                    {aiResult.isDangerous && aiResult.dangerNote && (
                      <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
                        <AlertTriangleIcon className="mt-0.5 h-4 w-4 text-red-600" />
                        <span>{aiResult.dangerNote}</span>
                      </div>
                    )}

                    {aiResult.visibleCondition && (
                      <p className="text-xs leading-relaxed text-stone-700 sm:text-sm">
                        {aiResult.visibleCondition}
                      </p>
                    )}

                    {(species !== aiResult.detectedCategory ||
                      (aiResult.suggestedDescription && description.trim() !== aiResult.suggestedDescription)) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {aiResult.detectedCategory && species !== aiResult.detectedCategory && (
                          <button
                            type="button"
                            onClick={() => setSpecies(aiResult.detectedCategory)}
                            className="rounded-md bg-forest-50 px-2.5 py-1 text-xs font-semibold text-forest-800 ring-1 ring-inset ring-forest-200 hover:bg-forest-100"
                          >
                            Apply category: {speciesLabel(aiResult.detectedCategory)}
                          </button>
                        )}
                        {aiResult.suggestedDescription && description.trim() !== aiResult.suggestedDescription && (
                          <button
                            type="button"
                            onClick={() => setDescription(aiResult.suggestedDescription)}
                            className="rounded-md bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-200"
                          >
                            Use suggested description
                          </button>
                        )}
                      </div>
                    )}

                    {aiResult.advice?.length > 0 && (
                      <div className="border-t border-stone-100 pt-2.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                          Immediate bystander steps
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-stone-700">
                          {aiResult.advice.map((tip, i) => (
                            <li key={i}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="card space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="section-step">02</span>
              <h2 className="text-base font-semibold text-stone-900">{t('step_animal')}</h2>
            </div>

            <div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {SPECIES.map((s) => {
                  const selected = species === s.id;
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => setSpecies(s.id)}
                      aria-pressed={selected}
                      className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition ${
                        selected
                          ? 'border-forest-600 bg-forest-50 text-forest-900 ring-2 ring-forest-600/20'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50/70'
                      }`}
                    >
                      <SpeciesIcon
                        species={s.id}
                        className={`h-4 w-4 ${selected ? 'text-forest-700' : 'text-stone-400'}`}
                      />
                      <span>{t(`species_${s.id}`)}</span>
                    </button>
                  );
                })}
              </div>
              <FieldError message={fe.species} />
            </div>

            <div>
              <label className="label" htmlFor="desc">{t('label_describe')}</label>
              <textarea
                id="desc"
                rows={3}
                maxLength={2000}
                className="input"
                placeholder="e.g. Pigeon near the roadside with a drooping wing, unable to fly."
                aria-invalid={Boolean(fe.description)}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <FieldError message={fe.description} />
            </div>
          </section>

          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="section-step">03</span>
                <h2 className="text-base font-semibold text-stone-900">{t('step_location')}</h2>
              </div>
              <button
                type="button"
                className="btn-secondary !min-h-[36px] !px-3 !py-1.5 text-xs"
                onClick={locate}
                disabled={locating}
              >
                <CrosshairIcon className="h-3.5 w-3.5 text-forest-700" />
                {locating ? t('btn_locating') : t('btn_gps')}
              </button>
            </div>

            <MapPicker value={location} onChange={setLocation} />
            <FieldError message={fe.lat || fe.lng} />
            <p className="font-mono text-xs text-stone-500">
              {location
                ? `Pin: ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)} (tap map to adjust)`
                : 'Tap anywhere on the map or use GPS to place a pin.'}
            </p>
            <div>
              <label className="label" htmlFor="addr">{t('label_landmark')}</label>
              <input
                id="addr"
                className="input"
                maxLength={300}
                placeholder="e.g. Behind the bus stand, near the red gate"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
          </section>

          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="section-step">04</span>
                <h2 className="text-base font-semibold text-stone-900">{t('step_contact')}</h2>
              </div>
              <span className="text-xs text-stone-500">Shared only with your assigned responder</span>
            </div>
            <label className="flex items-start gap-3 text-sm text-stone-700">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-forest-700 focus:ring-forest-600"
                checked={shareContact}
                onChange={(e) => setShareContact(e.target.checked)}
              />
              <span>
                {t('label_share_contact')}{' '}
                <a href="/privacy" className="font-medium text-stone-800 underline underline-offset-2">
                  Privacy policy
                </a>
              </span>
            </label>
            {shareContact && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="rn">Name</label>
                  <input
                    id="rn"
                    className="input"
                    aria-invalid={Boolean(fe.reporterName)}
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                  />
                  <FieldError message={fe.reporterName} />
                </div>
                <div>
                  <label className="label" htmlFor="rp">Phone</label>
                  <input
                    id="rp"
                    type="tel"
                    className="input"
                    aria-invalid={Boolean(fe.reporterPhone)}
                    value={reporterPhone}
                    onChange={(e) => setReporterPhone(e.target.value)}
                  />
                  <FieldError message={fe.reporterPhone} />
                </div>
              </div>
            )}
          </section>

          <ErrorNote>{error}</ErrorNote>
          <button type="submit" className="btn-primary w-full !py-3.5 text-base" disabled={submitting}>
            {submitting
              ? t('btn_sending')
              : typeof navigator !== 'undefined' && !navigator.onLine
                ? t('btn_save_offline')
                : t('btn_send_alert')}
          </button>
        </form>

        {/* Right rail: Dispatch readiness & safety rules (sticky on laptop) */}
        <aside className="space-y-4 lg:sticky lg:top-24">
          <div className="card space-y-3.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Dispatch readiness
            </h2>
            <ul className="space-y-2.5 text-sm">
              <li className="flex items-center gap-2.5">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full ${readySpecies ? 'bg-forest-100 text-forest-700' : 'bg-stone-100 text-stone-400'}`}>
                  <CheckIcon className="h-3 w-3" />
                </span>
                <span className={readySpecies ? 'font-medium text-stone-900' : 'text-stone-500'}>
                  {readySpecies ? `Animal: ${speciesLabel(species)}` : 'Select animal type'}
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full ${readyDetails ? 'bg-forest-100 text-forest-700' : 'bg-stone-100 text-stone-400'}`}>
                  <CheckIcon className="h-3 w-3" />
                </span>
                <span className={readyDetails ? 'font-medium text-stone-900' : 'text-stone-500'}>
                  {photo ? 'Photo attached' : readyDetails ? 'Condition described' : 'Add photo or description'}
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full ${readyLocation ? 'bg-forest-100 text-forest-700' : 'bg-stone-100 text-stone-400'}`}>
                  <CheckIcon className="h-3 w-3" />
                </span>
                <span className={readyLocation ? 'font-medium text-stone-900' : 'text-stone-500'}>
                  {readyLocation ? 'Location pin set' : 'Drop pin or share GPS'}
                </span>
              </li>
            </ul>
          </div>

          <div className="card space-y-2.5 bg-[#FAF9F5]">
            <div className="flex items-center gap-2 text-forest-800">
              <ShieldCheckIcon className="h-4 w-4" />
              <h2 className="text-xs font-semibold uppercase tracking-wider">{t('safety_heading')}</h2>
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-stone-600">
              <li>{t('safety_1')}</li>
              <li>{t('safety_2')}</li>
              <li>{t('safety_3')}</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
