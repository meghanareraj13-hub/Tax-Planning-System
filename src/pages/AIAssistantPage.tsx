import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Sparkles, Trash2, User } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { AIMessageItem, AIRecommendationsResponse, api, getErrorMessage } from '../services/api.ts';
import { formatInr } from '../utils/format.ts';

const STARTER_QUESTIONS = [
  'Why is my recommended regime better for my current income?',
  'Explain how Section 87A rebate and marginal relief work in FY 2025-26.',
  'How does Employer NPS u/s 80CCD(2) differ between Old and New Regimes?',
  'What additional information would refine my tax plan?',
];

export default function AIAssistantPage() {
  const { calculations } = useApp();
  const [messages, setMessages] = useState<AIMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [planData, setPlanData] = useState<AIRecommendationsResponse | null>(null);
  const [actionError, setActionError] = useState('');
  const [chatError, setChatError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const latestCalc = calculations[0] || null;

  useEffect(() => {
    let active = true;
    api
      .getAiHistory()
      .then((res) => {
        if (active) setMessages(res.messages);
      })
      .catch((err) => {
        if (active) setChatError(getErrorMessage(err, 'Failed to load conversation history.'));
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending || clearing) return;
    setChatError('');
    setSending(true);
    setInput('');

    const optimisticUser: AIMessageItem = {
      id: Date.now(),
      role: 'user',
      message: trimmed,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await api.sendAiMessage(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: res.messageId,
          role: 'assistant',
          message: res.reply,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setChatError(getErrorMessage(err, 'Failed to get AI response.'));
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setInput(trimmed);
    } finally {
      setSending(false);
    }
  }

  async function handleClear() {
    if (clearing || sending) return;
    setActionError('');
    setClearing(true);
    try {
      await api.clearAiHistory();
      setMessages([]);
    } catch (err) {
      setActionError(getErrorMessage(err, 'Failed to clear chat history.'));
    } finally {
      setClearing(false);
    }
  }

  async function handleGeneratePlan() {
    if (loadingPlan) return;
    setActionError('');
    setLoadingPlan(true);
    try {
      const res = await api.getAiRecommendations(latestCalc?.id);
      setPlanData(res);
    } catch (err) {
      setActionError(getErrorMessage(err, 'Failed to generate personalized tax plan.'));
    } finally {
      setLoadingPlan(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">AI Tax Assistant</h1>
          <p className="text-xs text-slate-600 mt-1">
            {latestCalc
              ? `Context active: ${latestCalc.title} · ${latestCalc.financialYear} · Old ${formatInr(
                  latestCalc.oldTax
                )} vs New ${formatInr(latestCalc.newTax)}`
              : 'No saved calculation yet — general Indian tax planning guidance is active.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {latestCalc && (
            <button
              onClick={handleGeneratePlan}
              disabled={loadingPlan}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-900 text-white text-xs font-medium hover:bg-indigo-800 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {loadingPlan ? 'Generating Plan...' : 'Personalized Tax Plan'}
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              disabled={clearing || sending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {clearing ? 'Clearing...' : 'Clear Chat'}
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {actionError}
        </div>
      )}

      {planData && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Personalized Tax Saving Plan ({planData.tax_year})
              </h2>
              <p className="text-slate-500">
                Recommended: {planData.recommendations.recommendedRegimeLabel} · Potential savings{' '}
                <span className="font-mono font-semibold text-emerald-700">
                  {formatInr(planData.recommendations.estimatedSavings)}
                </span>
              </p>
            </div>
            <button
              onClick={() => setPlanData(null)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          {planData.ai_explanation ? (
            <div className="whitespace-pre-wrap text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              {planData.ai_explanation}
            </div>
          ) : planData.ai_error ? (
            <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              AI narrative unavailable ({planData.ai_error}). Deterministic deduction headroom is shown below.
            </p>
          ) : null}
          {planData.recommendations.unusedDeductionOpportunities.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {planData.recommendations.unusedDeductionOpportunities.slice(0, 4).map((opp) => (
                <div key={opp.section} className="p-3 rounded-lg border border-slate-200">
                  <p className="font-semibold text-slate-900">
                    {opp.section} — {opp.title}
                  </p>
                  <p className="text-slate-600 mt-1">{opp.recommendation}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Chat Container */}
      <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-[560px]">
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loadingHistory ? (
            <p className="text-xs text-slate-500">Loading conversation history...</p>
          ) : messages.length === 0 ? (
            <div className="py-8">
              <div className="flex items-center gap-2 text-slate-900 font-display font-semibold text-base mb-2">
                <Bot className="w-5 h-5 text-indigo-900" />
                <span>Ask about your tax calculation or Indian Income Tax rules</span>
              </div>
              <p className="text-xs text-slate-600 max-w-xl mb-5 leading-relaxed">
                The AI advisor uses your deterministic saved calculation as context, explains slab math and deduction eligibility, and flags any rules that require Chartered Accountant review.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    onClick={() => sendMessage(q)}
                    className="text-left p-3 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-slate-50 text-xs text-slate-700 transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-indigo-900 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  {m.message}
                </div>
                {m.role === 'user' && (
                  <div className="w-7 h-7 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))
          )}
          {sending && (
            <div className="flex gap-3 items-center text-xs text-slate-500">
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <span>Reviewing your tax figures and preparing guidance...</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {chatError && (
          <div className="mx-6 mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {chatError}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-4 border-t border-slate-200 flex gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about slabs, HRA, 80C/80D eligibility, or your Old vs New comparison..."
            className="flex-1 h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-800"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg bg-indigo-900 text-white text-sm font-semibold hover:bg-indigo-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>Ask</span>
          </button>
        </form>
      </div>

      <p className="text-xs text-slate-500">
        Disclaimer: AI explanations are for tax planning education based on your saved figures and verified rules. Consult a qualified Chartered Accountant before filing complex ITR schedules.
      </p>
    </div>
  );
}
