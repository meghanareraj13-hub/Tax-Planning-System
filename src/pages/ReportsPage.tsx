import React, { useEffect, useState } from 'react';
import { Download, FilePlus2, FileText, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, GeneratedReportItem, getErrorMessage } from '../services/api.ts';
import { formatDateShort, formatInr } from '../utils/format.ts';

export default function ReportsPage() {
  const { calculations } = useApp();
  const [reports, setReports] = useState<GeneratedReportItem[]>([]);
  const [selectedCalcId, setSelectedCalcId] = useState<string>(
    calculations[0] ? String(calculations[0].id) : ''
  );
  const [reportTitle, setReportTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [generateError, setGenerateError] = useState('');
  const [reportsError, setReportsError] = useState('');

  async function loadReports() {
    setLoading(true);
    setReportsError('');
    try {
      const res = await api.listReports();
      setReports(res.reports);
    } catch (err) {
      setReportsError(getErrorMessage(err, 'Failed to load saved reports.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReports();
  }, []);

  useEffect(() => {
    if (!selectedCalcId && calculations[0]) {
      setSelectedCalcId(String(calculations[0].id));
    }
  }, [calculations, selectedCalcId]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCalcId) return;
    setGenerateError('');
    setGenerating(true);
    try {
      const res = await api.generateReport({
        calculationId: Number(selectedCalcId),
        reportTitle: reportTitle.trim() || undefined,
      });
      setReports((prev) => [res.report, ...prev]);
      setReportTitle('');
    } catch (err) {
      setGenerateError(getErrorMessage(err, 'Failed to generate PDF report.'));
    } finally {
      setGenerating(false);
    }
  }

  async function handleDownload(rep: GeneratedReportItem) {
    if (downloadingId !== null) return;
    setReportsError('');
    setDownloadingId(rep.id);
    try {
      await api.downloadReportPdf(rep.id, rep.report_title);
    } catch (err) {
      setReportsError(getErrorMessage(err, 'Failed to download PDF report.'));
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDelete(id: number) {
    if (deletingId !== null) return;
    setReportsError('');
    setDeletingId(id);
    try {
      await api.deleteReport(id);
      setReports((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setReportsError(getErrorMessage(err, 'Failed to delete report.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-950">Financial Reports</h1>
        <p className="text-sm text-slate-600 mt-1">
          Generate downloadable A4 PDF tax advisory reports containing regime comparisons, deduction breakdowns, assumptions, and disclaimers.
        </p>
      </div>

      {/* Create Report Card */}
      <form onSubmit={handleGenerate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Generate New PDF Report
        </h2>

        {calculations.length === 0 ? (
          <p className="text-xs text-slate-500">
            Save at least one calculation in the Tax Calculator before generating a PDF report.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Select Saved Calculation
              </label>
              <select
                value={selectedCalcId}
                onChange={(e) => setSelectedCalcId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {calculations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.financialYear})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Custom Report Title (Optional)
              </label>
              <input
                type="text"
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder="Annual Tax Planning Statement"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={generating}
              className="h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-indigo-900 text-white text-sm font-semibold hover:bg-indigo-800 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4" />
              {generating ? 'Creating...' : 'Create Report'}
            </button>
          </div>
        )}

        {generateError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {generateError}
          </div>
        )}
      </form>

      {/* Generated Reports Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
          Saved Reports
        </h2>
        {reportsError && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {reportsError}
          </div>
        )}
        {loading ? (
          <p className="text-xs text-slate-500">Loading reports...</p>
        ) : reports.length === 0 ? (
          <p className="text-xs text-slate-500">No PDF reports generated yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Report Title</th>
                  <th className="py-2.5 px-4 font-medium">FY</th>
                  <th className="py-2.5 px-4 font-medium text-right">Old Tax</th>
                  <th className="py-2.5 px-4 font-medium text-right">New Tax</th>
                  <th className="py-2.5 px-4 font-medium">Created</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((rep) => (
                  <tr key={rep.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-indigo-800 shrink-0" />
                      <span>{rep.report_title}</span>
                    </td>
                    <td className="py-3 px-4 font-mono">{rep.financial_year}</td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums">
                      {rep.old_tax !== undefined ? formatInr(rep.old_tax) : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums">
                      {rep.new_tax !== undefined ? formatInr(rep.new_tax) : '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{formatDateShort(rep.created_at)}</td>
                    <td className="py-3 pl-4 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleDownload(rep)}
                          disabled={downloadingId !== null}
                          className="inline-flex items-center gap-1 text-indigo-900 font-semibold hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {downloadingId === rep.id ? 'Downloading...' : 'Download PDF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(rep.id)}
                          disabled={deletingId !== null}
                          className="text-slate-400 hover:text-red-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          aria-label="Delete report"
                        >
                          {deletingId === rep.id ? (
                            <span className="text-[11px] text-slate-500">Deleting...</span>
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
