import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

interface QrCodeProps {
  value: string;
  className?: string;
}

export default function QrCode({ value, className }: QrCodeProps) {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let active = true;
    setSrc('');
    QRCode.toDataURL(value, {
      width: 480,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#231c4d', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc('');
      });
    return () => {
      active = false;
    };
  }, [value]);

  return (
    <div className={`qr-box ${className ?? ''}`.trim()}>
      {src ? (
        <img src={src} alt={`QR-Code zum Beitreten: ${value}`} />
      ) : (
        <span className="qr-loading" aria-label="QR-Code wird erstellt">
          ✨
        </span>
      )}
    </div>
  );
}
