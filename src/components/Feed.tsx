import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase, supabaseConfigured } from '../lib/supabase';
import type { CommentRow, Post, Product, Store } from '../lib/types';
import { brl } from '../lib/types';
import { IconBookmark, IconComment, IconCube, IconHeart, IconPlay, IconShare, IconX } from './icons';

interface Props {
  store: Store;
  posts: Post[];
  products: Product[];
  user: User | null;
  demoMode: boolean;
  onRequireLogin: () => void;
  onOpen3d: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  favoriteIds: Set<string>;
  onToggleFavorite: (p: Product) => void;
}

export default function Feed({ store, posts, products, user, demoMode, onRequireLogin, onOpen3d, onAddToCart, favoriteIds, onToggleFavorite }: Props) {
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [myLikes, setMyLikes] = useState<Set<string>>(new Set());
  const [commentsFor, setCommentsFor] = useState<Post | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);

  const productOf = useCallback(
    (post: Post) => products.find((p) => p.id === post.product_id) ?? null,
    [products],
  );

  useEffect(() => {
    if (!supabase || posts.length === 0) return;
    let cancelled = false;
    (async () => {
      const ids = posts.map((p) => p.id);
      const { data } = await supabase.from('likes').select('post_id,user_id').in('post_id', ids);
      if (cancelled || !data) return;
      const counts: Record<string, number> = {};
      const mine = new Set<string>();
      data.forEach((row: { post_id: string; user_id: string }) => {
        counts[row.post_id] = (counts[row.post_id] ?? 0) + 1;
        if (user && row.user_id === user.id) mine.add(row.post_id);
      });
      setLikeCounts(counts);
      setMyLikes(mine);
    })();
    return () => { cancelled = true; };
  }, [posts, user]);

  // Toca só o vídeo visível (economiza bateria/dados no Android modesto).
  useEffect(() => {
    const root = feedRef.current;
    if (!root) return;
    const videos = Array.from(root.querySelectorAll('video'));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const v = entry.target as HTMLVideoElement;
          if (entry.isIntersecting) void v.play().catch(() => undefined);
          else v.pause();
        });
      },
      { root, threshold: 0.6 },
    );
    videos.forEach((v) => observer.observe(v));
    return () => observer.disconnect();
  }, [posts]);

  const toggleLike = async (post: Post) => {
    if (!supabaseConfigured || demoMode) {
      // Demonstração local: alterna na tela, sem fingir que salvou.
      setMyLikes((prev) => {
        const next = new Set(prev);
        if (next.has(post.id)) next.delete(post.id); else next.add(post.id);
        return next;
      });
      setLikeCounts((prev) => ({
        ...prev,
        [post.id]: Math.max(0, (prev[post.id] ?? 0) + (myLikes.has(post.id) ? -1 : 1)),
      }));
      return;
    }
    if (!user) { onRequireLogin(); return; }
    if (!supabase) return;
    const liked = myLikes.has(post.id);
    // Otimista, com reversão se o banco recusar (RLS garante: só como si mesmo).
    setMyLikes((prev) => { const n = new Set(prev); if (liked) n.delete(post.id); else n.add(post.id); return n; });
    setLikeCounts((prev) => ({ ...prev, [post.id]: Math.max(0, (prev[post.id] ?? 0) + (liked ? -1 : 1)) }));
    const { error } = liked
      ? await supabase.from('likes').delete().eq('post_id', post.id).eq('user_id', user.id)
      : await supabase.from('likes').insert({ post_id: post.id, user_id: user.id });
    if (error) {
      setMyLikes((prev) => { const n = new Set(prev); if (liked) n.add(post.id); else n.delete(post.id); return n; });
      setLikeCounts((prev) => ({ ...prev, [post.id]: Math.max(0, (prev[post.id] ?? 0) + (liked ? 1 : -1)) }));
    }
  };

  const openComments = async (post: Post) => {
    setCommentsFor(post);
    setComments([]);
    if (!supabase || demoMode) return;
    const { data } = await supabase
      .from('comments')
      .select('id,post_id,user_id,body,created_at,profiles(display_name,avatar_url)')
      .eq('post_id', post.id)
      .order('created_at', { ascending: true })
      .limit(200);
    if (data) setComments(data as unknown as CommentRow[]);
  };

  const sendComment = async () => {
    const body = commentText.trim();
    if (!body || !commentsFor) return;
    if (!user) { onRequireLogin(); return; }
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('comments')
      .insert({ post_id: commentsFor.id, user_id: user.id, body: body.slice(0, 500) })
      .select('id,post_id,user_id,body,created_at,profiles(display_name,avatar_url)')
      .single();
    setBusy(false);
    if (!error && data) {
      setComments((prev) => [...prev, data as unknown as CommentRow]);
      setCommentText('');
    }
  };

  const share = async (post: Post) => {
    const url = window.location.href;
    const title = `${store.name} no AEL 3D`;
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => undefined);
    } else {
      await navigator.clipboard?.writeText(url).catch(() => undefined);
    }
    void post;
  };

  if (posts.length === 0) {
    return (
      <div className="empty-feed">
        <div>
          <div className="ring"><IconPlay size={36} /></div>
          <h2 style={{ margin: '0 0 8px' }}>{store.name}</h2>
          <p className="muted" style={{ maxWidth: 320, margin: '0 auto' }}>
            O feed nasce vazio: quem posta aqui é o dono, com vídeo real do produto dele.
            Enquanto isso, veja o catálogo e o produto em 3D na mesa.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20, flexWrap: 'wrap' }}>
            {products[0] && (
              <button className="btn primary" onClick={() => onOpen3d(products[0])}>
                <IconCube size={18} /> Ver em 3D na mesa
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="feed" ref={feedRef}>
        {posts.map((post) => {
          const product = productOf(post);
          const liked = myLikes.has(post.id);
          return (
            <article className="post" key={post.id}>
              {post.video_url ? (
                <video src={post.video_url} poster={post.image_url ?? undefined} loop muted playsInline preload="metadata" />
              ) : post.image_url ? (
                <img className="post-img" src={post.image_url} alt={post.caption ?? store.name} />
              ) : null}
              <div className="post-shade" />
              <div className="post-info">
                <div className="post-store">{store.name} <span className="verified" aria-hidden>●</span></div>
                <div className="pname">{product?.name ?? store.name}</div>
                {post.caption && <div className="pcaption">{post.caption}</div>}
                {product && <div className="pprice">{brl(product.price_cents)}</div>}
                {product && (
                  <div className="post-cta">
                    <button className="btn primary" onClick={() => onAddToCart(product)}>Pedir agora</button>
                    <button className="btn glass" onClick={() => onOpen3d(product)}>
                      <IconCube size={16} /> 3D
                    </button>
                  </div>
                )}
              </div>
              <div className="post-actions">
                <button className={liked ? 'liked' : ''} onClick={() => void toggleLike(post)} aria-label="Curtir">
                  <span className="bubble"><IconHeart filled={liked} /></span>
                  {likeCounts[post.id] ?? 0}
                </button>
                <button onClick={() => void openComments(post)} aria-label="Comentários">
                  <span className="bubble"><IconComment /></span>
                  Comentar
                </button>
                {product && (
                  <button
                    className={favoriteIds.has(product.id) ? 'favorited' : ''}
                    onClick={() => onToggleFavorite(product)}
                    aria-label={favoriteIds.has(product.id) ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
                    aria-pressed={favoriteIds.has(product.id)}
                  >
                    <span className="bubble"><IconBookmark filled={favoriteIds.has(product.id)} /></span>
                    Favorito
                  </button>
                )}
                <button onClick={() => void share(post)} aria-label="Compartilhar">
                  <span className="bubble"><IconShare /></span>
                  Enviar
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {commentsFor && (
        <div className="sheet-backdrop" onClick={() => setCommentsFor(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3>Comentários</h3>
              <button className="round-btn" style={{ background: 'var(--surface-2)' }} onClick={() => setCommentsFor(null)} aria-label="Fechar">
                <IconX size={18} />
              </button>
            </div>
            {comments.length === 0 && (
              <p className="muted">Nenhum comentário ainda. Seja o primeiro.</p>
            )}
            {comments.map((c) => (
              <div className="comment" key={c.id}>
                {c.profiles?.avatar_url
                  ? <img src={c.profiles.avatar_url} alt="" />
                  : <span className="store-logo" style={{ width: 32, height: 32, fontSize: 12 }}>{(c.profiles?.display_name ?? 'C').slice(0, 1)}</span>}
                <div>
                  <div className="who">{c.profiles?.display_name ?? 'Cliente'}</div>
                  <div className="body">{c.body}</div>
                </div>
              </div>
            ))}
            {user ? (
              <div className="inline-form">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Escreva um comentário…"
                  maxLength={500}
                  onKeyDown={(e) => { if (e.key === 'Enter') void sendComment(); }}
                />
                <button className="btn primary" disabled={busy || !commentText.trim()} onClick={() => void sendComment()}>
                  Enviar
                </button>
              </div>
            ) : (
              <button className="btn primary" style={{ width: '100%', marginTop: 14 }} onClick={onRequireLogin}>
                Entrar para comentar
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
