import React, { useMemo, useRef, useState } from 'react';
import { Check, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { parseTimetableInput } from '../../shared/logic';
import { RoomRecord, TimetableSlot } from '../../shared/types';
import { formatUserFacingError } from '../lib/firebase';

interface TimetableImportViewProps {
  rooms: RoomRecord[];
  slots: TimetableSlot[];
  onCommitImport: (rawText: string) => Promise<{ importedCount: number; skippedCount: number }>;
}

const SAMPLE_CSV = `room,day,start_time,end_time,subject,division,faculty
117,Mon,15:00,16:00,Human Computer Interaction,TE IT A,Prof. Vikram Deshmukh
121,Wed,16:00,17:00,Blockchain Fundamentals,BE Comps B,Prof. Meera Kulkarni
Lab 4,Fri,16:00,17:30,DevOps Workshop Lab,TE Comps B2,Prof. Meera Kulkarni
101,Mon,09:00,10:00,Duplicate Conflict Check,SE Comps A,Prof. Meera Kulkarni
999,Thu,11:00,12:00,Unknown Room Example,FE A,Prof. Sanjay Joshi`;

const TEMPLATE_CSV = `room,day,start_time,end_time,subject,division,faculty
101,Mon,12:00,13:00,Example Lecture,SE Comps A,Prof. Meera Kulkarni
CC1 Lab,Tue,16:00,17:30,Example Lab,TE IT A1,Prof. Vikram Deshmukh
`;

export const TimetableImportView: React.FC<TimetableImportViewProps> = ({
  rooms,
  slots,
  onCommitImport,
}) => {
  const [rawText, setRawText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewRows = useMemo(() => {
    if (!rawText.trim()) return [];
    return parseTimetableInput(rawText, rooms, slots);
  }, [rawText, rooms, slots]);

  const validCount = previewRows.filter((r) => r.valid).length;
  const skippedCount = previewRows.length - validCount;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setFeedback(null);
    if (file.size > 400_000) {
      setError('File exceeds 400 KB. Please upload a smaller CSV or text export.');
      return;
    }
    try {
      const text = await file.text();
      setRawText(text);
    } catch {
      setError('Could not read the selected file.');
    }
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([TEMPLATE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'roompulse-timetable-template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCommit = async () => {
    setError(null);
    setFeedback(null);
    if (validCount === 0) {
      setError('There are no valid, conflict-free rows to import.');
      return;
    }
    setBusy(true);
    try {
      const result = await onCommitImport(rawText);
      setFeedback(
        `Imported ${result.importedCount} ${result.importedCount === 1 ? 'slot' : 'slots'} into the live schedule (${result.skippedCount} skipped).`,
      );
      setRawText('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to import timetable.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0B2545]">Timetable Import</h2>
          <p className="mt-0.5 text-sm text-[#4A5B70]">
            Extract recurring lecture and lab slots from CSV files or pasted PDF schedule text with
            automatic conflict checks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-[#0B2545] hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>CSV template</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRawText(SAMPLE_CSV);
              setError(null);
              setFeedback(null);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#0077B6]/30 bg-[#F4F7FB] px-3.5 text-xs font-medium text-[#0077B6] hover:bg-[#E7F1FA] whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Load sample CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Input Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#0B2545]">Upload CSV or paste schedule rows</h3>
            <p className="text-xs text-[#4A5B70]">
              Supports CSV headers or pipe-separated PDF text such as{' '}
              <span className="font-mono">Mon 10:00-11:00 | Room 104 | Subject | Division</span>.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              id="timetable-file"
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={handleFileChange}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-[#0B2545] hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Choose file</span>
            </button>
          </div>
        </div>

        <label htmlFor="timetable-paste" className="sr-only">
          Paste CSV or timetable text
        </label>
        <textarea
          id="timetable-paste"
          rows={7}
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            setError(null);
          }}
          placeholder={`room,day,start_time,end_time,subject,division,faculty\n117,Mon,15:00,16:00,Human Computer Interaction,TE IT A,Prof. Vikram Deshmukh`}
          className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs leading-relaxed text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
        />
      </section>

      {/* Live Parsed Preview Table */}
      {previewRows.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-[#33465C]">
              Parsed <strong className="font-mono tabular-nums text-[#0B2545]">{previewRows.length}</strong>{' '}
              rows · <span className="font-semibold text-[#15803D]">{validCount} ready</span> ·{' '}
              <span className="font-semibold text-[#B45309]">{skippedCount} skipped</span>
            </div>
            <button
              type="button"
              disabled={busy || validCount === 0}
              onClick={handleCommit}
              className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-[#0B2545] px-5 text-sm font-medium text-white hover:bg-[#133661] disabled:opacity-50 whitespace-nowrap"
            >
              {busy ? 'Importing...' : `Import ${validCount} valid ${validCount === 1 ? 'slot' : 'slots'}`}
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-[#0B2545] text-white">
                  <th className="px-4 py-3 font-semibold">Line</th>
                  <th className="px-4 py-3 font-semibold">Room</th>
                  <th className="px-4 py-3 font-semibold">Day &amp; Time</th>
                  <th className="px-4 py-3 font-semibold">Subject &amp; Division</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {previewRows.map((row) => (
                  <tr key={row.lineNumber} className="even:bg-[#F4F7FB]/60">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[#4A5B70]">
                      {row.lineNumber}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#0B2545]">{row.roomLabel}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[#33465C]">
                      {row.dayOfWeek ?? '—'} {row.startTime && row.endTime ? `${row.startTime}–${row.endTime}` : ''}
                    </td>
                    <td className="px-4 py-2.5 text-[#0B2545]">
                      {row.subject || '—'}{' '}
                      <span className="text-[#4A5B70]">· {row.division}</span>
                    </td>
                    <td className="px-4 py-2.5 font-medium">
                      {row.valid ? (
                        <span className="text-[#15803D]">Ready to import</span>
                      ) : row.conflict ? (
                        <span className="text-[#B45309]">{row.conflict}</span>
                      ) : (
                        <span className="text-[#B91C1C]">{row.error}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
