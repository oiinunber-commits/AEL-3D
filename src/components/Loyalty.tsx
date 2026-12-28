import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { LoyaltyRedemption, Store } from '../lib/types';
import { loyaltyEnabled, loyaltyGoal, loyaltyPrize } from '../lib/types';
import { IconCheck, IconGift } from './icons';

interface Props {
  store: Store;
  user: User | null;
  demoMode: boolean;
  onRequireLogin: () => void;
  /** Dentro da área do cliente: sem repetir o título grande da aba. */
  embedded?: boolean;
}

/** Exemplo da demonstração (rotulado na tela, sem persistência nenhuma). */
const DEMO_STAMPS = 6;

/**
 * Cartão de fidelidade do cliente.
 * Regra anti-fraude: quem lança o carimbo é o dono/caixa, no painel dele,
 * usando o código curto que o cliente mostra. O cliente nunca se carimba.
 */
export default function Loyalty({ store, user, demoMode, onRequireLogin, embedded = false }: Props) {
  const goal = loyaltyGoal(store);
  const prize = loyaltyPrize(store);
  const enabled = loyaltyEnabled(store);
  const [stamps, setStamps] = useState<number | null>(demoMode ? DEMO_STAMPS : null);
  const [code, setCode] = useState<string | null>(null);
  const [redemptions, setRedemptions] = useState<LoyaltyRedemption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (demoMode || !supabase || !user) return;
    setLoading(true);
    setError(null);
    const [codeRes, stampsRes, redemptionsRes] = await Promise.all([
      supabase.rpc('ensure_loyalty_code'),
      supabase
        .from('loyalty_stamps')
        .select('id', { count: 'exact', head: true })
        .eq('store_id', store.id)
        .eq('customer_id', user.id)
        .is('redeemed_at', null),
      supabase
        .from('loyalty_redemptions')
        .select('id,store_id,customer_id,prize_text,stamps_used,created_at')
        .eq('store_id', store.id)
        .eq('customer_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);
    setLoading(false);
    if (codeRes.error || stampsRes.error) {
      setError(
        'Não consegui carregar sua fidelidade. Se a loja acabou de ativar, ' +
        'pode faltar atualizar o banco (rodar o supabase/schema.sql novo). Tente de novo em instantes.',
      );
      return;
    }
    setCode(typeof codeRes.data === 'string' ? codeRes.data : null);
    setStamps(stampsRes.count ?? 0);
    setRedemptions((redemptionsRes.data ?? []) as LoyaltyRedemption[]);
  }, [demoMode, store.id, user]);

  useEffect(() => { void load(); }, [load]);

  const available = stamps ?? 0;
  const prizesReady = Math.floor(available / goal);
  const filled = Math.min(available, goal);
  const missing = goal - filled;

  return (
    <div>
      <div className="section" style={{ paddingBottom: 4 }}>
        {embedded ? (
          <h3 className="account-h3"><IconGift size={20} /> Fidelidade nesta loja</h3>
        ) : (
          <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <IconGift /> Fidelidade
          </h2>
        )}
        <p className="muted">
          Junte {goal} carimbos na {store.name} e ganhe: <strong>{prize}</strong>.
        </p>
      </div>

      {demoMode && (
        <div className="notice">
          <strong>Demonstração:</strong> cartão de exemplo com {DEMO_STAMPS} carimbos,
          só para você ver como fica. Nada aqui é carimbo de verdade nem fica salvo —
          com o Supabase configurado e o cliente logado, os carimbos são reais.
        </div>
      )}

      {!enabled && !demoMode ? (
        <div className="section">
          <p className="muted">
            A fidelidade desta loja está desligada no momento. Pergunte no caixa
            quando ela volta.
          </p>
        </div>
      ) : !demoMode && !user ? (
        <div className="section">
          <div className="loyalty-card" aria-hidden>
            <div className="loyalty-head">
              <span>{store.name}</span>
              <span className="loyalty-prize">{prize}</span>
            </div>
            <div className="stamp-grid">
              {Array.from({ length: goal }, (_, i) => (
                <span key={i} className="stamp" />
              ))}
            </div>
            <p className="muted" style={{ margin: '12px 0 0' }}>
              0 de {goal} carimbos
            </p>
          </div>
          <p className="muted" style={{ marginTop: 16 }}>
            Para participar, entre com e-mail e senha: é a sua conta que guarda
            os carimbos. No caixa, você mostra seu código e a loja lança o
            carimbo para você — ninguém consegue se dar carimbo sozinho.
          </p>
          <button className="btn primary" style={{ width: '100%', padding: 14 }} onClick={onRequireLogin}>
            Entrar ou criar conta
          </button>
        </div>
      ) : (
        <div className="section">
          {error && <div className="notice error" style={{ margin: '0 0 12px' }}>{error}</div>}
          <div className="loyalty-card">
            <div className="loyalty-head">
              <span>{store.name}</span>
              <span className="loyalty-prize">{prize}</span>
            </div>
            <div className="stamp-grid" role="img" aria-label={`${filled} de ${goal} carimbos`}>
              {Array.from({ length: goal }, (_, i) => (
                <span key={i} className={`stamp${i < filled ? ' on' : ''}`}>
                  {i < filled && <IconCheck size={20} />}
                </span>
              ))}
            </div>
            <p className="loyalty-progress">
              {loading && stamps === null
                ? 'Carregando seus carimbos…'
                : prizesReady > 0
                  ? `Você completou o cartão! Mostre seu código no caixa para resgatar: ${prize}.`
                  : `${available} de ${goal} carimbos — faltam ${missing} para o prêmio.`}
            </p>
            {available > goal && (
              <p className="muted" style={{ margin: '6px 0 0' }}>
                Você tem {available} carimbos guardados ({prizesReady}{' '}
                {prizesReady === 1 ? 'prêmio pronto' : 'prêmios prontos'}; o que sobrar continua valendo).
              </p>
            )}
          </div>

          <div className="loyalty-code-box">
            <span className="muted">Seu código — mostre no caixa para ganhar o carimbo</span>
            <strong className="loyalty-code">{demoMode ? 'DEMO0000' : (code ?? '········')}</strong>
            <span className="muted">
              {demoMode
                ? 'Código de exemplo da demonstração.'
                : 'A loja digita esse código no painel dela e o carimbo cai aqui.'}
            </span>
          </div>

          {!demoMode && (
            <button className="btn" style={{ width: '100%', marginTop: 14 }} onClick={() => void load()}>
              Atualizar carimbos
            </button>
          )}

          {redemptions.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Prêmios já resgatados</h3>
              {redemptions.map((r) => (
                <div className="list-row" key={r.id}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{r.prize_text}</div>
                    <div className="muted">
                      {new Date(r.created_at).toLocaleDateString('pt-BR')} · {r.stamps_used} carimbos
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
