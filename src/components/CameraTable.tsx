import { useCallback, useEffect, useRef, useState } from 'react';
import type { Product } from '../lib/types';
import { brl } from '../lib/types';
import SceneCanvas, { SCENE_MAX_SCALE, SCENE_MIN_SCALE, SIDES, type SideKey } from './SceneCanvas';
import ModelState, { type ModelStatus } from './ModelState';
import { IconRotateL, IconRotateR, IconX } from './icons';

interface Props {
  product: Product;
  sides: SideKey[];
  onToggleSide: (k: SideKey) => void;
  totalCents: number;
  onAddToOrder: () => void;
  onClose: () => void;
  /** Se o 3D falhar, ver a foto em tela cheia (visualizador, sem cartão). */
  onViewPhoto?: () => void;
  /** Promessa criada no toque do botão "Ver na mesa" (gesto do usuário). */
  initialStream: Promise<MediaStream>;
}

type CamState = 'opening' | 'live' | 'error';

/**
 * Câmera traseira em tela cheia com o produto 3D sobre a mesa.
 * getUserMedia é disparado direto no toque (quem monta este componente
 * já criou a promessa no handler do clique). Timeout de 6s: nunca fica
 * preso em "Abrindo a câmera...".
 */
export default function CameraTable({ product, sides, onToggleSide, totalCents, onAddToOrder, onClose, onViewPhoto, initialStream }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CamState>('opening');
  const [errorMsg, setErrorMsg] = useState('');
  const [scale, setScale] = useState(1);
  const [modelStatus, setModelStatus] = useState<ModelStatus>('loading');
  const [modelRetry, setModelRetry] = useState(0);
  const [spin, setSpin] = useState(0);
  const attemptRef = useRef(0);

  const attach = useCallback(async (promise: Promise<MediaStream>) => {
    const attempt = ++attemptRef.current;
    setState('opening');
    setErrorMsg('');
    try {
      const stream = await Promise.race([
        promise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), 6000),
        ),
      ]);
      if (attempt !== attemptRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      setState('live');
    } catch (err) {
      if (attempt !== attemptRef.current) return;
      const name = (err as { name?: string })?.name ?? '';
      const message = (err as Error)?.message ?? '';
      if (message === 'timeout') {
        setErrorMsg(
          'A câmera demorou demais para abrir. Toque em Tentar de novo e, se o celular pedir, toque em Permitir.',
        );
      } else if (name === 'NotAllowedError' || name === 'SecurityError') {
        setErrorMsg(
          'A permissão da câmera foi negada ou está bloqueada. Libere nas configurações do celular: Ajustes/Configurações > Apps > navegador > Permissões > Câmera > Permitir. Depois volte e toque em Tentar de novo.',
        );
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setErrorMsg('Não achei uma câmera traseira neste aparelho.');
      } else if (name === 'NotReadableError') {
        setErrorMsg('A câmera está sendo usada por outro aplicativo. Feche o outro app e tente de novo.');
      } else {
        setErrorMsg('Não consegui abrir a câmera neste aparelho. Você ainda pode ver o produto em 3D sem a câmera.');
      }
      setState('error');
    }
  }, []);

  useEffect(() => {
    void attach(initialStream);
    return () => {
      attemptRef.current++;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { setModelStatus('loading'); }, [product.id]);

  const retry = () => {
    // Disparado direto neste toque, sem nada antes.
    const promise = navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    void attach(promise);
  };

  return (
    <div className="camera-full" role="dialog" aria-label="Produto na mesa pela câmera">
      <video ref={videoRef} className="cam" playsInline muted autoPlay />
      <div className="gl">
        <SceneCanvas
          key={`${product.id}-${modelRetry}`}
          product={product}
          sides={sides}
          scale={scale}
          transparent
          spin={spin}
          onScaleChange={setScale}
          onModelLoading={() => setModelStatus('loading')}
          onModelReady={() => setModelStatus('ready')}
          onModelError={() => setModelStatus('failed')}
        />
        <ModelState
          status={modelStatus}
          hasModel={Boolean(product.model_url)}
          onRetry={() => { setModelStatus('loading'); setModelRetry((v) => v + 1); }}
          onViewPhoto={product.image_url ? onViewPhoto : undefined}
        />
      </div>

      <div className="camera-top">
        <div className="camera-title">
          <div className="n">{product.name}</div>
          <div className="p">{brl(product.price_cents)}</div>
        </div>
        <button className="round-btn" onClick={onClose} aria-label="Fechar câmera">
          <IconX />
        </button>
      </div>

      {state !== 'live' && (
        <div className="camera-msg">
          <div className="box">
            {state === 'opening' ? (
              <>
                <h3>Abrindo a câmera…</h3>
                <p>Se o celular pedir permissão, toque em <strong>Permitir</strong>.</p>
              </>
            ) : (
              <>
                <h3>Câmera não abriu</h3>
                <p>{errorMsg}</p>
                <div className="row">
                  <button className="btn primary" onClick={retry}>Tentar de novo</button>
                  <button className="btn" onClick={onClose}>Voltar</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="camera-bottom">
        <div className="hint">Arraste o lanche e os acompanhamentos pela mesa · arraste o fundo para girar · pinça ajusta o tamanho</div>
        <div className="chips" style={{ padding: '0 0 4px' }}>
          <span className="chip on">{product.name.split(' ').slice(0, 2).join(' ')}</span>
          {SIDES.map((s) => (
            <button
              key={s.key}
              className={`chip${sides.includes(s.key) ? ' on' : ''}`}
              onClick={() => onToggleSide(s.key)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="size-row">
          <button className="btn small" aria-label="Girar para a esquerda" onClick={() => setSpin((v) => v - 1)}>
            <IconRotateL /> Girar
          </button>
          <button className="btn small" onClick={() => setScale((v) => Math.max(SCENE_MIN_SCALE, +(v - 0.12).toFixed(2)))}>
            Menor
          </button>
          <span className="lbl">Tamanho<br />na mesa</span>
          <button className="btn small" onClick={() => setScale((v) => Math.min(SCENE_MAX_SCALE, +(v + 0.12).toFixed(2)))}>
            Maior
          </button>
          <button className="btn small" aria-label="Girar para a direita" onClick={() => setSpin((v) => v + 1)}>
            Girar <IconRotateR />
          </button>
        </div>
        <button className="btn cta" onClick={onAddToOrder}>
          Quero esse · adicionar ao pedido · {brl(totalCents)}
        </button>
      </div>
    </div>
  );
}

/** Chame isto DIRETO no onClick, antes de qualquer await/setState pesado. */
export function requestCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error('unsupported'));
  }
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
}
