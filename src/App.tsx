import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Calculator,
  LineChart,
  ShieldCheck,
  FileSearch,
  FileText,
  Bookmark,
  Sparkles,
  CreditCard,
  Settings,
  Sun,
  Moon,
  Menu,
  X,
  Home,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { LandingView, type AppRoute } from './views/LandingView';
import { AuthGate } from './views/AuthGate';
import { DashboardView } from './views/DashboardView';
import { CalculatorsView } from './views/CalculatorsView';
import { FinancialAnalysisView } from './views/FinancialAnalysisView';
import { AuditSuiteView } from './views/AuditSuiteView';
import { DocumentIntelligenceView } from './views/DocumentIntelligenceView';
import { ReportsView } from './views/ReportsView';
import { SavedProjectsView } from './views/SavedProjectsView';
import { AiAssistantView } from './views/AiAssistantView';
import { PricingView } from './views/PricingView';
import { AccountView } from './views/AccountView';
import { GuidesView } from './views/GuidesView';
import { SelfTestView } from './views/SelfTestView';
import { LegalPagesView, type LegalPageId } from './views/LegalPagesView';
import { ConsentBanner } from './components/ConsentBanner';
import { CALCULATORS } from './engines/calculators';
import { ISO_CURRENCIES } from './engines/currency';
import { applyRouteSeoHead } from './lib/seoHead';
import { getGuideBySlug } from './data/seoGuidesData';
import { STANDING_ANALYTICAL_DISCLAIMER } from './engines/unifiedAuditEngine';

const ROUTE_TITLES: Record<AppRoute, string> = {
  home: 'Home',
  dashboard: 'Dashboard',
  calculators: 'Financial Calculators',
  analysis: 'Financial Analysis',
  audit: 'Professional Audit Suite',
  documents: 'Document Intelligence',
  reports: 'Reports & Exports',
  saved: 'Saved Projects',
  assistant: 'AI Assistant',
  pricing: 'Pricing',
  account: 'Account & Settings',
  guides: 'Audit & Accounting Guides',
  about: 'About CalcuAudit',
  contact: 'Contact',
  'privacy-policy': 'Privacy Policy',
  terms: 'Terms of Service',
  'cookie-policy': 'Cookie Policy',
  disclaimer: 'Professional Disclaimer',
  'self-test': 'Self-Test Verification',
};

const PROTECTED_ROUTES = new Set<AppRoute>([
  'dashboard',
  'analysis',
  'audit',
  'documents',
  'reports',
  'saved',
  'assistant',
  'account',
]);

const LEGAL_ROUTES = new Set<AppRoute>([
  'about',
  'contact',
  'privacy-policy',
  'terms',
  'cookie-policy',
  'disclaimer',
]);

function parseUrlLocation(): { route: AppRoute; calcId: string | null; guideSlug: string | null } {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  const autoStart = params.get('autostart') === '1';

  if (path === '/' || path === '') {
    return { route: autoStart ? 'dashboard' : 'home', calcId: null, guideSlug: null };
  }
  if (path === '/calculators') return { route: 'calculators', calcId: null, guideSlug: null };
  if (path.startsWith('/calculators/')) {
    const slug = decodeURIComponent(path.slice('/calculators/'.length));
    const match = CALCULATORS.find((c) => c.slug === slug || c.id === slug);
    return { route: 'calculators', calcId: match?.id ?? null, guideSlug: null };
  }
  if (path === '/guides') return { route: 'guides', calcId: null, guideSlug: null };
  if (path.startsWith('/guides/')) {
    const slug = decodeURIComponent(path.slice('/guides/'.length));
    return { route: 'guides', calcId: null, guideSlug: slug || null };
  }
  const seg = path.slice(1) as AppRoute;
  if (seg in ROUTE_TITLES) return { route: seg, calcId: null, guideSlug: null };
  return { route: 'home', calcId: null, guideSlug: null };
}

function buildUrlForRoute(route: AppRoute, calcId?: string | null, guideSlug?: string | null): string {
  if (route === 'home') return '/';
  if (route === 'calculators' && calcId) {
    const match = CALCULATORS.find((c) => c.id === calcId || c.slug === calcId);
    if (match) return `/calculators/${match.slug}`;
  }
  if (route === 'guides' && guideSlug) {
    return `/guides/${guideSlug}`;
  }
  return `/${route}`;
}

function CalcuAuditShell() {
  const {
    user,
    sandboxMode,
    isAuthorizedWorkspace,
    signInWithGoogle,
    theme,
    toggleTheme,
    currency,
    setCurrency,
    setActiveRoute,
    toasts,
    dismissToast,
  } = useWorkspace();

  const initial = parseUrlLocation();
  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [selectedCalcId, setSelectedCalcId] = useState<string | null>(initial.calcId);
  const [selectedGuideSlug, setSelectedGuideSlug] = useState<string | null>(initial.guideSlug);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigate = useCallback((nextRoute: AppRoute, calcId?: string | null, guideSlug?: string | null) => {
    const nextCalc = calcId !== undefined ? calcId : null;
    const nextGuide = guideSlug !== undefined ? guideSlug : null;
    setRoute(nextRoute);
    setSelectedCalcId(nextCalc);
    setSelectedGuideSlug(nextGuide);
    setMobileMenuOpen(false);
    const nextUrl = buildUrlForRoute(nextRoute, nextCalc, nextGuide);
    if (window.location.pathname !== nextUrl) {
      window.history.pushState({ route: nextRoute, calcId: nextCalc, guideSlug: nextGuide }, '', nextUrl);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseUrlLocation();
      setRoute(parsed.route);
      setSelectedCalcId(parsed.calcId);
      setSelectedGuideSlug(parsed.guideSlug);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const currentPath = buildUrlForRoute(route, selectedCalcId, selectedGuideSlug);
    if (route === 'guides' && selectedGuideSlug) {
      const guide = getGuideBySlug(selectedGuideSlug);
      if (guide) {
        applyRouteSeoHead({
          path: currentPath,
          title: guide.metaTitle,
          description: guide.metaDescription,
          ogType: 'article',
          breadcrumbs: [
            { name: 'Home', path: '/' },
            { name: 'Guides', path: '/guides' },
            { name: guide.category, path: currentPath },
          ],
          faqs: guide.faqs,
        });
      }
    } else {
      applyRouteSeoHead({
        path: currentPath,
        title: `${ROUTE_TITLES[route]} | CalcuAudit`,
        description:
          route === 'guides'
            ? 'Practitioner guides on ISA 320 materiality, IAS 1.74 covenants, IFRS 9 ECL, ISA 450 SUD, financial ratios, ISA 570 going concern, and live sample report.'
            : 'CalcuAudit — Financial Intelligence. Professional Audit. Clear Decisions. Deterministic IFRS, US GAAP & ISA browser workbench.',
        ogType: 'website',
        breadcrumbs:
          route === 'home'
            ? [{ name: 'Home', path: '/' }]
            : [
                { name: 'Home', path: '/' },
                { name: ROUTE_TITLES[route], path: currentPath },
              ],
      });
    }
    setActiveRoute(route);
  }, [route, selectedCalcId, selectedGuideSlug, setActiveRoute]);

  const usePublicShell =
    route === 'home' ||
    route === 'pricing' ||
    route === 'guides' ||
    route === 'self-test' ||
    LEGAL_ROUTES.has(route) ||
    !isAuthorizedWorkspace;

  const sidebarItems: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'calculators', label: 'Calculators (24)', icon: Calculator },
    { id: 'analysis', label: 'Financial Analysis', icon: LineChart },
    { id: 'audit', label: 'Audit Suite', icon: ShieldCheck },
    { id: 'documents', label: 'Document Intelligence', icon: FileSearch },
    { id: 'reports', label: 'Reports & Exports', icon: FileText },
    { id: 'saved', label: 'Saved Projects', icon: Bookmark },
    { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
    { id: 'pricing', label: 'Pricing', icon: CreditCard },
    { id: 'account', label: 'Account & Settings', icon: Settings },
  ];

  const renderMainContent = () => {
    if (PROTECTED_ROUTES.has(route) && !isAuthorizedWorkspace) {
      return <AuthGate sectionTitle={ROUTE_TITLES[route]} />;
    }
    switch (route) {
      case 'home':
        return <LandingView onNavigate={navigate} />;
      case 'dashboard':
        return <DashboardView onNavigate={navigate} />;
      case 'calculators':
        return (
          <CalculatorsView
            initialCalcId={selectedCalcId}
            onSelectCalcId={(id) => {
              setSelectedCalcId(id);
              const url = buildUrlForRoute('calculators', id);
              if (window.location.pathname !== url) {
                window.history.pushState({ route: 'calculators', calcId: id }, '', url);
              }
            }}
          />
        );
      case 'analysis':
        return <FinancialAnalysisView />;
      case 'audit':
        return <AuditSuiteView />;
      case 'documents':
        return <DocumentIntelligenceView onNavigate={navigate} />;
      case 'reports':
        return <ReportsView />;
      case 'saved':
        return <SavedProjectsView onNavigate={navigate} />;
      case 'assistant':
        return <AiAssistantView />;
      case 'pricing':
        return <PricingView onNavigate={navigate} />;
      case 'account':
        return <AccountView />;
      case 'guides':
        return (
          <GuidesView
            slug={selectedGuideSlug ?? undefined}
            onSelectGuide={(slug) => navigate('guides', null, slug)}
            onBackToIndex={() => navigate('guides', null, null)}
            onNavigateTool={(tool) => navigate(tool)}
          />
        );
      case 'self-test':
        return <SelfTestView />;
      case 'about':
      case 'contact':
      case 'privacy-policy':
      case 'terms':
      case 'cookie-policy':
      case 'disclaimer':
        return (
          <LegalPagesView
            page={route as LegalPageId}
            onNavigateLegal={(p) => navigate(p)}
          />
        );
      default:
        return <LandingView onNavigate={navigate} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {usePublicShell ? (
        /* Clean 3-Zone Public Header + Content */
        <div className="flex flex-col min-h-screen">
          <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 no-print">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
              {/* Zone 1: Brand Wordmark */}
              <button
                type="button"
                onClick={() => navigate('home')}
                className="flex items-center gap-2.5 text-left"
              >
                <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-blue-900 text-white flex items-center justify-center font-bold text-sm tracking-tight">
                  CA
                </div>
                <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  CALCUAUDIT
                </span>
              </button>

              {/* Zone 2: Minimal Navigation Links */}
              <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
                {[
                  { id: 'calculators' as AppRoute, label: 'Calculators' },
                  { id: 'analysis' as AppRoute, label: 'Financial Analysis' },
                  { id: 'audit' as AppRoute, label: 'Audit Suite' },
                  { id: 'guides' as AppRoute, label: 'Guides' },
                  { id: 'pricing' as AppRoute, label: 'Pricing' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`transition-colors ${
                      route === item.id
                        ? 'text-blue-900 dark:text-blue-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>

              {/* Zone 3: Theme + Primary Action */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </button>
                {isAuthorizedWorkspace ? (
                  <button
                    type="button"
                    onClick={() => navigate('dashboard')}
                    className="h-9 px-3.5 sm:px-4 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Open Workspace
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="h-9 px-3.5 sm:px-4 rounded-lg bg-slate-900 dark:bg-blue-900 hover:opacity-90 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Sign in<span className="hidden sm:inline"> with Google</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-label="Toggle menu"
                  className="md:hidden p-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {mobileMenuOpen && (
              <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3 flex flex-col gap-1">
                {(['home', 'calculators', 'analysis', 'audit', 'reports', 'pricing', 'dashboard'] as AppRoute[]).map(
                  (r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => navigate(r)}
                      className="text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {ROUTE_TITLES[r]}
                    </button>
                  )
                )}
              </div>
            )}
          </header>

          <main className="flex-1">
            <AnimatePresence mode="wait">
              <motion.div
                key={`pub-${route}-${selectedCalcId ?? ''}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                {route === 'calculators' ? (
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">{renderMainContent()}</div>
                ) : (
                  renderMainContent()
                )}
              </motion.div>
            </AnimatePresence>
          </main>

          <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-10 px-4 sm:px-6 no-print">
            <div className="max-w-7xl mx-auto flex flex-col gap-6 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <p className="font-bold text-slate-900 dark:text-white tracking-tight">
                    CALCUAUDIT — Financial Intelligence. Professional Audit. Clear Decisions.
                  </p>
                  <p className="mt-1">
                    Deterministic Decimal.js calculators · IFRS · US GAAP · UK FRS 102 · German HGB · French PCG · IFRS for SMEs.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <button type="button" onClick={() => navigate('guides')} className="hover:text-slate-900 dark:hover:text-white">
                    Technical Guides
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('guides', null, 'interactive-sample-audit-report')}
                    className="hover:text-slate-900 dark:hover:text-white"
                  >
                    Sample Report
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('self-test')}
                    className="hover:text-slate-900 dark:hover:text-white"
                  >
                    Self-Test
                  </button>
                  <button type="button" onClick={() => navigate('about')} className="hover:text-slate-900 dark:hover:text-white">
                    About
                  </button>
                  <button type="button" onClick={() => navigate('contact')} className="hover:text-slate-900 dark:hover:text-white">
                    Contact
                  </button>
                  <button type="button" onClick={() => navigate('privacy-policy')} className="hover:text-slate-900 dark:hover:text-white">
                    Privacy Policy
                  </button>
                  <button type="button" onClick={() => navigate('terms')} className="hover:text-slate-900 dark:hover:text-white">
                    Terms
                  </button>
                  <button type="button" onClick={() => navigate('cookie-policy')} className="hover:text-slate-900 dark:hover:text-white">
                    Cookies
                  </button>
                  <button type="button" onClick={() => navigate('disclaimer')} className="hover:text-slate-900 dark:hover:text-white">
                    Disclaimer
                  </button>
                  <a href="/sitemap.xml" className="hover:text-slate-900 dark:hover:text-white">
                    Sitemap
                  </a>
                </div>
              </div>
              <p className="border-t border-slate-100 dark:border-slate-900 pt-4 text-[11px] text-slate-500">
                {STANDING_ANALYTICAL_DISCLAIMER}
              </p>
            </div>
          </footer>
        </div>
      ) : (
        /* Authenticated / Sandbox Workspace Shell (Sidebar + Breadcrumb Bar) */
        <div className="flex min-h-screen">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen no-print">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="flex items-center gap-2.5"
              >
                <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-blue-900 text-white flex items-center justify-center font-bold text-xs">
                  CA
                </div>
                <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                  CALCUAUDIT
                </span>
              </button>
              <button
                type="button"
                onClick={() => navigate('home')}
                title="Public Landing Page"
                className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-md"
              >
                <Home className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-blue-900 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3.5 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => navigate('account')}
                className="w-full flex items-center gap-2.5 p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
              >
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Profile'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-300">
                    {user ? (user.displayName || 'U')[0] : 'SB'}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {user ? user.displayName || 'CalcuAudit Member' : 'Interactive Sandbox'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {user ? user.email : 'Local session'}
                  </p>
                </div>
              </button>
            </div>
          </aside>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 lg:hidden flex">
              <div className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full flex flex-col">
                <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
                  <span className="text-sm font-extrabold text-slate-900 dark:text-white">CALCUAUDIT</span>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 text-slate-500"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => navigate('home')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Home className="w-4 h-4" />
                    Home
                  </button>
                  {sidebarItems.map((item) => {
                    const Icon = item.icon;
                    const active = route === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold ${
                          active
                            ? 'bg-blue-900 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </button>
                    );
                  })}
                </nav>
              </div>
              <div
                className="flex-1 bg-slate-950/50"
                onClick={() => setMobileMenuOpen(false)}
              />
            </div>
          )}

          {/* Main Workspace Area */}
          <div className="flex-1 flex flex-col min-w-0">
            <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation"
                  className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    CalcuAudit Workspace / <span className="font-semibold text-slate-900 dark:text-white">{ROUTE_TITLES[route]}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {sandboxMode && !user && (
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="hidden sm:inline-flex items-center h-8 px-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-[11px] font-semibold text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60"
                  >
                    Sandbox · Sign in with Google for Cloud Sync
                  </button>
                )}

                <select
                  aria-label="Workspace currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="h-8 px-2 text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
                >
                  {ISO_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle color theme"
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </button>
              </div>
            </header>

            <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`ws-${route}-${selectedCalcId ?? ''}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                >
                  {renderMainContent()}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </div>
      )}

      {/* Toast Notification Stack */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none no-print">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-lg border shadow-md text-xs ${
                t.tone === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : t.tone === 'error'
                  ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
              }`}
            >
              {t.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : t.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              ) : (
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-700 dark:text-blue-400" />
              )}
              <span className="flex-1 leading-relaxed">{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <ConsentBanner onNavigateLegal={(legalRoute) => navigate(legalRoute)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <CalcuAuditShell />
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
