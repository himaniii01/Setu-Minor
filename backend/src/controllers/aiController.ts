import { Response } from 'express';
import { z } from 'zod';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';

export const aiChatSchema = z.object({
  message: z.string().trim().min(2, 'Message is too short').max(1000, 'Message is too long'),
  language: z.enum(['en', 'hi', 'hinglish']).optional().default('en')
});

interface KnowledgeChunk {
  id: string;
  title: string;
  type: 'SERVICE' | 'ELIGIBILITY_RULE' | 'PLATFORM_GUIDE' | 'USER_APPLICATION';
  code?: string;
  url: string;
  content: string;
  score: number;
}

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'a', 'an', 'of', 'to', 'in', 'for', 'on', 'and', 'or', 'how', 'what',
  'when', 'where', 'can', 'i', 'my', 'me', 'tell', 'about', 'do', 'does', 'with', 'by', 'from',
  'kya', 'kaise', 'hai', 'hain', 'ka', 'ki', 'ke', 'ko', 'se', 'aur', 'par', 'mein', 'me', 'batao',
  'क्या', 'कैसे', 'है', 'हैं', 'का', 'की', 'के', 'को', 'से', 'और', 'पर', 'में', 'बताओ', 'चाहिए'
]);

const HINGLISH_MARKERS = [
  'kya', 'kaise', 'mera', 'mere', 'meri', 'chahiye', 'batao', 'bataiye', 'yojana', 'praman',
  'patra', 'aavedan', 'patrata', 'niyam', 'dastavez', 'jankari', 'sthiti', 'milega', 'karna',
  'kare', 'hoga', 'nahi', 'kitna', 'kitni', 'kaun', 'aay', 'niwas', 'jaati', 'shikayat'
];

// Maps Hindi (Devanagari) & Hinglish terms to canonical catalog search terms
const MULTILINGUAL_SYNONYMS: Record<string, string[]> = {
  // Income certificate
  aay: ['income', 'certificate', 'inc-cert-01'],
  income: ['income', 'certificate', 'inc-cert-01'],
  आय: ['income', 'certificate', 'inc-cert-01'],
  praman: ['certificate'],
  patra: ['certificate'],
  प्रमाणपत्र: ['certificate'],
  प्रमाण: ['certificate'],
  // Residence / Domicile
  niwas: ['domicile', 'residence', 'certificate', 'res-cert-02'],
  domicile: ['domicile', 'residence', 'res-cert-02'],
  निवास: ['domicile', 'residence', 'res-cert-02'],
  // Scholarship / Education
  chhatravritti: ['scholarship', 'tuition', 'merit', 'sch-post-01'],
  scholarship: ['scholarship', 'tuition', 'merit', 'sch-post-01'],
  छात्रवृत्ति: ['scholarship', 'tuition', 'merit', 'sch-post-01'],
  padhai: ['education', 'scholarship'],
  fees: ['tuition', 'fee', 'reimbursement', 'sch-post-01'],
  fee: ['tuition', 'fee', 'reimbursement', 'sch-post-01'],
  // Health
  swasthya: ['health', 'insurance', 'pm-jay', 'hlt-card-01'],
  health: ['health', 'insurance', 'pm-jay', 'hlt-card-01'],
  ayushman: ['health', 'insurance', 'pm-jay', 'hlt-card-01'],
  स्वास्थ्य: ['health', 'insurance', 'pm-jay', 'hlt-card-01'],
  आयुष्मान: ['health', 'insurance', 'pm-jay', 'hlt-card-01'],
  // Farmer / Agriculture
  kisan: ['farmer', 'pm-kisan', 'agriculture', 'agr-ksn-01'],
  kheti: ['farmer', 'agriculture', 'agr-ksn-01'],
  किसान: ['farmer', 'pm-kisan', 'agriculture', 'agr-ksn-01'],
  कृषि: ['farmer', 'agriculture', 'agr-ksn-01'],
  // Housing
  awas: ['housing', 'pmay', 'urban', 'hsg-appl-01'],
  makaan: ['housing', 'pmay', 'hsg-appl-01'],
  ghar: ['housing', 'pmay', 'hsg-appl-01'],
  आवास: ['housing', 'pmay', 'hsg-appl-01'],
  // Driving license
  license: ['driving', 'learner', 'llr', 'rto-lic-01'],
  driving: ['driving', 'learner', 'llr', 'rto-lic-01'],
  rto: ['driving', 'learner', 'llr', 'rto-lic-01'],
  लाइसेंस: ['driving', 'learner', 'llr', 'rto-lic-01'],
  // Documents & Vault & DigiLocker
  dastavez: ['document', 'vault', 'digilocker'],
  kagaz: ['document', 'vault'],
  दस्तावेज़: ['document', 'vault', 'digilocker'],
  दस्तावेज: ['document', 'vault', 'digilocker'],
  डिजिलॉकर: ['digilocker', 'vault'],
  // Consent & Privacy
  sahmati: ['consent', 'privacy'],
  सहमति: ['consent', 'privacy'],
  गोपनीयता: ['consent', 'privacy'],
  // Eligibility
  patrata: ['eligibility', 'rules', 'criteria'],
  niyam: ['eligibility', 'rules', 'criteria'],
  पात्रता: ['eligibility', 'rules', 'criteria'],
  नियम: ['eligibility', 'rules', 'criteria'],
  // Tracking & Application
  aavedan: ['application', 'track', 'status'],
  sthiti: ['status', 'track'],
  आवेदन: ['application', 'track', 'status'],
  स्थिति: ['status', 'track'],
  ट्रैक: ['track', 'status'],
  // Grievance
  shikayat: ['grievance', 'complaint'],
  शिकायत: ['grievance', 'complaint']
};

type ResponseLang = 'en' | 'hi' | 'hinglish';

const detectResponseLanguage = (message: string, requested: ResponseLang): ResponseLang => {
  if (/[\u0900-\u097F]/.test(message)) return 'hi';
  const words = message.toLowerCase().split(/\s+/);
  const hinglishHits = words.filter((w) => HINGLISH_MARKERS.includes(w.replace(/[^a-z]/g, ''))).length;
  if (hinglishHits >= 1) return 'hinglish';
  return requested;
};

const tokenize = (text: string): string[] => {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
};

const expandQueryTokens = (rawTokens: string[]): string[] => {
  const expanded = new Set<string>(rawTokens);
  for (const tok of rawTokens) {
    const syns = MULTILINGUAL_SYNONYMS[tok];
    if (syns) {
      syns.forEach((s) => expanded.add(s));
    }
  }
  return Array.from(expanded);
};

const scoreChunk = (queryTokens: string[], title: string, content: string): number => {
  if (queryTokens.length === 0) return 0;
  const titleLower = title.toLowerCase();
  const contentLower = content.toLowerCase();
  const docTokens = new Set(tokenize(`${title} ${content}`));

  let score = 0;
  for (const qt of queryTokens) {
    if (titleLower.includes(qt)) score += 3;
    if (docTokens.has(qt)) score += 2;
    else if (contentLower.includes(qt)) score += 1;
  }
  return score;
};

const PLATFORM_GUIDES: Array<Omit<KnowledgeChunk, 'score'>> = [
  {
    id: 'guide-track',
    title: 'How to Track Applications',
    type: 'PLATFORM_GUIDE',
    url: '/track',
    content:
      'Track any submitted application using its unique reference number (e.g., SETU-INC-2026-XXXXX) on the Track page. Signed-in citizens also see full status history, cancellation, and reapplication options on My Dashboard.'
  },
  {
    id: 'guide-vault',
    title: 'Document Vault & DigiLocker Integration',
    type: 'PLATFORM_GUIDE',
    url: '/vault',
    content:
      'Upload PDF, JPG, or PNG documents (max 5 MB) in the Private Document Vault. Files undergo magic-byte validation and malware screening and remain pending until admin verification. DigiLocker integration currently operates in MOCK_SIMULATION mode unless official partner credentials are configured.'
  },
  {
    id: 'guide-consent',
    title: 'Consent Management & Privacy',
    type: 'PLATFORM_GUIDE',
    url: '/consents',
    content:
      'SETU requires explicit, purpose-bound citizen consent before routing application data through the gateway. Citizens can grant, deny, revoke, or renew consent at any time from the Consent Dashboard. Revoking consent blocks future gateway requests for that service.'
  },
  {
    id: 'guide-eligibility',
    title: 'Preliminary Eligibility Calculator',
    type: 'PLATFORM_GUIDE',
    url: '/schemes',
    content:
      'SETU evaluates scheme eligibility dynamically using versioned database rules covering income, age, category, gender, state, attendance, marks, and landholding. All eligibility results are preliminary assessments, not official government decisions.'
  },
  {
    id: 'guide-grievance',
    title: 'Lodging a Citizen Grievance',
    type: 'PLATFORM_GUIDE',
    url: '/grievances',
    content:
      'Signed-in citizens can lodge grievances for delayed services, portal issues, or department escalations and receive a tracking reference number (GRV-2026-XXXXX).'
  }
];

const callGeminiIfConfigured = async (
  query: string,
  language: ResponseLang,
  chunks: KnowledgeChunk[]
): Promise<string | null> => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const contextText = chunks
    .map(
      (c, i) =>
        `[Source ${i + 1}] (${c.type}) ${c.title}${c.code ? ` [${c.code}]` : ''}\n${c.content}`
    )
    .join('\n\n');

  const langInstruction =
    language === 'hi'
      ? 'Respond clearly in Hindi (Devanagari script).'
      : language === 'hinglish'
        ? 'Respond naturally and clearly in Hinglish (Hindi written in English/Roman script, keeping technical terms easy to read).'
        : 'Respond clearly and concisely in English.';

  const systemPrompt = [
    'You are SETU AI Mitra, a helpful citizen support assistant for the SETU Government Interoperability Platform.',
    'Answer strictly using the retrieved SETU knowledge context below.',
    'Never invent official government URLs, Aadhaar numbers, or claim simulated/mock integrations are official.',
    'Present eligibility outputs as preliminary assessments, not official decisions.',
    langInstruction
  ].join(' ');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${systemPrompt}\n\nRetrieved Context:\n${contextText}\n\nCitizen Question: ${query}` }]
          }
        ],
        generationConfig: { temperature: 0.2, maxOutputTokens: 450 }
      })
    });

    if (!res.ok) return null;
    const json: any = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

const SERVICE_HI_SUMMARY: Record<string, { title: string; summary: string; docs?: string }> = {
  'INC-CERT-01': {
    title: 'आय प्रमाणपत्र (INC-CERT-01)',
    summary: 'छात्रवृत्ति, सब्सिडी और कल्याणकारी योजनाओं के लिए आधिकारिक आय प्रमाणपत्र। विभाग: राजस्व विभाग। शुल्क: राज्य अनुसार (मॉक: ₹0)। अनुमानित समय: 7-15 कार्य दिवस।',
    docs: 'आवश्यक दस्तावेज़: पहचान प्रमाण, पता प्रमाण, आय घोषणा।'
  },
  'RES-CERT-02': {
    title: 'निवास / मूल निवासी प्रमाणपत्र (RES-CERT-02)',
    summary: 'स्थानीय कोटा, शिक्षा और सरकारी रोजगार के लिए राज्य निवास प्रमाण। विभाग: राजस्व विभाग। अनुमानित समय: 7-14 कार्य दिवस।',
    docs: 'आवश्यक दस्तावेज़: पहचान प्रमाण, निवास प्रमाण।'
  },
  'SCH-POST-01': {
    title: 'पोस्ट-मैट्रिक छात्रवृत्ति योजना (SCH-POST-01)',
    summary: 'पात्र कॉलेज छात्रों के लिए ट्यूशन फीस प्रतिपूर्ति और निर्वाह सहायता। विभाग: उच्च शिक्षा विभाग। शुल्क: निःशुल्क।',
    docs: 'आवश्यक दस्तावेज़: आय प्रमाणपत्र, अंकपत्र, पहचान प्रमाण।'
  },
  'SCH-MERIT-02': {
    title: 'राष्ट्रीय मेधा छात्रवृत्ति योजना (SCH-MERIT-02)',
    summary: 'कम आय वर्ग के मेधावी छात्रों के लिए वार्षिक वजीफा सहायता। विभाग: शिक्षा मंत्रालय। शुल्क: निःशुल्क।',
    docs: 'आवश्यक दस्तावेज़: आय प्रमाणपत्र, अंकपत्र, बैंक पासबुक।'
  },
  'HLT-CARD-01': {
    title: 'सार्वभौमिक स्वास्थ्य बीमा कार्ड (HLT-CARD-01)',
    summary: 'पात्र परिवारों के लिए कैशलेस अस्पताल उपचार कवरेज स्क्रीनिंग। विभाग: राष्ट्रीय स्वास्थ्य प्राधिकरण।',
    docs: 'आवश्यक दस्तावेज़: पहचान प्रमाण, राशन कार्ड।'
  },
  'AGR-KSN-01': {
    title: 'किसान आय सहायता / PM-KISAN (AGR-KSN-01)',
    summary: 'पात्र भूमिधारक किसान परिवारों के लिए प्रत्यक्ष आय सहायता स्क्रीनिंग। विभाग: कृषि एवं किसान कल्याण मंत्रालय।',
    docs: 'आवश्यक दस्तावेज़: पहचान प्रमाण, भूमि रिकॉर्ड, बैंक पासबुक।'
  },
  'HSG-APPL-01': {
    title: 'किफायती शहरी आवास / PMAY (HSG-APPL-01)',
    summary: 'EWS/LIG परिवारों के लिए आवास सहायता एवं ब्याज सब्सिडी स्क्रीनिंग। विभाग: आवासन एवं शहरी कार्य मंत्रालय।',
    docs: 'आवश्यक दस्तावेज़: आय प्रमाणपत्र, पहचान प्रमाण, निवास प्रमाण।'
  },
  'RTO-LIC-01': {
    title: 'लर्नर ड्राइविंग लाइसेंस / LLR (RTO-LIC-01)',
    summary: '6 माह के लर्नर ड्राइविंग लाइसेंस परमिट के लिए ऑनलाइन आवेदन। विभाग: परिवहन विभाग।',
    docs: 'आवश्यक दस्तावेज़: पहचान प्रमाण, आयु प्रमाण।'
  }
};

const SERVICE_HINGLISH_SUMMARY: Record<string, string> = {
  'INC-CERT-01':
    'Scholarships aur subsidies ke liye official Income Certificate. Dept: Revenue Department. Zaroori documents: Identity Proof, Address Proof, Income Declaration. Processing time: 7-15 working days (mock fee: Rs. 0).',
  'RES-CERT-02':
    'Local quota aur education ke liye Domicile/Residence Certificate. Zaroori documents: Identity Proof, Residence Proof. Time: 7-14 working days.',
  'SCH-POST-01':
    'Eligible college students ke liye Post-Matric tuition fee waiver aur scholarship. Zaroori documents: Income Certificate, Marks Memo, Identity Proof. Fee: Rs. 0.',
  'SCH-MERIT-02':
    'High-scoring students ke liye National Merit Scholarship (Rs. 12,000/year). Zaroori documents: Income Certificate, Marks Memo, Bank Passbook.',
  'HLT-CARD-01':
    'Eligible families ke liye cashless health insurance (PM-JAY screening). Zaroori documents: Identity Proof, Ration Card.',
  'AGR-KSN-01':
    'Kisan parivaron ke liye direct income support (PM-KISAN screening). Zaroori documents: Identity Proof, Land Record, Bank Passbook.',
  'HSG-APPL-01':
    'EWS/LIG families ke liye housing subsidy (PMAY screening). Zaroori documents: Income Certificate, Identity Proof, Residence Proof.',
  'RTO-LIC-01':
    '6-month Learner Driving License (LLR) application. Zaroori documents: Identity Proof, Age Proof.'
};

const formatChunkBody = (c: KnowledgeChunk, language: ResponseLang): string => {
  if (language === 'hi' && c.code && SERVICE_HI_SUMMARY[c.code]) {
    const hi = SERVICE_HI_SUMMARY[c.code];
    return `• ${hi.title}\n${hi.summary}${hi.docs ? `\n${hi.docs}` : ''}`;
  }
  if (language === 'hinglish' && c.code && SERVICE_HINGLISH_SUMMARY[c.code]) {
    return `• ${c.title} (${c.code})\n${SERVICE_HINGLISH_SUMMARY[c.code]}`;
  }
  const codeTag = c.code ? ` (${c.code})` : '';
  return `• ${c.title}${codeTag}\n${c.content}`;
};

const synthesizeLocalGroundedAnswer = (
  language: ResponseLang,
  topChunks: KnowledgeChunk[]
): string => {
  if (topChunks.length === 0) {
    if (language === 'hi') {
      return 'मुझे इस प्रश्न से संबंधित कोई सटीक जानकारी नहीं मिली। कृपया योजना का नाम (जैसे आय प्रमाणपत्र, छात्रवृत्ति, पीएम-किसान), आवेदन ट्रैकिंग, या दस्तावेज़ वॉल्ट के बारे में पूछें।';
    }
    if (language === 'hinglish') {
      return 'Mujhe is sawal se juda exact match SETU database mein nahi mila. Kripya kisi scheme ka naam (jaise Income Certificate, Scholarship, PM-KISAN, PMAY, LLR), application tracking, ya DigiLocker/consent ke baare mein poochhein.';
    }
    return 'I could not find an exact match in the SETU catalog for that question. Try asking about a specific scheme (Income Certificate, Scholarship, PM-KISAN, PMAY, LLR), tracking an application, DigiLocker, or consent privacy.';
  }

  const header =
    language === 'hi'
      ? 'SETU डेटाबेस से प्राप्त प्रासंगिक जानकारी:'
      : language === 'hinglish'
        ? 'Live SETU database se yeh jaankari mili hai:'
        : 'Here is what I found from the live SETU database:';

  const body = topChunks.map((c) => formatChunkBody(c, language)).join('\n\n');

  const note =
    language === 'hi'
      ? 'नोट: पात्रता परिणाम प्रारंभिक आकलन हैं, आधिकारिक सरकारी निर्णय नहीं।'
      : language === 'hinglish'
        ? 'Note: Yeh eligibility details sirf preliminary assessment hain, official government decision nahi. Neeche diye gaye source links zaroor check karein.'
        : 'Note: Eligibility details are preliminary assessments. Check the cited source links below for full details.';

  return `${header}\n\n${body}\n\n${note}`;
};

export const chatWithRag = async (req: AuthRequest, res: Response) => {
  try {
    const { message, language } = req.body;
    const effectiveLang = detectResponseLanguage(message, language);
    const queryTokens = expandQueryTokens(tokenize(message));
    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-ai';

    // 1. Retrieve live data from PostgreSQL
    const [services, rules, userApps] = await Promise.all([
      prisma.governmentService.findMany({
        select: {
          service_id: true,
          code: true,
          name: true,
          provider: true,
          department: true,
          category: true,
          integration_type: true,
          required_documents: true,
          description: true,
          fee_info: true,
          processing_time: true
        }
      }),
      prisma.eligibilityRule.findMany({
        where: { is_active: true },
        select: {
          rule_id: true,
          scheme_code: true,
          scheme_title: true,
          version: true,
          benefit: true,
          description: true,
          criteria: true
        }
      }),
      req.user?.user_id
        ? prisma.serviceApplication.findMany({
            where: { user_id: req.user.user_id },
            include: { service: { select: { name: true, code: true } } },
            orderBy: { updated_at: 'desc' },
            take: 5
          })
        : Promise.resolve([])
    ]);

    const corpus: KnowledgeChunk[] = [];

    for (const s of services) {
      const content = [
        s.description,
        `Department: ${s.department}. Category: ${s.category}.`,
        `Required documents: ${s.required_documents}.`,
        s.fee_info ? `Fee: ${s.fee_info}.` : '',
        s.processing_time ? `Processing time: ${s.processing_time}.` : '',
        `Integration mode: ${s.integration_type}.`
      ]
        .filter(Boolean)
        .join(' ');

      corpus.push({
        id: `svc-${s.service_id}`,
        title: s.name,
        type: 'SERVICE',
        code: s.code,
        url: `/services/${s.service_id}`,
        content,
        score: scoreChunk(queryTokens, `${s.name} ${s.code} ${s.category}`, content)
      });
    }

const formatCriteriaHumanReadable = (criteria: any): string => {
  if (!criteria || typeof criteria !== 'object') return 'Standard scheme rules apply.';
  const parts: string[] = [];
  if (criteria.max_income !== undefined) parts.push(`Max Annual Income: Rs. ${Number(criteria.max_income).toLocaleString('en-IN')}`);
  if (criteria.min_income !== undefined) parts.push(`Min Annual Income: Rs. ${Number(criteria.min_income).toLocaleString('en-IN')}`);
  if (criteria.min_age !== undefined) parts.push(`Min Age: ${criteria.min_age} years`);
  if (criteria.max_age !== undefined) parts.push(`Max Age: ${criteria.max_age} years`);
  if (criteria.min_attendance !== undefined) parts.push(`Min Attendance: ${criteria.min_attendance}%`);
  if (criteria.min_marks_percentage !== undefined) parts.push(`Min Marks: ${criteria.min_marks_percentage}%`);
  if (criteria.min_land_size !== undefined) parts.push(`Min Land Size: ${criteria.min_land_size} acres`);
  if (Array.isArray(criteria.allowed_categories) && criteria.allowed_categories.length) {
    parts.push(`Categories: ${criteria.allowed_categories.join(', ')}`);
  }
  if (Array.isArray(criteria.allowed_genders) && criteria.allowed_genders.length) {
    parts.push(`Gender: ${criteria.allowed_genders.join(', ')}`);
  }
  if (Array.isArray(criteria.allowed_states) && criteria.allowed_states.length) {
    parts.push(`States: ${criteria.allowed_states.join(', ')}`);
  }
  if (criteria.disallowed_taxpayer) parts.push('Income tax payers are not eligible');
  if (criteria.disallowed_house_owner) parts.push('Existing pucca house owners are not eligible');
  if (criteria.required_fitness) parts.push('Fitness declaration required');
  return parts.length > 0 ? parts.join(' • ') : 'Standard scheme rules apply.';
};

    for (const r of rules) {
      const content = `Benefit: ${r.benefit}. ${r.description || ''} Criteria (rule v${r.version}): ${formatCriteriaHumanReadable(r.criteria)}.`;
      corpus.push({
        id: `rule-${r.rule_id}`,
        title: `${r.scheme_title} Eligibility Rule`,
        type: 'ELIGIBILITY_RULE',
        code: r.scheme_code,
        url: '/schemes',
        content,
        score: scoreChunk(queryTokens, `${r.scheme_title} ${r.scheme_code} eligibility`, content)
      });
    }

    for (const guide of PLATFORM_GUIDES) {
      corpus.push({
        ...guide,
        score: scoreChunk(queryTokens, guide.title, guide.content)
      });
    }

    if (userApps.length > 0 && /my|mera|mere|meri|status|sthiti|application|aavedan|track|pending|approved|आवेदन|स्थिति/i.test(message)) {
      const summary = userApps
        .map((a) => `${a.service.name} (${a.external_ref}): ${a.canonical_status}`)
        .join('; ');
      corpus.push({
        id: 'user-apps',
        title: 'Your Recent Applications',
        type: 'USER_APPLICATION',
        url: '/dashboard',
        content: `You have ${userApps.length} recent application(s): ${summary}.`,
        score: 10
      });
    }

    // 2. Rank & select top relevant chunks
    const topChunks = corpus
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    // 3. Generate answer (Gemini LLM if GEMINI_API_KEY configured, else grounded local synthesis)
    const llmAnswer = topChunks.length > 0 ? await callGeminiIfConfigured(message, effectiveLang, topChunks) : null;
    const answer = llmAnswer || synthesizeLocalGroundedAnswer(effectiveLang, topChunks);
    const mode = llmAnswer ? 'RAG_GEMINI' : 'RAG_LOCAL_RETRIEVAL';

    return res.json({
      answer,
      mode,
      detectedLanguage: effectiveLang,
      traceId,
      sources: topChunks.map((c) => ({
        title: c.title,
        type: c.type,
        code: c.code,
        url: c.url
      }))
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
