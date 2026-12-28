import type * as THREE from 'three';
import type { BurgerLayer, BurgerLayerKind } from '../lib/burgerLayers';

/**
 * Hambúrguer explodido procedural (camadas flutuando, como a referência).
 *
 * O GLB de demonstração é mesh única, então as camadas são construídas
 * aqui com three.js: pão brioche brilhante (lathe + clearcoat), alface
 * ondulada com cor por vértice, tomate com miolo desenhado em canvas,
 * queijo com bordas caindo, carne grelhada com textura procedural e
 * pingos de suco, base tostada. Geometrias leves para Android modesto.
 *
 * O three.js entra por parâmetro (import dinâmico no SceneCanvas) para
 * não pesar o carregamento inicial do app — aqui só há tipos dele.
 */

type Three = typeof THREE;

export interface ExplodedLayerObject {
  group: THREE.Group;
  /** Y da base da camada montada / explodida (interpolados na animação). */
  assembledY: number;
  explodedY: number;
  /** Defasagem do flutuar suave quando explodido. */
  phase: number;
}

export interface ExplodedBurger {
  group: THREE.Group;
  layers: ExplodedLayerObject[];
  /** Centro vertical da pilha explodida (para a câmera enquadrar). */
  centerY: number;
  /** Altura total da pilha explodida (base da camada de baixo ao topo). */
  height: number;
  /** Y do ponto mais baixo / mais alto da pilha explodida. */
  bottomY: number;
  topY: number;
}

const THICKNESS: Record<BurgerLayerKind, number> = {
  'pao-topo': 0.34,
  alface: 0.1,
  tomate: 0.075,
  picles: 0.05,
  cebola: 0.06,
  queijo: 0.13,
  bacon: 0.07,
  ovo: 0.11,
  carne: 0.16,
  molho: 0.04,
  generico: 0.07,
  'pao-base': 0.19,
};

/** Aleatório determinístico (mesma textura a cada abertura). */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildExplodedBurger(
  three: Three,
  layers: BurgerLayer[],
  radius: number,
): ExplodedBurger {
  const R = radius;
  const rand = seeded(20261228);

  const canvasTexture = (
    w: number,
    h: number,
    draw: (c: CanvasRenderingContext2D) => void,
  ) => {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    draw(cv.getContext('2d')!);
    const tex = new three.CanvasTexture(cv);
    tex.colorSpace = three.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };
  const speckle = (
    c: CanvasRenderingContext2D, w: number, h: number, n: number,
    colors: string[], maxR: number,
  ) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = colors[Math.floor(rand() * colors.length)];
      c.globalAlpha = 0.12 + rand() * 0.3;
      c.beginPath();
      c.ellipse(rand() * w, rand() * h, 1 + rand() * maxR, 1 + rand() * maxR * 0.6, rand() * 3, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
  };

  // Pão brioche: casca dourada brilhante em cima, miolo claro embaixo.
  // (UV do lathe: v=0 no topo do perfil = parte de baixo do canvas.)
  const bunTopTex = canvasTexture(512, 256, (c) => {
    const g = c.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0, '#8a3d08');
    g.addColorStop(0.35, '#b95c10');
    g.addColorStop(0.62, '#dd8626');
    g.addColorStop(0.85, '#f3cf96');
    g.addColorStop(1, '#f7e3ba');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    speckle(c, 512, 256, 900, ['#7a3607', '#c96f16', '#f2a94e', '#ffe9c4'], 4);
  });
  const bunBaseTex = canvasTexture(512, 256, (c) => {
    const g = c.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0, '#b86414');
    g.addColorStop(0.45, '#e09a42');
    g.addColorStop(0.8, '#f2cf95');
    g.addColorStop(1, '#eebd7d');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    speckle(c, 512, 256, 320, ['#9c5510', '#c97e24', '#fff1d6'], 6);
  });
  // Miolo do tomate: polpa, bolsinhas de semente e centro claro.
  const tomatoTex = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#d92b20';
    c.fillRect(0, 0, 256, 256);
    const g = c.createRadialGradient(128, 128, 8, 128, 128, 128);
    g.addColorStop(0, '#f6a08c');
    g.addColorStop(0.35, '#ee5a3c');
    g.addColorStop(0.85, '#dd2f1e');
    g.addColorStop(1, '#b81f12');
    c.fillStyle = g;
    c.beginPath(); c.arc(128, 128, 128, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,214,170,0.85)';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      c.save();
      c.translate(128 + Math.cos(a) * 74, 128 + Math.sin(a) * 74);
      c.rotate(a);
      c.beginPath(); c.ellipse(0, 0, 30, 13, 0, 0, 7); c.fill();
      c.restore();
    }
    c.fillStyle = '#f8c9a8';
    c.beginPath(); c.arc(128, 128, 17, 0, 7); c.fill();
    speckle(c, 256, 256, 120, ['#ff8a70', '#a3160a'], 4);
  });
  // Carne grelhada: topo com marcas da grelha, lateral chamuscada.
  const pattyTopTex = canvasTexture(384, 384, (c) => {
    c.fillStyle = '#6e3a1c';
    c.fillRect(0, 0, 384, 384);
    speckle(c, 384, 384, 2400, ['#4a2410', '#8a5026', '#a9713a', '#2e1508', '#c98a48'], 5);
    c.save();
    c.translate(192, 192);
    c.rotate(-0.6);
    c.fillStyle = 'rgba(30,14,5,0.55)';
    for (let x = -260; x < 260; x += 62) c.fillRect(x, -280, 22, 560);
    c.restore();
    speckle(c, 384, 384, 160, ['#d99a55', '#f2c078'], 3);
  });
  const pattySideTex = canvasTexture(512, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#7c4520');
    g.addColorStop(0.5, '#5d3013');
    g.addColorStop(1, '#40200d');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 128);
    speckle(c, 512, 128, 1800, ['#2e1508', '#96602e', '#c98a48', '#5d3013'], 4);
  });
  const cheeseTex = canvasTexture(256, 256, (c) => {
    const g = c.createRadialGradient(110, 100, 20, 128, 128, 190);
    g.addColorStop(0, '#ffc21f');
    g.addColorStop(0.55, '#f5a623');
    g.addColorStop(1, '#e8890c');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    speckle(c, 256, 256, 500, ['#ffd34d', '#e8890c', '#fff3c4'], 5);
  });
  const baconTex = canvasTexture(256, 96, (c) => {
    c.fillStyle = '#a63d40';
    c.fillRect(0, 0, 256, 96);
    c.fillStyle = '#e8b4a0';
    c.fillRect(0, 14, 256, 13);
    c.fillRect(0, 58, 256, 16);
    c.fillStyle = '#7e2a2e';
    c.fillRect(0, 38, 256, 10);
    speckle(c, 256, 96, 160, ['#5f1d20', '#d98c7a'], 5);
  });
  const pickleTex = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#8fae4c';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#c9d977';
    c.beginPath(); c.arc(64, 64, 46, 0, 7); c.fill();
    c.fillStyle = '#eef3c0';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.beginPath();
      c.ellipse(64 + Math.cos(a) * 26, 64 + Math.sin(a) * 26, 6, 3.4, a, 0, 7);
      c.fill();
    }
  });

  const physical = (opts: THREE.MeshPhysicalMaterialParameters) =>
    new three.MeshPhysicalMaterial(opts);
  const std = (opts: THREE.MeshStandardMaterialParameters) =>
    new three.MeshStandardMaterial(opts);

  const lathe = (points: [number, number][], material: THREE.Material) => {
    const pts = points.map(([x, y]) => new three.Vector2(Math.max(x, 0.001), y));
    return new three.Mesh(new three.LatheGeometry(pts, 56), material);
  };

  /** Alface: disco ondulado com borda frisada e cor por vértice. */
  const lettuceMesh = (scale: number, rotY: number, lift: number) => {
    const rings = 6;
    const segs = 96;
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const dark = new three.Color(0x2c6628);
    const light = new three.Color(0x69a83e);
    const rib = new three.Color(0xb7d488);
    for (let ring = 0; ring <= rings; ring++) {
      const fr = ring / rings;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const wobble = 1 + Math.sin(a * 7 + fr * 3) * 0.09 * fr + Math.sin(a * 17) * 0.03 * fr;
        const r = R * 1.08 * scale * fr * wobble;
        const y = lift
          + Math.sin(a * 7 + fr * 4.2) * 0.075 * fr * fr
          + Math.sin(a * 13 + fr * 6) * 0.03 * fr
          + fr * fr * 0.02;
        positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
        const mix = fr < 0.25
          ? rib.clone().lerp(light, fr / 0.25)
          : light.clone().lerp(dark, (fr - 0.25) / 0.75 * (0.55 + 0.45 * Math.sin(a * 7)));
        colors.push(mix.r, mix.g, mix.b);
      }
    }
    for (let ring = 0; ring < rings; ring++) {
      for (let s = 0; s < segs; s++) {
        const a = ring * (segs + 1) + s;
        const b = a + segs + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new three.BufferGeometry();
    geo.setAttribute('position', new three.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new three.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new three.Mesh(geo, physical({
      vertexColors: true, roughness: 0.42, clearcoat: 0.35,
      clearcoatRoughness: 0.5, side: three.DoubleSide,
    }));
    mesh.rotation.y = rotY;
    return mesh;
  };

  const buildLayer = (layer: BurgerLayer): THREE.Group => {
    const g = new three.Group();
    switch (layer.kind) {
      case 'pao-topo': {
        const bun = lathe(
          [[0, 0.34], [0.42, 0.335], [0.75, 0.29], [0.93, 0.2], [1, 0.09], [0.98, 0.015], [0.8, 0], [0, 0]]
            .map(([x, y]) => [x * R, y] as [number, number]),
          physical({ map: bunTopTex, roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.22 }),
        );
        g.add(bun);
        break;
      }
      case 'pao-base': {
        const base = lathe(
          [[0, 0], [0.75, 0], [0.95, 0.025], [1, 0.09], [0.96, 0.155], [0.78, 0.185], [0, 0.19]]
            .map(([x, y]) => [x * R, y] as [number, number]),
          physical({ map: bunBaseTex, roughness: 0.38, clearcoat: 0.45, clearcoatRoughness: 0.4 }),
        );
        g.add(base);
        break;
      }
      case 'alface': {
        g.add(lettuceMesh(1, 0.4, 0.035));
        g.add(lettuceMesh(0.82, 2.5, 0.065));
        break;
      }
      case 'tomate': {
        const side = physical({ color: 0xb01e12, roughness: 0.16, clearcoat: 0.95, clearcoatRoughness: 0.18 });
        const face = physical({ map: tomatoTex, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.3 });
        const slice = new three.Mesh(
          new three.CylinderGeometry(R * 0.84, R * 0.84, 0.075, 56),
          [side, face, face],
        );
        slice.position.y = 0.0375;
        g.add(slice);
        break;
      }
      case 'queijo': {
        // Fatia quadrada amarela, cantos arredondados e bordas caindo
        // suaves sobre a carne — sem cones/pontas espetadas.
        const size = R * 1.58;
        const half = size / 2;
        const cornerR = R * 0.22;
        const geo = new three.PlaneGeometry(size, size, 30, 30);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let x = pos.getX(i);
          let y = pos.getY(i);
          // Arredonda os cantos projetando o excesso para o arco do canto.
          const cx = Math.sign(x) * (half - cornerR);
          const cy = Math.sign(y) * (half - cornerR);
          const dx = x - cx;
          const dy = y - cy;
          const dCorner = Math.hypot(dx, dy);
          if (Math.abs(x) > half - cornerR && Math.abs(y) > half - cornerR && dCorner > cornerR) {
            x = cx + (dx / dCorner) * cornerR;
            y = cy + (dy / dCorner) * cornerR;
            pos.setX(i, x);
            pos.setY(i, y);
          }
        }
        geo.rotateX(-Math.PI / 2);
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          // Cai só depois da borda da carne (r > 0,72R), com curva suave
          // e teto: o canto mais baixo fica rente à base da camada.
          const r = Math.hypot(x, z) / R;
          const t = Math.min(1, Math.max(0, (r - 0.72) / 0.55));
          const droop = 0.115 * t * t * (3 - 2 * t);
          pos.setY(i, 0.125 - droop + Math.sin(x * 7 + z * 4) * 0.004);
        }
        geo.computeVertexNormals();
        const cheese = new three.Mesh(geo, physical({
          map: cheeseTex, roughness: 0.2, clearcoat: 0.85,
          clearcoatRoughness: 0.22, side: three.DoubleSide,
        }));
        // Verso levemente mais escuro, 1,2 mm abaixo: dá espessura de fatia.
        const underside = new three.Mesh(geo, physical({
          color: 0xe8890c, roughness: 0.28, clearcoat: 0.6, side: three.DoubleSide,
        }));
        underside.position.y = -0.012;
        cheese.rotation.y = Math.PI / 4 + 0.12;
        underside.rotation.y = cheese.rotation.y;
        g.add(underside, cheese);
        break;
      }
      case 'carne': {
        // Disco irregular de verdade: raio ondulado por ângulo e altura,
        // topo levemente irregular — nada de cilindro perfeito.
        const geo = new three.CylinderGeometry(R * 0.95, R * 0.99, 0.16, 72, 3);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const r = Math.hypot(x, z);
          if (r > R * 0.4) {
            const a = Math.atan2(z, x);
            const n = 1
              + Math.sin(a * 7 + 1.3) * 0.028
              + Math.sin(a * 13 + y * 18) * 0.02
              + Math.sin(a * 29 + 4) * 0.011;
            pos.setX(i, x * n);
            pos.setZ(i, z * n);
            if (y > 0.07) pos.setY(i, y + Math.sin(a * 11) * 0.008);
          }
        }
        geo.computeVertexNormals();
        const side = std({ map: pattySideTex, roughness: 0.62 });
        const top = physical({ map: pattyTopTex, roughness: 0.45, clearcoat: 0.45, clearcoatRoughness: 0.4 });
        const patty = new three.Mesh(geo, [side, top, side]);
        patty.position.y = 0.08;
        g.add(patty);
        // Só três gotinhas arredondadas e discretas na borda inferior,
        // embutidas na carne — sem pingos pontudos pendurados.
        const dripMat = physical({ color: 0xa34d10, roughness: 0.15, clearcoat: 0.9 });
        [0.9, 3.1, 5.0].forEach((a) => {
          const drip = new three.Mesh(new three.SphereGeometry(0.023, 12, 10), dripMat);
          drip.scale.set(0.85, 1.3, 0.85);
          drip.position.set(Math.cos(a) * R * 0.94, 0.012, Math.sin(a) * R * 0.94);
          g.add(drip);
        });
        break;
      }
      case 'picles': {
        const side = std({ color: 0x5c7a2e, roughness: 0.45 });
        const face = physical({ map: pickleTex, roughness: 0.3, clearcoat: 0.6 });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.5;
          const slice = new three.Mesh(
            new three.CylinderGeometry(R * 0.3, R * 0.3, 0.04, 28),
            [side, face, face],
          );
          slice.position.set(Math.cos(a) * R * 0.5, 0.025, Math.sin(a) * R * 0.5);
          slice.rotation.set(Math.sin(a) * 0.08, i, Math.cos(a) * 0.08);
          g.add(slice);
        }
        break;
      }
      case 'cebola': {
        const mat = physical({
          color: 0xf3e8f5, roughness: 0.25, clearcoat: 0.7,
          transparent: true, opacity: 0.88,
        });
        [[0.52, 0, 0.1], [0.38, 0.22, -0.18], [0.3, -0.26, 0.2]].forEach(([rr, x, z], i) => {
          const ring = new three.Mesh(new three.TorusGeometry(R * rr, 0.022, 10, 44), mat);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(x * R, 0.03 + i * 0.012, z * R);
          g.add(ring);
        });
        break;
      }
      case 'bacon': {
        for (let i = 0; i < 3; i++) {
          const geo = new three.PlaneGeometry(R * 1.7, R * 0.34, 24, 2);
          geo.rotateX(-Math.PI / 2);
          const pos = geo.attributes.position as THREE.BufferAttribute;
          for (let v = 0; v < pos.count; v++) {
            pos.setY(v, 0.035 + Math.sin(pos.getX(v) * 11 + i * 2) * 0.02);
          }
          geo.computeVertexNormals();
          const strip = new three.Mesh(geo, physical({
            map: baconTex, roughness: 0.35, clearcoat: 0.6, side: three.DoubleSide,
          }));
          strip.position.z = (i - 1) * R * 0.42;
          strip.rotation.y = (i - 1) * 0.16;
          g.add(strip);
        }
        break;
      }
      case 'ovo': {
        const geo = new three.CircleGeometry(R * 0.95, 44);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const r = Math.hypot(x, y);
          if (r > R * 0.4) {
            const n = 1 + Math.sin(Math.atan2(y, x) * 5 + 1) * 0.07;
            pos.setX(i, x * n);
            pos.setY(i, y * n);
          }
        }
        geo.rotateX(-Math.PI / 2);
        geo.computeVertexNormals();
        const white = new three.Mesh(geo, physical({
          color: 0xfffaf0, roughness: 0.32, clearcoat: 0.5, side: three.DoubleSide,
        }));
        white.position.y = 0.035;
        const yolk = new three.Mesh(
          new three.SphereGeometry(R * 0.34, 32, 20),
          physical({ color: 0xf59e0b, roughness: 0.16, clearcoat: 0.9, clearcoatRoughness: 0.2 }),
        );
        yolk.scale.y = 0.52;
        yolk.position.y = 0.045;
        g.add(white, yolk);
        break;
      }
      case 'molho': {
        // Camada fina e cremosa: poça achatada de borda ondulada, cor de
        // molho — nunca um disco grosso marrom igual à carne.
        const t = layer.label.toLowerCase();
        const color = t.includes('barbecue') ? 0x7a3d16
          : t.includes('ketchup') ? 0xc22418
            : t.includes('mostarda') ? 0xe8b90f
              : t.includes('maionese') || t.includes('aioli') ? 0xf7ead2
                : 0xf4a259; // molho da casa: cremoso alaranjado
        const geo = new three.SphereGeometry(R * 0.9, 56, 20);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const r = Math.hypot(x, z);
          if (r > R * 0.45) {
            const a = Math.atan2(z, x);
            const n = 1 + Math.sin(a * 6 + 0.8) * 0.045 + Math.sin(a * 11) * 0.025;
            pos.setX(i, x * n);
            pos.setZ(i, z * n);
          }
        }
        geo.computeVertexNormals();
        const sauce = new three.Mesh(geo, physical({
          color, roughness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.25,
        }));
        sauce.scale.y = 0.038 / (R * 0.9) * R; // ~0,038 de espessura total
        sauce.position.y = 0.02;
        g.add(sauce);
        // Escorridinhos curtos e arredondados na borda, sem espeto.
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.7;
          const drip = new three.Mesh(new three.SphereGeometry(0.024, 12, 10), sauce.material);
          drip.scale.set(0.9, 1.45, 0.9);
          drip.position.set(Math.cos(a) * R * 0.9, 0.006, Math.sin(a) * R * 0.9);
          g.add(drip);
        }
        break;
      }
      default: {
        // Ingrediente sem forma própria: disco macio rotulado, nada some.
        const palette = [0xe76f51, 0x2a9d8f, 0xe9c46a, 0x9b5de5, 0xf15bb5];
        let hash = 0;
        for (const ch of layer.label) hash = (hash * 31 + ch.charCodeAt(0)) % 997;
        const disc = new three.Mesh(
          new three.CylinderGeometry(R * 0.88, R * 0.9, 0.07, 48),
          physical({ color: palette[hash % palette.length], roughness: 0.35, clearcoat: 0.5 }),
        );
        disc.position.y = 0.035;
        g.add(disc);
      }
    }
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    return g;
  };

  // Pilha de baixo para cima; a lista vem de cima para baixo.
  const bottomUp = [...layers].reverse();
  // Espaço entre camadas encolhe quando há muitas, para a pilha inteira
  // caber no quadro sem o lanche virar miniatura.
  const gap = bottomUp.length <= 6 ? 0.22 : bottomUp.length <= 8 ? 0.19 : 0.15;
  const explodedTotal = bottomUp.reduce((sum, l) => sum + THICKNESS[l.kind], 0)
    + gap * Math.max(0, bottomUp.length - 1);
  const explodedStart = 0.14;

  const group = new three.Group();
  const objects: ExplodedLayerObject[] = [];
  let assembledCursor = 0;
  let explodedCursor = explodedStart;
  bottomUp.forEach((layer, i) => {
    const obj = buildLayer(layer);
    obj.position.y = assembledCursor;
    group.add(obj);
    objects.push({
      group: obj,
      assembledY: assembledCursor,
      explodedY: explodedCursor,
      phase: i * 0.9,
    });
    assembledCursor += THICKNESS[layer.kind] * 0.92;
    explodedCursor += THICKNESS[layer.kind] + gap;
  });
  group.visible = false;

  return {
    group,
    layers: objects,
    centerY: explodedStart + explodedTotal / 2,
    height: explodedTotal,
    bottomY: explodedStart,
    topY: explodedStart + explodedTotal,
  };
}
