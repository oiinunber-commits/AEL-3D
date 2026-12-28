import { useEffect, useRef } from 'react';
import type { Product } from '../lib/types';

export type SideKey = 'coca' | 'suco' | 'batata' | 'sobremesa';

export const SIDES: { key: SideKey; label: string; search: string; fallbackPrice: number }[] = [
  { key: 'coca', label: '+ Coca-Cola', search: 'coca', fallbackPrice: 700 },
  { key: 'suco', label: '+ Suco', search: 'suco', fallbackPrice: 1200 },
  { key: 'batata', label: '+ Batata frita', search: 'batata', fallbackPrice: 1890 },
  { key: 'sobremesa', label: '+ Sobremesa', search: 'brownie', fallbackPrice: 1690 },
];

interface Props {
  product: Product;
  sides: SideKey[];
  /** 0.7 (menor) a 1.5 (maior) */
  scale: number;
  transparent?: boolean;
  /** Incrementa/decrementa para girar pelos botões. */
  spin?: number;
  onModelError?: () => void;
  onModelReady?: () => void;
}

/**
 * Cena 3D leve (three.js carregado sob demanda, só quando a aba 3D abre).
 * - Modelo GLB do produto (model_url) normalizado: pousado em y=0, tamanho
 *   consistente, sombra de contato pequena e suave embaixo (nada de oval gigante).
 * - Arrastar gira 360° com inércia leve; acompanhamentos entram ao lado,
 *   no mesmo chão, em escala coerente (lata 350ml ≈ altura do lanche).
 * - Se o GLB faltar/falhar, avisa o pai para mostrar a foto do produto.
 */
export default function SceneCanvas({ product, sides, scale, transparent, spin = 0, onModelError, onModelReady }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ scale, sides, spin });
  stateRef.current = { scale, sides, spin };
  const callbacksRef = useRef({ onModelError, onModelReady });
  callbacksRef.current = { onModelError, onModelReady };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup: (() => void) | null = null;

    (async () => {
      const THREE = await import('three');
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      if (disposed || !hostRef.current) return;

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
      camera.position.set(0, 2.1, 5.6);
      camera.lookAt(0, 0.72, 0);

      scene.add(new THREE.HemisphereLight(0xfff3dd, 0x2a2118, 1.15));
      const key = new THREE.DirectionalLight(0xffe9c4, 2.2);
      key.position.set(2.5, 4.5, 3);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xdfe8ff, 0.55);
      fill.position.set(-3, 2, -2);
      scene.add(fill);

      const group = new THREE.Group();
      scene.add(group);

      // Sombra de contato: elipse pequena, gradiente suave, sob o produto.
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d')!;
      const grad = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, 'rgba(0,0,0,0.42)');
      grad.addColorStop(0.65, 'rgba(0,0,0,0.18)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 128, 128);
      const shadowTex = new THREE.CanvasTexture(shadowCanvas);
      const makeShadow = (w: number, d: number, x: number, z: number) => {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(w, d),
          new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
        );
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, 0.005, z);
        return m;
      };
      const mainShadow = makeShadow(2.9, 1.5, 0, 0);
      scene.add(mainShadow);

      // ---- Acompanhamentos procedurais, escala coerente com o lanche ----
      const mat = (color: number, rough = 0.55, metal = 0) =>
        new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
      const buildSide = (kind: SideKey): InstanceType<typeof THREE.Group> => {
        const g = new THREE.Group();
        if (kind === 'coca') {
          const can = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.98, 36), mat(0xc8102e, 0.28, 0.75));
          can.position.y = 0.49;
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.2, 36, 1, true), mat(0xffffff, 0.4, 0.3));
          band.position.y = 0.52;
          const top = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.05, 36), mat(0xc9ccd1, 0.3, 0.9));
          top.position.y = 1.0;
          g.add(can, band, top);
          g.position.set(-1.62, 0, 0.12);
        } else if (kind === 'suco') {
          const juice = new THREE.Mesh(
            new THREE.CylinderGeometry(0.3, 0.24, 0.82, 32),
            new THREE.MeshStandardMaterial({ color: 0xf59b23, roughness: 0.25, transparent: true, opacity: 0.92 }),
          );
          juice.position.y = 0.43;
          const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.85, 12), mat(0xffffff, 0.5));
          straw.position.set(0.1, 0.95, 0);
          straw.rotation.z = -0.28;
          g.add(juice, straw);
          g.position.set(1.62, 0, 0.12);
        } else if (kind === 'batata') {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.62, 0.42), mat(0xc8102e, 0.6));
          box.position.y = 0.31;
          g.add(box);
          for (let i = 0; i < 9; i++) {
            const fry = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.75, 0.09), mat(0xf2c14e, 0.7));
            fry.position.set(-0.26 + (i % 3) * 0.26, 0.78, -0.1 + Math.floor(i / 3) * 0.11);
            fry.rotation.z = (i % 3 - 1) * 0.14;
            g.add(fry);
          }
          g.position.set(-1.5, 0, 0.85);
          g.scale.setScalar(0.92);
        } else {
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.28, 0.3, 32), mat(0xf5efe2, 0.35));
          bowl.position.y = 0.15;
          const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.34, 28, 20), mat(0x6b3a22, 0.65));
          scoop.position.y = 0.44;
          scoop.scale.y = 0.82;
          g.add(bowl, scoop);
          g.position.set(1.5, 0, 0.85);
        }
        return g;
      };
      const sideGroups = new Map<SideKey, InstanceType<typeof THREE.Group>>();
      const sideShadows = new Map<SideKey, InstanceType<typeof THREE.Mesh>>();
      (Object.keys({ coca: 1, suco: 1, batata: 1, sobremesa: 1 }) as SideKey[]).forEach((k) => {
        const g = buildSide(k);
        g.visible = false;
        group.add(g);
        sideGroups.set(k, g);
        const sh = makeShadow(1.0, 0.62, g.position.x, g.position.z);
        sh.visible = false;
        scene.add(sh);
        sideShadows.set(k, sh);
      });

      // ---- Modelo do produto ----
      let modelReady = false;
      let dropStart = performance.now();
      if (product.model_url) {
        new GLTFLoader().load(
          product.model_url,
          (gltf) => {
            if (disposed) return;
            const model = gltf.scene;
            const box = new THREE.Box3().setFromObject(model);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            const targetWidth = 2.15;
            const s = targetWidth / Math.max(size.x, size.z, 0.001);
            model.scale.setScalar(s);
            model.position.set(-center.x * s, -box.min.y * s, -center.z * s);
            const holder = new THREE.Group();
            holder.add(model);
            holder.position.y = 1.15; // cai e pousa
            group.add(holder);
            modelHolder = holder;
            modelReady = true;
            dropStart = performance.now();
            callbacksRef.current.onModelReady?.();
          },
          undefined,
          () => { if (!disposed) callbacksRef.current.onModelError?.(); },
        );
      } else {
        callbacksRef.current.onModelError?.();
      }
      let modelHolder: InstanceType<typeof THREE.Group> | null = null;

      // ---- Interação: arrastar gira 360° com inércia ----
      let rotY = -0.35;
      let rotX = 0;
      let velY = 0;
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      const el = renderer.domElement;
      el.style.touchAction = 'none';
      const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastY = e.clientY; velY = 0; el.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        rotY += dx * 0.012;
        velY = dx * 0.012;
        rotX = Math.max(-0.22, Math.min(0.3, rotX + dy * 0.004));
      };
      const up = () => { dragging = false; };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);

      const resize = () => {
        const w = host.clientWidth || 1;
        const h = host.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(host);

      let raf = 0;
      let lastSpin = stateRef.current.spin;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        if (document.hidden) return;
        const spinDelta = stateRef.current.spin - lastSpin;
        if (spinDelta !== 0) { velY += spinDelta * 0.09; lastSpin = stateRef.current.spin; }
        if (!dragging && Math.abs(velY) > 0.0004) { rotY += velY; velY *= 0.94; }
        group.rotation.y = rotY;
        group.rotation.x = rotX;
        const targetScale = stateRef.current.scale;
        const cur = group.scale.x + (targetScale - group.scale.x) * 0.16;
        group.scale.setScalar(cur);
        mainShadow.scale.setScalar(cur);
        const activeSides = stateRef.current.sides;
        sideGroups.forEach((g, k) => { g.visible = activeSides.includes(k); });
        sideShadows.forEach((sh, k) => {
          sh.visible = activeSides.includes(k);
          sh.scale.setScalar(cur);
          const g = sideGroups.get(k)!;
          sh.position.x = g.position.x * cur;
          sh.position.z = g.position.z * cur;
        });
        if (modelReady && modelHolder) {
          const t = Math.min(1, (performance.now() - dropStart) / 650);
          const ease = 1 - Math.pow(1 - t, 3);
          const bounce = t > 0.82 ? Math.sin((t - 0.82) / 0.18 * Math.PI) * 0.035 : 0;
          modelHolder.position.y = 1.15 * (1 - ease) + bounce;
          const shScale = 0.75 + 0.25 * ease;
          mainShadow.material && ((mainShadow.material as InstanceType<typeof THREE.MeshBasicMaterial>).opacity = 0.55 + 0.45 * ease);
          mainShadow.scale.set(cur * shScale, cur * shScale, 1);
        }
        renderer.render(scene, camera);
      };
      tick();

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        el.removeEventListener('pointerdown', down);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        scene.traverse((obj) => {
          const mesh = obj as InstanceType<typeof THREE.Mesh>;
          if (mesh.geometry) mesh.geometry.dispose();
          const material = (mesh as { material?: unknown }).material;
          if (Array.isArray(material)) material.forEach((m) => (m as { dispose: () => void }).dispose());
          else if (material) (material as { dispose: () => void }).dispose();
        });
        shadowTex.dispose();
        renderer.dispose();
        el.remove();
      };
    })().catch(() => { if (!disposed) callbacksRef.current.onModelError?.(); });

    return () => { disposed = true; cleanup?.(); };
    // Recria a cena quando o produto muda; escala/acompanhamentos são ao vivo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id, product.model_url, transparent]);

  return <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} aria-label={`Produto em 3D: ${product.name}`} />;
}
