/** Scannable QR for the class join link. The qrcode library loads only when this renders. */
import { useEffect, useState } from 'react';

export default function ClassQrCode({ url, label }: { url: string; label: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    import('qrcode')
      .then((qr) => qr.toDataURL(url, { margin: 1, width: 240, errorCorrectionLevel: 'M' }))
      .then((dataUrl) => { if (!cancelled) setSrc(dataUrl); })
      .catch(() => { if (!cancelled) setSrc(null); });
    return () => { cancelled = true; };
  }, [url]);

  if (!src) return null;
  return (
    <div className="flex flex-col items-center gap-2">
      <img src={src} alt={`QR code to join ${label}`} width={160} height={160} className="rounded-xl bg-white p-2" />
      <a href={src} download={`${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'class'}-qr.png`} className="text-xs font-bold underline">
        Download QR
      </a>
    </div>
  );
}
