import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { outcomeLabel, speciesLabel } from '../constants.js';
import { ErrorNote } from './Badges.jsx';
import { BrandMark, CloseIcon, PrinterIcon } from './Icons.jsx';

/**
 * Print-ready official Rescue Record & Summary for responders.
 * Fetches strictly the signed-in responder's own closed cases from
 * /api/incidents/my-certificate (with zero reporter contact details).
 */
export default function RescueReportModal({ onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .myCertificate()
      .then(setData)
      .catch((e) => setError(e.message || 'Could not load rescue record'));
  }, []);

  const now = new Date();
  const responder = data?.responder;
  const closedCases = data?.cases || [];
  const rescuedCount = responder?.stats?.rescued ?? 0;
  const attendedCount = responder?.stats?.attended ?? 0;

  return (
    <div
      className="print-only-sheet fixed inset-0 z-[1300] overflow-y-auto bg-stone-950/75 p-2 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Printable rescue certificate and summary"
    >
      <div className="mx-auto max-w-3xl rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-2xl sm:p-10">
        <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4">
          <p className="text-xs font-medium text-stone-500">
            Choose “Save as PDF” in your print dialog to download a PDF copy.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!data}
              className="btn-primary !min-h-[36px] !px-3.5 !py-1.5 text-xs"
              onClick={() => window.print()}
            >
              <PrinterIcon className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        <ErrorNote>{error}</ErrorNote>
        {!data && !error && <p className="py-10 text-center text-sm text-stone-500">Loading your closed cases…</p>}

        {data && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-forest-700 pb-5">
              <div className="flex items-center gap-3">
                <BrandMark className="h-10 w-10" />
                <div>
                  <p className="font-display text-xl font-bold text-stone-900">WildAlert Rescue Record</p>
                  <p className="text-xs text-stone-500">Official Wildlife Emergency Dispatch Summary</p>
                </div>
              </div>
              <div className="text-left sm:text-right">
                <p className="font-mono text-xs text-stone-500">ISSUED {now.toLocaleDateString()}</p>
                <p className="text-xs font-medium text-forest-800">
                  {responder.verified ? 'Verified Responder' : 'Pending Verification'}
                </p>
              </div>
            </div>

            <div className="grid gap-4 rounded-xl border border-stone-200 bg-[#FAF9F5] p-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Responder</p>
                <p className="mt-0.5 text-base font-bold text-stone-900">{responder.name}</p>
                <p className="text-xs text-stone-600">
                  {responder.role === 'vet' ? 'Veterinarian' : 'Licensed Wildlife Rescuer'}
                  {responder.organization ? ` · ${responder.organization}` : ''}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Registration / Coverage</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-stone-900">
                  {responder.licenseNumber || '—'}
                </p>
                <p className="text-xs text-stone-600">
                  Radius: {responder.serviceRadiusKm} km · {responder.species?.map(speciesLabel).join(', ')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-stone-200 p-3.5 text-center">
                <p className="font-mono text-2xl font-bold text-forest-800">{rescuedCount}</p>
                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">Animals rescued</p>
              </div>
              <div className="rounded-xl border border-stone-200 p-3.5 text-center">
                <p className="font-mono text-2xl font-bold text-stone-900">{attendedCount}</p>
                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">Cases attended</p>
              </div>
              <div className="rounded-xl border border-stone-200 p-3.5 text-center">
                <p className="font-mono text-2xl font-bold text-stone-900">
                  {attendedCount ? `${Math.round((rescuedCount / attendedCount) * 100)}%` : '—'}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">Success rate</p>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
                Closed cases ({closedCases.length})
              </h3>
              {closedCases.length === 0 ? (
                <p className="rounded-xl border border-stone-200 p-4 text-sm text-stone-500">
                  No closed cases recorded yet.
                </p>
              ) : (
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500">
                      <th className="py-2 pr-3">Closed</th>
                      <th className="py-2 pr-3">Code</th>
                      <th className="py-2 pr-3">Animal</th>
                      <th className="py-2">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {closedCases.map((c) => (
                      <tr key={c.trackingCode}>
                        <td className="py-2 pr-3 font-mono text-xs text-stone-600">
                          {new Date(c.closedAt || c.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs text-stone-700">{c.trackingCode}</td>
                        <td className="py-2 pr-3 text-stone-900">
                          {speciesLabel(c.species)}
                          {c.triage?.suspectedSpecies ? ` (${c.triage.suspectedSpecies})` : ''}
                        </td>
                        <td className="py-2 text-stone-700">{c.outcome ? outcomeLabel(c.outcome) : 'Closed'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-3 text-[11px] text-stone-400">
                Contains only your own closed rescue records. Reporter names, phone numbers, and exact coordinates are excluded for privacy.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
