import { useEffect, useRef } from 'react';
import type { Product } from '../lib/types';
import { realSizeCm } from '../lib/types';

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
  /** Pinça/toque duplo pedem novo tamanho (mesmo controle dos botões Menor/Maior). */
  onScaleChange?: (scale: number) => void;
  onModelError?: () => void;
  onModelReady?: () => void;
  /** Modelo começou a carregar (pai mostra "Carregando…", nunca foto colada). */
  onModelLoading?: () => void;
}

/** Ajuste manual a partir do tamanho real (1 = tamanho aproximado do real). */
export const SCENE_MIN_SCALE = 0.6;
export const SCENE_MAX_SCALE = 1.6;

/**
 * Cena 3D leve (three.js carregado sob demanda, só quando a aba 3D abre).
 * - Escala em centímetros: 1 unidade da cena = 10 cm. O produto abre no
 *   tamanho real aproximado (real_size_cm do painel, ou padrão por tipo —
 *   hambúrguer ≈ 12 cm), pousado em y=0, com sombra de contato suave.
 * - A lata de 350 ml ao lado é a referência de escala: 12,2 cm de altura e
 *   6,6 cm de diâmetro, como a lata de verdade. Pinça/botões ajustam a
 *   partir desse padrão, com limite para não virar absurdo.
 * - É uma sobreposição sobre a imagem da câmera (sem ancoragem AR real):
 *   tamanho aproximado do real, não medição exata garantida.
 * - Arrastar gira 360° com inércia leve; acompanhamentos entram ao lado,
 *   no mesmo chão e na mesma escala.
 * - Se o GLB falhar, tenta carregar de novo 1x sozinho; só depois avisa o
 *   pai (onModelError), que mostra mensagem + "Tentar de novo". Nunca cai
 *   para foto dentro de cartão sobre a câmera.
 */
export default function SceneCanvas({ product, sides, scale, transparent, spin = 0, onScaleChange, onModelError, onModelReady, onModelLoading }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ scale, sides, spin });
  stateRef.current = { scale, sides, spin };
  const callbacksRef = useRef({ onModelError, onModelReady, onScaleChange, onModelLoading });
  callbacksRef.current = { onModelError, onModelReady, onScaleChange, onModelLoading };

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
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      // O canvas precisa ocupar exatamente o contêiner: sem isto ele é
      // exibido no tamanho do buffer (pixelRatio x maior) e o produto
      // aparece gigante e cortado na tela do celular.
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      host.appendChild(renderer.domElement);

      // Largura do produto em unidades da cena (1 unidade = 10 cm).
      const productWidth = realSizeCm(product) / 10;
      const halfWidth = productWidth / 2;

      const scene = new THREE.Scene();
      // Ambiente de estúdio (reflexos suaves no pão/queijo/lata) sem lavar
      // a textura: intensidade baixa, a luz principal continua sendo a key.
      try {
        const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environmentIntensity = 0.5;
        pmrem.dispose();
      } catch { /* sem ambiente, as luzes abaixo seguram a cena */ }
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
      // Enquadramento de publicidade: câmera baixa, produto com respiro
      // (bem menos da tela), pousado na parte de baixo do quadro como numa
      // mesa. A distância é recalculada no resize conforme a proporção da
      // tela — em celular em pé, recua mais para caber produto + respiro.
      const frameCamera = () => {
        const aspect = camera.aspect || 0.5;
        const halfFovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const fitWidth = (productWidth * 1.12) / (halfFovTan * aspect);
        const fitHeight = (productWidth * 0.95) / halfFovTan;
        const dist = Math.min(16, Math.max(5.2, fitWidth, fitHeight));
        camera.position.set(0, dist * 0.34, dist);
        camera.lookAt(0, productWidth * 0.46, 0);
      };

      scene.add(new THREE.HemisphereLight(0xfff3dd, 0x2a2118, 0.35));
      const key = new THREE.DirectionalLight(0xffe2b8, 2.6);
      key.position.set(2.5, 4.5, 3);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -3; key.shadow.camera.right = 3;
      key.shadow.camera.top = 3; key.shadow.camera.bottom = -3;
      key.shadow.camera.near = 1; key.shadow.camera.far = 12;
      key.shadow.bias = -0.0004;
      key.shadow.radius = 6;
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xdfe8ff, 0.4);
      fill.position.set(-3, 2, -2);
      scene.add(fill);
      const rim = new THREE.DirectionalLight(0xffffff, 0.7);
      rim.position.set(-1.5, 3, -3.5);
      scene.add(rim);
      // Chão invisível que só recebe a sombra real da luz principal.
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 14),
        new THREE.ShadowMaterial({ opacity: 0.32 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = 0.001;
      ground.receiveShadow = true;
      scene.add(ground);

      const group = new THREE.Group();
      scene.add(group);

      // Sombra de contato: elipse pequena, gradiente suave, sob o produto.
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d')!;
      const grad = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, 'rgba(0,0,0,0.58)');
      grad.addColorStop(0.6, 'rgba(0,0,0,0.3)');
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
      const mainShadow = makeShadow(productWidth * 1.22, productWidth * 0.66, 0, productWidth * 0.05);
      scene.add(mainShadow);

      // ---- Acompanhamentos procedurais, escala coerente com o lanche ----
      const mat = (color: number, rough = 0.55, metal = 0) =>
        new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
      // Acompanhamentos em cm reais (unidade = 10 cm): lata 350 ml tem
      // 12,2 cm de altura × 6,6 cm de diâmetro — referência de escala.
      const buildSide = (kind: SideKey): InstanceType<typeof THREE.Group> => {
        const g = new THREE.Group();
        if (kind === 'coca') {
          const can = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 1.22, 36), mat(0xc8102e, 0.28, 0.75));
          can.position.y = 0.61;
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.24, 36, 1, true), mat(0xffffff, 0.4, 0.3));
          band.position.y = 0.64;
          const top = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 0.06, 36), mat(0xc9ccd1, 0.3, 0.9));
          top.position.y = 1.25;
          g.add(can, band, top);
          g.position.set(-(halfWidth + 0.52), 0, 0.1);
        } else if (kind === 'suco') {
          const juice = new THREE.Mesh(
            new THREE.CylinderGeometry(0.36, 0.29, 1.35, 32),
            new THREE.MeshStandardMaterial({ color: 0xf59b23, roughness: 0.25, transparent: true, opacity: 0.92 }),
          );
          juice.position.y = 0.675;
          const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 12), mat(0xffffff, 0.5));
          straw.position.set(0.12, 1.45, 0);
          straw.rotation.z = -0.28;
          g.add(juice, straw);
          g.position.set(halfWidth + 0.55, 0, 0.1);
        } else if (kind === 'batata') {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.55), mat(0xc8102e, 0.6));
          box.position.y = 0.475;
          g.add(box);
          for (let i = 0; i < 9; i++) {
            const fry = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.05, 0.11), mat(0xf2c14e, 0.7));
            fry.position.set(-0.3 + (i % 3) * 0.3, 1.15, -0.12 + Math.floor(i / 3) * 0.13);
            fry.rotation.z = (i % 3 - 1) * 0.14;
            g.add(fry);
          }
          g.position.set(-(halfWidth + 0.55), 0, 0.85);
        } else {
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.36, 0.42, 32), mat(0xf5efe2, 0.35));
          bowl.position.y = 0.21;
          const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.45, 28, 20), mat(0x6b3a22, 0.65));
          scoop.position.y = 0.58;
          scoop.scale.y = 0.82;
          g.add(bowl, scoop);
          g.position.set(halfWidth + 0.6, 0, 0.85);
        }
        g.traverse((o) => { if ((o as InstanceType<typeof THREE.Mesh>).isMesh) o.castShadow = true; });
        return g;
      };
      const sideGroups = new Map<SideKey, InstanceType<typeof THREE.Group>>();
      const sideShadows = new Map<SideKey, InstanceType<typeof THREE.Mesh>>();
      (Object.keys({ coca: 1, suco: 1, batata: 1, sobremesa: 1 }) as SideKey[]).forEach((k) => {
        const g = buildSide(k);
        g.visible = false;
        group.add(g);
        sideGroups.set(k, g);
        const sh = makeShadow(1.05, 0.66, g.position.x, g.position.z);
        sh.visible = false;
        scene.add(sh);
        sideShadows.set(k, sh);
      });

      // ---- Modelo do produto ----
      let modelReady = false;
      let dropStart = performance.now();
      let modelHolder: InstanceType<typeof THREE.Group> | null = null;
      let retryTimer = 0;
      if (product.model_url) {
        callbacksRef.current.onModelLoading?.();
        const url = product.model_url;
        // Carrega com 1 nova tentativa automática e teto de 20s por tentativa:
        // rede lenta/CORS não pode deixar a tela vazia nem cair em foto colada.
        const loadModel = (attempt: number) => {
          let settled = false;
          const fail = () => {
            if (settled || disposed) return;
            settled = true;
            if (attempt < 1) {
              retryTimer = window.setTimeout(() => { if (!disposed) loadModel(attempt + 1); }, 800);
            } else {
              callbacksRef.current.onModelError?.();
            }
          };
          const timeout = window.setTimeout(fail, 20000);
          new GLTFLoader().load(
            url,
            (gltf) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timeout);
              if (disposed) return;
              const model = gltf.scene;
              const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
              model.traverse((o) => {
                const mesh = o as InstanceType<typeof THREE.Mesh>;
                if (!mesh.isMesh) return;
                mesh.castShadow = true;
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                mats.forEach((m) => {
                  const std = m as InstanceType<typeof THREE.MeshStandardMaterial>;
                  if (std.map) { std.map.colorSpace = THREE.SRGBColorSpace; std.map.anisotropy = maxAniso; }
                  if (std.normalMap) std.normalMap.anisotropy = maxAniso;
                  // Comida não é metal: metalness alto = cara de plástico.
                  if (typeof std.metalness === 'number') std.metalness = Math.min(std.metalness, 0.05);
                  if (typeof std.envMapIntensity === 'number') std.envMapIntensity = 0.75;
                });
              });
              const box = new THREE.Box3().setFromObject(model);
              const size = box.getSize(new THREE.Vector3());
              const center = box.getCenter(new THREE.Vector3());
              // Escala para a largura real do produto (cm -> unidades).
              const s = productWidth / Math.max(size.x, size.z, 0.001);
              model.scale.setScalar(s);
              model.position.set(-center.x * s, -box.min.y * s, -center.z * s);
              const holder = new THREE.Group();
              holder.add(model);
              holder.position.y = 0.65; // cai de perto e pousa, sem flutuar
              group.add(holder);
              modelHolder = holder;
              modelReady = true;
              dropStart = performance.now();
              callbacksRef.current.onModelReady?.();
            },
            undefined,
            () => { window.clearTimeout(timeout); fail(); },
          );
        };
        loadModel(0);
      } else {
        callbacksRef.current.onModelError?.();
      }

      // ---- Interação: arrastar gira 360° com inércia; pinça aproxima/afasta ----
      let rotY = -0.55; // abre em 3/4, ângulo de publicidade
      let rotX = 0.05;
      let velY = 0;
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      const pointers = new Map<number, { x: number; y: number }>();
      let pinchStartDist = 0;
      let pinchStartScale = 1;
      let downTime = 0;
      let downX = 0;
      let downY = 0;
      let lastTapTime = 0;
      const el = renderer.domElement;
      el.style.touchAction = 'none';
      const clampScale = (v: number) => Math.min(SCENE_MAX_SCALE, Math.max(SCENE_MIN_SCALE, v));
      const down = (e: PointerEvent) => {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        el.setPointerCapture(e.pointerId);
        velY = 0;
        if (pointers.size === 1) {
          dragging = true;
          lastX = e.clientX; lastY = e.clientY;
          downTime = performance.now(); downX = e.clientX; downY = e.clientY;
        } else if (pointers.size === 2) {
          dragging = false;
          const [a, b] = Array.from(pointers.values());
          pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
          pinchStartScale = stateRef.current.scale;
        }
      };
      const move = (e: PointerEvent) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2) {
          const [a, b] = Array.from(pointers.values());
          const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
          const next = clampScale(pinchStartScale * (dist / pinchStartDist));
          if (Math.abs(next - stateRef.current.scale) > 0.005) {
            callbacksRef.current.onScaleChange?.(+next.toFixed(3));
          }
          return;
        }
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        rotY += dx * 0.012;
        velY = dx * 0.012;
        rotX = Math.max(-0.22, Math.min(0.3, rotX + dy * 0.004));
      };
      const up = (e: PointerEvent) => {
        const wasSingle = pointers.size === 1;
        pointers.delete(e.pointerId);
        if (pointers.size === 1) {
          // Saiu um dedo da pinça: reancora o giro no dedo que ficou.
          const [remaining] = Array.from(pointers.values());
          dragging = true;
          lastX = remaining.x; lastY = remaining.y;
          downTime = 0; // não conta como toque
          return;
        }
        dragging = false;
        // Toque duplo rápido e parado alterna aproximar/voltar.
        if (wasSingle && downTime > 0
          && performance.now() - downTime < 280
          && Math.hypot(e.clientX - downX, e.clientY - downY) < 12) {
          const now = performance.now();
          if (now - lastTapTime < 350) {
            lastTapTime = 0;
            callbacksRef.current.onScaleChange?.(stateRef.current.scale > 1.15 ? 1 : 1.35);
          } else {
            lastTapTime = now;
          }
        }
      };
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
        frameCamera();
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
          modelHolder.position.y = 0.65 * (1 - ease) + bounce;
          const shScale = 0.75 + 0.25 * ease;
          mainShadow.material && ((mainShadow.material as InstanceType<typeof THREE.MeshBasicMaterial>).opacity = 0.55 + 0.45 * ease);
          mainShadow.scale.set(cur * shScale, cur * shScale, 1);
        }
        renderer.render(scene, camera);
      };
      tick();

      cleanup = () => {
        window.clearTimeout(retryTimer);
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
  }, [product.id, product.model_url, product.real_size_cm, transparent]);

  return <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} aria-label={`Produto em 3D: ${product.name}`} />;
}
