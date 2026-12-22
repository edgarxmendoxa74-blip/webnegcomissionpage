import React from 'react';
import { Check, Copy, Download, ExternalLink, Link2 } from 'lucide-react';
import { Capacitor } from '@capacitor/core';

const PUBLIC_LINKS = [
  { label: 'Hiring', href: 'https://webnegosyohiring.devs.surf/hiring', description: 'Application page for new sales consultants.' },
  { label: 'Partners', href: 'https://webnegosyohiring.devs.surf/partners', description: 'SmartMenu partner registration page.' },
  { label: 'Subscription', href: 'https://webnegosyohiring.devs.surf/subscription', description: 'SmartMenu subscription payment page.' },
];

const makeQrUrls = (url: string) => [
  `https://quickchart.io/qr?size=360&ecLevel=H&margin=2&text=${encodeURIComponent(url)}`,
  `https://api.qrserver.com/v1/create-qr-code/?size=360x360&format=png&ecc=H&margin=12&data=${encodeURIComponent(url)}`,
];

export const LinksPage: React.FC = () => {
  const [copied, setCopied] = React.useState<string | null>(null);
  const [qrUnavailable, setQrUnavailable] = React.useState<Record<string, boolean>>({});
  const qrImages = React.useRef<Record<string, HTMLImageElement | null>>({});
  const logoRef = React.useRef<HTMLImageElement | null>(null);

  const copyLink = async (label: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(label);
      window.setTimeout(() => setCopied((current) => current === label ? null : current), 2000);
    } catch {
      window.prompt('Copy this website link:', url);
    }
  };

  const downloadQr = async (label: string, qrUrls: string[]) => {
    for (const qrUrl of qrUrls) {
      try {
      // Fetch into a blob first so drawing the remote QR image does not taint
      // the canvas and prevent PNG export.
      const response = await fetch(qrUrl, { mode: 'cors' });
      if (!response.ok) throw new Error('QR image could not be loaded');
      const qrBlob = await response.blob();
      const qrObjectUrl = URL.createObjectURL(qrBlob);
      const qr = new Image();
      qr.src = qrObjectUrl;
      await new Promise<void>((resolve, reject) => {
        qr.onload = () => resolve();
        qr.onerror = () => reject(new Error('QR image could not be decoded'));
      });

      const logo = logoRef.current;
      if (logo && !logo.complete) {
        await new Promise<void>((resolve, reject) => {
          logo.onload = () => resolve();
          logo.onerror = () => reject(new Error('Logo could not be loaded'));
        });
      }

      const canvas = document.createElement('canvas');
      canvas.width = qr.naturalWidth;
      canvas.height = qr.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.drawImage(qr, 0, 0, canvas.width, canvas.height);
      if (logo?.complete && logo.naturalWidth) {
        const size = Math.round(canvas.width * 0.24);
        const padding = Math.round(size * 0.14);
        const box = size + padding * 2;
        const x = Math.round((canvas.width - box) / 2);
        const y = Math.round((canvas.height - box) / 2);
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.roundRect(x, y, box, box, Math.round(box * 0.18));
        context.fill();
        context.drawImage(logo, x + padding, y + padding, size, size);
      }

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG export failed')), 'image/png');
      });
      if (Capacitor.isNativePlatform()) {
        const { Filesystem, Directory } = await import('@capacitor/filesystem');
        const { Share } = await import('@capacitor/share');
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
          reader.onerror = () => reject(new Error('QR image could not be prepared'));
          reader.readAsDataURL(pngBlob);
        });
        const fileName = `${label.toLowerCase()}-qr-code.png`;
        const saved = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache });
        await Share.share({ title: fileName, url: saved.uri, dialogTitle: 'I-save o i-share ang QR code' });
        URL.revokeObjectURL(qrObjectUrl);
        return;
      }
      const anchor = document.createElement('a');
      const downloadUrl = URL.createObjectURL(pngBlob);
      anchor.href = downloadUrl;
      anchor.download = `${label.toLowerCase()}-qr-code.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      URL.revokeObjectURL(qrObjectUrl);
      return;
    } catch {
      // Try the next QR image service when one is unavailable.
    }
    }
    window.alert('Hindi ma-load ang QR code. Pakisuri ang internet connection at subukan ulit.');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <header>
        <p className="text-[10px] font-black uppercase tracking-[0.25em] text-zinc-400">Owner Portal</p>
        <h2 className="mt-1 text-2xl font-black tracking-tight text-black">Website Links & QR Codes</h2>
        <p className="mt-2 text-sm text-zinc-500">Kopyahin at i-share ang website link, o i-download ang QR code nito.</p>
      </header>

      <div className="grid gap-4 xl:grid-cols-3">
        {PUBLIC_LINKS.map(({ label, href, description }) => {
          const qrUrls = makeQrUrls(href);
          const qrUrl = qrUrls[0];
          const isCopied = copied === label;
          return (
            <article key={label} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
              <div className="border-b border-zinc-100 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-black text-black">{label}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-500">{description}</p>
                  </div>
                  <Link2 className="h-5 w-5 shrink-0 text-zinc-400" />
                </div>
                <a href={href} target="_blank" rel="noopener noreferrer" className="mt-4 flex items-center gap-2 break-all rounded-xl bg-zinc-50 px-3 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100">
                  <span className="min-w-0 flex-1">{href}</span><ExternalLink className="h-4 w-4 shrink-0" />
                </a>
                <button type="button" onClick={() => void copyLink(label, href)} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-xs font-black uppercase tracking-wide text-white transition hover:bg-zinc-800 active:scale-[0.99]">
                  {isCopied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  {isCopied ? 'Link Copied' : 'Copy Link'}
                </button>
              </div>
              <div className="flex flex-col items-center gap-3 p-5">
                <div className="relative h-44 w-44 overflow-hidden rounded-xl border border-zinc-100 bg-white p-2">
                  {!qrUnavailable[label] ? (
                    <img
                      ref={(element) => { qrImages.current[label] = element; }}
                      src={qrUrl}
                      alt={`${label} website QR code`}
                      loading="lazy"
                      crossOrigin="anonymous"
                      onError={(event) => {
                        const image = event.currentTarget;
                        if (image.src === qrUrls[0]) image.src = qrUrls[1];
                        else setQrUnavailable((current) => ({ ...current, [label]: true }));
                      }}
                      className="h-full w-full"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center px-3 text-center text-xs font-semibold text-zinc-500">QR unavailable. Check your internet connection and retry.</div>
                  )}
                  <div className="pointer-events-none absolute left-1/2 top-1/2 flex h-[27%] w-[27%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm">
                    <img ref={logoRef} src="/smartmenu-logo.jpg" alt="SmartMenu logo" className="h-full w-full rounded-lg object-contain" />
                  </div>
                </div>
                <button type="button" onClick={() => void downloadQr(label, qrUrls)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-200 px-4 py-2.5 text-xs font-bold text-zinc-700 transition hover:border-zinc-400 hover:bg-zinc-50">
                  <Download className="h-4 w-4" /> Download QR
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
