import { useCallback, useEffect, useRef, useState } from 'react';
import type { Product } from '../lib/types';
import { brl } from '../lib/types';
import { IconChevronL, IconChevronR, IconCube, IconX } from './icons';

interface Props {
  products: Product[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onAddToCart: (product: Product) => void;
  onOpen3d: (product: Product) => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

interface Transform {
  scale: number;
  tx: number;
  ty: number;
}

const RESET: Transform = { scale: 1, tx: 0, ty: 0 };

/**
 * Foto do produto em tela cheia, como nos apps de cardápio:
 * - pinça (dois dedos) aproxima/afasta com limite, focada onde os dedos estão;
 * - com zoom, arrastar move a foto (sem sair da tela);
 * - toque duplo alterna zoom/reset;
 * - sem zoom, arrastar para o lado troca de item (setas também trocam).
 * O transform é aplicado direto no DOM (sem re-render a cada movimento),
 * para não travar em Android modesto. É tela cheia: touch-action none aqui
 * não atrapalha a rolagem da página atrás.
 */
export default function ProductViewer({ products, index, onIndexChange, onClose, onAddToCart, onOpen3d }: Props) {
  const product = products[Math.min(index, products.length - 1)];
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const transformRef = useRef<Transform>({ ...RESET });
  const [zoomed, setZoomed] = useState(false);
  const gestureRef = useRef({
    pointers: new Map<number, { x: number; y: number }>(),
    startScale: 1,
    startTx: 0,
    startTy: 0,
    startDist: 0,
    startMidX: 0,
    startMidY: 0,
    downTime: 0,
    downX: 0,
    downY: 0,
    moved: 0,
    lastTapTime: 0,
    lastTapX: 0,
    lastTapY: 0,
  });

  const applyTransform = useCallback((t: Transform, animate = false) => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img) return;
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, t.scale));
    // Limite do arrasto: a foto não foge da tela.
    const maxTx = (stage.clientWidth * (scale - 1)) / 2 + 24;
    const maxTy = (stage.clientHeight * (scale - 1)) / 2 + 24;
    const tx = scale === 1 ? 0 : Math.min(maxTx, Math.max(-maxTx, t.tx));
    const ty = scale === 1 ? 0 : Math.min(maxTy, Math.max(-maxTy, t.ty));
    transformRef.current = { scale, tx, ty };
    img.style.transition = animate ? 'transform 0.28s ease' : 'none';
    img.style.transform = `translate(-50%, -50%) translate(${tx}px, ${ty}px) scale(${scale})`;
    setZoomed(scale > 1.02);
  }, []);

  const resetZoom = useCallback((animate = true) => applyTransform({ ...RESET }, animate), [applyTransform]);

  const goTo = useCallback((next: number) => {
    if (next < 0 || next >= products.length || next === index) return;
    onIndexChange(next);
  }, [index, onIndexChange, products.length]);

  // Trocar de item sempre volta ao tamanho normal.
  useEffect(() => {
    transformRef.current = { ...RESET };
    const img = imgRef.current;
    if (img) {
      img.style.transition = 'none';
      img.style.transform = 'translate(-50%, -50%) scale(1)';
    }
    setZoomed(false);
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') goTo(index - 1);
      if (e.key === 'ArrowRight') goTo(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, index, onClose]);

  if (!product) return null;

  const stageCenter = () => {
    const rect = stageRef.current?.getBoundingClientRect();
    return rect
      ? { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 }
      : { cx: 0, cy: 0 };
  };

  /** Zoom mantendo o ponto focal (pinça ou toque) parado na tela. */
  const zoomAt = (focalX: number, focalY: number, nextScale: number, from: Transform) => {
    const { cx, cy } = stageCenter();
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
    const ratio = scale / from.scale;
    applyTransform({
      scale,
      tx: (focalX - cx) - ratio * ((focalX - cx) - from.tx),
      ty: (focalY - cy) - ratio * ((focalY - cy) - from.ty),
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const g = gestureRef.current;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const t = transformRef.current;
    g.startScale = t.scale;
    g.startTx = t.tx;
    g.startTy = t.ty;
    if (g.pointers.size === 1) {
      g.downTime = performance.now();
      g.downX = e.clientX;
      g.downY = e.clientY;
      g.moved = 0;
    } else if (g.pointers.size === 2) {
      const [a, b] = Array.from(g.pointers.values());
      g.startDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      g.startMidX = (a.x + b.x) / 2;
      g.startMidY = (a.y + b.y) / 2;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gestureRef.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    g.moved = Math.max(g.moved, Math.hypot(e.clientX - g.downX, e.clientY - g.downY));

    if (g.pointers.size === 2) {
      const [a, b] = Array.from(g.pointers.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      // Pinça: escala pela distância + acompanha o movimento do meio dos dedos.
      zoomAt(midX, midY, g.startScale * (dist / g.startDist), {
        scale: g.startScale,
        tx: g.startTx + (midX - g.startMidX),
        ty: g.startTy + (midY - g.startMidY),
      });
      return;
    }

    if (g.pointers.size === 1) {
      const dx = e.clientX - g.downX;
      const dy = e.clientY - g.downY;
      if (g.startScale > 1.02) {
        // Com zoom: arrastar move a foto.
        applyTransform({ scale: g.startScale, tx: g.startTx + dx, ty: g.startTy + dy });
      } else if (Math.abs(dx) > Math.abs(dy)) {
        // Sem zoom: arrasto lateral acompanha o dedo (troca de item ao soltar).
        const img = imgRef.current;
        if (img) {
          img.style.transition = 'none';
          img.style.transform = `translate(-50%, -50%) translate(${dx * 0.55}px, 0) scale(1)`;
        }
      }
    }
  };

  const endPointer = (e: React.PointerEvent) => {
    const g = gestureRef.current;
    const wasSingle = g.pointers.size === 1;
    g.pointers.delete(e.pointerId);

    if (g.pointers.size === 1) {
      // Saiu um dedo da pinça: reancora o arrasto no dedo que ficou.
      const [remaining] = Array.from(g.pointers.values());
      const t = transformRef.current;
      g.downX = remaining.x;
      g.downY = remaining.y;
      g.startScale = t.scale;
      g.startTx = t.tx;
      g.startTy = t.ty;
      g.moved = 999; // não conta como toque
      return;
    }
    if (!wasSingle || g.pointers.size > 0) return;

    const dx = e.clientX - g.downX;
    const dy = e.clientY - g.downY;
    const duration = performance.now() - g.downTime;

    // Toque duplo: alterna zoom/reset.
    if (g.moved < 12 && duration < 300) {
      const now = performance.now();
      const nearLastTap = Math.hypot(e.clientX - g.lastTapX, e.clientY - g.lastTapY) < 48;
      if (now - g.lastTapTime < 350 && nearLastTap) {
        g.lastTapTime = 0;
        if (transformRef.current.scale > 1.02) {
          resetZoom();
        } else {
          const { cx, cy } = stageCenter();
          const ratio = DOUBLE_TAP_SCALE;
          applyTransform({
            scale: DOUBLE_TAP_SCALE,
            tx: (e.clientX - cx) * (1 - ratio),
            ty: (e.clientY - cy) * (1 - ratio),
          }, true);
        }
        return;
      }
      g.lastTapTime = now;
      g.lastTapX = e.clientX;
      g.lastTapY = e.clientY;
      return;
    }

    // Deslizar para o lado sem zoom troca de item; senão volta suave.
    if (g.startScale <= 1.02 && Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      goTo(dx < 0 ? index + 1 : index - 1);
    }
    if (transformRef.current.scale <= 1.02) resetZoom();
  };

  const onWheel = (e: React.WheelEvent) => {
    const t = transformRef.current;
    zoomAt(e.clientX, e.clientY, t.scale * (e.deltaY < 0 ? 1.12 : 0.89), t);
  };

  return (
    <div className="photo-viewer" role="dialog" aria-label={`Foto de ${product.name}`}>
      <div className="photo-viewer-top">
        <span className="muted">{index + 1} de {products.length}</span>
        <button className="round-btn" onClick={onClose} aria-label="Fechar foto">
          <IconX />
        </button>
      </div>

      <div
        ref={stageRef}
        className="photo-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onWheel={onWheel}
      >
        {product.image_url ? (
          <img
            ref={imgRef}
            src={product.image_url}
            alt={product.name}
            draggable={false}
          />
        ) : (
          <p className="muted">Este item ainda não tem foto.</p>
        )}
        {index > 0 && (
          <button
            className="viewer-arrow left"
            aria-label="Item anterior"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => goTo(index - 1)}
          >
            <IconChevronL />
          </button>
        )}
        {index < products.length - 1 && (
          <button
            className="viewer-arrow right"
            aria-label="Próximo item"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => goTo(index + 1)}
          >
            <IconChevronR />
          </button>
        )}
      </div>

      <div className="photo-viewer-bottom">
        <div className="photo-viewer-info">
          <div>
            <div className="pname">{product.name}</div>
            {product.description && <div className="muted">{product.description}</div>}
            <div className="pprice">{brl(product.price_cents)}</div>
          </div>
        </div>
        <p className="muted" style={{ textAlign: 'center', margin: '10px 0 0' }}>
          {zoomed
            ? 'Arraste para mover · toque duas vezes para voltar'
            : 'Pinça para aproximar · arraste para o lado para trocar de item'}
        </p>
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button className="btn" style={{ flex: 1 }} onClick={() => onOpen3d(product)}>
            <IconCube size={18} /> Ver em 3D
          </button>
          <button className="btn cta" style={{ flex: 1.4, width: 'auto' }} onClick={() => onAddToCart(product)}>
            Adicionar · {brl(product.price_cents)}
          </button>
        </div>
      </div>
    </div>
  );
}
