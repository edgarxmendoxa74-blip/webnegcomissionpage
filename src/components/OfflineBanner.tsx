import { WifiOff } from 'lucide-react';
import { useOnline } from '../hooks/useOnline';

export const OfflineBanner = () => {
    const online = useOnline();
    if (online) return null;
    return (
        <div
            role="status"
            className="fixed left-1/2 -translate-x-1/2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6 z-[100] max-w-[92vw] flex items-center gap-2 px-4 py-2 rounded-full bg-zinc-900 text-white shadow-lg pointer-events-none"
        >
            <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
            <span className="text-[11px] sm:text-xs font-bold leading-tight whitespace-nowrap sm:whitespace-normal">
                <span className="sm:hidden">Offline — view only</span>
                <span className="hidden sm:inline">Offline — showing saved data. Changes can't be saved until you're back online.</span>
            </span>
        </div>
    );
};
