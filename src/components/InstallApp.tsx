import { useEffect, useState } from 'react';
import { IconDownload } from './icons';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Botão "Instalar app" (PWA): quando o Chrome oferece a instalação, o toque
 * abre a confirmação nativa. Quando não oferece, mostra a instrução curta
 * do menu do navegador. Some quando já está rodando instalado.
 */
export default function InstallApp() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [installed, setInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as { standalone?: boolean }).standalone === true,
  );

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => { setInstalled(true); setPromptEvent(null); setShowHint(false); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  const onClick = async () => {
    if (promptEvent) {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice.catch(() => null);
      if (choice?.outcome === 'accepted') setInstalled(true);
      setPromptEvent(null);
    } else {
      setShowHint((v) => !v);
    }
  };

  return (
    <>
      <button className="btn small install-btn" onClick={() => void onClick()} aria-label="Instalar o aplicativo AEL 3D neste celular">
        <IconDownload size={16} /> <span className="install-label">Instalar app</span>
      </button>
      {showHint && (
        <div className="install-hint" role="status">
          Para instalar: toque no menu <strong>⋮</strong> do Chrome e escolha
          {' '}<strong>Instalar app</strong> (ou <strong>Adicionar à tela inicial</strong>).
          O AEL 3D vira um ícone no celular, igual a um aplicativo.
          <button className="btn small ghost" onClick={() => setShowHint(false)}>Entendi</button>
        </div>
      )}
    </>
  );
}
