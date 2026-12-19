import React from 'react';
import { AlertCircle } from 'lucide-react';
import { MasterAuditPanel } from '../components/MasterAuditPanel';

export const DailyAuditPage: React.FC = () => (
    <div className="space-y-5 animate-in fade-in duration-500">
        <div>
            <h1 className="text-lg font-black tracking-tight text-black uppercase">Daily Audit</h1>
            <p className="text-zinc-400 text-[9px] font-bold uppercase tracking-widest mt-1">
                Audits submitted by each account.
            </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-[11px] font-semibold text-amber-800 leading-relaxed">
                Paalala: Awtomatikong nabubura ang mga listing sa Daily Audit tuwing{' '}
                <strong>2 linggo (2 weeks)</strong>. I-export o i-save ang mahahalagang record bago ito mawala.
            </p>
        </div>

        <MasterAuditPanel />
    </div>
);
