import { lazy, Suspense, useState } from 'react';
import type { Product } from '../lib/types';
import { IconBag, IconCube, IconPlay, IconStore } from './icons';

// Mesmo visualizador/modelo do app (herda a troca do modelo realista).
// three.js e o GLB carregam sob demanda, sem travar a tela inicial.
const SceneCanvas = lazy(() => import('./SceneCanvas'));

interface Props {
  storeName: string | null;
  demoMode: boolean;
  heroProduct: Product | null;
  onLogin: (mode: 'entrar' | 'criar') => void;
  onSkip: () => void;
  onOwner: () => void;
}

/**
 * Tela inicial de boas-vindas (primeira abertura, sem login).
 * Quem escaneia a plaquinha da mesa (?loja=&mesa=) NÃO passa por aqui:
 * entra direto na loja. Login é opcional para navegar e pedir.
 */
export default function Welcome({ storeName, demoMode, heroProduct, onLogin, onSkip, onOwner }: Props) {
  const [modelReady, setModelReady] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  return (
    <div className="welcome" role="dialog" aria-label="Boas-vindas ao AEL 3D">
      <div className="welcome-glow" aria-hidden />
      <div className="welcome-inner">
        <header className="welcome-top">
          <span className="welcome-mark" aria-hidden><IconCube size={20} /></span>
          <span className="welcome-brand">AEL <span>3D</span></span>
          {demoMode && <span className="welcome-demo">demonstração</span>}
        </header>

        <div className="welcome-hero" aria-hidden>
          {heroProduct?.image_url && (
            <img
              className={`welcome-hero-photo${modelReady ? ' hidden' : ''}`}
              src={heroProduct.image_url}
              alt=""
            />
          )}
          {heroProduct?.model_url && !modelFailed && (
            <Suspense fallback={null}>
              <div className={`welcome-hero-3d${modelReady ? ' ready' : ''}`}>
                <SceneCanvas
                  closeUp
                  transparent
                  product={heroProduct}
                  sides={[]}
                  scale={1}
                  onModelReady={() => setModelReady(true)}
                  onModelError={() => setModelFailed(true)}
                />
              </div>
            </Suspense>
          )}
          {!modelReady && heroProduct?.model_url && !modelFailed && (
            <span className="welcome-hero-loading">Carregando o lanche em 3D…</span>
          )}
        </div>

        <h1 className="welcome-title">Seu lanche,<br />na mesa.</h1>
        <p className="welcome-sub">
          {storeName
            ? `Veja o produto da ${storeName} em 3D na sua mesa, gire com o dedo e peça sem sair do lugar.`
            : 'Veja o produto em 3D na sua mesa, gire com o dedo e peça sem sair do lugar.'}
        </p>

        <ul className="welcome-chips" aria-label="O que dá para fazer">
          <li><IconPlay size={15} /> Vídeos da loja</li>
          <li><IconCube size={15} /> 3D na câmera</li>
          <li><IconBag size={15} /> Pedido para a mesa</li>
        </ul>

        <div className="welcome-actions">
          <button className="btn cta welcome-cta" onClick={() => onLogin('entrar')}>
            Entrar com e-mail e senha
          </button>
          <button className="btn welcome-secondary" onClick={() => onLogin('criar')}>
            Criar minha conta
          </button>
          <button className="welcome-skip" onClick={onSkip}>
            Entrar sem conta
          </button>
          <p className="welcome-note">
            Com conta você acompanha o pedido, guarda favoritos e junta carimbos.
            Sem conta, vê tudo e pede do mesmo jeito.
          </p>
          <button className="welcome-owner" onClick={onOwner}>
            <IconStore size={15} /> Sou o dono da loja
          </button>
        </div>
      </div>
    </div>
  );
}
