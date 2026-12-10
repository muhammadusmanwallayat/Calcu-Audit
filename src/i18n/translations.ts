// ============================================================================
// CALCUAUDIT — INTERNATIONALIZATION (i18n) & RTL LAYOUT LAYER (PART 5.2)
// English default; ready for Arabic (RTL), Spanish, French, German, Urdu (RTL).
// ============================================================================

export type SupportedLocale = 'en' | 'ar' | 'es' | 'fr' | 'de' | 'ur';

export interface LocaleConfig {
  code: SupportedLocale;
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
  numberLocale: string;
}

export const SUPPORTED_LOCALES: LocaleConfig[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr', numberLocale: 'en-US' },
  { code: 'ar', label: 'Arabic (RTL)', nativeLabel: 'العربية', dir: 'rtl', numberLocale: 'ar-AE' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', dir: 'ltr', numberLocale: 'es-ES' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', dir: 'ltr', numberLocale: 'fr-FR' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', dir: 'ltr', numberLocale: 'de-DE' },
  { code: 'ur', label: 'Urdu (RTL)', nativeLabel: 'اردو', dir: 'rtl', numberLocale: 'ur-PK' },
];

export interface UiDictionary {
  tagline: string;
  disclaimer: string;
  universalWorkbench: string;
  uploadPrompt: string;
  mappingWizard: string;
  unmappedQueue: string;
  noCovenants: string;
  reconciliationGate: string;
  clearLocalData: string;
  selfTestTitle: string;
  asSubmitted: string;
  postBooked: string;
  fullyAdjusted: string;
  auditRisk: string;
}

const DICTIONARIES: Record<SupportedLocale, UiDictionary> = {
  en: {
    tagline: 'CalcuAudit — Financial Intelligence. Professional Audit. Clear Decisions.',
    disclaimer: 'Analytical aid. Not an audit opinion, legal or financial advice. Professional judgment is required.',
    universalWorkbench: 'Universal Accounting, Audit & Covenant Engine',
    uploadPrompt: 'Upload CSV, TSV, XLSX, JSON, or text-based PDF Trial Balance',
    mappingWizard: 'Column & Chart-of-Accounts Mapping Wizard',
    unmappedQueue: 'Unmapped Accounts Queue',
    noCovenants: 'No covenants entered',
    reconciliationGate: 'Runtime Reconciliation Gate',
    clearLocalData: 'Clear All Local Data',
    selfTestTitle: 'Browser Universal Self-Test Suite (F1–F10 & Invariants)',
    asSubmitted: 'As Submitted',
    postBooked: 'Post-Booked',
    fullyAdjusted: 'Fully Adjusted (Pro-Forma)',
    auditRisk: 'Audit-Risk (Pro-Forma)',
  },
  ar: {
    tagline: 'كالكو أوديت — الذكاء المالي. التدقيق المهني. قرارات واضحة.',
    disclaimer: 'أداة تحليلية مساعدة. ليست رأياً تدقيقياً أو استشارة قانونية أو مالية. يتطلب الأمر حكماً مهنياً.',
    universalWorkbench: 'محرك المحاسبة والتدقيق والتعهدات الشامل',
    uploadPrompt: 'ارفع ميزان المراجعة بصيغة CSV أو XLSX أو JSON أو PDF نصي',
    mappingWizard: 'معالج مطابقة الأعمدة ودليل الحسابات',
    unmappedQueue: 'قائمة الحسابات غير المصنفة',
    noCovenants: 'لم يتم إدخال تعهدات تمويلية',
    reconciliationGate: 'بوابة المطابقة الفورية',
    clearLocalData: 'مسح جميع البيانات المحلية',
    selfTestTitle: 'اختبار التحقق الذاتي الشامل (F1–F10)',
    asSubmitted: 'كما هو مقدم',
    postBooked: 'بعد القيود المسجلة',
    fullyAdjusted: 'معدل بالكامل (افتراضي)',
    auditRisk: 'مخاطر التدقيق (افتراضي)',
  },
  es: {
    tagline: 'CalcuAudit — Inteligencia Financiera. Auditoría Profesional. Decisiones Claras.',
    disclaimer: 'Ayuda analítica. No constituye opinión de auditoría ni asesoramiento legal o financiero. Se requiere juicio profesional.',
    universalWorkbench: 'Motor Universal de Contabilidad, Auditoría y Covenants',
    uploadPrompt: 'Cargar Balance de Comprobación en CSV, TSV, XLSX, JSON o PDF con texto',
    mappingWizard: 'Asistente de Mapeo de Columnas y Plan de Cuentas',
    unmappedQueue: 'Cola de Cuentas Sin Mapear',
    noCovenants: 'Sin covenants configurados',
    reconciliationGate: 'Puerta de Conciliación en Tiempo Real',
    clearLocalData: 'Borrar Todos los Datos Locales',
    selfTestTitle: 'Suite de Autoprueba Universal (F1–F10 e Invariantes)',
    asSubmitted: 'Según Presentado',
    postBooked: 'Post-Contabilizado',
    fullyAdjusted: 'Totalmente Ajustado (Pro-Forma)',
    auditRisk: 'Riesgo de Auditoría (Pro-Forma)',
  },
  fr: {
    tagline: 'CalcuAudit — Intelligence Financière. Audit Professionnel. Décisions Claires.',
    disclaimer: 'Aide analytique. Ne constitue pas une opinion d’audit ni un conseil juridique ou financier. Un jugement professionnel est requis.',
    universalWorkbench: 'Moteur Universel de Comptabilité, Audit et Covenants',
    uploadPrompt: 'Importer une Balance Générale CSV, TSV, XLSX, JSON ou PDF textuel',
    mappingWizard: 'Assistant de Correspondance des Colonnes et Plan Comptable',
    unmappedQueue: 'Comptes Non Affectés',
    noCovenants: 'Aucun covenant saisi',
    reconciliationGate: 'Contrôle de Réconciliation en Direct',
    clearLocalData: 'Effacer Toutes les Données Locales',
    selfTestTitle: 'Auto-Test Universel Navigateur (F1–F10 & Invariants)',
    asSubmitted: 'Tel que Soumis',
    postBooked: 'Après Écritures Comptabilisées',
    fullyAdjusted: 'Entièrement Ajusté (Pro-Forma)',
    auditRisk: 'Risque d’Audit (Pro-Forma)',
  },
  de: {
    tagline: 'CalcuAudit — Finanzintelligenz. Professionelle Prüfung. Klare Entscheidungen.',
    disclaimer: 'Analytische Arbeitshilfe. Kein Bestätigungsvermerk und keine Rechts- oder Finanzberatung. Berufliches Ermessen ist erforderlich.',
    universalWorkbench: 'Universelle Rechnungslegungs-, Prüfungs- & Covenant-Engine',
    uploadPrompt: 'Summen- und Saldenliste als CSV, TSV, XLSX, JSON oder Text-PDF laden',
    mappingWizard: 'Spalten- & Kontenplan-Zuordnungsassistent',
    unmappedQueue: 'Nicht zugeordnete Konten',
    noCovenants: 'Keine Covenants erfasst',
    reconciliationGate: 'Laufzeit-Abstimmungsprüfung',
    clearLocalData: 'Alle lokalen Daten löschen',
    selfTestTitle: 'Universelle Selbsttest-Suite (F1–F10 & Invarianten)',
    asSubmitted: 'Wie eingereicht',
    postBooked: 'Nach gebuchten Anpassungen',
    fullyAdjusted: 'Vollständig angepasst (Pro-Forma)',
    auditRisk: 'Prüfungsrisiko (Pro-Forma)',
  },
  ur: {
    tagline: 'کیلکو آڈٹ — مالیاتی ذہانت۔ پیشہ ورانہ آڈٹ۔ واضح فیصلے۔',
    disclaimer: 'تجزیائی معاونت۔ یہ آڈٹ رائے یا قانونی/مالی مشورہ نہیں ہے۔ پیشہ ورانہ فیصلہ ضروری ہے۔',
    universalWorkbench: 'یونیورسل اکاؤنٹنگ، آڈٹ اور کوونینٹ انجن',
    uploadPrompt: 'CSV، XLSX، JSON یا ٹیکسٹ PDF ٹرائل بیلنس اپ لوڈ کریں',
    mappingWizard: 'کالم اور چارٹ آف اکاؤنٹس میپنگ وزرڈ',
    unmappedQueue: 'غیر میپ شدہ اکاؤنٹس',
    noCovenants: 'کوئی کوونینٹ درج نہیں',
    reconciliationGate: 'رن ٹائم ریکنسلیشن چیک',
    clearLocalData: 'تمام مقامی ڈیٹا صاف کریں',
    selfTestTitle: 'براؤزر سیلف ٹیسٹ سوئٹ (F1–F10)',
    asSubmitted: 'جیسا جمع کرایا گیا',
    postBooked: 'درج شدہ ایڈجسٹمنٹس کے بعد',
    fullyAdjusted: 'مکمل ایڈجسٹ شدہ (پروفارما)',
    auditRisk: 'آڈٹ رسک (پروفارما)',
  },
};

export function getLocaleConfig(locale: SupportedLocale): LocaleConfig {
  return SUPPORTED_LOCALES.find((l) => l.code === locale) ?? SUPPORTED_LOCALES[0];
}

export function getDictionary(locale: SupportedLocale): UiDictionary {
  return DICTIONARIES[locale] ?? DICTIONARIES.en;
}
