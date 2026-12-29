import React from 'react';
import { HelpCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const HelpFaqs: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isHindi = i18n.language === 'hi';

  const faqs = isHindi
    ? [
        {
          q: 'सेतु (SETU) क्या है?',
          a: 'सेतु एक सहमति-आधारित इंटरऑपरेबिलिटी गेटवे का अकादमिक प्रोटोटाइप है, जो एकीकृत सरकारी सेवा खोज और आवेदन ट्रैकिंग को प्रदर्शित करता है।'
        },
        {
          q: 'क्या मुझे वास्तविक आधार, ओटीपी या दस्तावेज़ दर्ज करने चाहिए?',
          a: 'नहीं। यह एक अकादमिक प्रोटोटाइप है। वास्तविक आधार संख्या, ओटीपी, पासवर्ड या बैंक विवरण कभी दर्ज न करें।'
        },
        {
          q: 'सेतु में सहमति प्रबंधन कैसे काम करता है?',
          a: 'किसी भी विभाग को डेटा भेजने से पहले आपसे स्पष्ट सहमति ली जाती है। आप सहमति डैशबोर्ड से कभी भी सहमति देख या वापस ले सकते हैं।'
        },
        {
          q: 'कनेक्टर लेबल (MOCK_SIMULATION, PUBLIC_OPEN_DATA) का क्या अर्थ है?',
          a: 'हर सेवा स्पष्ट रूप से अपना एकीकरण प्रकार दिखाती है ताकि सिम्युलेटेड और वास्तविक सेवाओं में अंतर स्पष्ट रहे।'
        }
      ]
    : [
        {
          q: 'What is SETU?',
          a: 'SETU ("bridge" in Hindi/Sanskrit) is an academic prototype of a consent-based interoperability gateway for unified government service discovery and application tracking in India.'
        },
        {
          q: 'Do I need to enter real Aadhaar, OTPs or document files?',
          a: 'NO. This is an academic prototype. Do NOT enter real Aadhaar numbers, OTPs, real passwords, or real personal bank details. All credentials and documents are fictional.'
        },
        {
          q: 'How does consent management work in SETU?',
          a: 'Before any data is transmitted to a recipient department service, you are shown an explicit consent screen detailing the exact fields, purpose, and expiry. You can inspect or revoke consent anytime via your Consent Dashboard.'
        },
        {
          q: 'What do the Connector Labels (MOCK_SIMULATION, PUBLIC_OPEN_DATA) mean?',
          a: 'Every service clearly displays its integration type: MOCK_SIMULATION (synthetic backend sandbox), PUBLIC_OPEN_DATA (data.gov.in public catalog), OFFICIAL_SANDBOX, PARTNER_ONLY, or REDIRECT_ONLY.'
        }
      ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-extrabold text-[#0B2A5B] tracking-tight">{t('help.title')}</h1>
        <p className="text-slate-500 text-sm max-w-md mx-auto">{t('help.subtitle')}</p>
      </div>

      <div className="space-y-4">
        {faqs.map((faq, idx) => (
          <div key={idx} className="bg-white border border-[#E6ECF4] rounded-2xl p-6 shadow-soft space-y-2">
            <h3 className="font-bold text-[#0F1F3D] text-base flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[#0B2A5B] shrink-0" />
              <span>{faq.q}</span>
            </h3>
            <p className="text-sm text-[#475569] leading-relaxed pl-7">{faq.a}</p>
          </div>
        ))}
      </div>

    </div>
  );
};
