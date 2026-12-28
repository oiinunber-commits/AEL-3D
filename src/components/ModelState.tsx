export type ModelStatus = 'loading' | 'ready' | 'failed';

interface Props {
  status: ModelStatus;
  /** Produto sem model_url: mensagem é "ainda não tem 3D", sem tentar de novo. */
  hasModel: boolean;
  onRetry: () => void;
  onViewPhoto?: () => void;
}

/**
 * Estado do modelo 3D sobre a câmera/visualizador.
 * Carregando: pílula elegante. Falhou: mensagem clara + tentar de novo +
 * ver a foto em tela cheia. NUNCA foto dentro de cartão flutuante.
 */
export default function ModelState({ status, hasModel, onRetry, onViewPhoto }: Props) {
  if (status === 'ready') return null;
  if (status === 'loading') {
    return (
      <div className="model-state" role="status" aria-live="polite">
        <span className="pill">
          <span className="spinner" aria-hidden="true" />
          Carregando o produto em 3D…
        </span>
      </div>
    );
  }
  return (
    <div className="model-state" role="alert">
      <div className="box">
        <h3>{hasModel ? 'O 3D não carregou' : 'Este item ainda não tem 3D'}</h3>
        <p>
          {hasModel
            ? 'Pode ser a internet oscilando. Toque em Tentar de novo.'
            : 'A loja ainda não escaneou este produto. Você pode ver a foto dele em tela cheia.'}
        </p>
        <div className="row">
          {hasModel && (
            <button className="btn primary" onClick={onRetry}>Tentar de novo</button>
          )}
          {onViewPhoto && (
            <button className="btn" onClick={onViewPhoto}>Ver a foto em tela cheia</button>
          )}
        </div>
      </div>
    </div>
  );
}
