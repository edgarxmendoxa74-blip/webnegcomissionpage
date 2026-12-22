import React, { useEffect, useState } from 'react';
import { Check, Mail, RotateCcw, Save } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { DEFAULT_INVOICE_TEMPLATE, INVOICE_TEMPLATE_KEY } from './MonthlySubscriptions';

type Template = { subject: string; body: string };

export const MonthlyEmailTemplate: React.FC = () => {
  const [template, setTemplate] = useState<Template>(DEFAULT_INVOICE_TEMPLATE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data } = await supabase.from('system_settings').select('value').eq('key', INVOICE_TEMPLATE_KEY).maybeSingle();
        const dbValue = data?.value ? (typeof data.value === 'string' ? JSON.parse(data.value) : data.value) : null;
        const localValue = localStorage.getItem(INVOICE_TEMPLATE_KEY);
        const localParsed = localValue ? JSON.parse(localValue) : null;
        const value = dbValue?.subject && dbValue?.body ? dbValue : localParsed?.subject && localParsed?.body ? localParsed : DEFAULT_INVOICE_TEMPLATE;
        if (active) setTemplate(value);
      } catch {
        try {
          const localValue = localStorage.getItem(INVOICE_TEMPLATE_KEY);
          const localParsed = localValue ? JSON.parse(localValue) : null;
          if (active && localParsed?.subject && localParsed?.body) setTemplate(localParsed);
        } catch { /* retain default */ }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    setError('');
    try { localStorage.setItem(INVOICE_TEMPLATE_KEY, JSON.stringify(template)); } catch { /* try shared save */ }
    const { error: saveError } = await supabase.from('system_settings').upsert({
      key: INVOICE_TEMPLATE_KEY,
      value: JSON.stringify(template),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'key' });
    setSaving(false);
    if (saveError) {
      setError('Na-save sa browser na ito, pero hindi sa shared database. Pakisuri ang system_settings permissions.');
      return;
    }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  };

  const inputClass = 'w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-3 text-sm font-medium text-zinc-900 outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-900/10';

  return (
    <div className="mx-auto max-w-5xl space-y-5 animate-in fade-in duration-300">
      <header>
        <p className="mb-1 text-[10px] font-black uppercase tracking-[0.25em] text-zinc-400">Business · Monthly</p>
        <h1 className="text-2xl font-black tracking-tight text-zinc-950">Monthly Email Template</h1>
        <p className="mt-1 text-sm text-zinc-500">Configure the message used when sending a monthly invoice.</p>
      </header>

      <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
        {loading ? <p className="text-sm text-zinc-500">Loading template...</p> : <>
          <div>
            <label className="mb-1.5 block text-[10px] font-black uppercase tracking-widest text-zinc-500">Email subject</label>
            <input className={inputClass} value={template.subject} onChange={(event) => setTemplate({ ...template, subject: event.target.value })} />
          </div>
          <div>
            <label className="mb-1.5 block text-[10px] font-black uppercase tracking-widest text-zinc-500">Email message</label>
            <textarea className={`${inputClass} min-h-96 resize-y font-mono leading-relaxed`} value={template.body} onChange={(event) => setTemplate({ ...template, body: event.target.value })} />
          </div>
          <div className="rounded-xl bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-600">
            <p className="mb-1 font-black text-zinc-800">Available placeholders</p>
            <p>{'{{client_name}}'}, {'{{business_name}}'}, {'{{package_name}}'}, {'{{monthly_fee}}'}, {'{{branch_count}}'}, {'{{branch_fee}}'}, {'{{branch_total}}'}, {'{{monthly_total}}'}, {'{{due_date}}'}, {'{{payment_link}}'}.</p>
          </div>
          {error && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {saved && <span className="mr-auto inline-flex items-center gap-1 text-sm font-bold text-emerald-700"><Check className="h-4 w-4" />Saved</span>}
            <button type="button" disabled={loading || saving} onClick={() => setTemplate(DEFAULT_INVOICE_TEMPLATE)} className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-4 py-2.5 text-xs font-bold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"><RotateCcw className="h-4 w-4" />Restore Default</button>
            <button type="button" disabled={loading || saving || !template.subject.trim() || !template.body.trim()} onClick={() => void save()} className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-5 py-2.5 text-xs font-black uppercase tracking-wide text-white hover:bg-zinc-700 disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Saving...' : 'Save Template'}</button>
          </div>
        </>}
      </section>
      <p className="flex items-center gap-2 text-xs text-zinc-500"><Mail className="h-4 w-4" />Changes apply to future monthly invoice emails.</p>
    </div>
  );
};
