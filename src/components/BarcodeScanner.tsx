import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { Camera, CameraOff, ScanLine } from 'lucide-react';
import { Modal } from './Modal';

function beep(): void {
  try {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1180;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 300);
  } catch {
    // Ovoz chiqmasa ham skanerlash davom etadi.
  }
}

interface CameraScannerProps {
  onDetected: (code: string) => void;
  autoStart?: boolean;
}

export function CameraScanner({ onDetected, autoStart = false }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const [status, setStatus] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [error, setError] = useState('');

  const releaseTracks = useCallback(() => {
    const v = videoRef.current;
    const stream = v?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    if (v) v.srcObject = null;
  }, []);

  const stop = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore
    }
    controlsRef.current = null;
    releaseTracks();
    setStatus('idle');
  }, [releaseTracks]);

  const start = useCallback(async () => {
    if (status === 'starting' || status === 'running') return;
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Bu brauzer kameraga kirishni qo'llab-quvvatlamaydi. Kodni qo'lda kiriting.");
      setStatus('error');
      return;
    }
    if (!window.isSecureContext) {
      setError('Kamera faqat xavfsiz ulanish (HTTPS) orqali ishlaydi. Kodni qo\'lda kiriting.');
      setStatus('error');
      return;
    }
    setStatus('starting');
    try {
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromConstraints(
        {
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        videoRef.current ?? undefined,
        (result) => {
          if (!result) return;
          const text = String(result.getText() ?? '').trim();
          if (!text) return;
          const now = Date.now();
          if (lastRef.current.code === text && now - lastRef.current.at < 1800) return;
          lastRef.current = { code: text, at: now };
          beep();
          try {
            navigator.vibrate?.(60);
          } catch {
            // ignore
          }
          onDetectedRef.current(text);
        }
      );
      controlsRef.current = controls;
      setStatus('running');
    } catch (err) {
      const e = err as { name?: string; message?: string };
      let message = "Kamerani ishga tushirib bo'lmadi. Kodni qo'lda kiriting.";
      if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') {
        message = "Kameraga ruxsat berilmagan. Brauzer sozlamalarida kameraga ruxsat bering yoki kodni qo'lda kiriting.";
      } else if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError' || e?.name === 'OverconstrainedError') {
        message = "Qurilmada kamera topilmadi. Kodni qo'lda kiriting.";
      } else if (e?.name === 'NotReadableError') {
        message = "Kamera boshqa dastur tomonidan band qilingan. Uni yopib, qayta urinib ko'ring.";
      }
      setError(message);
      setStatus('error');
      releaseTracks();
    }
  }, [releaseTracks, status]);

  useEffect(() => {
    if (autoStart) void start();
    return () => {
      try {
        controlsRef.current?.stop();
      } catch {
        // ignore
      }
      controlsRef.current = null;
      const v = videoRef.current;
      const stream = v?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="camera-scanner">
      <div className={`camera-box ${status === 'running' ? 'is-running' : ''}`}>
        <video ref={videoRef} className="camera-video" muted playsInline />
        {status !== 'running' && (
          <div className="camera-placeholder">
            {status === 'starting' ? (
              <>
                <div className="spinner" />
                <span>Kamera ishga tushirilmoqda...</span>
              </>
            ) : (
              <>
                <div className="camera-placeholder-icon">
                  <ScanLine size={34} />
                </div>
                <strong>Shtrix-kodni kamera orqali skanerlang</strong>
                <span>Kamerani yoqing va mahsulot shtrix-kodini ramka ichiga joylashtiring.</span>
              </>
            )}
          </div>
        )}
        {status === 'running' && (
          <>
            <div className="camera-frame" aria-hidden="true" />
            <div className="camera-live-badge">
              <span className="pulse-dot" /> Skanerlanmoqda
            </div>
          </>
        )}
      </div>

      {error && <div className="form-error camera-error">{error}</div>}

      <div className="camera-actions">
        {status !== 'running' ? (
          <button type="button" className="btn btn-primary" onClick={() => void start()} disabled={status === 'starting'}>
            <Camera size={18} /> Kamerani yoqish
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={stop}>
            <CameraOff size={18} /> Kamerani to'xtatish
          </button>
        )}
      </div>
    </div>
  );
}

interface BarcodeScanModalProps {
  title?: string;
  hint?: string;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function BarcodeScanModal({ title = 'Shtrix-kodni skanerlash', hint, onClose, onDetected }: BarcodeScanModalProps) {
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState('');

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manual.trim();
    if (!code) {
      setManualError('Kodni kiriting yoki kamera orqali skanerlang.');
      return;
    }
    setManualError('');
    onDetected(code);
  };

  return (
    <Modal title={title} subtitle={hint} onClose={onClose} size="md">
      <CameraScanner onDetected={onDetected} />
      <div className="scan-divider">
        <span>yoki kodni qo'lda kiriting</span>
      </div>
      <form className="scan-manual" onSubmit={submitManual}>
        <input
          className="input"
          value={manual}
          onChange={(e) => {
            setManual(e.target.value);
            setManualError('');
          }}
          placeholder="Shtrix-kod raqamini kiriting"
          inputMode="numeric"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary">
          <ScanLine size={18} /> Tanlash
        </button>
      </form>
      {manualError && <div className="form-error">{manualError}</div>}
    </Modal>
  );
}
