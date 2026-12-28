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

/** Traduz os erros mais comuns do Supabase Auth para pt-BR amigável. */
export function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos. Confira e tente de novo — se ainda não tem conta, toque em "Criar conta".';
  }
  if (m.includes('email not confirmed')) {
    return 'Seu e-mail ainda não foi confirmado. Abra a caixa de entrada (e o spam) e toque no link de confirmação que enviamos, depois entre aqui.';
  }
  if (m.includes('already registered') || m.includes('already exists') || m.includes('user already')) {
    return 'Esse e-mail já tem conta. Toque em "Já tenho conta" e entre com a sua senha.';
  }
  if (m.includes('password should be at least') || m.includes('weak password') || m.includes('password is too')) {
    return 'Senha muito curta ou fraca. Use pelo menos 6 caracteres — quanto mais longa, melhor.';
  }
  if (m.includes('invalid email') || m.includes('unable to validate email')) {
    return 'Esse e-mail parece inválido. Confira se digitou certinho (ex.: nome@email.com).';
  }
  if (m.includes('rate limit') || m.includes('too many requests') || m.includes('over_email_send_rate_limit')) {
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
  }
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) {
    return 'A criação de contas está desativada neste projeto. Ative em Supabase → Authentication → Providers → Email.';
  }
  if (m.includes('failed to fetch') || m.includes('network')) {
    return 'Sem conexão com o servidor de login. Confira sua internet e tente de novo.';
  }
  return `Não consegui concluir: ${message}`;
}

export interface EmailAuthResult {
  error: string | null;
  /** true quando a conta foi criada mas falta confirmar o e-mail pelo link. */
  needsEmailConfirmation?: boolean;
}

const NOT_CONFIGURED =
  'Login ainda não configurado neste endereço: falta criar o projeto no Supabase e preencher as variáveis (veja o README).';

/** Criar conta com e-mail e senha (Supabase Auth). Caminho principal. */
export async function signUpWithEmail(
  email: string,
  password: string,
  name?: string,
): Promise<EmailAuthResult> {
  if (!supabase) return { error: NOT_CONFIGURED };
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      // Link de confirmação volta para o próprio app (mesma loja/mesa).
      emailRedirectTo: window.location.href,
      data: name?.trim() ? { full_name: name.trim() } : undefined,
    },
  });
  if (error) return { error: friendlyAuthError(error.message) };
  // Com confirmação de e-mail ativa, o Supabase não revela se o e-mail já
  // existia: ele devolve um usuário sem identidades. Tratamos como já cadastrado.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { error: friendlyAuthError('User already registered') };
  }
  if (!data.session) return { error: null, needsEmailConfirmation: true };
  return { error: null };
}

/** Entrar com e-mail e senha (Supabase Auth). Caminho principal. */
export async function signInWithEmail(email: string, password: string): Promise<EmailAuthResult> {
  if (!supabase) return { error: NOT_CONFIGURED };
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  return { error: error ? friendlyAuthError(error.message) : null };
}

/** Login Google (opcional/secundário), via Supabase Auth (OAuth). */
export async function signInWithGoogle(): Promise<{ error: string | null }> {
  if (!supabase) {
    return { error: NOT_CONFIGURED };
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
  return (meta.full_name as string) || (meta.name as string) || user.email || 'Minha conta';
}

export function userAvatar(user: User | null): string | null {
  if (!user) return null;
  return (user.user_metadata?.avatar_url as string) || null;
}
