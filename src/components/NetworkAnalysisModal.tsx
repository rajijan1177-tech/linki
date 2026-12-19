import { CheckCircle2, Circle, Loader2, X } from 'lucide-react';
import { formatDateTime } from '../lib/api.ts';

export interface AnalysisProgressState {
  running: boolean;
  step: number;
  percent: number;
  label: string;
  availableCount: number;
  analyzedCount: number;
  foundCount: number;
  lastAnalyzedAt: string | null;
  error: string | null;
  done: boolean;
}

const STEPS = [
  'Understanding your business profile',
  'Loading authorised network information',
  'Analysing member business profiles',
  'Evaluating business compatibility & referral opportunities',
  'Generating personalised messages & preparing recommendations',
];

interface NetworkAnalysisModalProps {
  state: AnalysisProgressState;
  dataSourceSummary: string;
  onClose: () => void;
  onViewResults: () => void;
}

export function NetworkAnalysisModal({
  state,
  dataSourceSummary,
  onClose,
  onViewResults,
}: NetworkAnalysisModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {state.done
                ? 'Network analysis complete'
                : state.error
                  ? 'Analysis interrupted'
                  : 'Analysing your authorised network'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {dataSourceSummary}
            </p>
          </div>
          {!state.running && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Measurable Progress Bar */}
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-200">{state.label}</span>
            <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-white">
              {state.percent}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                state.error ? 'bg-red-500' : state.done ? 'bg-emerald-600' : 'bg-blue-600'
              }`}
              style={{ width: `${state.percent}%` }}
            />
          </div>
        </div>

        {/* Step Checklist */}
        <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
          {STEPS.map((label, idx) => {
            const stepNum = idx + 1;
            const completed = state.done || state.step > stepNum;
            const active = state.running && state.step === stepNum;
            return (
              <div key={label} className="flex items-center gap-2.5 text-xs">
                {completed ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : active ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
                )}
                <span
                  className={
                    completed
                      ? 'text-slate-900 dark:text-slate-100'
                      : active
                        ? 'font-medium text-blue-600 dark:text-blue-400'
                        : 'text-slate-400 dark:text-slate-500'
                  }
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Coverage Counters */}
        <div className="mt-5 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 text-left dark:border-slate-800">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Profiles available</div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
              {state.availableCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Profiles analysed</div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
              {state.analyzedCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Recommendations</div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
              {state.foundCount}
            </div>
          </div>
        </div>

        {state.lastAnalyzedAt && (
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            Last analysed: {formatDateTime(state.lastAnalyzedAt)}
          </p>
        )}

        {state.error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {state.error}
          </div>
        )}

        {(state.done || state.error) && (
          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Close
            </button>
            {state.done && (
              <button
                type="button"
                onClick={onViewResults}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                View Recommended Connections
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
