import React, { useState, useRef, useEffect } from 'react';
import { X, Send, Bot, Sparkles, ExternalLink, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import api from '../services/api';

interface ChatSource {
  title: string;
  type: string;
  code?: string;
  url: string;
}

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  timestamp: string;
  mode?: string;
  sources?: ChatSource[];
}

export const ChatbotWidget: React.FC = () => {
  const { i18n } = useTranslation();
  const isHindi = i18n.language === 'hi';

  const [isOpen, setIsOpen] = useState(false);
  const [inputMsg, setInputMsg] = useState('');
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: isHindi
        ? 'नमस्ते! मैं सेतु AI मित्र हूँ। मैं लाइव SETU डेटाबेस से योजनाओं, पात्रता नियमों, दस्तावेज़ वॉल्ट और आवेदन स्थिति से जुड़े सवालों के उत्तर दे सकता हूँ।'
        : 'Namaste! I am SETU AI Mitra, connected to the live SETU database. Ask me about services, eligibility rules, document uploads, DigiLocker, consent privacy, or tracking your applications.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  const quickPrompts = [
    { label: isHindi ? 'छात्रवृत्ति नियम' : 'Scholarship rules', query: 'What are the eligibility rules for post-matric scholarship?' },
    { label: isHindi ? 'आय प्रमाणपत्र' : 'Income certificate', query: 'Required documents for income certificate' },
    { label: isHindi ? 'मेरे आवेदन की स्थिति' : 'My application status', query: 'What is my application status?' },
    { label: isHindi ? 'सहमति व गोपनीयता' : 'Consent & privacy', query: 'How does consent management work in SETU?' }
  ];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen, sending]);

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend ?? inputMsg).trim();
    if (!query || sending) return;

    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInputMsg('');
    setSending(true);

    try {
      const res = await api.post('/ai/chat', {
        message: query,
        language: isHindi ? 'hi' : 'en'
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: 'bot',
          text: res.data.answer || 'No response generated.',
          mode: res.data.mode,
          sources: res.data.sources || [],
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: 'bot',
          text:
            err.response?.data?.error?.message ||
            'Unable to reach the SETU AI Mitra service right now. Please make sure the backend server is running.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {/* Chat Window */}
      {isOpen && (
        <div className="w-[calc(100vw-2.5rem)] sm:w-96 h-[500px] max-h-[75vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#08234D] to-[#12397A] text-white px-4 py-3.5 flex items-center justify-between shrink-0 border-b border-amber-400/30">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <h3 className="text-sm font-black tracking-tight text-white">SETU AI Mitra</h3>
                <p className="text-[10px] text-emerald-300 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                  Citizen Helpdesk
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close AI chat"
              className="p-1.5 rounded-full hover:bg-white/10 text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-3 bg-slate-50">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words overflow-hidden shadow-xs ${
                    msg.sender === 'user'
                      ? 'bg-[#08234D] text-white rounded-br-sm'
                      : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                  }`}
                >
                  {msg.text}

                  {/* Source Citations */}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-amber-500" />
                        Sources ({msg.mode === 'RAG_GEMINI' ? 'RAG + Gemini' : 'RAG DB'})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.sources.map((src, i) => (
                          <Link
                            key={`${src.url}-${i}`}
                            to={src.url}
                            onClick={() => setIsOpen(false)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#08234D] border border-blue-200 text-[10px] font-bold"
                          >
                            <span className="truncate max-w-[160px]">{src.title}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 mt-0.5 px-1">{msg.timestamp}</span>
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-slate-500 px-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#08234D]" />
                Searching SETU knowledge base...
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts */}
          <div className="px-3 py-2 bg-white border-t border-slate-100 flex flex-wrap gap-1.5 shrink-0">
            {quickPrompts.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => handleSendMessage(p.query)}
                disabled={sending}
                className="shrink-0 px-2.5 py-1 rounded-full bg-slate-100 hover:bg-blue-50 hover:text-[#08234D] text-[10px] font-bold text-slate-600 border border-slate-200 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={inputMsg}
              onChange={(e) => setInputMsg(e.target.value)}
              placeholder={isHindi ? 'योजना या सहायता के बारे में पूछें...' : 'Ask about schemes, rules, tracking...'}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-[#08234D] outline-none"
            />
            <button
              type="submit"
              disabled={sending || !inputMsg.trim()}
              aria-label="Send message"
              className="p-2 rounded-xl bg-[#08234D] hover:bg-[#0F346C] disabled:opacity-50 text-white cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Clean, Fixed Launcher Pill (no overlapping badge on bot icon) */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'Close SETU AI Mitra' : 'Open SETU AI Mitra Helpdesk'}
        className="flex items-center gap-2.5 bg-[#08234D] hover:bg-[#0F346C] text-white pl-3 pr-4 py-2.5 rounded-full shadow-xl border border-amber-400/50 transition-transform hover:scale-105 cursor-pointer"
      >
        <div className="relative w-8 h-8 rounded-full bg-amber-400/15 flex items-center justify-center shrink-0">
          {isOpen ? (
            <X className="w-4 h-4 text-amber-300" />
          ) : (
            <Bot className="w-4 h-4 text-amber-300" />
          )}
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#08234D]" />
        </div>
        <div className="text-left leading-tight">
          <div className="text-xs font-black text-amber-300">SETU AI MITRA</div>
          <div className="text-[10px] text-slate-200 font-medium">Citizen Helpdesk</div>
        </div>
      </button>
    </div>
  );
};
