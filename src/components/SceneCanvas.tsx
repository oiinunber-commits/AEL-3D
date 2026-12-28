import { useEffect, useRef } from 'react';
import type { Product } from '../lib/types';
import { realSizeCm } from '../lib/types';
import type { BurgerLayer } from '../lib/burgerLayers';
import { buildExplodedBurger } from './explodedBurger';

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
  /** Visualizador (não câmera): produto maior no quadro, ângulo de publicidade. */
  closeUp?: boolean;
  /**
   * Vista explodida: o lanche se separa em camadas flutuando (só no
   * visualizador; na câmera/mesa não entra, para não poluir).
   */
  exploded?: boolean;
  /** Camadas do lanche (ingredientes cadastrados); vazio = sem vista explodida. */
  layers?: BurgerLayer[];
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
export default function SceneCanvas({ product, sides, scale, transparent, closeUp, exploded = false, layers, spin = 0, onScaleChange, onModelError, onModelReady, onModelLoading }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ scale, sides, spin, exploded, layers });
  stateRef.current = { scale, sides, spin, exploded, layers };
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
      // Neutral preserva a cor da comida; o ACES lavava o lanche (bege pálido).
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1.12;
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
        scene.environmentIntensity = 0.32;
        pmrem.dispose();
      } catch { /* sem ambiente, as luzes abaixo seguram a cena */ }
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
      let baseDist = 4;
      let zoom = 1; // zoom de verdade no visualizador (aproxima a câmera)
      let zoomTarget = 1;
      // Já nasce "ocioso": o giro automático começa ao abrir a tela.
      let lastInteract = performance.now() - 4000;
      // Enquadramento de publicidade: câmera baixa, produto com respiro
      // (bem menos da tela), pousado na parte de baixo do quadro como numa
      // mesa. A distância é recalculada no resize conforme a proporção da
      // tela — em celular em pé, recua mais para caber produto + respiro.
      const frameCamera = () => {
        const aspect = camera.aspect || 0.5;
        const halfFovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        // Visualizador: produto ocupando ~70% da largura, com respiro.
        // Câmera: um pouco mais longe, para caber na mesa com acompanhamentos.
        const widthFactor = closeUp ? 0.72 : 1.0;
        const fitWidth = (productWidth * widthFactor) / (halfFovTan * aspect);
        const fitHeight = (productWidth * (closeUp ? 0.62 : 0.85)) / halfFovTan;
        const dist = Math.min(16, Math.max(closeUp ? 3.0 : 4.4, fitWidth, fitHeight));
        // Câmera baixa de publicidade (não vista de cima): altura ~18% da
        // distância, mirando o meio do produto.
        baseDist = dist;
        camera.position.set(0, dist * (closeUp ? 0.2 : 0.26), dist);
        camera.lookAt(0, productWidth * 0.42, 0);
      };

      scene.add(new THREE.HemisphereLight(0xfff3dd, 0x2a2118, 0.22));
      const key = new THREE.DirectionalLight(0xffd9a0, 2.3);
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

      // Vista explodida procedural (só visualizador de lanche): as camadas
      // nascem montadas e escondidas; o tick separa/monta com animação.
      let explodedBurger = closeUp && layers && layers.length > 0
        ? buildExplodedBurger(THREE, layers, halfWidth)
        : null;
      if (explodedBurger) group.add(explodedBurger.group);
      let explodedKey = (layers ?? []).map((l) => `${l.kind}:${l.label}`).join('|');
      let explodeT = 0; // 0 = montado (GLB), 1 = camadas separadas
      // Tirar/colocar ingrediente reconstrói só as camadas, sem recriar a
      // cena nem recarregar o GLB (antes layersKey recriava tudo).
      const rebuildLayersIfNeeded = () => {
        if (!closeUp) return;
        const next = stateRef.current.layers ?? [];
        const key = next.map((l) => `${l.kind}:${l.label}`).join('|');
        if (key === explodedKey) return;
        explodedKey = key;
        if (explodedBurger) {
          group.remove(explodedBurger.group);
          explodedBurger.group.traverse((o) => {
            const mesh = o as InstanceType<typeof THREE.Mesh>;
            if (mesh.geometry) mesh.geometry.dispose();
            const m = (mesh as { material?: unknown }).material;
            if (Array.isArray(m)) m.forEach((x) => (x as { dispose: () => void }).dispose());
            else if (m) (m as { dispose: () => void }).dispose();
          });
          explodedBurger = null;
        }
        if (next.length > 0) {
          explodedBurger = buildExplodedBurger(THREE, next, halfWidth);
          group.add(explodedBurger.group);
        }
      };

      // ---- Acompanhamentos com cara de verdade, escala coerente ----
      // Unidade = 10 cm. Lata 350 ml: 12,2 × 6,6 cm. Copo de suco: 13 cm.
      // Batata média: caixinha ~11 cm. Sobremesa: potinho ~8 cm.
      const mat = (color: number, rough = 0.55, metal = 0) =>
        new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
      const canvasTexture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        draw(cv.getContext('2d')!);
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        return tex;
      };
      // Rótulo da lata: vermelho, onda branca, nome e gotas de condensação.
      const cocaLabel = canvasTexture(512, 512, (c) => {
        c.fillStyle = '#d90429'; c.fillRect(0, 0, 512, 512);
        const sheen = c.createLinearGradient(0, 0, 512, 0);
        sheen.addColorStop(0, 'rgba(0,0,0,0.35)'); sheen.addColorStop(0.3, 'rgba(255,255,255,0.28)');
        sheen.addColorStop(0.55, 'rgba(0,0,0,0.05)'); sheen.addColorStop(1, 'rgba(0,0,0,0.4)');
        c.fillStyle = sheen; c.fillRect(0, 0, 512, 512);
        c.strokeStyle = '#ffffff'; c.lineWidth = 16; c.beginPath();
        for (let x = 0; x <= 512; x += 8) c.lineTo(x, 330 + Math.sin(x / 512 * Math.PI * 2) * 42);
        c.stroke();
        c.fillStyle = '#ffffff'; c.textAlign = 'center';
        c.font = 'italic 700 74px Georgia, serif';
        c.fillText('Coca-Cola', 256, 210);
        c.font = '600 30px system-ui, sans-serif';
        c.fillText('350 ml', 256, 430);
        c.fillStyle = 'rgba(255,255,255,0.55)';
        for (let i = 0; i < 90; i++) {
          c.beginPath();
          c.arc(Math.random() * 512, Math.random() * 512, 1.5 + Math.random() * 3.5, 0, 7);
          c.fill();
        }
      });
      const strawTex = canvasTexture(64, 256, (c) => {
        c.fillStyle = '#ffffff'; c.fillRect(0, 0, 64, 256);
        c.fillStyle = '#e63946';
        for (let y = -64; y < 256; y += 42) { c.save(); c.translate(0, y); c.rotate(0.5); c.fillRect(-20, 0, 110, 17); c.restore(); }
      });
      strawTex.wrapS = strawTex.wrapT = THREE.RepeatWrapping;

      const buildSide = (kind: SideKey): InstanceType<typeof THREE.Group> => {
        const g = new THREE.Group();
        if (kind === 'coca') {
          const can = new THREE.Mesh(
            new THREE.CylinderGeometry(0.33, 0.33, 1.14, 48, 1, true),
            new THREE.MeshStandardMaterial({ map: cocaLabel, roughness: 0.24, metalness: 0.65 }),
          );
          can.position.y = 0.61;
          const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.33, 0.07, 48, 1, true), mat(0xc8102e, 0.3, 0.7));
          neck.position.y = 1.215;
          const top = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.025, 48), mat(0xd7dade, 0.28, 0.9));
          top.position.y = 1.26;
          const tab = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 20), mat(0xb9bec6, 0.35, 0.9));
          tab.rotation.x = Math.PI / 2; tab.position.y = 1.28;
          const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.05, 48), mat(0xa50d24, 0.35, 0.7));
          bottom.position.y = 0.025;
          g.add(can, neck, top, tab, bottom);
          g.position.set(-(halfWidth + 0.48), 0, 0.05);
        } else if (kind === 'suco') {
          // Copo de vidro transparente (13 cm) com líquido, gelo e canudo.
          const glassMat = new THREE.MeshPhysicalMaterial({
            color: 0xffffff, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.18,
            side: THREE.DoubleSide, depthWrite: false,
          });
          const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.27, 1.3, 40, 1, true), glassMat);
          glass.position.y = 0.67;
          const glassBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.29, 0.09, 40), glassMat);
          glassBase.position.y = 0.045;
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.014, 10, 48), glassMat);
          rim.rotation.x = Math.PI / 2; rim.position.y = 1.32;
          const juice = new THREE.Mesh(
            new THREE.CylinderGeometry(0.315, 0.255, 1.08, 36),
            new THREE.MeshStandardMaterial({ color: 0xf28c13, roughness: 0.15, transparent: true, opacity: 0.94 }),
          );
          juice.position.y = 0.62;
          const juiceTop = new THREE.Mesh(
            new THREE.CircleGeometry(0.315, 36),
            new THREE.MeshStandardMaterial({ color: 0xffa62b, roughness: 0.1 }),
          );
          juiceTop.rotation.x = -Math.PI / 2; juiceTop.position.y = 1.165;
          g.add(juice, juiceTop, glass, glassBase, rim);
          // Gelo: cubinhos translúcidos boiando.
          const iceMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf6ff, roughness: 0.15, transparent: true, opacity: 0.75 });
          [[-0.12, 1.08, 0.05, 0.4], [0.13, 1.12, -0.06, 1.1], [0.02, 1.02, 0.14, 2.0], [-0.05, 1.16, -0.13, 0.8]].forEach(([x, y, z, r]) => {
            const ice = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.17), iceMat);
            ice.position.set(x, y, z); ice.rotation.set(r, r * 1.7, r * 0.6);
            g.add(ice);
          });
          const straw = new THREE.Mesh(
            new THREE.CylinderGeometry(0.032, 0.032, 1.55, 14),
            new THREE.MeshStandardMaterial({ map: strawTex, roughness: 0.45 }),
          );
          straw.position.set(0.13, 1.42, -0.03);
          straw.rotation.z = -0.22;
          g.add(straw);
          // Rodela de laranja na borda.
          const slice = new THREE.Group();
          const peel = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.035, 32), mat(0xf97316, 0.55));
          const pulp = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.04, 32), mat(0xffb020, 0.4));
          slice.add(peel, pulp);
          slice.position.set(-0.33, 1.34, 0.08);
          slice.rotation.set(0.5, 0.3, 1.15);
          g.add(slice);
          g.position.set(halfWidth + 0.5, 0, 0.05);
        } else if (kind === 'batata') {
          // Caixinha vermelha afunilada com batatas douradas saindo.
          const carton = new THREE.Mesh(
            new THREE.CylinderGeometry(0.52, 0.36, 0.92, 4, 1),
            new THREE.MeshStandardMaterial({ color: 0xd90429, roughness: 0.55, flatShading: true }),
          );
          carton.rotation.y = Math.PI / 4;
          carton.scale.z = 0.62;
          carton.position.y = 0.46;
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.02), mat(0xffffff, 0.5));
          stripe.position.set(0, 0.52, 0.335);
          g.add(carton, stripe);
          const fryColors = [0xf6c453, 0xf2b544, 0xeaa93d, 0xf8d07a];
          for (let i = 0; i < 16; i++) {
            const h = 0.75 + ((i * 37) % 10) / 22;
            const fry = new THREE.Mesh(
              new THREE.BoxGeometry(0.095, h, 0.095),
              mat(fryColors[i % fryColors.length], 0.75),
            );
            const a = (i / 16) * Math.PI * 2;
            fry.position.set(Math.cos(a) * 0.24, 0.72 + h / 2 - 0.18, Math.sin(a) * 0.15);
            fry.rotation.set(Math.sin(a) * 0.22, i * 0.7, Math.cos(a) * 0.22);
            g.add(fry);
          }
          g.position.set(-(halfWidth + 0.52), 0, 0.72);
        } else {
          // Brownie com bola de sorvete e calda.
          const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.42, 0.07, 40), mat(0xf5efe2, 0.3));
          plate.position.y = 0.035;
          const brownie = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.3, 0.72), mat(0x4a2a18, 0.8));
          brownie.position.y = 0.22; brownie.rotation.y = 0.4;
          const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 24), mat(0xfff4e0, 0.5));
          scoop.position.y = 0.58; scoop.scale.y = 0.88;
          const sauce = new THREE.Mesh(new THREE.SphereGeometry(0.345, 32, 16, 0, Math.PI * 2, 0, 1.15), mat(0x5b3018, 0.25));
          sauce.position.y = 0.585; sauce.scale.y = 0.88;
          const mint = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 10), mat(0x2f9e44, 0.6));
          mint.scale.set(1, 0.25, 0.55); mint.position.set(0.14, 0.88, 0.05); mint.rotation.z = -0.5;
          g.add(plate, brownie, scoop, sauce, mint);
          g.position.set(halfWidth + 0.58, 0, 0.72);
        }
        // Caixa de toque invisível um pouco maior que o item.
        const hit = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 1.55, 0.95),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hit.position.y = 0.72;
        hit.name = 'hit-proxy';
        g.add(hit);
        g.traverse((o) => {
          const mesh = o as InstanceType<typeof THREE.Mesh>;
          if (mesh.isMesh && mesh.name !== 'hit-proxy') mesh.castShadow = true;
        });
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
                  if (typeof std.metalness === 'number') std.metalness = 0;
                  if (typeof std.roughness === 'number') std.roughness = Math.min(std.roughness, 0.85);
                  if (typeof std.envMapIntensity === 'number') std.envMapIntensity = 0.45;
                  // Realce quente bem leve (textura fotografica nao precisa de empurrao).
                  if (std.color) std.color.setRGB(1.04, 1.0, 0.96);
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
              const hit = new THREE.Mesh(
                new THREE.BoxGeometry(productWidth * 1.3, productWidth * 1.05, productWidth * 1.3),
                new THREE.MeshBasicMaterial({ visible: false }),
              );
              hit.position.y = productWidth * 0.45;
              hit.name = 'hit-proxy';
              holder.add(hit);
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

      // ---- Interação (gestos óbvios, sem conflito) ----
      // Tocar num item (lanche ou acompanhamento) e arrastar: MOVE o item
      // pela mesa. Arrastar no fundo: GIRA 360° com inércia. Pinça: tamanho.
      // Toque duplo: aproxima/volta. Botões Girar/Menor/Maior continuam.
      type ItemKey = 'produto' | SideKey;
      const itemObject = (k: ItemKey) => (k === 'produto' ? modelHolder : sideGroups.get(k) ?? null);
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const setRay = (clientX: number, clientY: number) => {
        const r = el.getBoundingClientRect();
        ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
      };
      // Hit-test: raio nos meshes + caixa de toque invisível um pouco
      // maior que cada item (toque fácil, sem pegar o fundo inteiro).
      const pickItem = (clientX: number, clientY: number): ItemKey | null => {
        setRay(clientX, clientY);
        const targets: { key: ItemKey; obj: InstanceType<typeof THREE.Group> }[] = [];
        if (modelHolder && explodeT < 0.35) targets.push({ key: 'produto', obj: modelHolder });
        sideGroups.forEach((g, k) => { if (g.visible && explodeT < 0.35) targets.push({ key: k, obj: g }); });
        // O mais próximo da câmera vence: a caixa de toque do lanche é
        // grande e antes roubava o toque dos acompanhamentos na frente.
        let best: ItemKey | null = null;
        let bestDist = Infinity;
        for (const t of targets) {
          const hits = raycaster.intersectObject(t.obj, true);
          if (hits.length > 0 && hits[0].distance < bestDist) {
            bestDist = hits[0].distance;
            best = t.key;
          }
        }
        return best;
      };
      // Ponto do dedo projetado no plano da mesa (y=0), em coordenadas
      // locais do grupo: o item segue o dedo exatamente, em qualquer
      // giro/escala da cena.
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const groundPoint = (clientX: number, clientY: number) => {
        setRay(clientX, clientY);
        const hit = new THREE.Vector3();
        if (!raycaster.ray.intersectPlane(groundPlane, hit)) return null;
        return group.worldToLocal(hit);
      };
      let grabOffset: { x: number; z: number } | null = null;
      let dragItem: ItemKey | null = null;
      let rotY = -0.55; // abre em 3/4, ângulo de publicidade
      let rotX = 0.05;
      let velY = 0;
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      const pointers = new Map<number, { x: number; y: number }>();
      let pinchStartDist = 0;
      let pinchStartScale = 1;
      let pinchStartZoom = 1;
      let downTime = 0;
      let downX = 0;
      let downY = 0;
      let lastTapTime = 0;
      const el = renderer.domElement;
      el.style.touchAction = 'none';
      const clampScale = (v: number) => Math.min(SCENE_MAX_SCALE, Math.max(SCENE_MIN_SCALE, v));
      const down = (e: PointerEvent) => {
        e.preventDefault();
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        // Se a captura falhar num Android específico, o gesto NÃO pode
        // morrer aqui: move/up também escutam na janela (abaixo).
        try { el.setPointerCapture(e.pointerId); } catch { /* segue sem captura */ }
        velY = 0;
        if (pointers.size === 1) {
          lastX = e.clientX; lastY = e.clientY;
          downTime = performance.now(); downX = e.clientX; downY = e.clientY;
          lastInteract = performance.now();
          const picked = pickItem(e.clientX, e.clientY);
          if (picked) {
            // Tocar num item e arrastar MOVE o item (câmera e
            // visualizador); ele fica onde soltar.
            dragItem = picked;
            dragging = false;
            el.style.cursor = 'grabbing';
            const obj = itemObject(picked);
            const gp = groundPoint(e.clientX, e.clientY);
            grabOffset = obj && gp
              ? { x: obj.position.x - gp.x, z: obj.position.z - gp.z }
              : null;
          } else {
            // Fundo: gira 360° com inércia.
            dragItem = null;
            dragging = true;
          }
        } else if (pointers.size === 2) {
          dragging = false;
          dragItem = null;
          grabOffset = null;
          const [a, b] = Array.from(pointers.values());
          pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
          pinchStartScale = stateRef.current.scale;
          pinchStartZoom = zoomTarget;
          lastInteract = performance.now();
        }
      };
      const move = (e: PointerEvent) => {
        if (!pointers.has(e.pointerId)) return;
        e.preventDefault();
        lastInteract = performance.now();
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2) {
          const [a, b] = Array.from(pointers.values());
          const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
          lastInteract = performance.now();
          if (closeUp) {
            // Zoom de verdade: câmera aproxima até 2,3x sem cortar feio.
            zoomTarget = Math.max(1, Math.min(2.3, pinchStartZoom * (dist / pinchStartDist)));
          } else {
            const next = clampScale(pinchStartScale * (dist / pinchStartDist));
            if (Math.abs(next - stateRef.current.scale) > 0.005) {
              callbacksRef.current.onScaleChange?.(+next.toFixed(3));
            }
          }
          return;
        }
        if (dragItem) {
          const obj = itemObject(dragItem);
          if (obj) {
            const gp = groundPoint(e.clientX, e.clientY);
            if (gp && grabOffset) {
              // Segue o dedo no plano da mesa e fica onde soltar.
              const limX = closeUp ? 1.5 : 2.3;
              obj.position.x = Math.max(-limX, Math.min(limX, gp.x + grabOffset.x));
              obj.position.z = Math.max(-1.1, Math.min(1.7, gp.z + grabOffset.z));
            } else {
              // Reserva (raio sem cruzar o plano): delta de tela convertido
              // com a rotação INVERSA do grupo. Antes os sinais cruzados
              // estavam trocados e o item andava ~63° fora da direção do
              // dedo (rotY inicial -0,55) — parecia que não dava pra
              // colocar o lanche no lugar.
              const dxPx = e.clientX - lastX;
              const dyPx = e.clientY - lastY;
              const rect = el.getBoundingClientRect();
              const dist = camera.position.length();
              const worldPerPixel = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(rect.height, 1);
              const wx = dxPx * worldPerPixel;
              const wz = dyPx * worldPerPixel * 1.25;
              const cos = Math.cos(rotY);
              const sin = Math.sin(rotY);
              const scaleNow = Math.max(group.scale.x, 0.001);
              obj.position.x = Math.max(-2.3, Math.min(2.3, obj.position.x + (wx * cos - wz * sin) / scaleNow));
              obj.position.z = Math.max(-1.1, Math.min(1.7, obj.position.z + (wx * sin + wz * cos) / scaleNow));
            }
          }
          lastX = e.clientX; lastY = e.clientY;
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
        lastInteract = performance.now();
        const wasSingle = pointers.size === 1;
        pointers.delete(e.pointerId);
        if (pointers.size === 1) {
          // Saiu um dedo da pinça: reancora o giro no dedo que ficou.
          const [remaining] = Array.from(pointers.values());
          dragItem = null;
          dragging = true;
          lastX = remaining.x; lastY = remaining.y;
          downTime = 0; // não conta como toque
          return;
        }
        dragging = false;
        dragItem = null;
        grabOffset = null;
        el.style.cursor = '';
        // Toque duplo rápido e parado alterna aproximar/voltar.
        if (wasSingle && downTime > 0
          && performance.now() - downTime < 280
          && Math.hypot(e.clientX - downX, e.clientY - downY) < 12) {
          const now = performance.now();
          if (now - lastTapTime < 350) {
            lastTapTime = 0;
            if (closeUp) zoomTarget = zoomTarget > 1.2 ? 1 : 1.8;
            else callbacksRef.current.onScaleChange?.(stateRef.current.scale > 1.15 ? 1 : 1.35);
          } else {
            lastTapTime = now;
          }
        }
      };
      el.addEventListener('pointerdown', down, { passive: false });
      // move/up na janela: mesmo sem captura de ponteiro (ou com o dedo
      // saindo do canvas), o arrastar continua e termina direito.
      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);

      let hostH = 1;
      const resize = () => {
        const w = host.clientWidth || 1;
        const h = host.clientHeight || 1;
        hostH = h;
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
      let lastTick = performance.now();
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const nowMs = performance.now();
        // dt real (teto de 50 ms): giro e inércia iguais em tela de
        // 60 Hz ou 120 Hz — antes eram por frame e dobravam a 120 Hz.
        const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTick) / 1000));
        lastTick = nowMs;
        if (document.hidden) return;
        const spinDelta = stateRef.current.spin - lastSpin;
        if (spinDelta !== 0) { velY += spinDelta * 0.09; lastSpin = stateRef.current.spin; }
        if (!dragging && Math.abs(velY) > 0.0004) {
          rotY += velY * dt * 60;
          velY *= Math.pow(0.94, dt * 60);
        }
        rebuildLayersIfNeeded();
        // Vista explodida: separa/monta suave (0 = GLB montado, 1 = camadas).
        const explodeTarget = explodedBurger && stateRef.current.exploded ? 1 : 0;
        explodeT += (explodeTarget - explodeT) * 0.07;
        if (Math.abs(explodeTarget - explodeT) < 0.002) explodeT = explodeTarget;
        if (explodedBurger) {
          const n = explodedBurger.layers.length;
          explodedBurger.group.visible = explodeT > 0.02;
          explodedBurger.layers.forEach((l, i) => {
            // Cascata: o topo sobe primeiro, a base por último.
            const delay = (n - 1 - i) * 0.055;
            const local = Math.min(1, Math.max(0, explodeT * 1.3 - delay));
            const eased = local * local * (3 - 2 * local);
            const bob = Math.sin(performance.now() / 1400 + l.phase) * 0.008 * eased;
            l.group.position.y = l.assembledY + (l.explodedY - l.assembledY) * eased + bob;
            l.group.rotation.y = Math.sin(l.phase) * 0.07 * eased;
          });
          if (modelHolder) {
            modelHolder.visible = explodeT < 0.14;
            modelHolder.scale.setScalar(1 - explodeT * 0.05);
          }
        }
        // Giro automático só no montado, bem devagar; explodido fica
        // parado para o cliente olhar os ingredientes (ver abaixo).
        const idleMs = nowMs - lastInteract;
        // Lanche colocado fora do centro pelo dedo fica parado no lugar:
        // girar o grupo faria ele orbitar em volta do centro.
        const placedOffCenter = explodeT < 0.5 && modelHolder
          && Math.hypot(modelHolder.position.x, modelHolder.position.z) > 0.08;
        // Vista explodida NÃO gira sozinha: o cliente olha os ingredientes
        // parados e gira ele mesmo com o dedo (pedido direto do usuário —
        // "rodando em circulação" atrapalhava). Montado gira bem devagar
        // (0,12 rad/s ≈ 7°/s), para ao menor toque e só volta após 4 s.
        if (closeUp && explodeT < 0.05 && !dragging && !dragItem && pointers.size === 0
          && !placedOffCenter
          && Math.abs(velY) <= 0.0004 && idleMs > 4000) {
          rotY += 0.12 * dt;
          rotX += (0.05 - rotX) * Math.min(1, dt * 2);
        }
        if (closeUp) {
          zoom += (zoomTarget - zoom) * 0.14;
          // Explodido: distância CALCULADA para a pilha inteira caber com
          // folga de verdade, qualquer que seja o nº de camadas. A versão
          // anterior mirava 75% da altura do card, mas o selo (topo) e o
          // botão Montar + legenda (base) comem ~170px do card — no
          // celular a pilha encostava/cortava em cima e embaixo. Agora:
          //   pilha ocupa no máximo 62% da altura do card, centrada na
          //   faixa livre entre selo (~58px) e botão/legenda (~112px),
          //   com margem extra p/ geometria que passa da espessura nominal.
          // d_largura garante a borda esquerda (lanche deslocado p/ os
          // rótulos à direita) dentro do quadro em tela estreita.
          // A pinça continua aproximando a partir daí (zoom divide d).
          const targetScaleNow = stateRef.current.scale;
          let explodedDist = baseDist;
          if (explodedBurger) {
            const halfFovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            const stackH = (explodedBurger.height * 1.06 + 0.06) * targetScaleNow;
            const distForHeight = stackH / (2 * halfFovTan * 0.62);
            const distForWidth = (0.38 + halfWidth * targetScaleNow)
              / (halfFovTan * Math.max(camera.aspect, 0.4));
            explodedDist = Math.max(baseDist * 1.18, distForHeight, distForWidth);
          }
          const d = (baseDist + (explodedDist - baseDist) * explodeT) / zoom;
          const assembledLookY = productWidth * 0.42;
          let explodedLookY = (explodedBurger?.centerY ?? assembledLookY) * targetScaleNow;
          if (explodedBurger && hostH > 1) {
            // Centra a pilha na faixa livre (selo em cima, botão/legenda
            // embaixo), não no centro geométrico do card.
            const freeTopPx = 58;
            const freeBottomPx = 112;
            const centerFrac = (freeTopPx + (hostH - freeBottomPx)) / 2 / hostH;
            const visibleH = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            explodedLookY += (0.5 - centerFrac) * visibleH;
          }
          const lookY = assembledLookY + (explodedLookY - assembledLookY) * explodeT;
          const camY = d * 0.2 * (1 - explodeT) + (lookY + d * 0.13) * explodeT;
          camera.position.set(0, camY, d);
          camera.lookAt(0, lookY, 0);
        }
        group.rotation.y = rotY;
        group.rotation.x = rotX * (1 - explodeT * 0.7);
        // Explodido desloca o lanche para a esquerda: rótulos à direita.
        group.position.x = -0.38 * explodeT;
        if (modelHolder) {
          mainShadow.position.x = group.position.x + modelHolder.position.x * group.scale.x;
          mainShadow.position.z = modelHolder.position.z * group.scale.x + productWidth * 0.05;
        } else {
          mainShadow.position.x = group.position.x;
        }
        const targetScale = stateRef.current.scale;
        const cur = group.scale.x + (targetScale - group.scale.x) * 0.16;
        group.scale.setScalar(cur);
        mainShadow.scale.setScalar(cur);
        const activeSides = stateRef.current.sides;
        // Explodido é foco nos ingredientes: acompanhamentos somem da cena
        // (continuam selecionados e no total) e voltam ao montar.
        sideGroups.forEach((g, k) => { g.visible = activeSides.includes(k) && explodeT < 0.35; });
        sideShadows.forEach((sh, k) => {
          sh.visible = activeSides.includes(k) && explodeT < 0.35;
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
          mainShadow.material && ((mainShadow.material as InstanceType<typeof THREE.MeshBasicMaterial>).opacity = (0.55 + 0.45 * ease) * (1 - explodeT * 0.45));
          mainShadow.scale.set(cur * shScale, cur * shScale, 1);
        } else if (explodedBurger) {
          // Sem GLB (lanche sem modelo): a sombra acompanha as camadas.
          mainShadow.material && ((mainShadow.material as InstanceType<typeof THREE.MeshBasicMaterial>).opacity = 1 - explodeT * 0.45);
        }
        renderer.render(scene, camera);
      };
      tick();

      cleanup = () => {
        window.clearTimeout(retryTimer);
        cancelAnimationFrame(raf);
        ro.disconnect();
        el.removeEventListener('pointerdown', down);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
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
    }, [product.id, product.model_url, product.real_size_cm, transparent, closeUp]);

  return <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} aria-label={`Produto em 3D: ${product.name}`} />;
}
