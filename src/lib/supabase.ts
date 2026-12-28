import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

/**
 * O app só considera o Supabase "configurado" quando as duas variáveis
 * existem e não são os valores de exemplo do .env.example.
 * Sem configuração: modo demonstração local + tela explicando o que falta.
 * Nunca simulamos login.
 */
export const supabaseConfigured = Boolean(
  url && anonKey && !url.includes('SEU-PROJETO') && anonKey.length > 20,
);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url as string, anonKey as string)
  : null;

/** Login Google de verdade, via Supabase Auth (OAuth). */
export async function signInWithGoogle(): Promise<{ error: string | null }> {
  if (!supabase) {
    return {
      error:
        'Login Google ainda não configurado: falta criar o projeto no Supabase e preencher o .env (veja o README).',
    };
  }
  // Volta para a mesma loja/mesa depois do login.
  const redirectTo = window.location.href;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  return { error: error ? error.message : null };
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}

export function userDisplayName(user: User | null): string {
  if (!user) return '';
  const meta = user.user_metadata ?? {};
  return (meta.full_name as string) || (meta.name as string) || user.email || 'Conta Google';
}

export function userAvatar(user: User | null): string | null {
  if (!user) return null;
  return (user.user_metadata?.avatar_url as string) || null;
}
