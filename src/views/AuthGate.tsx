import React from 'react';
import { ShieldCheck, Lock, AlertCircle, ArrowRight } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

interface AuthGateProps {
  sectionTitle: string;
}

export function AuthGate({ sectionTitle }: AuthGateProps) {
  const { signInWithGoogle, authLoading, authError, enterSandbox } = useWorkspace();

  return (
    <div className="max-w-xl mx-auto py-16 px-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
        <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 mb-5">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Sign in to access {sectionTitle}
        </h1>
        <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          CalcuAudit uses Google Sign-In via Firebase Authentication to isolate private client
          engagements, saved calculations, audit working papers, and financial reports.
        </p>

        {authError && (
          <div className="mt-4 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Authentication could not be completed</p>
              <p className="mt-0.5">{authError}</p>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            disabled={authLoading}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{authLoading ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
          </button>

          <button
            type="button"
            onClick={enterSandbox}
            className="w-full py-2.5 px-4 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Explore Interactive Sandbox (Local Session)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Google is the sole authentication provider. Sandbox mode runs locally in your browser with
          sample audit data and does not persist to cloud storage until you sign in.
        </p>
      </div>
    </div>
  );
}
