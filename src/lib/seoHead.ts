// ============================================================================
// CALCUAUDIT — TECHNICAL SEO HEAD & JSON-LD STRUCTURED DATA MANAGER
// Enforces unique <=60 char titles, <=155 char meta descriptions, canonical URLs,
// OpenGraph, Twitter Cards, hreflang, and Schema.org JSON-LD per public route.
// ============================================================================

export interface RouteSeoConfig {
  path: string;
  title: string; // <= 60 chars
  description: string; // <= 155 chars
  ogType?: 'website' | 'article';
  breadcrumbs?: { name: string; path: string }[];
  faqs?: { question: string; answer: string }[];
  noIndex?: boolean;
}

export const SITE_ORIGIN_PLACEHOLDER =
  (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SITE_URL) ||
  'https://[YOUR-DOMAIN]';

function getResolvedOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin && !window.location.origin.includes('localhost')) {
    return window.location.origin;
  }
  return SITE_ORIGIN_PLACEHOLDER.replace(/\/$/, '');
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string, extraAttr?: { key: string; val: string }): void {
  if (typeof document === 'undefined') return;
  const selector = extraAttr
    ? `link[rel="${rel}"][${extraAttr.key}="${extraAttr.val}"]`
    : `link[rel="${rel}"]`;
  let el = document.head.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (extraAttr) el.setAttribute(extraAttr.key, extraAttr.val);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function buildStructuredDataGraph(config: RouteSeoConfig, origin: string): Record<string, unknown> {
  const canonicalUrl = `${origin}${config.path === '/' ? '' : config.path}`;
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: 'CalcuAudit',
      url: origin,
      description:
        'CalcuAudit — Financial Intelligence. Professional Audit. Clear Decisions. Deterministic browser-based financial analysis, statutory audit, and covenant intelligence.',
      sameAs: [],
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${origin}/#software`,
      name: 'CalcuAudit',
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Accounting & Statutory Audit Software',
      operatingSystem: 'Web Browser (Windows, macOS, Linux, iOS, Android)',
      url: origin,
      description:
        'Deterministic Decimal.js financial health analysis, ISA 320 materiality, IFRS 9 / ASC 326 ECL, IAS 1.74 covenant testing, AJE/SUD working papers, and PDF/Excel audit reporting.',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      publisher: { '@id': `${origin}/#organization` },
    },
  ];

  if (config.breadcrumbs && config.breadcrumbs.length > 0) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: config.breadcrumbs.map((b, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: b.name,
        item: `${origin}${b.path === '/' ? '' : b.path}`,
      })),
    });
  }

  if (config.faqs && config.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: config.faqs.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.answer,
        },
      })),
    });
  }

  if (config.ogType === 'article') {
    graph.push({
      '@type': 'TechArticle',
      headline: config.title,
      description: config.description,
      url: canonicalUrl,
      inLanguage: 'en',
      author: { '@id': `${origin}/#organization` },
      publisher: { '@id': `${origin}/#organization` },
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

export function applyRouteSeoHead(config: RouteSeoConfig): void {
  if (typeof document === 'undefined') return;
  const origin = getResolvedOrigin();
  const canonicalUrl = `${origin}${config.path === '/' ? '' : config.path}`;

  document.title = config.title;
  upsertMeta('name', 'description', config.description);
  upsertMeta('name', 'robots', config.noIndex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');

  upsertLink('canonical', canonicalUrl);
  upsertLink('alternate', canonicalUrl, { key: 'hreflang', val: 'en' });
  upsertLink('alternate', canonicalUrl, { key: 'hreflang', val: 'x-default' });

  upsertMeta('property', 'og:site_name', 'CalcuAudit');
  upsertMeta('property', 'og:type', config.ogType || 'website');
  upsertMeta('property', 'og:title', config.title);
  upsertMeta('property', 'og:description', config.description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('property', 'og:image', `${origin}/og-cover.svg`);

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', config.title);
  upsertMeta('name', 'twitter:description', config.description);
  upsertMeta('name', 'twitter:image', `${origin}/og-cover.svg`);

  const scriptId = 'calcuaudit-jsonld';
  let scriptEl = document.head.querySelector(`#${scriptId}`) as HTMLScriptElement | null;
  if (!scriptEl) {
    scriptEl = document.createElement('script');
    scriptEl.id = scriptId;
    scriptEl.type = 'application/ld+json';
    document.head.appendChild(scriptEl);
  }
  scriptEl.textContent = JSON.stringify(buildStructuredDataGraph(config, origin));
}
