import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PromptItem } from './ButtonPrompt';
import { HlsVideoPlayer, HlsVideoPlayerHandle } from './HlsVideoPlayer';
import { getStoreBrandMeta, normalizeStoreBrandId, PixelniteStoreEmblem, StoreBrandIcon } from './StoreBrandIcon';
import { GameDealGroup, GameMediaInfo, GameReviewsInfo, InputMode, StoreOffer, UITheme, WishlistItem } from '../types';

export type StoreTab = 'featured' | 'collections' | 'promos' | 'wishlist' | 'search';
type StoreViewFilter = 'best' | 'steam' | 'nuuvem' | 'epic' | 'gog' | 'other';
type StoreCategory =
  | 'featured'
  | 'toprated'
  | 'free'
  | 'under50'
  | 'indie'
  | 'action'
  | 'rpg'
  | 'adventure'
  | 'horror'
  | 'strategy'
  | 'racing_sports'
  | 'simulation';

type HomeZone = 'vision' | 'category' | 'mosaic' | 'quick-cats' | 'promos' | 'stores';
type DetailTab = 'overview' | 'media' | 'reviews';
type ReviewFilter = 'all' | 'positive' | 'negative';

const REVIEW_FILTERS: Array<{ id: ReviewFilter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'positive', label: 'Positivas' },
  { id: 'negative', label: 'Negativas' },
];

type Ps4Section = 'featured' | 'whatshot' | 'promos' | 'steam' | 'nuuvem' | 'epic' | 'gog' | 'other' | 'wishlist' | 'search';

const PS4_NAV_ITEMS: Array<{ id: Ps4Section; label: string; storeIcon?: string; dividerAfter?: boolean }> = [
  { id: 'featured', label: 'Destaques' },
  { id: 'whatshot', label: 'Em Alta' },
  { id: 'promos', label: 'Promoções', dividerAfter: true },
  { id: 'steam', label: 'Steam', storeIcon: 'steam' },
  { id: 'nuuvem', label: 'Nuuvem', storeIcon: 'nuuvem' },
  { id: 'epic', label: 'Epic Games', storeIcon: 'epic' },
  { id: 'gog', label: 'GOG', storeIcon: 'gog' },
  { id: 'other', label: 'Outras Lojas', dividerAfter: true },
  { id: 'wishlist', label: 'Lista de Desejos' },
  { id: 'search', label: 'Buscar' },
];

const VISION_FILTERS: Array<{ id: StoreViewFilter; label: string; icon?: string }> = [
  { id: 'best', label: 'Melhores preços' },
  { id: 'steam', label: 'Steam', icon: 'steam' },
  { id: 'nuuvem', label: 'Nuuvem', icon: 'nuuvem' },
  { id: 'epic', label: 'Epic Games', icon: 'epic' },
  { id: 'gog', label: 'GOG', icon: 'gog' },
  { id: 'other', label: 'Outras' },
];

const CATEGORY_FILTERS: Array<{ id: StoreCategory; label: string }> = [
  { id: 'featured', label: 'Em Destaque' },
  { id: 'toprated', label: 'Top Avaliados' },
  { id: 'free', label: 'Grátis' },
  { id: 'under50', label: 'Até R$ 50' },
  { id: 'indie', label: 'Indie' },
  { id: 'action', label: 'Ação' },
  { id: 'rpg', label: 'RPG' },
  { id: 'adventure', label: 'Aventura' },
  { id: 'horror', label: 'Terror' },
  { id: 'strategy', label: 'Estratégia' },
  { id: 'racing_sports', label: 'Corrida & Esportes' },
  { id: 'simulation', label: 'Simulação' },
];

interface StoreDealsViewProps {
  theme: UITheme;
  inputMode: InputMode;
  isFullscreen?: boolean;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  wishlist: WishlistItem[];
  initialDetailDeal?: GameDealGroup | null;
  initialTab?: StoreTab;
  onClearInitialDetail?: () => void;
  onSearchDeals: (query: string) => Promise<GameDealGroup[]>;
  onGetFeaturedDeals: () => Promise<GameDealGroup[]>;
  onGetCategoryDeals: (category: string) => Promise<GameDealGroup[]>;
  onGetGameMedia: (steamAppId: number, title: string) => Promise<GameMediaInfo | null>;
  onGetGameReviews: (steamAppId: number, title: string, filter: ReviewFilter) => Promise<GameReviewsInfo | null>;
  onCompareGameOffers: (steamAppId: number, title: string) => Promise<GameDealGroup | null>;
  onToggleWishlist: (deal: GameDealGroup) => Promise<void>;
  onOpenOfferUrl: (url: string, meta?: { storeId?: string; steamAppId?: number; title?: string }) => void;
  onBack: () => void;
}

const SUGGESTIONS = ['Elden Ring', 'Cyberpunk 2077', 'Red Dead Redemption 2', "Baldur's Gate 3", 'Resident Evil'];

const STORE_TABS: Array<{ id: StoreTab; label: string }> = [
  { id: 'featured', label: 'Novidades' },
  { id: 'collections', label: 'Coleções' },
  { id: 'promos', label: 'Promoções' },
  { id: 'wishlist', label: 'Lista de Desejos' },
  { id: 'search', label: 'Buscar' },
];

interface StoreCategoryCardDef {
  id: Exclude<StoreCategory, 'featured'>;
  label: string;
  subtitle: string;
  gradient: string;
  accent: string;
}

const STORE_CATEGORY_CARDS: StoreCategoryCardDef[] = [
  { id: 'free', label: 'Grátis', subtitle: 'Resgate sem pagar', gradient: 'linear-gradient(135deg, #065f46 0%, #059669 100%)', accent: '#34d399' },
  { id: 'under50', label: 'Até R$ 50', subtitle: 'Ótimo custo-benefício', gradient: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)', accent: '#60a5fa' },
  { id: 'toprated', label: 'Top Avaliados', subtitle: 'Favoritos da galera', gradient: 'linear-gradient(135deg, #713f12 0%, #ca8a04 100%)', accent: '#facc15' },
  { id: 'action', label: 'Ação', subtitle: 'Combate e adrenalina', gradient: 'linear-gradient(135deg, #7f1d1d 0%, #dc2626 100%)', accent: '#f87171' },
  { id: 'rpg', label: 'RPG', subtitle: 'Mundos e progressão', gradient: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%)', accent: '#a78bfa' },
  { id: 'indie', label: 'Indie', subtitle: 'Joias independentes', gradient: 'linear-gradient(135deg, #831843 0%, #db2777 100%)', accent: '#f472b6' },
  { id: 'adventure', label: 'Aventura', subtitle: 'Exploração e história', gradient: 'linear-gradient(135deg, #134e4a 0%, #0d9488 100%)', accent: '#2dd4bf' },
  { id: 'horror', label: 'Terror', subtitle: 'Suspense e sobrevivência', gradient: 'linear-gradient(135deg, #1f2937 0%, #4b5563 100%)', accent: '#9ca3af' },
  { id: 'strategy', label: 'Estratégia', subtitle: 'Tática e planejamento', gradient: 'linear-gradient(135deg, #312e81 0%, #4f46e5 100%)', accent: '#818cf8' },
  { id: 'racing_sports', label: 'Corrida & Esportes', subtitle: 'Velocidade e competição', gradient: 'linear-gradient(135deg, #7c2d12 0%, #ea580c 100%)', accent: '#fb923c' },
  { id: 'simulation', label: 'Simulação', subtitle: 'Gestão e realismo', gradient: 'linear-gradient(135deg, #164e63 0%, #0284c7 100%)', accent: '#38bdf8' },
];

const STORE_COLLECTION_CARDS: Array<{ id: StoreViewFilter; label: string; subtitle: string; gradient: string }> = [
  { id: 'steam', label: 'Steam', subtitle: 'Preços oficiais BR', gradient: 'linear-gradient(135deg, #13253b 0%, #1b3b5f 100%)' },
  { id: 'epic', label: 'Epic Games', subtitle: 'Grátis da semana e ofertas', gradient: 'linear-gradient(135deg, #1d2026 0%, #323741 100%)' },
  { id: 'nuuvem', label: 'Nuuvem', subtitle: 'Chaves oficiais em BRL', gradient: 'linear-gradient(135deg, #0b3a4a 0%, #0284c7 100%)' },
  { id: 'gog', label: 'GOG', subtitle: 'Sem DRM e clássicos BR', gradient: 'linear-gradient(135deg, #3d1d4d 0%, #6d28d9 100%)' },
];

const CategorySvgIcon: React.FC<{ id: Exclude<StoreCategory, 'featured'>; size?: number }> = ({ id, size = 22 }) => {
  const s = { width: size, height: size, flexShrink: 0 };
  switch (id) {
    case 'free':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><polyline points="20 12 20 22 4 22 4 12" /><rect x="2" y="7" width="20" height="5" /><line x1="12" y1="22" x2="12" y2="7" /><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" /><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" /></svg>;
    case 'under50':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></svg>;
    case 'toprated':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>;
    case 'action':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>;
    case 'rpg':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>;
    case 'indie':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><path d="M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8-5-3.6-5 3.6 1.9-5.8L4 8.8h6.1z" /></svg>;
    case 'adventure':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></svg>;
    case 'horror':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>;
    case 'strategy':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>;
    case 'racing_sports':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" y1="22" x2="4" y2="15" /></svg>;
    case 'simulation':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={s} aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>;
  }
};

function normalizeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function cleanBaseTitle(title: string): string {
  return title
    .replace(/\s*[-:–—]?\s*(reloaded|deluxe|ultimate|sunset|definitive|enhanced|complete|goty|game of the year|remastered|collector'?s?|gold|standard|legendary|anniversary|director'?s?\s*cut|elite|royal|special|digital|bundle|collection|pack|edition|edição).*$/i, '')
    .replace(/[-:–—\s]+$/, '')
    .trim() || title;
}

function dealMatchesWishlist(deal: GameDealGroup, item: WishlistItem): boolean {
  if (deal.id && item.id && deal.id === item.id) return true;
  if (deal.steamAppId > 0 && item.steamAppId > 0 && deal.steamAppId === item.steamAppId) return true;
  const a = normalizeKey(deal.title);
  const b = normalizeKey(item.title);
  return Boolean(a && b && a === b);
}

function offerMatchesFilter(off: StoreOffer, filter: StoreViewFilter): boolean {
  if (filter === 'best') return true;
  const key = normalizeStoreBrandId(off.storeId, off.storeName);
  if (filter === 'other') {
    return key !== 'steam' && key !== 'nuuvem' && key !== 'epic' && key !== 'gog';
  }
  return key === filter;
}

function resolveDealDisplay(deal: GameDealGroup, storeView: StoreViewFilter) {
  const sorted = [...(deal.offers || [])].sort((a, b) => a.priceBrl - b.priceBrl);
  const cheapestOffer = sorted[0] || null;
  let featuredOffer = cheapestOffer;
  let matchedFilter = false;
  if (storeView !== 'best') {
    const filtered = sorted.filter((o) => offerMatchesFilter(o, storeView));
    if (filtered.length > 0) {
      featuredOffer = filtered[0];
      matchedFilter = true;
    }
  }
  const otherOffers = featuredOffer ? sorted.filter((o) => o !== featuredOffer) : [];
  const isFeaturedCheapest = Boolean(
    featuredOffer && cheapestOffer && Math.abs(featuredOffer.priceBrl - cheapestOffer.priceBrl) < 0.01
  );
  return { featuredOffer, cheapestOffer, otherOffers, isFeaturedCheapest, matchedFilter };
}

function wishlistToDeal(item: WishlistItem): GameDealGroup {
  const normId = normalizeStoreBrandId('', item.storeName);
  const offer: StoreOffer = {
    storeId: normId,
    storeName: item.storeName || 'Loja',
    priceBrl: item.priceBrl,
    originalPriceBrl: item.originalPriceBrl,
    discountPercent: item.discountPercent,
    isPromo: item.isPromo || item.discountPercent > 0,
    priceLabel: item.priceLabel || 'Ver na loja',
    originalLabel: item.originalLabel || '',
    isEstimatedBrl: (item.priceLabel || '').startsWith('~'),
    url: item.offerUrl || (item.steamAppId > 0 ? `https://store.steampowered.com/app/${item.steamAppId}/` : ''),
    currency: 'BRL',
  };
  const hero =
    item.steamAppId > 0
      ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.steamAppId}/library_hero.jpg`
      : item.heroUrl || item.coverUrl;
  return {
    id: item.id,
    title: item.title,
    coverUrl: item.coverUrl,
    heroUrl: hero,
    steamAppId: item.steamAppId,
    bestPriceBrl: item.priceBrl,
    bestPriceLabel: item.priceLabel || 'Ver preço',
    bestStoreName: item.storeName || 'Loja',
    maxDiscountPercent: item.discountPercent,
    hasDiscount: item.isPromo || item.discountPercent > 0,
    offers: offer.url ? [offer] : [],
  };
}

function shortPrice(label: string): string {
  const clean = (label || '').split(' (')[0].trim();
  return clean || 'Ver preço';
}

function fallbackSteamImg(src: string, steamAppId?: number): string {
  if (src.includes('capsule_616x353') && steamAppId && steamAppId > 0) {
    return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`;
  }
  return '';
}

const ThumbIcon: React.FC<{ up: boolean; size?: number }> = ({ up, size = 14 }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ width: size, height: size, flexShrink: 0 }}
    aria-hidden="true"
  >
    {up ? (
      <>
        <path d="M7 10v12" />
        <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
      </>
    ) : (
      <>
        <path d="M17 14V2" />
        <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
      </>
    )}
  </svg>
);

const DealCoverImg: React.FC<{
  src: string;
  fallbackSrc?: string;
  secondaryFallbackSrc?: string;
  steamAppId?: number;
  alt: string;
}> = ({ src, fallbackSrc, secondaryFallbackSrc, steamAppId, alt }) => {
  const candidates = useMemo(() => {
    const list: string[] = [];
    if (src) list.push(src);
    if (fallbackSrc && !list.includes(fallbackSrc)) list.push(fallbackSrc);
    if (secondaryFallbackSrc && !list.includes(secondaryFallbackSrc)) list.push(secondaryFallbackSrc);
    const hdr =
      steamAppId && steamAppId > 0
        ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`
        : '';
    if (hdr && !list.includes(hdr)) list.push(hdr);
    const oldFb = fallbackSteamImg(src, steamAppId);
    if (oldFb && !list.includes(oldFb)) list.push(oldFb);
    return list;
  }, [src, fallbackSrc, secondaryFallbackSrc, steamAppId]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setAttempt(0);
  }, [src, fallbackSrc, steamAppId]);

  const currentSrc = candidates[attempt] || '';
  if (!currentSrc) {
    return (
      <div className="sdv-tile-fallback">
        <span>{alt.slice(0, 2).toUpperCase()}</span>
      </div>
    );
  }
  return (
    <img
      src={currentSrc}
      alt={alt}
      loading="lazy"
      onError={() => setAttempt((a) => a + 1)}
    />
  );
};

function getReviewTone(score?: number, percent?: number): 'positive' | 'mixed' | 'negative' | 'neutral' {
  const pct = percent ?? -1;
  if (score && score >= 7) return 'positive';
  if (score && score >= 5) return 'mixed';
  if (score && score > 0) return 'negative';
  if (pct >= 70) return 'positive';
  if (pct >= 40) return 'mixed';
  if (pct >= 0) return 'negative';
  return 'neutral';
}

function formatReviewCount(n: number): string {
  if (!n || n <= 0) return '0';
  return n.toLocaleString('pt-BR');
}

type MediaGalleryItem =
  | { kind: 'trailer'; id: string; name: string; thumbUrl: string; hlsUrl: string; mp4Url: string; webmUrl: string }
  | { kind: 'screenshot'; id: string; thumbUrl: string; fullUrl: string };

function useWindowWidth(): number {
  const [width, setWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}

function chunkItems<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

const StoreCarousel: React.FC<{
  children: React.ReactNode;
  slideClassName: string;
  pageSize: number;
  activeItemIndex?: number;
  syncActiveIndex?: boolean;
  resetKey?: string;
  renderSlide?: (items: React.ReactNode[], slideIdx: number) => React.ReactNode;
}> = ({
  children,
  slideClassName,
  pageSize,
  activeItemIndex,
  syncActiveIndex = false,
  resetKey,
  renderSlide,
}) => {
  const childArray = useMemo(() => React.Children.toArray(children), [children]);
  const pages = useMemo(() => chunkItems(childArray, Math.max(1, pageSize)), [childArray, pageSize]);
  const pageCount = pages.length;
  const [pageIdx, setPageIdx] = useState(0);
  const prevActiveRef = useRef<number | undefined>(activeItemIndex);

  useEffect(() => {
    setPageIdx(0);
  }, [resetKey]);

  useEffect(() => {
    setPageIdx((prev) => Math.min(prev, Math.max(0, pageCount - 1)));
  }, [pageCount]);

  useEffect(() => {
    const prev = prevActiveRef.current;
    prevActiveRef.current = activeItemIndex;
    if (!syncActiveIndex) return;
    if (typeof activeItemIndex !== 'number' || activeItemIndex < 0) return;
    if (activeItemIndex === prev) return;
    const targetPage = Math.floor(activeItemIndex / Math.max(1, pageSize));
    if (targetPage >= 0 && targetPage < pageCount) {
      setPageIdx(targetPage);
    }
  }, [activeItemIndex, syncActiveIndex, pageSize, pageCount]);

  const canPrev = pageIdx > 0;
  const canNext = pageIdx < pageCount - 1;

  return (
    <div className="sdv-carousel-wrap">
      {canPrev && (
        <button
          type="button"
          className="sdv-carousel-arrow prev"
          onClick={(e) => {
            e.stopPropagation();
            setPageIdx((p) => Math.max(0, p - 1));
          }}
          aria-label="Página anterior"
          title="Anterior"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
      )}
      <div className="sdv-carousel-viewport">
        <div
          className="sdv-carousel-rail"
          style={{ transform: `translateX(-${pageIdx * 100}%)` }}
        >
          {pages.map((pageItems, sIdx) => (
            <div key={`slide-${sIdx}`} className={`sdv-carousel-slide ${slideClassName}`}>
              {renderSlide ? renderSlide(pageItems, sIdx) : pageItems}
            </div>
          ))}
        </div>
      </div>
      {canNext && (
        <button
          type="button"
          className="sdv-carousel-arrow next"
          onClick={(e) => {
            e.stopPropagation();
            setPageIdx((p) => Math.min(pageCount - 1, p + 1));
          }}
          aria-label="Próxima página"
          title="Próximo"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      )}
      {pageCount > 1 && (
        <div className="sdv-carousel-dots" aria-hidden="true">
          {pages.map((_, i) => (
            <button
              key={i}
              type="button"
              className={`sdv-carousel-dot ${i === pageIdx ? 'active' : ''}`}
              onClick={() => setPageIdx(i)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const StoreDealsView: React.FC<StoreDealsViewProps> = ({
  theme,
  inputMode,
  isFullscreen = false,
  navHandlerRef,
  wishlist,
  initialDetailDeal,
  initialTab,
  onClearInitialDetail,
  onSearchDeals,
  onGetFeaturedDeals,
  onGetCategoryDeals,
  onGetGameMedia,
  onGetGameReviews,
  onCompareGameOffers,
  onToggleWishlist,
  onOpenOfferUrl,
  onBack,
}) => {
  const windowWidth = useWindowWidth();
  const showFooterHints = inputMode !== 'keyboard' || Boolean(isFullscreen);
  const mosaicClustersPerSlide = windowWidth >= 1060 ? 2 : 1;
  const mosaicPageSize = mosaicClustersPerSlide * 3;
  const promoPageSize = windowWidth >= 1180 ? 5 : windowWidth >= 880 ? 4 : 3;
  const ps4MiniPageSize = windowWidth >= 1100 ? 4 : 3;

  const [activeTab, setActiveTab] = useState<StoreTab>(initialTab || 'featured');
  const [storeView, setStoreView] = useState<StoreViewFilter>('best');
  const [activeCategory, setActiveCategory] = useState<StoreCategory>('featured');
  const [searchOpen, setSearchOpen] = useState(initialTab === 'search');
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [deals, setDeals] = useState<GameDealGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Store Home multi-zone controller focus
  const [homeZone, setHomeZone] = useState<HomeZone>('mosaic');
  const [visionIdx, setVisionIdx] = useState(0);
  const [categoryIdx, setCategoryIdx] = useState(0);
  const [quickCatIdx, setQuickCatIdx] = useState(0);
  const [storeCardIdx, setStoreCardIdx] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [promoIdx, setPromoIdx] = useState(0);

  // PS4 Store dedicated state
  const [ps4Section, setPs4Section] = useState<Ps4Section>('featured');
  const [ps4PaneFocus, setPs4PaneFocus] = useState<'sidebar' | 'content'>('sidebar');
  const [ps4SidebarIdx, setPs4SidebarIdx] = useState(0);
  const [ps4SpotlightIdx, setPs4SpotlightIdx] = useState(0);

  // Product detail state
  const [detailDeal, setDetailDeal] = useState<GameDealGroup | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [detailMedia, setDetailMedia] = useState<GameMediaInfo | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [detailReviews, setDetailReviews] = useState<GameReviewsInfo | null>(null);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [reviewFilterIdx, setReviewFilterIdx] = useState(0);
  const [mediaIdx, setMediaIdx] = useState(0);
  const [mediaZone, setMediaZone] = useState<'player' | 'thumbs'>('thumbs');
  const [playerCtrlIdx, setPlayerCtrlIdx] = useState(0);
  const [expandedReviews, setExpandedReviews] = useState<Set<number>>(new Set());
  const [detailHeroSrc, setDetailHeroSrc] = useState('');
  const [openedExternally, setOpenedExternally] = useState(false);
  const [enrichingDetail, setEnrichingDetail] = useState(false);
  const [detailFocus, setDetailFocus] = useState<'actions' | 'offers' | 'review-card'>('actions');
  const [detailActionIdx, setDetailActionIdx] = useState(0);
  const [offerIdx, setOfferIdx] = useState(0);
  const [togglingWishlist, setTogglingWishlist] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const quickCatRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const storeCardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const promoRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const visionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const categoryRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const offerRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const mediaThumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const offersSectionRef = useRef<HTMLDivElement | null>(null);
  const videoPlayerRef = useRef<HlsVideoPlayerHandle | null>(null);
  const featuredLoadedRef = useRef(false);
  const categoryCacheRef = useRef<Map<string, GameDealGroup[]>>(new Map());
  const mediaCacheRef = useRef<Map<string, GameMediaInfo>>(new Map());
  const reviewsCacheRef = useRef<Map<string, GameReviewsInfo>>(new Map());
  const reviewsDelayTimerRef = useRef<number | null>(null);
  const enrichedCacheRef = useRef<
    Map<string, { offers: StoreOffer[]; steamAppId: number; heroUrl: string; coverUrl: string }>
  >(new Map());

  useEffect(() => {
    if (!detailDeal) {
      setDetailHeroSrc('');
      return;
    }
    const preferred =
      detailDeal.heroUrl ||
      detailMedia?.heroImage ||
      (detailDeal.steamAppId > 0
        ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${detailDeal.steamAppId}/library_hero.jpg`
        : detailDeal.coverUrl);
    setDetailHeroSrc(preferred || '');
  }, [detailDeal?.id, detailDeal?.steamAppId, detailDeal?.heroUrl, detailDeal?.coverUrl, detailMedia?.heroImage]);

  const loadCategory = useCallback(
    async (cat: StoreCategory, forceRefresh = false) => {
      setActiveCategory(cat);
      setActiveQuery('');
      setErrorMsg('');
      const cached = categoryCacheRef.current.get(cat);
      if (cached && !forceRefresh) {
        setDeals(cached);
        setSelectedIdx(0);
        setPromoIdx(0);
        return;
      }
      setLoading(true);
      try {
        const list =
          cat === 'featured'
            ? (await onGetFeaturedDeals()) || []
            : (await onGetCategoryDeals(cat)) || [];
        categoryCacheRef.current.set(cat, list);
        setDeals(list);
        setSelectedIdx(0);
        setPromoIdx(0);
      } catch (err) {
        setErrorMsg(`Não foi possível carregar ofertas: ${String(err)}`);
      } finally {
        setLoading(false);
      }
    },
    [onGetCategoryDeals, onGetFeaturedDeals]
  );

  const runSearch = useCallback(
    async (raw: string) => {
      const q = raw.trim();
      if (!q) {
        setActiveTab('featured');
        await loadCategory('featured');
        return;
      }
      setLoading(true);
      setErrorMsg('');
      setActiveQuery(q);
      setActiveTab('search');
      setSearchOpen(true);
      setHomeZone('mosaic');
      try {
        const list = (await onSearchDeals(q)) || [];
        setDeals(list);
        setSelectedIdx(0);
        setPromoIdx(0);
      } catch (err) {
        setErrorMsg(`Erro ao buscar preços: ${String(err)}`);
      } finally {
        setLoading(false);
      }
    },
    [loadCategory, onSearchDeals]
  );

  useEffect(() => {
    if (!featuredLoadedRef.current) {
      featuredLoadedRef.current = true;
      loadCategory('featured');
    }
  }, [loadCategory]);

  // Always fetch ALL stores immediately using direct SteamAppID multi-store lookup (CheapShark + Steam BR + Nuuvem BR)
  const enrichDetailOffers = useCallback(
    async (deal: GameDealGroup, force = false) => {
      const mergeOffersList = (a: StoreOffer[], b: StoreOffer[]) => {
        const merged = new Map<string, StoreOffer>();
        for (const o of [...a, ...b]) {
          const key = normalizeStoreBrandId(o.storeId, o.storeName);
          const existing = merged.get(key);
          if (!existing) {
            merged.set(key, o);
          } else if (existing.isEstimatedBrl && !o.isEstimatedBrl) {
            merged.set(key, o);
          } else if (existing.isEstimatedBrl === o.isEstimatedBrl && o.priceBrl < existing.priceBrl) {
            merged.set(key, o);
          }
        }
        return Array.from(merged.values()).sort((x, y) => x.priceBrl - y.priceBrl);
      };

      const cached = enrichedCacheRef.current.get(deal.id);
      if (cached && cached.offers.length >= 2 && !force) {
        const offers = mergeOffersList(deal.offers, cached.offers);
        const maxDisc = offers.reduce((m, o) => Math.max(m, o.discountPercent || 0), 0);
        setDetailDeal((prev) =>
          prev && prev.id === deal.id
            ? {
                ...prev,
                offers,
                steamAppId: prev.steamAppId || cached.steamAppId,
                heroUrl: cached.heroUrl || prev.heroUrl,
                coverUrl: prev.coverUrl || cached.coverUrl,
                bestPriceBrl: offers[0]?.priceBrl ?? prev.bestPriceBrl,
                bestPriceLabel: offers[0]?.priceLabel ?? prev.bestPriceLabel,
                bestStoreName: offers[0]?.storeName ?? prev.bestStoreName,
                maxDiscountPercent: maxDisc,
                hasDiscount: maxDisc > 0,
              }
            : prev
        );
        return;
      }

      setEnrichingDetail(true);
      try {
        const compared = await onCompareGameOffers(deal.steamAppId || 0, deal.title);
        if (compared && compared.offers && compared.offers.length > 0) {
          const resolvedAppId = deal.steamAppId || compared.steamAppId;
          const hero = compared.heroUrl || deal.heroUrl || deal.coverUrl;
          if (compared.offers.length >= 2) {
            enrichedCacheRef.current.set(deal.id, {
              offers: compared.offers,
              steamAppId: resolvedAppId,
              heroUrl: hero,
              coverUrl: compared.coverUrl || deal.coverUrl,
            });
          }
          setDetailDeal((prev) => {
            if (!prev || prev.id !== deal.id) return prev;
            const offers = mergeOffersList(prev.offers, compared.offers);
            const maxDisc = offers.reduce((m, o) => Math.max(m, o.discountPercent || 0), 0);
            return {
              ...prev,
              coverUrl: prev.coverUrl || compared.coverUrl,
              portraitCoverUrl: prev.portraitCoverUrl || compared.portraitCoverUrl,
              heroUrl: compared.heroUrl || prev.heroUrl,
              steamAppId: prev.steamAppId || resolvedAppId,
              offers,
              bestPriceBrl: offers[0].priceBrl,
              bestPriceLabel: offers[0].priceLabel,
              bestStoreName: offers[0].storeName,
              maxDiscountPercent: maxDisc,
              hasDiscount: maxDisc > 0,
            };
          });
        }
      } catch {
        // silent fallback (never poison cache)
      } finally {
        setEnrichingDetail(false);
      }
    },
    [onCompareGameOffers]
  );

  const loadDetailMedia = useCallback(
    async (deal: GameDealGroup) => {
      const key = deal.steamAppId > 0 ? `app-${deal.steamAppId}` : `id-${deal.id}`;
      const cached = mediaCacheRef.current.get(key);
      if (cached) {
        setDetailMedia(cached);
        setLoadingMedia(false);
        setMediaIdx(0);
        return;
      }
      setLoadingMedia(true);
      setDetailMedia(null);
      setMediaIdx(0);
      try {
        const info = await onGetGameMedia(deal.steamAppId || 0, deal.title);
        if (info) {
          mediaCacheRef.current.set(key, info);
          if (info.steamAppId > 0) {
            mediaCacheRef.current.set(`app-${info.steamAppId}`, info);
          }
          setDetailMedia(info);
          if (info.steamAppId > 0) {
            setDetailDeal((prev) =>
              prev && prev.id === deal.id
                ? {
                    ...prev,
                    steamAppId: prev.steamAppId || info.steamAppId,
                    heroUrl: info.heroImage || prev.heroUrl,
                  }
                : prev
            );
          }
        }
      } catch {
        // silent fallback
      } finally {
        setLoadingMedia(false);
      }
    },
    [onGetGameMedia]
  );

  const loadDetailReviews = useCallback(
    async (deal: GameDealGroup, filter: ReviewFilter = 'all') => {
      setReviewFilter(filter);
      const baseKey = deal.steamAppId > 0 ? `app-${deal.steamAppId}` : `id-${deal.id}`;
      const cacheKey = `${baseKey}-${filter}`;
      const cached = reviewsCacheRef.current.get(cacheKey);
      if (cached) {
        setDetailReviews(cached);
        setLoadingReviews(false);
        setExpandedReviews(new Set());
        return;
      }
      setLoadingReviews(true);
      setExpandedReviews(new Set());
      try {
        const info = await onGetGameReviews(deal.steamAppId || 0, deal.title, filter);
        if (info) {
          reviewsCacheRef.current.set(cacheKey, info);
          if (info.steamAppId > 0) {
            reviewsCacheRef.current.set(`app-${info.steamAppId}-${filter}`, info);
          }
          setDetailReviews((prev) => ({
            steamAppId: info.steamAppId || prev?.steamAppId || deal.steamAppId || 0,
            summary: info.summary?.label ? info.summary : prev?.summary || info.summary,
            reviews: info.reviews || [],
          }));
        }
      } catch {
        // silent fallback
      } finally {
        setLoadingReviews(false);
      }
    },
    [onGetGameReviews]
  );

  useEffect(() => {
    return () => {
      if (reviewsDelayTimerRef.current !== null) {
        window.clearTimeout(reviewsDelayTimerRef.current);
        reviewsDelayTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (detailDeal && detailTab === 'reviews' && !detailReviews && !loadingReviews) {
      if (reviewsDelayTimerRef.current !== null) {
        window.clearTimeout(reviewsDelayTimerRef.current);
        reviewsDelayTimerRef.current = null;
      }
      loadDetailReviews(detailDeal, reviewFilter);
    }
  }, [detailDeal, detailReviews, detailTab, loadDetailReviews, loadingReviews, reviewFilter]);

  const openDetail = useCallback(
    (deal: GameDealGroup, fromExternal = false) => {
      if (reviewsDelayTimerRef.current !== null) {
        window.clearTimeout(reviewsDelayTimerRef.current);
        reviewsDelayTimerRef.current = null;
      }
      setDetailDeal(deal);
      setDetailTab('overview');
      setOpenedExternally(fromExternal);
      setDetailFocus('actions');
      setDetailActionIdx(0);
      setOfferIdx(0);
      setReviewFilter('all');
      setReviewFilterIdx(0);
      setDetailReviews(null);
      setExpandedReviews(new Set());
      // Fetch store offers + PT-BR media immediately; defer reviews briefly unless already cached.
      enrichDetailOffers(deal);
      loadDetailMedia(deal);
      const baseKey = deal.steamAppId > 0 ? `app-${deal.steamAppId}` : `id-${deal.id}`;
      if (reviewsCacheRef.current.has(`${baseKey}-all`)) {
        loadDetailReviews(deal, 'all');
      } else {
        reviewsDelayTimerRef.current = window.setTimeout(() => {
          reviewsDelayTimerRef.current = null;
          loadDetailReviews(deal, 'all');
        }, 450);
      }
    },
    [enrichDetailOffers, loadDetailMedia, loadDetailReviews]
  );

  useEffect(() => {
    if (initialDetailDeal) {
      openDetail(initialDetailDeal, true);
      onClearInitialDetail?.();
    }
  }, [initialDetailDeal, onClearInitialDetail, openDetail]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      if (initialTab === 'search') {
        setSearchOpen(true);
      }
    }
  }, [initialTab]);

  const wishlistDeals = useMemo(() => wishlist.map(wishlistToDeal), [wishlist]);

  const storeViewCounts = useMemo(() => {
    const counts: Record<StoreViewFilter, number> = {
      best: deals.length,
      steam: 0,
      nuuvem: 0,
      epic: 0,
      gog: 0,
      other: 0,
    };
    for (const g of deals) {
      const seen = new Set<StoreViewFilter>();
      for (const o of g.offers) {
        const k = normalizeStoreBrandId(o.storeId, o.storeName);
        if (k === 'steam' || k === 'nuuvem' || k === 'epic' || k === 'gog') {
          seen.add(k);
        } else {
          seen.add('other');
        }
      }
      seen.forEach((k) => {
        counts[k]++;
      });
    }
    return counts;
  }, [deals]);

  const visibleDeals = useMemo(() => {
    const base = activeTab === 'wishlist' ? wishlistDeals : deals;
    return base.filter((g) => {
      if (activeTab === 'promos' && !g.hasDiscount) return false;
      if (activeTab === 'wishlist') return true;
      if (storeView === 'best') return true;
      return g.offers.some((o) => offerMatchesFilter(o, storeView));
    });
  }, [activeTab, deals, storeView, wishlistDeals]);

  const isNovidadesHome = activeTab === 'featured' && activeCategory === 'featured' && !activeQuery;

  const showcaseDeals = useMemo(() => {
    if (!isNovidadesHome) return visibleDeals;
    return visibleDeals.slice(0, 15);
  }, [isNovidadesHome, visibleDeals]);

  const promoShelfDeals = useMemo(() => {
    if (!isNovidadesHome) return [];
    return visibleDeals.filter((g) => g.hasDiscount).slice(0, 24);
  }, [isNovidadesHome, visibleDeals]);

  const showCategoryBar =
    !isPs4ThemeMode(theme) &&
    (activeTab === 'promos' || (activeTab === 'featured' && activeCategory !== 'featured'));
  const showMosaic = isNovidadesHome && showcaseDeals.length >= 3;

  const mediaItems: MediaGalleryItem[] = useMemo(() => {
    if (!detailMedia) return [];
    const list: MediaGalleryItem[] = [];
    for (const t of detailMedia.trailers || []) {
      list.push({
        kind: 'trailer',
        id: `t-${t.id}`,
        name: t.name || 'Trailer',
        thumbUrl: t.thumbUrl,
        hlsUrl: t.hlsUrl,
        mp4Url: t.mp4Url,
        webmUrl: t.webmUrl,
      });
    }
    for (const s of detailMedia.screenshots || []) {
      list.push({
        kind: 'screenshot',
        id: `s-${s.id}`,
        thumbUrl: s.thumbUrl,
        fullUrl: s.fullUrl || s.thumbUrl,
      });
    }
    return list;
  }, [detailMedia]);

  const ps4VisibleDeals = useMemo(() => {
    if (ps4Section === 'wishlist') return wishlistDeals;
    if (ps4Section === 'promos') return deals.filter((g) => g.hasDiscount);
    if (ps4Section === 'steam' || ps4Section === 'nuuvem' || ps4Section === 'epic' || ps4Section === 'gog' || ps4Section === 'other') {
      return deals.filter((g) => g.offers.some((o) => offerMatchesFilter(o, ps4Section)));
    }
    return deals;
  }, [deals, ps4Section, wishlistDeals]);

  const ps4EffectiveFilter: StoreViewFilter =
    ps4Section === 'steam' || ps4Section === 'nuuvem' || ps4Section === 'epic' || ps4Section === 'gog' || ps4Section === 'other'
      ? ps4Section
      : storeView;

  const ps4SpotlightDeals = useMemo(() => {
    const discounted = deals.filter((g) => g.hasDiscount);
    const pool = discounted.length > 0 ? discounted : deals;
    return pool.slice(0, 6);
  }, [deals]);

  const isPs4Theme = theme === 'ps4';

  const selectPs4Section = useCallback((sec: Ps4Section, focusContent = false) => {
    setPs4Section(sec);
    if (sec === 'steam' || sec === 'nuuvem' || sec === 'epic' || sec === 'gog' || sec === 'other') {
      setStoreView(sec);
    } else if (sec === 'featured' || sec === 'whatshot' || sec === 'promos') {
      setStoreView('best');
    }
    const idx = PS4_NAV_ITEMS.findIndex((it) => it.id === sec);
    if (idx >= 0) setPs4SidebarIdx(idx);
    setSelectedIdx(0);
    setPs4SpotlightIdx(0);
    if (focusContent) {
      setPs4PaneFocus('content');
    }
    if (sec === 'search') {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, []);

  useEffect(() => {
    if (isPs4Theme && !detailDeal) {
      if (selectedIdx >= ps4VisibleDeals.length) {
        setSelectedIdx(Math.max(0, ps4VisibleDeals.length - 1));
      }
      if (ps4SpotlightIdx >= ps4SpotlightDeals.length) {
        setPs4SpotlightIdx(Math.max(0, ps4SpotlightDeals.length - 1));
      }
    }
  }, [detailDeal, isPs4Theme, ps4SpotlightDeals.length, ps4SpotlightIdx, ps4VisibleDeals.length, selectedIdx]);

  useEffect(() => {
    if (!isPs4Theme && selectedIdx >= showcaseDeals.length) {
      setSelectedIdx(Math.max(0, showcaseDeals.length - 1));
    }
    if (promoIdx >= promoShelfDeals.length) {
      setPromoIdx(Math.max(0, promoShelfDeals.length - 1));
    }
  }, [isPs4Theme, promoIdx, promoShelfDeals.length, selectedIdx, showcaseDeals.length]);

  useEffect(() => {
    if (detailDeal) return;
    if (homeZone === 'mosaic') {
      tileRefs.current[selectedIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    } else if (homeZone === 'quick-cats') {
      quickCatRefs.current[quickCatIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    } else if (homeZone === 'stores') {
      storeCardRefs.current[storeCardIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    } else if (homeZone === 'promos') {
      promoRefs.current[promoIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    } else if (homeZone === 'vision') {
      visionRefs.current[visionIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    } else if (homeZone === 'category') {
      categoryRefs.current[categoryIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [categoryIdx, detailDeal, homeZone, promoIdx, quickCatIdx, selectedIdx, storeCardIdx, visionIdx]);

  useEffect(() => {
    if (detailDeal && detailTab === 'media') {
      mediaThumbRefs.current[mediaIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [detailDeal, detailTab, mediaIdx]);

  const activeDetailDisplay = useMemo(() => {
    if (!detailDeal) return null;
    return resolveDealDisplay(detailDeal, isPs4Theme ? ps4EffectiveFilter : storeView);
  }, [detailDeal, isPs4Theme, ps4EffectiveFilter, storeView]);

  const orderedDetailOffers = useMemo(() => {
    if (!activeDetailDisplay) return [];
    const list: StoreOffer[] = [];
    if (activeDetailDisplay.featuredOffer) list.push(activeDetailDisplay.featuredOffer);
    list.push(...activeDetailDisplay.otherOffers);
    return list;
  }, [activeDetailDisplay]);

  useEffect(() => {
    if (detailDeal && detailTab === 'overview' && detailFocus === 'offers') {
      offerRefs.current[offerIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [detailDeal, detailFocus, detailTab, offerIdx]);

  const isWishlisted = useCallback(
    (deal: GameDealGroup) => wishlist.some((w) => dealMatchesWishlist(deal, w)),
    [wishlist]
  );

  const handleToggleWishlistClick = useCallback(
    async (deal: GameDealGroup) => {
      if (togglingWishlist) return;
      setTogglingWishlist(true);
      try {
        await onToggleWishlist(deal);
      } finally {
        setTogglingWishlist(false);
      }
    },
    [onToggleWishlist, togglingWishlist]
  );

  const closeDetail = useCallback(() => {
    if (openedExternally) {
      setDetailDeal(null);
      setOpenedExternally(false);
      onBack();
      return;
    }
    setDetailDeal(null);
  }, [onBack, openedExternally]);

  const stateRef = useRef({
    activeTab,
    activeCategory,
    activeQuery,
    isNovidadesHome,
    visibleDeals,
    showcaseDeals,
    promoShelfDeals,
    showCategoryBar,
    showMosaic,
    homeZone,
    visionIdx,
    categoryIdx,
    quickCatIdx,
    storeCardIdx,
    selectedIdx,
    promoIdx,
    detailDeal,
    detailTab,
    detailFocus,
    detailActionIdx,
    offerIdx,
    orderedDetailOffers,
    mediaItems,
    mediaIdx,
    mediaZone,
    playerCtrlIdx,
    reviewFilter,
    reviewFilterIdx,
    isPs4Theme,
    ps4Section,
    ps4PaneFocus,
    ps4SidebarIdx,
    ps4SpotlightIdx,
    ps4SpotlightDeals,
    ps4VisibleDeals,
    selectPs4Section,
    loadCategory,
    loadDetailReviews,
    closeDetail,
    onBack,
    onOpenOfferUrl,
    openDetail,
    handleToggleWishlistClick,
    enrichDetailOffers,
  });
  stateRef.current = {
    activeTab,
    activeCategory,
    activeQuery,
    isNovidadesHome,
    visibleDeals,
    showcaseDeals,
    promoShelfDeals,
    showCategoryBar,
    showMosaic,
    homeZone,
    visionIdx,
    categoryIdx,
    quickCatIdx,
    storeCardIdx,
    selectedIdx,
    promoIdx,
    detailDeal,
    detailTab,
    detailFocus,
    detailActionIdx,
    offerIdx,
    orderedDetailOffers,
    mediaItems,
    mediaIdx,
    mediaZone,
    playerCtrlIdx,
    reviewFilter,
    reviewFilterIdx,
    isPs4Theme,
    ps4Section,
    ps4PaneFocus,
    ps4SidebarIdx,
    ps4SpotlightIdx,
    ps4SpotlightDeals,
    ps4VisibleDeals,
    selectPs4Section,
    loadCategory,
    loadDetailReviews,
    closeDetail,
    onBack,
    onOpenOfferUrl,
    openDetail,
    handleToggleWishlistClick,
    enrichDetailOffers,
  };

  useEffect(() => {
    if (!navHandlerRef) return;
    navHandlerRef.current = (rawAction: string) => {
      const action = rawAction.replace('-', '_');
      const st = stateRef.current;

      // ── PRODUCT DETAIL NAVIGATION ──
      if (st.detailDeal) {
        if (action === 'back') {
          if (st.detailTab === 'media' && videoPlayerRef.current?.isFullscreen()) {
            videoPlayerRef.current.toggleFullscreen();
            return;
          }
          st.closeDetail();
          return;
        }
        if (action === 'prev_tab' || action === 'next_tab') {
          const order: DetailTab[] = ['overview', 'media', 'reviews'];
          const curIdx = order.indexOf(st.detailTab);
          const nextIdx =
            action === 'next_tab'
              ? (curIdx + 1) % order.length
              : (curIdx - 1 + order.length) % order.length;
          setDetailTab(order[nextIdx]);
          setMediaZone('thumbs');
          return;
        }

        if (st.detailTab === 'reviews') {
          if (action === 'left') {
            setReviewFilterIdx((i) => Math.max(0, i - 1));
          } else if (action === 'right') {
            setReviewFilterIdx((i) => Math.min(REVIEW_FILTERS.length - 1, i + 1));
          } else if (action === 'confirm' && st.detailDeal) {
            const targetFilter = REVIEW_FILTERS[st.reviewFilterIdx]?.id || 'all';
            st.loadDetailReviews(st.detailDeal, targetFilter);
          }
          return;
        }

        if (st.detailTab === 'media') {
          const mCount = st.mediaItems.length;
          if (mCount === 0) return;
          const active = st.mediaItems[st.mediaIdx];
          const isTrailer = active?.kind === 'trailer';

          if (st.mediaZone === 'player' && isTrailer) {
            if (action === 'left') {
              setPlayerCtrlIdx((i) => Math.max(0, i - 1));
            } else if (action === 'right') {
              setPlayerCtrlIdx((i) => Math.min(4, i + 1));
            } else if (action === 'down') {
              setMediaZone('thumbs');
            } else if (action === 'confirm') {
              const vp = videoPlayerRef.current;
              if (!vp) return;
              if (st.playerCtrlIdx === 0) vp.togglePlay();
              else if (st.playerCtrlIdx === 1) vp.adjustVolume(-0.15);
              else if (st.playerCtrlIdx === 2) vp.adjustVolume(0.15);
              else if (st.playerCtrlIdx === 3) vp.toggleMute();
              else if (st.playerCtrlIdx === 4) vp.toggleFullscreen();
            }
            return;
          }

          // thumbs zone
          if (action === 'right') {
            setMediaIdx((i) => Math.min(mCount - 1, i + 1));
          } else if (action === 'left') {
            setMediaIdx((i) => Math.max(0, i - 1));
          } else if (action === 'up' && isTrailer) {
            setMediaZone('player');
            setPlayerCtrlIdx(0);
          } else if (action === 'confirm' && isTrailer) {
            videoPlayerRef.current?.togglePlay();
          }
          return;
        }

        const offers = st.orderedDetailOffers;
        if (st.detailFocus === 'review-card') {
          if (action === 'left') {
            setDetailFocus('offers');
          } else if (action === 'up') {
            setDetailFocus('actions');
          } else if (action === 'confirm') {
            setDetailTab('reviews');
          }
          return;
        }

        if (st.detailFocus === 'actions') {
          if (action === 'left') {
            setDetailActionIdx((i) => Math.max(0, i - 1));
          } else if (action === 'right') {
            setDetailActionIdx((i) => Math.min(2, i + 1));
          } else if (action === 'down' && offers.length > 0) {
            setDetailFocus('offers');
            setOfferIdx(0);
            offersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          } else if (action === 'confirm') {
            if (st.detailActionIdx === 0) {
              const target = offers[0];
              if (target?.url) {
                st.onOpenOfferUrl(target.url, {
                  storeId: target.storeId || target.storeName,
                  steamAppId: st.detailDeal.steamAppId,
                  title: st.detailDeal.title,
                });
              }
            } else if (st.detailActionIdx === 1) {
              st.handleToggleWishlistClick(st.detailDeal);
            } else {
              st.enrichDetailOffers(st.detailDeal, true);
              if (offers.length > 0) {
                setDetailFocus('offers');
                setOfferIdx(0);
                offersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }
            }
          }
          return;
        }

        if (action === 'right') {
          setDetailFocus('review-card');
        } else if (action === 'up') {
          if (st.offerIdx === 0) setDetailFocus('actions');
          else setOfferIdx((i) => Math.max(0, i - 1));
        } else if (action === 'down' && offers.length > 0) {
          setOfferIdx((i) => Math.min(offers.length - 1, i + 1));
        } else if (action === 'confirm' && offers[st.offerIdx]?.url) {
          const target = offers[st.offerIdx];
          st.onOpenOfferUrl(target.url, {
            storeId: target.storeId || target.storeName,
            steamAppId: st.detailDeal.steamAppId,
            title: st.detailDeal.title,
          });
        }
        return;
      }

      // ── PS4 STORE NAVIGATION ──
      if (st.isPs4Theme) {
        if (action === 'prev_tab' || action === 'next_tab') {
          const delta = action === 'next_tab' ? 1 : -1;
          const next = (st.ps4SidebarIdx + delta + PS4_NAV_ITEMS.length) % PS4_NAV_ITEMS.length;
          st.selectPs4Section(PS4_NAV_ITEMS[next].id, false);
          return;
        }
        if (st.ps4PaneFocus === 'sidebar') {
          if (action === 'back') {
            st.onBack();
            return;
          }
          if (action === 'down') {
            const next = Math.min(PS4_NAV_ITEMS.length - 1, st.ps4SidebarIdx + 1);
            st.selectPs4Section(PS4_NAV_ITEMS[next].id, false);
          } else if (action === 'up') {
            const next = Math.max(0, st.ps4SidebarIdx - 1);
            st.selectPs4Section(PS4_NAV_ITEMS[next].id, false);
          } else if (action === 'right' || action === 'confirm') {
            if (st.ps4Section === 'search') inputRef.current?.focus();
            setPs4PaneFocus('content');
          }
          return;
        }

        if (action === 'back') {
          setPs4PaneFocus('sidebar');
          return;
        }
        if (st.ps4Section === 'featured') {
          const sCount = st.ps4SpotlightDeals.length;
          if (action === 'left') {
            if (st.ps4SpotlightIdx > 0) setPs4SpotlightIdx((i) => i - 1);
            else setPs4PaneFocus('sidebar');
          } else if ((action === 'right' || action === 'down') && sCount > 0) {
            setPs4SpotlightIdx((i) => Math.min(sCount - 1, i + 1));
          } else if (action === 'up' && sCount > 0) {
            setPs4SpotlightIdx((i) => Math.max(0, i - 1));
          } else if (action === 'confirm' && st.ps4SpotlightDeals[st.ps4SpotlightIdx]) {
            st.openDetail(st.ps4SpotlightDeals[st.ps4SpotlightIdx]);
          }
          return;
        }

        const count = st.ps4VisibleDeals.length;
        if (count === 0) {
          if (action === 'left') setPs4PaneFocus('sidebar');
          return;
        }
        const cols = st.ps4Section === 'whatshot' ? 3 : 4;
        if (action === 'left') {
          if (st.selectedIdx % cols === 0) setPs4PaneFocus('sidebar');
          else setSelectedIdx((i) => Math.max(0, i - 1));
        } else if (action === 'right') {
          setSelectedIdx((i) => Math.min(count - 1, i + 1));
        } else if (action === 'down') {
          setSelectedIdx((i) => Math.min(count - 1, i + cols));
        } else if (action === 'up') {
          setSelectedIdx((i) => Math.max(0, i - cols));
        } else if (action === 'confirm') {
          const chosen = st.ps4VisibleDeals[st.selectedIdx];
          if (chosen) st.openDetail(chosen);
        }
        return;
      }

      // ── STORE HOME MULTI-ZONE NAVIGATION (PS5 / Pixelnite / Steam Deck / Xbox) ──
      if (action === 'edit' && st.activeTab === 'wishlist') {
        const chosen = st.visibleDeals[st.selectedIdx];
        if (chosen) st.handleToggleWishlistClick(chosen);
        return;
      }
      if (action === 'back') {
        if (st.homeZone === 'promos' || st.homeZone === 'quick-cats' || st.homeZone === 'stores') {
          setHomeZone('mosaic');
          return;
        }
        if (st.activeCategory !== 'featured' || st.activeQuery) {
          setQuery('');
          setActiveTab('featured');
          setHomeZone('mosaic');
          st.loadCategory('featured');
          return;
        }
        st.onBack();
        return;
      }
      if (action === 'prev_tab' || action === 'next_tab') {
        const order = STORE_TABS.map((t) => t.id);
        const curIdx = order.indexOf(st.activeTab);
        const nextIdx =
          action === 'next_tab'
            ? (curIdx + 1) % order.length
            : (curIdx - 1 + order.length) % order.length;
        const nextTab = order[nextIdx];
        setActiveTab(nextTab);
        setSelectedIdx(0);
        if (nextTab === 'collections') {
          setHomeZone('quick-cats');
          setQuickCatIdx(0);
        } else {
          setHomeZone('mosaic');
        }
        if (nextTab === 'search') {
          setSearchOpen(true);
          setTimeout(() => inputRef.current?.focus(), 40);
        }
        return;
      }

      const hasVisionBar = st.activeTab !== 'wishlist' && st.activeTab !== 'collections';
      const hasCatBar = st.showCategoryBar;
      const hasPromos = st.promoShelfDeals.length > 0;
      const count = st.showcaseDeals.length;

      // Collections Tab (vertical grid of categories + stores)
      if (st.activeTab === 'collections') {
        const catCount = STORE_CATEGORY_CARDS.length;
        const stCount = STORE_COLLECTION_CARDS.length;
        if (st.homeZone === 'stores') {
          if (action === 'right') setStoreCardIdx((i) => Math.min(stCount - 1, i + 1));
          else if (action === 'left') setStoreCardIdx((i) => Math.max(0, i - 1));
          else if (action === 'up') setHomeZone('quick-cats');
          else if (action === 'confirm') {
            const sc = STORE_COLLECTION_CARDS[st.storeCardIdx];
            if (sc) {
              setStoreView(sc.id);
              setActiveTab('promos');
              setSelectedIdx(0);
              setHomeZone('mosaic');
            }
          }
          return;
        }
        const cols = 4;
        if (action === 'right') setQuickCatIdx((i) => Math.min(catCount - 1, i + 1));
        else if (action === 'left') setQuickCatIdx((i) => Math.max(0, i - 1));
        else if (action === 'up') setQuickCatIdx((i) => Math.max(0, i - cols));
        else if (action === 'down') {
          if (st.quickCatIdx + cols >= catCount) setHomeZone('stores');
          else setQuickCatIdx((i) => Math.min(catCount - 1, i + cols));
        } else if (action === 'confirm') {
          const card = STORE_CATEGORY_CARDS[st.quickCatIdx];
          if (card) {
            setActiveTab('featured');
            setSelectedIdx(0);
            setHomeZone('mosaic');
            st.loadCategory(card.id);
          }
        }
        return;
      }

      // Zone 1: VISÃO bar
      if (st.homeZone === 'vision') {
        if (action === 'right') {
          setVisionIdx((i) => Math.min(VISION_FILTERS.length - 1, i + 1));
        } else if (action === 'left') {
          setVisionIdx((i) => Math.max(0, i - 1));
        } else if (action === 'down') {
          if (hasCatBar) setHomeZone('category');
          else if (count > 0) setHomeZone('mosaic');
          else if (st.isNovidadesHome) setHomeZone('quick-cats');
          else if (hasPromos) setHomeZone('promos');
        } else if (action === 'confirm') {
          const vf = VISION_FILTERS[st.visionIdx];
          if (vf) {
            setStoreView(vf.id);
            setSelectedIdx(0);
          }
        }
        return;
      }

      // Zone 2: CATEGORIAS chips bar
      if (st.homeZone === 'category') {
        if (action === 'right') {
          setCategoryIdx((i) => Math.min(CATEGORY_FILTERS.length - 1, i + 1));
        } else if (action === 'left') {
          setCategoryIdx((i) => Math.max(0, i - 1));
        } else if (action === 'up') {
          if (hasVisionBar) setHomeZone('vision');
        } else if (action === 'down') {
          if (count > 0) setHomeZone('mosaic');
          else if (hasPromos) setHomeZone('promos');
        } else if (action === 'confirm') {
          const cf = CATEGORY_FILTERS[st.categoryIdx];
          if (cf) {
            st.loadCategory(cf.id);
          }
        }
        return;
      }

      // Quick Category Cards Zone on Novidades home
      if (st.homeZone === 'quick-cats') {
        const cols = 4;
        const catCount = STORE_CATEGORY_CARDS.length;
        if (action === 'right') setQuickCatIdx((i) => Math.min(catCount - 1, i + 1));
        else if (action === 'left') setQuickCatIdx((i) => Math.max(0, i - 1));
        else if (action === 'up') {
          if (st.quickCatIdx >= cols) {
            setQuickCatIdx((i) => Math.max(0, i - cols));
          } else if (count > 0) {
            setHomeZone('mosaic');
          } else if (hasVisionBar) {
            setHomeZone('vision');
          }
        } else if (action === 'down') {
          if (st.quickCatIdx + cols < catCount) {
            setQuickCatIdx((i) => Math.min(catCount - 1, i + cols));
          } else if (hasPromos) {
            setHomeZone('promos');
          } else {
            setHomeZone('stores');
          }
        } else if (action === 'confirm') {
          const card = STORE_CATEGORY_CARDS[st.quickCatIdx];
          if (card) {
            setActiveTab('featured');
            setSelectedIdx(0);
            setHomeZone('mosaic');
            st.loadCategory(card.id);
          }
        }
        return;
      }

      // Zone 4: "Em promoção agora" horizontal shelf
      if (st.homeZone === 'promos') {
        if (action === 'right') {
          setPromoIdx((i) => Math.min(st.promoShelfDeals.length - 1, i + 1));
        } else if (action === 'left') {
          setPromoIdx((i) => Math.max(0, i - 1));
        } else if (action === 'up') {
          if (st.isNovidadesHome) setHomeZone('quick-cats');
          else if (count > 0) setHomeZone('mosaic');
          else if (hasCatBar) setHomeZone('category');
          else if (hasVisionBar) setHomeZone('vision');
        } else if (action === 'down') {
          if (st.isNovidadesHome) setHomeZone('stores');
        } else if (action === 'confirm') {
          const chosen = st.promoShelfDeals[st.promoIdx];
          if (chosen) st.openDetail(chosen);
        }
        return;
      }

      // Zone 5: Store Brand Cards on Novidades home
      if (st.homeZone === 'stores') {
        const stCount = STORE_COLLECTION_CARDS.length;
        if (action === 'right') setStoreCardIdx((i) => Math.min(stCount - 1, i + 1));
        else if (action === 'left') setStoreCardIdx((i) => Math.max(0, i - 1));
        else if (action === 'up') {
          if (hasPromos) setHomeZone('promos');
          else setHomeZone('quick-cats');
        } else if (action === 'confirm') {
          const sc = STORE_COLLECTION_CARDS[st.storeCardIdx];
          if (sc) {
            setStoreView(sc.id);
            setActiveTab('promos');
            setSelectedIdx(0);
            setHomeZone('mosaic');
          }
        }
        return;
      }

      // Zone 3: Mosaic / Vertical Square Grid
      if (count === 0) {
        if (action === 'up') {
          if (hasCatBar) setHomeZone('category');
          else if (hasVisionBar) setHomeZone('vision');
        } else if (action === 'down' && st.isNovidadesHome) {
          setHomeZone('quick-cats');
        }
        return;
      }

      if (st.showMosaic) {
        const mod = st.selectedIdx % 3;
        if (action === 'right') {
          if (mod === 0) {
            if (st.selectedIdx + 1 < count) setSelectedIdx(st.selectedIdx + 1);
          } else if (mod === 1) {
            if (st.selectedIdx + 2 < count) setSelectedIdx(st.selectedIdx + 2);
            else if (st.selectedIdx + 1 < count) setSelectedIdx(st.selectedIdx + 1);
          } else {
            if (st.selectedIdx + 1 < count) setSelectedIdx(st.selectedIdx + 1);
          }
        } else if (action === 'left') {
          if (mod === 0) {
            if (st.selectedIdx >= 2) setSelectedIdx(st.selectedIdx - 2);
          } else if (mod === 1) {
            setSelectedIdx(Math.max(0, st.selectedIdx - 1));
          } else {
            setSelectedIdx(Math.max(0, st.selectedIdx - 2));
          }
        } else if (action === 'up') {
          if (mod === 2) {
            setSelectedIdx(st.selectedIdx - 1);
          } else {
            if (hasCatBar) setHomeZone('category');
            else if (hasVisionBar) setHomeZone('vision');
          }
        } else if (action === 'down') {
          if (mod === 1 && st.selectedIdx + 1 < count) {
            setSelectedIdx(st.selectedIdx + 1);
          } else if (st.isNovidadesHome) {
            setHomeZone('quick-cats');
          } else if (hasPromos) {
            setHomeZone('promos');
          }
        } else if (action === 'confirm') {
          const chosen = st.showcaseDeals[st.selectedIdx];
          if (chosen) st.openDetail(chosen);
        }
        return;
      }

      // Vertical multi-column square grid
      const cols = 4;
      if (action === 'right') setSelectedIdx((i) => Math.min(count - 1, i + 1));
      else if (action === 'left') setSelectedIdx((i) => Math.max(0, i - 1));
      else if (action === 'up') {
        if (st.selectedIdx < cols) {
          if (hasCatBar) setHomeZone('category');
          else if (hasVisionBar) setHomeZone('vision');
        } else {
          setSelectedIdx((i) => Math.max(0, i - cols));
        }
      } else if (action === 'down') {
        if (st.selectedIdx + cols >= count && hasPromos) {
          setHomeZone('promos');
        } else {
          setSelectedIdx((i) => Math.min(count - 1, i + cols));
        }
      } else if (action === 'confirm') {
        const chosen = st.showcaseDeals[st.selectedIdx];
        if (chosen) st.openDetail(chosen);
      }
    };
    return () => {
      navHandlerRef.current = null;
    };
  }, [navHandlerRef]);

  // ── PRODUCT DETAIL VIEW (Overview & Prices | Media & Trailers) ──
  if (detailDeal && activeDetailDisplay) {
    const wishlisted = isWishlisted(detailDeal);
    const { featuredOffer, cheapestOffer, otherOffers, isFeaturedCheapest, matchedFilter } =
      activeDetailDisplay;
    const activeFilter = isPs4Theme ? ps4EffectiveFilter : storeView;
    const featuredMeta = getStoreBrandMeta(featuredOffer?.storeId, featuredOffer?.storeName);
    const hasSavings = Boolean(featuredOffer && featuredOffer.discountPercent > 0);
    const activeMedia = mediaItems[mediaIdx] || null;

    return (
      <section className={`sdv-root sdv-product-root sdv-theme-${theme}`} aria-label={detailDeal.title}>
        <div className="sdv-product-backdrop" aria-hidden="true">
          {detailHeroSrc && (
            <img
              src={detailHeroSrc}
              alt=""
              onError={() => {
                if (detailDeal.coverUrl && detailHeroSrc !== detailDeal.coverUrl) {
                  setDetailHeroSrc(detailDeal.coverUrl);
                } else {
                  setDetailHeroSrc('');
                }
              }}
            />
          )}
          <div className="sdv-product-scrim" />
        </div>

        <div className="sdv-product-scroll">
          <div className="sdv-product-topbar">
            <div className="sdv-product-topbar-left">
              <button type="button" className="sdv-back-pill" onClick={closeDetail}>
                <span aria-hidden="true">←</span>
                <span>Voltar</span>
              </button>

              <div className="sdv-detail-tabs" role="tablist" aria-label="Abas do jogo">
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'overview'}
                  className={`sdv-detail-tab ${detailTab === 'overview' ? 'active' : ''}`}
                  onClick={() => setDetailTab('overview')}
                >
                  Visão Geral &amp; Preços ({detailDeal.offers.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'media'}
                  className={`sdv-detail-tab ${detailTab === 'media' ? 'active' : ''}`}
                  onClick={() => setDetailTab('media')}
                >
                  Mídia &amp; Trailers {mediaItems.length > 0 ? `(${mediaItems.length})` : ''}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'reviews'}
                  className={`sdv-detail-tab ${detailTab === 'reviews' ? 'active' : ''}`}
                  onClick={() => setDetailTab('reviews')}
                >
                  Avaliações
                  {detailReviews?.summary?.label
                    ? ` · ${detailReviews.summary.percentPositive}%`
                    : ''}
                </button>
              </div>
            </div>

            <div className="sdv-product-mini-brand">
              {detailDeal.coverUrl && (
                <img src={detailDeal.coverUrl} alt="" className="sdv-product-mini-cover" />
              )}
              <span>{detailDeal.title}</span>
            </div>
          </div>

          {detailTab === 'reviews' ? (
            <div className="sdv-reviews-tab">
              {loadingReviews && !detailReviews ? (
                <div className="sdv-empty sdv-empty-tall">
                  <div className="update-spinner" />
                  <span>Carregando avaliações da Steam...</span>
                </div>
              ) : !detailReviews || (!detailReviews.summary?.label && (detailReviews.reviews?.length || 0) === 0 && !loadingReviews) ? (
                <div className="sdv-empty sdv-empty-tall">
                  <strong>Nenhuma avaliação encontrada</strong>
                  <span>Não encontramos análises públicas da Steam para este título.</span>
                  {detailDeal.steamAppId > 0 && (
                    <button
                      type="button"
                      className="sdv-refresh-inline"
                      onClick={() => onOpenOfferUrl(
                          `https://store.steampowered.com/app/${detailDeal.steamAppId}/#app_reviews_hash`,
                          { storeId: 'steam', steamAppId: detailDeal.steamAppId, title: detailDeal.title }
                        )}
                    >
                      Abrir análises na Steam ↗
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="sdv-reviews-banner">
                    <div className={`sdv-rev-verdict tone-${getReviewTone(detailReviews.summary.score, detailReviews.summary.percentPositive)}`}>
                      <small>Avaliações globais na Steam</small>
                      <strong>{detailReviews.summary.label || 'Sem veredito'}</strong>
                      <span>
                        {detailReviews.summary.percentPositive}% positivas · {formatReviewCount(detailReviews.summary.reviewCount)} análises
                      </span>
                      <div className="sdv-rev-bar">
                        <div style={{ width: `${Math.min(100, Math.max(0, detailReviews.summary.percentPositive))}%` }} />
                      </div>
                    </div>

                    {detailReviews.summary.ptbrReviewCount > 0 && (
                      <div className={`sdv-rev-verdict tone-${getReviewTone(undefined, detailReviews.summary.ptbrPercentPositive)}`}>
                        <small>Português (Brasil)</small>
                        <strong>{detailReviews.summary.ptbrLabel || 'Avaliações BR'}</strong>
                        <span>
                          {detailReviews.summary.ptbrPercentPositive}% positivas · {formatReviewCount(detailReviews.summary.ptbrReviewCount)} análises
                        </span>
                        <div className="sdv-rev-bar">
                          <div style={{ width: `${Math.min(100, Math.max(0, detailReviews.summary.ptbrPercentPositive))}%` }} />
                        </div>
                      </div>
                    )}

                    {detailDeal.steamAppId > 0 && (
                      <button
                        type="button"
                        className="sdv-refresh-inline sdv-rev-steam-btn"
                        onClick={() => onOpenOfferUrl(
                          `https://store.steampowered.com/app/${detailDeal.steamAppId}/#app_reviews_hash`,
                          { storeId: 'steam', steamAppId: detailDeal.steamAppId, title: detailDeal.title }
                        )}
                      >
                        Ver todas na Steam ↗
                      </button>
                    )}
                  </div>

                  <div className="sdv-rev-filter-bar" role="tablist" aria-label="Filtrar avaliações">
                    {REVIEW_FILTERS.map((f, idx) => {
                      const isActive = reviewFilter === f.id;
                      const isFocused = reviewFilterIdx === idx;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          className={`sdv-rev-filter-btn ${
                            f.id === 'positive' ? 'is-pos' : f.id === 'negative' ? 'is-neg' : ''
                          } ${isActive ? 'active' : ''} ${isFocused ? 'is-nav-focused' : ''}`}
                          onMouseEnter={() => setReviewFilterIdx(idx)}
                          onClick={() => {
                            setReviewFilterIdx(idx);
                            loadDetailReviews(detailDeal, f.id);
                          }}
                        >
                          {f.id === 'positive' && <ThumbIcon up={true} size={13} />}
                          {f.id === 'negative' && <ThumbIcon up={false} size={13} />}
                          <span>{f.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {loadingReviews ? (
                    <div className="sdv-rev-inline-loading">
                      <div className="update-spinner" />
                      <span>
                        {reviewFilter === 'positive'
                          ? 'Buscando avaliações positivas...'
                          : reviewFilter === 'negative'
                          ? 'Buscando avaliações negativas...'
                          : 'Carregando avaliações...'}
                      </span>
                    </div>
                  ) : detailReviews.reviews && detailReviews.reviews.length > 0 ? (
                    <div className="sdv-reviews-editorial">
                      {detailReviews.reviews.map((rev, rIdx) => {
                        const isLong = rev.content.length > 360;
                        const isExpanded = expandedReviews.has(rIdx);
                        return (
                          <article key={`${rev.author}-${rIdx}`} className="sdv-rev-row">
                            <div className="sdv-rev-row-meta">
                              <span
                                className={`sdv-rev-status ${
                                  rev.recommended ? 'is-pos' : 'is-neg'
                                }`}
                              >
                                <ThumbIcon up={rev.recommended} size={14} />
                                {rev.recommended ? 'Recomendado' : 'Não recomendado'}
                              </span>
                              <strong className="sdv-rc-author">{rev.author}</strong>
                              {rev.hoursLabel && <span className="sdv-rc-meta">{rev.hoursLabel}</span>}
                              {rev.datePosted && <span className="sdv-rc-meta">{rev.datePosted}</span>}
                            </div>
                            <p className={`sdv-rev-row-text ${isLong && !isExpanded ? 'is-clamped' : ''}`}>
                              {rev.content}
                            </p>
                            <div className="sdv-rev-row-foot">
                              {rev.helpfulText && <small className="sdv-rc-helpful">{rev.helpfulText}</small>}
                              {isLong && (
                                <button
                                  type="button"
                                  className="sdv-rev-more-btn"
                                  onClick={() =>
                                    setExpandedReviews((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(rIdx)) next.delete(rIdx);
                                      else next.add(rIdx);
                                      return next;
                                    })
                                  }
                                >
                                  {isExpanded ? 'Mostrar menos' : 'Ler mais'}
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="sdv-empty">
                      <span>
                        {reviewFilter === 'negative'
                          ? 'Nenhuma avaliação negativa encontrada em destaque para este jogo.'
                          : reviewFilter === 'positive'
                          ? 'Nenhuma avaliação positiva encontrada em destaque para este jogo.'
                          : 'Resumo carregado com sucesso. Use o botão acima para ler as análises completas na Steam.'}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : detailTab === 'media' ? (
            <div className="sdv-media-stage">
              {loadingMedia ? (
                <div className="sdv-empty sdv-empty-tall">
                  <div className="update-spinner" />
                  <span>Carregando imagens e trailers...</span>
                </div>
              ) : mediaItems.length === 0 ? (
                <div className="sdv-empty sdv-empty-tall">
                  <strong>Nenhuma mídia encontrada</strong>
                  <span>Não encontramos imagens ou trailers públicos da Steam para este título.</span>
                </div>
              ) : (
                <>
                  <div className="sdv-media-viewer">
                    {activeMedia?.kind === 'trailer' ? (
                      <HlsVideoPlayer
                        ref={videoPlayerRef}
                        key={activeMedia.id}
                        hlsUrl={activeMedia.hlsUrl}
                        mp4Url={activeMedia.mp4Url}
                        webmUrl={activeMedia.webmUrl}
                        poster={activeMedia.thumbUrl}
                        title={activeMedia.name}
                        focusedControlIdx={mediaZone === 'player' ? playerCtrlIdx : null}
                        onFocusControl={(idx) => {
                          setMediaZone('player');
                          setPlayerCtrlIdx(idx);
                        }}
                      />
                    ) : activeMedia?.kind === 'screenshot' ? (
                      <img
                        src={activeMedia.fullUrl}
                        alt={`${detailDeal.title} screenshot`}
                        className="sdv-media-full-img"
                      />
                    ) : null}
                  </div>

                  {activeMedia && (
                    <div className="sdv-media-caption">
                      <strong>
                        {activeMedia.kind === 'trailer'
                          ? `▶ Trailer: ${activeMedia.name}`
                          : `Captura de tela ${mediaIdx - (detailMedia?.trailers?.length || 0) + 1}`}
                      </strong>
                      <span>
                        {mediaIdx + 1} / {mediaItems.length}
                      </span>
                    </div>
                  )}

                  <div className="sdv-media-thumbs">
                    {mediaItems.map((m, idx) => (
                      <button
                        key={m.id}
                        ref={(el) => {
                          mediaThumbRefs.current[idx] = el;
                        }}
                        type="button"
                        className={`sdv-media-thumb ${idx === mediaIdx ? 'active' : ''}`}
                        onClick={() => setMediaIdx(idx)}
                      >
                        <img src={m.thumbUrl} alt="" loading="lazy" />
                        {m.kind === 'trailer' && (
                          <span className="sdv-thumb-play">▶ Trailer</span>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="sdv-product-hero">
                <div className="sdv-product-left">
                  <div className="sdv-product-badges">
                    {featuredOffer && (
                      <span
                        className={`sdv-edition-pill ${isFeaturedCheapest ? 'is-cheapest' : ''}`}
                        style={{ borderColor: featuredMeta.color }}
                      >
                        <StoreBrandIcon storeId={featuredOffer.storeId} storeName={featuredOffer.storeName} size={14} />
                        <span>
                          {matchedFilter && activeFilter !== 'best'
                            ? `Visão ${featuredOffer.storeName}`
                            : `Melhor oferta · ${featuredOffer.storeName}`}
                        </span>
                      </span>
                    )}
                    {hasSavings && featuredOffer && (
                      <span className="sdv-discount-badge">-{featuredOffer.discountPercent}%</span>
                    )}
                  </div>

                  <h1 className="sdv-product-title">{detailDeal.title}</h1>

                  {detailMedia?.shortDescription && (
                    <p className="sdv-detail-desc">{detailMedia.shortDescription}</p>
                  )}

                  {detailMedia && (detailMedia.genres?.length > 0 || detailMedia.releaseDate) && (
                    <div className="sdv-detail-genres">
                      {detailMedia.genres?.slice(0, 4).map((g) => (
                        <span key={g} className="sdv-genre-pill">
                          {g}
                        </span>
                      ))}
                      {detailMedia.releaseDate && (
                        <span className="sdv-meta-date">{detailMedia.releaseDate}</span>
                      )}
                    </div>
                  )}

                  <div className="sdv-product-subtitle">
                    {featuredOffer?.isPromo && featuredOffer.originalPriceBrl > featuredOffer.priceBrl && (
                      <del className="sdv-product-orig">{featuredOffer.originalLabel}</del>
                    )}
                    <span>
                      {enrichingDetail
                        ? 'Buscando preços em todas as lojas (Steam, Nuuvem, Epic, GOG...)...'
                        : `${detailDeal.offers.length} loja${detailDeal.offers.length === 1 ? '' : 's'} comparada${detailDeal.offers.length === 1 ? '' : 's'}`}
                    </span>
                  </div>

                  <div className="sdv-product-actions">
                    <button
                      type="button"
                      className={`sdv-price-cta ${isFeaturedCheapest ? 'is-cheapest' : ''} ${
                        detailFocus === 'actions' && detailActionIdx === 0 ? 'is-focused' : ''
                      }`}
                      onMouseEnter={() => {
                        setDetailFocus('actions');
                        setDetailActionIdx(0);
                      }}
                      onClick={() => {
                        if (featuredOffer?.url) {
                          onOpenOfferUrl(featuredOffer.url, {
                            storeId: featuredOffer.storeId || featuredOffer.storeName,
                            steamAppId: detailDeal.steamAppId,
                            title: detailDeal.title,
                          });
                        }
                      }}
                      disabled={!featuredOffer?.url}
                    >
                      {featuredOffer ? shortPrice(featuredOffer.priceLabel) : 'Ver preço'}
                    </button>

                    <button
                      type="button"
                      className={`sdv-wishlist-pill ${wishlisted ? 'is-wishlisted' : ''} ${
                        detailFocus === 'actions' && detailActionIdx === 1 ? 'is-focused' : ''
                      }`}
                      disabled={togglingWishlist}
                      onMouseEnter={() => {
                        setDetailFocus('actions');
                        setDetailActionIdx(1);
                      }}
                      onClick={() => handleToggleWishlistClick(detailDeal)}
                    >
                      <svg viewBox="0 0 24 24" fill={wishlisted ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                      </svg>
                      <span>Lista de Desejos</span>
                      <strong aria-hidden="true">{wishlisted ? '−' : '+'}</strong>
                    </button>

                    <button
                      type="button"
                      className={`sdv-more-pill ${detailFocus === 'actions' && detailActionIdx === 2 ? 'is-focused' : ''}`}
                      title="Atualizar comparação entre lojas"
                      aria-label="Atualizar comparação entre lojas"
                      onMouseEnter={() => {
                        setDetailFocus('actions');
                        setDetailActionIdx(2);
                      }}
                      onClick={() => {
                        enrichDetailOffers(detailDeal, true);
                        offersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      }}
                    >
                      •••
                    </button>
                  </div>
                </div>

                <aside className="sdv-product-info-card">
                  <div className="sdv-pic-row highlight">
                    <span>Menor preço</span>
                    <strong>{cheapestOffer ? shortPrice(cheapestOffer.priceLabel) : '-'}</strong>
                  </div>
                  <div className="sdv-pic-row">
                    <span>Melhor loja</span>
                    <strong className="sdv-pic-store">
                      {cheapestOffer && (
                        <StoreBrandIcon storeId={cheapestOffer.storeId} storeName={cheapestOffer.storeName} size={14} />
                      )}
                      {cheapestOffer?.storeName || '-'}
                    </strong>
                  </div>
                  <div className="sdv-pic-row">
                    <span>Lojas comparadas</span>
                    <strong>{detailDeal.offers.length}</strong>
                  </div>
                  {detailDeal.hasDiscount && (
                    <div className="sdv-pic-row highlight">
                      <span>Desconto máx.</span>
                      <strong>-{detailDeal.maxDiscountPercent}%</strong>
                    </div>
                  )}
                  <small>
                    Steam e Nuuvem em BRL oficial. Lojas internacionais (Epic, GOG, etc.) em conversão aproximada USD → BRL.
                  </small>
                </aside>
              </div>

              <div className="sdv-detail-split">
                <div ref={offersSectionRef} className="sdv-product-offers">
                  <div className="sdv-product-offers-head">
                    <h3>
                      {matchedFilter && activeFilter !== 'best'
                        ? `Oferta em destaque (${featuredMeta.label})`
                        : 'Comparação entre lojas'}
                      {enrichingDetail && <span className="sdv-enrich-pill">Buscando mais lojas...</span>}
                    </h3>
                    <button
                      type="button"
                      className="sdv-refresh-inline"
                      onClick={() => enrichDetailOffers(detailDeal, true)}
                      disabled={enrichingDetail}
                    >
                      {enrichingDetail ? 'Atualizando...' : '↻ Atualizar ofertas'}
                    </button>
                  </div>

                  {featuredOffer && (
                    <button
                      ref={(el) => {
                        offerRefs.current[0] = el;
                      }}
                      type="button"
                      className={`sdv-offer-featured ${isFeaturedCheapest ? 'is-cheapest' : ''} ${
                        detailFocus === 'offers' && offerIdx === 0 ? 'focused' : ''
                      }`}
                      style={{ ['--store-accent' as string]: featuredMeta.color }}
                      onMouseEnter={() => {
                        setDetailFocus('offers');
                        setOfferIdx(0);
                      }}
                      onClick={() =>
                        onOpenOfferUrl(featuredOffer.url, {
                          storeId: featuredOffer.storeId || featuredOffer.storeName,
                          steamAppId: detailDeal.steamAppId,
                          title: detailDeal.title,
                        })
                      }
                    >
                      <div className="sdv-of-brand">
                        <div className="sdv-of-icon-wrap" style={{ background: featuredMeta.bg, color: featuredMeta.color }}>
                          <StoreBrandIcon storeId={featuredOffer.storeId} storeName={featuredOffer.storeName} size={28} />
                        </div>
                        <div className="sdv-of-info">
                          <div className="sdv-offer-store-row">
                            <strong>{featuredOffer.storeName}</strong>
                            {isFeaturedCheapest && <span className="sdv-best-tag">Menor preço</span>}
                            {matchedFilter && activeFilter !== 'best' && !isFeaturedCheapest && (
                              <span className="sdv-filter-tag">Loja selecionada</span>
                            )}
                            {featuredOffer.isPromo && (
                              <span className="sdv-discount-badge">-{featuredOffer.discountPercent}%</span>
                            )}
                          </div>
                          <small>
                            {featuredOffer.isEstimatedBrl
                              ? 'Internacional · conversão aproximada USD → BRL'
                              : 'Preço oficial no Brasil (BRL)'}
                          </small>
                        </div>
                      </div>

                      <div className="sdv-of-price">
                        {featuredOffer.isPromo && featuredOffer.originalPriceBrl > featuredOffer.priceBrl && (
                          <del>{featuredOffer.originalLabel}</del>
                        )}
                        <strong className={isFeaturedCheapest ? 'is-cheapest' : ''}>
                          {featuredOffer.priceLabel}
                        </strong>
                        <span className="sdv-of-cta">Abrir na {featuredOffer.storeName} ↗</span>
                      </div>
                    </button>
                  )}

                  {otherOffers.length > 0 && (
                    <div className="sdv-offers-secondary-wrap">
                      <div className="sdv-secondary-label">Outras lojas ({otherOffers.length})</div>
                      <div className="sdv-offers-secondary">
                        {otherOffers.map((off, si) => {
                          const listIdx = si + 1;
                          const meta = getStoreBrandMeta(off.storeId, off.storeName);
                          const isCheapest = Boolean(
                            cheapestOffer && Math.abs(off.priceBrl - cheapestOffer.priceBrl) < 0.01
                          );
                          const isFocused = detailFocus === 'offers' && offerIdx === listIdx;
                          return (
                            <button
                              key={`${off.storeId}-${off.url}-${si}`}
                              ref={(el) => {
                                offerRefs.current[listIdx] = el;
                              }}
                              type="button"
                              className={`sdv-offer-row ${isCheapest ? 'is-cheapest' : ''} ${
                                isFocused ? 'focused' : ''
                              }`}
                              style={{ ['--store-accent' as string]: meta.color }}
                              onMouseEnter={() => {
                                setDetailFocus('offers');
                                setOfferIdx(listIdx);
                              }}
                              onClick={() =>
                                onOpenOfferUrl(off.url, {
                                  storeId: off.storeId || off.storeName,
                                  steamAppId: detailDeal.steamAppId,
                                  title: detailDeal.title,
                                })
                              }
                            >
                              <div className="sdv-or-left">
                                <span className="sdv-or-icon" style={{ background: meta.bg, color: meta.color }}>
                                  <StoreBrandIcon storeId={off.storeId} storeName={off.storeName} size={18} />
                                </span>
                                <div>
                                  <div className="sdv-offer-store-row">
                                    <strong>{off.storeName}</strong>
                                    {isCheapest && <span className="sdv-best-tag">Menor preço</span>}
                                    {off.isPromo && (
                                      <span className="sdv-discount-badge">-{off.discountPercent}%</span>
                                    )}
                                  </div>
                                  <small>
                                    {off.isEstimatedBrl ? 'Internacional (aprox. USD → BRL)' : 'Oficial BR (BRL)'}
                                  </small>
                                </div>
                              </div>
                              <div className="sdv-or-right">
                                {off.isPromo && off.originalPriceBrl > off.priceBrl && (
                                  <del>{off.originalLabel}</del>
                                )}
                                <strong className={isCheapest ? 'is-cheapest' : ''}>{off.priceLabel}</strong>
                                <span className="sdv-offer-cta">Abrir ↗</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Column: Steam Ratings & Reviews Summary Card */}
                <button
                  type="button"
                  className={`sdv-reviews-summary-card tone-${getReviewTone(
                    detailReviews?.summary?.score,
                    detailReviews?.summary?.percentPositive
                  )} ${detailFocus === 'review-card' ? 'focused' : ''}`}
                  onMouseEnter={() => setDetailFocus('review-card')}
                  onClick={() => setDetailTab('reviews')}
                >
                  <div className="sdv-rsc-top">
                    <span className="sdv-rsc-kicker">
                      <StoreBrandIcon storeId="steam" size={14} />
                      Avaliações na Steam
                    </span>
                    <span className="sdv-rsc-open">Ver análises ›</span>
                  </div>

                  {loadingReviews ? (
                    <div className="sdv-rsc-loading">
                      <div className="update-spinner" />
                      <span>Consultando notas...</span>
                    </div>
                  ) : detailReviews?.summary?.label ? (
                    <>
                      <div className="sdv-rsc-verdict">
                        <strong>{detailReviews.summary.label}</strong>
                        <span>{detailReviews.summary.percentPositive}% positivas</span>
                      </div>
                      <div className="sdv-rev-bar">
                        <div
                          style={{
                            width: `${Math.min(100, Math.max(0, detailReviews.summary.percentPositive))}%`,
                          }}
                        />
                      </div>
                      <small className="sdv-rsc-count">
                        {formatReviewCount(detailReviews.summary.reviewCount)} avaliações globais
                        {detailReviews.summary.ptbrReviewCount > 0
                          ? ` · ${formatReviewCount(detailReviews.summary.ptbrReviewCount)} em PT-BR`
                          : ''}
                      </small>

                      {detailReviews.reviews?.[0] && (
                        <div className="sdv-rsc-excerpt">
                          <span className={`sdv-rsc-excerpt-head ${detailReviews.reviews[0].recommended ? 'is-pos' : 'is-neg'}`}>
                            <ThumbIcon up={detailReviews.reviews[0].recommended} size={12} />
                            <span>
                              {detailReviews.reviews[0].recommended ? 'Recomendado' : 'Não recomendado'}
                              {detailReviews.reviews[0].hoursLabel
                                ? ` · ${detailReviews.reviews[0].hoursLabel}`
                                : ''}
                            </span>
                          </span>
                          <p>“{detailReviews.reviews[0].content}”</p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="sdv-rsc-empty">
                      <strong>Sem avaliação disponível</strong>
                      <span>Clique para verificar na aba de avaliações.</span>
                    </div>
                  )}
                </button>
              </div>
            </>
          )}
        </div>

        {showFooterHints && (
          <div className="sdv-footer-hints">
            <PromptItem mode={inputMode} action="dpad" label="Navegar" />
            <PromptItem mode={inputMode} action="prev-tab" label="Mídia / Preços (L1/R1)" />
            <PromptItem
              mode={inputMode}
              action="confirm"
              label={detailTab === 'media' ? 'Assistir / Ver' : detailFocus === 'offers' ? 'Abrir oferta' : 'Selecionar'}
            />
            <PromptItem mode={inputMode} action="back" label="Voltar" />
          </div>
        )}
      </section>
    );
  }

  // ── PS4 STORE VIEW ──
  if (isPs4Theme) {
    const spotlight = ps4SpotlightDeals[ps4SpotlightIdx] || ps4SpotlightDeals[0] || null;
    const spotlightDisplay = spotlight ? resolveDealDisplay(spotlight, ps4EffectiveFilter) : null;
    const ps4SectionLabel = PS4_NAV_ITEMS.find((it) => it.id === ps4Section)?.label || 'Loja';

    return (
      <section className="sdv-root ps4-store-root sdv-theme-ps4" aria-label="Loja">
        <header className="ps4-store-topbar">
          <div className="ps4-store-brand">
            <PixelniteStoreEmblem size={24} />
            <span>Loja</span>
          </div>

          <button
            type="button"
            className={`ps4-store-topbtn ${ps4Section === 'search' ? 'active' : ''}`}
            onClick={() => selectPs4Section('search', true)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span>Buscar</span>
          </button>

          <button
            type="button"
            className={`ps4-store-topbtn ${ps4Section === 'wishlist' ? 'active' : ''}`}
            onClick={() => selectPs4Section('wishlist', true)}
          >
            <svg viewBox="0 0 24 24" fill={ps4Section === 'wishlist' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
            <span>Lista de Desejos{wishlist.length > 0 ? ` (${wishlist.length})` : ''}</span>
          </button>

          <div className="ps4-store-top-spacer" />

          <button
            type="button"
            className="ps4-store-topbtn"
            disabled={loading}
            onClick={() => (activeQuery ? runSearch(activeQuery) : loadCategory(activeCategory, true))}
          >
            <span>{loading ? 'Atualizando...' : '↻ Atualizar'}</span>
          </button>
        </header>

        <div className="ps4-store-shell">
          <aside className="ps4-store-sidebar" aria-label="Categorias da Loja">
            {PS4_NAV_ITEMS.map((item, idx) => {
              const isActive = ps4Section === item.id;
              const isFocused = ps4PaneFocus === 'sidebar' && ps4SidebarIdx === idx;
              return (
                <React.Fragment key={item.id}>
                  <button
                    type="button"
                    className={`ps4-store-nav-item ${isActive ? 'active' : ''} ${
                      isFocused ? 'focused' : ''
                    }`}
                    onMouseEnter={() => {
                      setPs4SidebarIdx(idx);
                      setPs4PaneFocus('sidebar');
                    }}
                    onClick={() => selectPs4Section(item.id, false)}
                  >
                    <span className="ps4-nav-label-wrap">
                      {item.storeIcon && <StoreBrandIcon storeId={item.storeIcon} size={15} />}
                      {item.label}
                    </span>
                    {item.id === 'wishlist' && wishlist.length > 0 && <small>{wishlist.length}</small>}
                  </button>
                  {item.dividerAfter && <div className="ps4-store-divider" aria-hidden="true" />}
                </React.Fragment>
              );
            })}
          </aside>

          <main className="ps4-store-stage">
            {ps4Section !== 'wishlist' && ps4Section !== 'search' && (
              <div className="sdv-category-bar ps4-cat-strip" role="group" aria-label="Gêneros e categorias">
                {CATEGORY_FILTERS.map((cf) => (
                  <button
                    key={cf.id}
                    type="button"
                    className={`sdv-cat-chip ${activeCategory === cf.id ? 'active' : ''}`}
                    onClick={() => loadCategory(cf.id)}
                  >
                    {cf.label}
                  </button>
                ))}
              </div>
            )}

            {errorMsg && <div className="sdv-error">{errorMsg}</div>}

            {ps4Section === 'featured' && (
              <div className="ps4-store-featured">
                {loading && !spotlight ? (
                  <div className="sdv-empty sdv-empty-tall">
                    <div className="update-spinner" />
                    <span>Carregando destaques...</span>
                  </div>
                ) : spotlight && spotlightDisplay?.featuredOffer ? (
                  <>
                    <div
                      className={`ps4-store-spotlight ${ps4PaneFocus === 'content' ? 'focused' : ''}`}
                      onClick={() => openDetail(spotlight)}
                    >
                      <DealCoverImg
                        src={spotlight.heroUrl || spotlight.coverUrl}
                        steamAppId={spotlight.steamAppId}
                        alt={spotlight.title}
                      />
                      <div className="ps4-store-spotlight-scrim" />
                      <div className="ps4-store-spotlight-content">
                        {spotlightDisplay.featuredOffer.isPromo && (
                          <div className="ps4-store-spotlight-ribbon">
                            <StoreBrandIcon storeId={spotlightDisplay.featuredOffer.storeId} size={13} />
                            -{spotlightDisplay.featuredOffer.discountPercent}% · {spotlightDisplay.featuredOffer.storeName}
                          </div>
                        )}
                        <h1>{spotlight.title}</h1>
                        <p>
                          Menor preço encontrado:{' '}
                          <strong>{shortPrice(spotlightDisplay.featuredOffer.priceLabel)}</strong> na loja{' '}
                          {spotlightDisplay.featuredOffer.storeName}
                        </p>
                        <div className="ps4-store-spotlight-actions">
                          <button
                            type="button"
                            className="ps4-store-cta"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetail(spotlight);
                            }}
                          >
                            Ver ofertas · {shortPrice(spotlightDisplay.featuredOffer.priceLabel)}
                          </button>
                          <button
                            type="button"
                            className={`ps4-store-cta secondary ${isWishlisted(spotlight) ? 'saved' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleWishlistClick(spotlight);
                            }}
                          >
                            {isWishlisted(spotlight) ? '♥ Na Lista' : '♡ Lista de Desejos'}
                          </button>
                        </div>
                      </div>

                      {ps4SpotlightDeals.length > 1 && (
                        <>
                          <button
                            type="button"
                            className="sdv-carousel-arrow prev ps4-spot-arrow"
                            aria-label="Destaque anterior"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPs4SpotlightIdx((i) => (i - 1 + ps4SpotlightDeals.length) % ps4SpotlightDeals.length);
                            }}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="m15 18-6-6 6-6" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="sdv-carousel-arrow next ps4-spot-arrow"
                            aria-label="Próximo destaque"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPs4SpotlightIdx((i) => (i + 1) % ps4SpotlightDeals.length);
                            }}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="m9 18 6-6-6-6" />
                            </svg>
                          </button>
                        </>
                      )}
                      {ps4SpotlightDeals.length > 1 && (
                        <div className="ps4-store-dots" onClick={(e) => e.stopPropagation()}>
                          {ps4SpotlightDeals.map((d, i) => (
                            <button
                              key={d.id}
                              type="button"
                              className={`ps4-store-dot ${i === ps4SpotlightIdx ? 'active' : ''}`}
                              aria-label={`Destaque ${i + 1}: ${d.title}`}
                              onClick={() => setPs4SpotlightIdx(i)}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="ps4-store-mini-strip">
                      <div className="ps4-store-section-bar">
                        <span>Em Alta</span>
                        <button type="button" onClick={() => selectPs4Section('whatshot', true)}>
                          VER TODOS ›
                        </button>
                      </div>
                      <StoreCarousel
                        slideClassName="ps4-store-mini-slide"
                        pageSize={ps4MiniPageSize}
                        resetKey={`ps4-mini-${activeCategory}-${ps4MiniPageSize}`}
                      >
                        {deals.slice(0, 16).map((game) => {
                          const d = resolveDealDisplay(game, ps4EffectiveFilter);
                          const off = d.featuredOffer;
                          return (
                            <button
                              key={`ps4-mini-${game.id}`}
                              type="button"
                              className="ps4-store-tile"
                              onClick={() => openDetail(game)}
                            >
                              <DealCoverImg
                                src={game.portraitCoverUrl || game.coverUrl}
                                fallbackSrc={game.coverUrl}
                                secondaryFallbackSrc={game.fallbackCoverUrl}
                                steamAppId={game.steamAppId}
                                alt={game.title}
                              />
                              {off?.isPromo && (
                                <div className="ps4-store-ribbon">
                                  -{off.discountPercent}% · {off.storeName}
                                </div>
                              )}
                              <div className="ps4-store-tile-footer">
                                <strong>{game.title}</strong>
                                <span className="sdv-price-with-icon">
                                  {off && <StoreBrandIcon storeId={off.storeId} storeName={off.storeName} size={12} />}
                                  {off ? shortPrice(off.priceLabel) : 'Ver preço'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </StoreCarousel>
                    </div>
                  </>
                ) : (
                  <div className="sdv-empty sdv-empty-tall">
                    <strong>Nenhum destaque disponível</strong>
                    <span>Tente atualizar ou buscar um jogo diretamente.</span>
                  </div>
                )}
              </div>
            )}

            {ps4Section !== 'featured' && (
              <div className="ps4-store-catalog">
                {ps4Section === 'search' && (
                  <div className="ps4-store-search-panel">
                    <form
                      className="sdv-search-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        runSearch(query).then(() => {
                          setPs4Section('search');
                          setPs4PaneFocus('content');
                        });
                      }}
                    >
                      <input
                        ref={inputRef}
                        type="search"
                        className="sdv-search-input ps4-store-input"
                        placeholder="Buscar jogo (ex.: Elden Ring, Cyberpunk, God of War)..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      <button type="submit" className="sdv-search-btn" disabled={loading}>
                        {loading ? 'Buscando...' : 'Buscar'}
                      </button>
                      {activeQuery && (
                        <button
                          type="button"
                          className="sdv-clear-btn"
                          onClick={() => {
                            setQuery('');
                            loadCategory('featured');
                          }}
                        >
                          Limpar
                        </button>
                      )}
                    </form>
                    <div className="sdv-suggestions">
                      {SUGGESTIONS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="sdv-sugg-btn"
                          onClick={() => {
                            setQuery(s);
                            runSearch(s).then(() => {
                              setPs4Section('search');
                              setPs4PaneFocus('content');
                            });
                          }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="ps4-store-section-bar">
                  <span>
                    {ps4Section === 'search' && activeQuery
                      ? `Resultados para "${activeQuery}"`
                      : ps4SectionLabel}
                  </span>
                  <small>{ps4VisibleDeals.length} JOGO(S) ›</small>
                </div>

                {loading ? (
                  <div className="sdv-empty sdv-empty-tall">
                    <div className="update-spinner" />
                    <span>Consultando preços nas lojas...</span>
                  </div>
                ) : ps4VisibleDeals.length === 0 ? (
                  <div className="sdv-empty sdv-empty-tall">
                    <strong>
                      {ps4Section === 'wishlist'
                        ? 'Sua lista de desejos está vazia'
                        : 'Nenhum jogo encontrado'}
                    </strong>
                    <span>
                      {ps4Section === 'wishlist'
                        ? 'Selecione qualquer jogo e adicione à Lista de Desejos para receber avisos de promoção.'
                        : 'Tente outra categoria ou faça uma busca.'}
                    </span>
                  </div>
                ) : (
                  <div
                    className={
                      ps4Section === 'whatshot' ? 'ps4-store-whatshot-grid' : 'ps4-store-square-grid'
                    }
                  >
                    {ps4VisibleDeals.map((game, idx) => {
                      const isSelected = ps4PaneFocus === 'content' && idx === selectedIdx;
                      const isLarge = ps4Section === 'whatshot' && idx === 0;
                      const saved = isWishlisted(game);
                      const d = resolveDealDisplay(game, ps4EffectiveFilter);
                      const off = d.featuredOffer;
                      return (
                        <button
                          key={`ps4-${ps4Section}-${game.id}-${idx}`}
                          ref={(el) => {
                            tileRefs.current[idx] = el;
                          }}
                          type="button"
                          className={`ps4-store-tile ${isLarge ? 'is-large' : ''} ${
                            isSelected ? 'selected' : ''
                          }`}
                          onMouseEnter={() => {
                            setSelectedIdx(idx);
                            setPs4PaneFocus('content');
                          }}
                          onClick={() => openDetail(game)}
                        >
                          <DealCoverImg
                    src={game.portraitCoverUrl || game.coverUrl}
                    fallbackSrc={game.coverUrl}
                    secondaryFallbackSrc={game.fallbackCoverUrl}
                    steamAppId={game.steamAppId}
                    alt={game.title}
                  />
                          {off?.isPromo && (
                            <div className="ps4-store-ribbon">
                              -{off.discountPercent}% · {off.storeName}
                            </div>
                          )}
                          {saved && (
                            <span className="ps4-store-heart" title="Na lista de desejos">
                              ♥
                            </span>
                          )}
                          <div className="ps4-store-tile-footer">
                            <strong>{game.title}</strong>
                            <span className="sdv-price-with-icon">
                              {off && <StoreBrandIcon storeId={off.storeId} storeName={off.storeName} size={13} />}
                              {off ? shortPrice(off.priceLabel) : 'Ver preço'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </main>
        </div>

        {showFooterHints && (
          <div className="sdv-footer-hints">
            <PromptItem mode={inputMode} action="dpad" label="Navegar" />
            <PromptItem mode={inputMode} action="prev-tab" label="Seção" />
            <PromptItem
              mode={inputMode}
              action="confirm"
              label={ps4PaneFocus === 'sidebar' ? 'Entrar' : 'Ver detalhes'}
            />
            <PromptItem
              mode={inputMode}
              action="back"
              label={ps4PaneFocus === 'content' ? 'Menu lateral' : 'Voltar'}
            />
          </div>
        )}
      </section>
    );
  }

  // ── STORE HOME / MOSAIC VIEW (PS5 / Pixelnite / Xbox) ──
  return (
    <section className={`sdv-root sdv-ps5-store sdv-theme-${theme}`} aria-label="Loja">
      <header className="sdv-store-header">
        <div className="sdv-store-brand-row">
          <button type="button" className="sdv-back-circle" onClick={onBack} title="Voltar (○ / Esc)" aria-label="Voltar">
            ←
          </button>
          <div className="sdv-store-logo" aria-hidden="true">
            <PixelniteStoreEmblem size={38} />
          </div>
          <div className="sdv-store-titles">
            <h2>Loja</h2>
            <span>
              {activeQuery
                ? `Resultados para "${activeQuery}"`
                : 'Compare preços em Steam, Nuuvem, Epic Games, GOG e mais'}
            </span>
          </div>
        </div>

        <nav className="sdv-store-tabs" role="tablist" aria-label="Seções da loja">
          {STORE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`sdv-store-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => {
                setActiveTab(tab.id);
                setSelectedIdx(0);
                if (tab.id === 'collections') {
                  setHomeZone('quick-cats');
                  setQuickCatIdx(0);
                } else {
                  setHomeZone('mosaic');
                }
                if (tab.id === 'search') {
                  setSearchOpen(true);
                  setTimeout(() => inputRef.current?.focus(), 40);
                }
              }}
            >
              {tab.label}
              {tab.id === 'wishlist' && wishlist.length > 0 && (
                <span className="sdv-tab-count">{wishlist.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sdv-store-tools">
          <button
            type="button"
            className={`sdv-round-icon ${searchOpen ? 'active' : ''}`}
            title="Buscar jogo"
            aria-label="Buscar jogo"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              setTimeout(() => inputRef.current?.focus(), 40);
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </button>

          <button
            type="button"
            className={`sdv-round-icon ${activeTab === 'wishlist' ? 'active' : ''}`}
            title="Lista de Desejos"
            aria-label="Lista de Desejos"
            onClick={() => {
              setActiveTab('wishlist');
              setSelectedIdx(0);
              setHomeZone('mosaic');
            }}
          >
            <svg viewBox="0 0 24 24" fill={activeTab === 'wishlist' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
            {wishlist.length > 0 && <span className="sdv-icon-badge">{wishlist.length}</span>}
          </button>

          <button
            type="button"
            className="sdv-round-icon"
            title="Atualizar destaques"
            aria-label="Atualizar destaques"
            disabled={loading}
            onClick={() => (activeQuery ? runSearch(activeQuery) : loadCategory(activeCategory, true))}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
        </div>
      </header>

      {/* Zone 1: VISÃO por loja */}
      {activeTab !== 'wishlist' && activeTab !== 'collections' && (
        <div className="sdv-vision-bar" role="group" aria-label="Visão por loja">
          <span className="sdv-vision-label">Visão:</span>
          {VISION_FILTERS.map((vf, idx) => {
            const count = storeViewCounts[vf.id];
            const disabled = vf.id !== 'best' && count === 0 && !loading;
            const meta = vf.icon ? getStoreBrandMeta(vf.icon) : null;
            const isNavFocused = homeZone === 'vision' && visionIdx === idx;
            return (
              <button
                key={vf.id}
                ref={(el) => {
                  visionRefs.current[idx] = el;
                }}
                type="button"
                disabled={disabled}
                className={`sdv-vision-chip ${storeView === vf.id ? 'active' : ''} ${
                  isNavFocused ? 'is-nav-focused' : ''
                }`}
                style={
                  storeView === vf.id && meta
                    ? { borderColor: meta.color, boxShadow: `0 0 0 1px ${meta.color}` }
                    : undefined
                }
                onMouseEnter={() => {
                  setVisionIdx(idx);
                }}
                onClick={() => {
                  setStoreView(vf.id);
                  setVisionIdx(idx);
                  setSelectedIdx(0);
                }}
              >
                {vf.icon && <StoreBrandIcon storeId={vf.icon} size={14} />}
                <span>{vf.label}</span>
                {count > 0 && <small>{count}</small>}
              </button>
            );
          })}
        </div>
      )}

      {/* Zone 2: Steam & Epic-inspired Categories / Genres */}
      {showCategoryBar && (
        <div className="sdv-category-bar" role="group" aria-label="Categorias e gêneros">
          <span className="sdv-vision-label">Categorias:</span>
          {CATEGORY_FILTERS.map((cf, idx) => {
            const isNavFocused = homeZone === 'category' && categoryIdx === idx;
            return (
              <button
                key={cf.id}
                ref={(el) => {
                  categoryRefs.current[idx] = el;
                }}
                type="button"
                className={`sdv-cat-chip ${activeCategory === cf.id ? 'active' : ''} ${
                  isNavFocused ? 'is-nav-focused' : ''
                }`}
                onMouseEnter={() => setCategoryIdx(idx)}
                onClick={() => {
                  setCategoryIdx(idx);
                  loadCategory(cf.id);
                }}
              >
                {cf.label}
              </button>
            );
          })}
        </div>
      )}

      {(searchOpen || activeTab === 'search') && (
        <div className="sdv-search-drawer">
          <form
            className="sdv-search-form"
            onSubmit={(e) => {
              e.preventDefault();
              runSearch(query);
            }}
          >
            <input
              ref={inputRef}
              type="search"
              className="sdv-search-input"
              placeholder="Buscar jogo (ex.: Elden Ring, Cyberpunk, Baldur's Gate 3)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit" className="sdv-search-btn" disabled={loading}>
              {loading ? 'Buscando...' : 'Buscar'}
            </button>
            {activeQuery && (
              <button
                type="button"
                className="sdv-clear-btn"
                onClick={() => {
                  setQuery('');
                  setActiveTab('featured');
                  loadCategory('featured');
                }}
              >
                Limpar
              </button>
            )}
          </form>

          <div className="sdv-suggestions">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className="sdv-sugg-btn"
                onClick={() => {
                  setQuery(s);
                  runSearch(s);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {errorMsg && <div className="sdv-error">{errorMsg}</div>}

      <div className="sdv-catalog-scroll">
        {activeTab === 'collections' ? (
          <div className="sdv-collections-page">
            <div className="sdv-section-head">
              <h3>Explorar por Categoria</h3>
              <span>{STORE_CATEGORY_CARDS.length} categorias</span>
            </div>
            <div className="sdv-collections-grid">
              {STORE_CATEGORY_CARDS.map((card, cIdx) => {
                const isNavFocused = homeZone === 'quick-cats' && quickCatIdx === cIdx;
                return (
                  <button
                    key={card.id}
                    ref={(el) => {
                      quickCatRefs.current[cIdx] = el;
                    }}
                    type="button"
                    className={`sdv-cat-card ${isNavFocused ? 'selected' : ''}`}
                    style={{ background: card.gradient }}
                    onMouseEnter={() => {
                      setHomeZone('quick-cats');
                      setQuickCatIdx(cIdx);
                    }}
                    onClick={() => {
                      setActiveTab('featured');
                      setSelectedIdx(0);
                      setHomeZone('mosaic');
                      loadCategory(card.id);
                    }}
                  >
                    <span className="sdv-cat-card-icon" style={{ color: card.accent }}>
                      <CategorySvgIcon id={card.id} size={26} />
                    </span>
                    <div className="sdv-cat-card-text">
                      <strong>{card.label}</strong>
                      <small>{card.subtitle}</small>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="sdv-section-head sdv-section-head-spaced">
              <h3>Explorar por Loja</h3>
              <span>4 lojas principais</span>
            </div>
            <div className="sdv-store-cards-grid">
              {STORE_COLLECTION_CARDS.map((sc, sIdx) => {
                const isNavFocused = homeZone === 'stores' && storeCardIdx === sIdx;
                const meta = getStoreBrandMeta(sc.id);
                const count = storeViewCounts[sc.id];
                return (
                  <button
                    key={sc.id}
                    ref={(el) => {
                      storeCardRefs.current[sIdx] = el;
                    }}
                    type="button"
                    className={`sdv-store-brand-card ${isNavFocused ? 'selected' : ''}`}
                    style={{ background: sc.gradient }}
                    onMouseEnter={() => {
                      setHomeZone('stores');
                      setStoreCardIdx(sIdx);
                    }}
                    onClick={() => {
                      setStoreView(sc.id);
                      setActiveTab('promos');
                      setSelectedIdx(0);
                      setHomeZone('mosaic');
                    }}
                  >
                    <span className="sdv-sbc-icon" style={{ color: meta.color }}>
                      <StoreBrandIcon storeId={sc.id} size={32} />
                    </span>
                    <div className="sdv-sbc-text">
                      <strong>{sc.label}</strong>
                      <small>
                        {count > 0 ? `${count} ofertas carregadas` : sc.subtitle}
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
        <>
        {activeCategory !== 'featured' && !activeQuery && activeTab === 'featured' && (
          <div className="sdv-active-cat-banner">
            <button
              type="button"
              className="sdv-back-pill"
              onClick={() => {
                setSelectedIdx(0);
                setHomeZone('mosaic');
                loadCategory('featured');
              }}
            >
              ← Voltar às Novidades
            </button>
            <span>
              Categoria selecionada:{' '}
              <strong>
                {CATEGORY_FILTERS.find((c) => c.id === activeCategory)?.label || activeCategory}
              </strong>
            </span>
          </div>
        )}

        <div className="sdv-section-head">
          <h3>
            {activeTab === 'wishlist'
              ? 'Sua Lista de Desejos'
              : activeQuery
              ? `Resultados para "${activeQuery}"`
              : isNovidadesHome
              ? 'Em alta'
              : `${CATEGORY_FILTERS.find((c) => c.id === activeCategory)?.label || 'Promoções'}${
                  storeView !== 'best'
                    ? ` · ${VISION_FILTERS.find((v) => v.id === storeView)?.label || ''}`
                    : ''
                }`}
          </h3>
          {isNovidadesHome && visibleDeals.length > showcaseDeals.length ? (
            <button
              type="button"
              className="sdv-see-all-btn"
              onClick={() => {
                setActiveTab('promos');
                setSelectedIdx(0);
                setHomeZone('mosaic');
              }}
            >
              Ver todos na grade ({visibleDeals.length}) ›
            </button>
          ) : (
            <span>{visibleDeals.length} jogo(s)</span>
          )}
        </div>

        {loading ? (
          <div className="sdv-empty sdv-empty-tall">
            <div className="update-spinner" />
            <span>Consultando preços nas lojas...</span>
          </div>
        ) : showcaseDeals.length === 0 ? (
          <div className="sdv-empty sdv-empty-tall">
            <strong>
              {activeTab === 'wishlist'
                ? 'Sua lista de desejos está vazia'
                : 'Nenhum jogo encontrado'}
            </strong>
            <span>
              {activeTab === 'wishlist'
                ? 'Abra qualquer jogo na Loja e pressione "Lista de Desejos" para receber avisos quando entrar em promoção.'
                : 'Tente mudar a visão de loja ou a categoria acima.'}
            </span>
            {activeTab === 'wishlist' && (
              <button type="button" className="sdv-search-btn" onClick={() => setActiveTab('featured')}>
                Explorar Novidades
              </button>
            )}
          </div>
        ) : showMosaic ? (
          <StoreCarousel
            slideClassName={`sdv-mosaic-slide ${mosaicClustersPerSlide === 1 ? 'is-single' : ''}`}
            pageSize={mosaicPageSize}
            activeItemIndex={homeZone === 'mosaic' ? selectedIdx : undefined}
            syncActiveIndex={inputMode !== 'keyboard'}
            resetKey={`${activeTab}-${activeCategory}-${storeView}-${mosaicPageSize}`}
            renderSlide={(items, slideIdx) =>
              chunkItems(items, 3).map((cluster, cIdx) => (
                <div key={`cluster-${slideIdx}-${cIdx}`} className="sdv-bento-cluster">
                  {cluster}
                </div>
              ))
            }
          >
            {showcaseDeals.map((game, idx) => {
              const isSelected = showFooterHints && homeZone === 'mosaic' && idx === selectedIdx;
              const isLarge = idx % 3 === 0;
              const saved = isWishlisted(game);
              const { featuredOffer, isFeaturedCheapest } = resolveDealDisplay(game, storeView);
              const meta = getStoreBrandMeta(featuredOffer?.storeId, featuredOffer?.storeName);
              return (
                <button
                  key={`${game.id}-${idx}`}
                  ref={(el) => {
                    tileRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`sdv-tile ${isLarge ? 'is-large' : 'is-small'} ${isSelected ? 'selected' : ''}`}
                  onMouseEnter={() => {
                    if (inputMode !== 'keyboard') {
                      setHomeZone('mosaic');
                      setSelectedIdx(idx);
                    }
                  }}
                  onClick={() => openDetail(game)}
                >
                  <DealCoverImg
                    src={game.portraitCoverUrl || game.coverUrl}
                    fallbackSrc={game.coverUrl}
                    secondaryFallbackSrc={game.fallbackCoverUrl}
                    steamAppId={game.steamAppId}
                    alt={game.title}
                  />
                  <div className="sdv-tile-scrim" />

                  <div className="sdv-tile-top">
                    {featuredOffer?.isPromo ? (
                      <span className="sdv-discount-badge">-{featuredOffer.discountPercent}%</span>
                    ) : (
                      <span />
                    )}
                    {saved && (
                      <span className="sdv-heart-badge" title="Na sua lista de desejos" aria-label="Na lista de desejos">
                        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                        </svg>
                      </span>
                    )}
                  </div>

                  <div className="sdv-tile-bottom">
                    <strong className="sdv-tile-title">{game.title}</strong>
                    <div className="sdv-tile-meta">
                      <span className={`sdv-tile-price ${isFeaturedCheapest && featuredOffer?.isPromo ? 'is-cheapest' : ''}`}>
                        {featuredOffer ? shortPrice(featuredOffer.priceLabel) : 'Ver preço'}
                      </span>
                      {featuredOffer && (
                        <span className="sdv-tile-store-pill" style={{ color: meta.color }}>
                          <StoreBrandIcon storeId={featuredOffer.storeId} storeName={featuredOffer.storeName} size={12} />
                          <span>{featuredOffer.storeName}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </StoreCarousel>
        ) : (
          <div className="sdv-square-grid">
            {showcaseDeals.map((game, idx) => {
              const isSelected = homeZone === 'mosaic' && idx === selectedIdx;
              const saved = isWishlisted(game);
              const { featuredOffer, isFeaturedCheapest } = resolveDealDisplay(game, storeView);
              const meta = getStoreBrandMeta(featuredOffer?.storeId, featuredOffer?.storeName);
              return (
                <button
                  key={`${game.id}-${idx}`}
                  ref={(el) => {
                    tileRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`sdv-tile is-small ${isSelected ? 'selected' : ''}`}
                  onMouseEnter={() => {
                    setHomeZone('mosaic');
                    setSelectedIdx(idx);
                  }}
                  onClick={() => openDetail(game)}
                >
                  <DealCoverImg
                    src={game.portraitCoverUrl || game.coverUrl}
                    fallbackSrc={game.coverUrl}
                    secondaryFallbackSrc={game.fallbackCoverUrl}
                    steamAppId={game.steamAppId}
                    alt={game.title}
                  />
                  <div className="sdv-tile-scrim" />

                  <div className="sdv-tile-top">
                    {featuredOffer?.isPromo ? (
                      <span className="sdv-discount-badge">-{featuredOffer.discountPercent}%</span>
                    ) : (
                      <span />
                    )}
                    {activeTab === 'wishlist' ? (
                      <span
                        role="button"
                        tabIndex={0}
                        className="sdv-heart-badge sdv-remove-pill"
                        title="Remover da lista de desejos (□)"
                        aria-label={`Remover ${game.title} da lista de desejos`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleWishlistClick(game);
                        }}
                      >
                        ×
                      </span>
                    ) : (
                      saved && (
                        <span className="sdv-heart-badge" title="Na sua lista de desejos" aria-label="Na lista de desejos">
                          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                          </svg>
                        </span>
                      )
                    )}
                  </div>

                  <div className="sdv-tile-bottom">
                    <strong className="sdv-tile-title">{game.title}</strong>
                    <div className="sdv-tile-meta">
                      <span className={`sdv-tile-price ${isFeaturedCheapest && featuredOffer?.isPromo ? 'is-cheapest' : ''}`}>
                        {featuredOffer ? shortPrice(featuredOffer.priceLabel) : 'Ver preço'}
                      </span>
                      {featuredOffer && (
                        <span className="sdv-tile-store-pill" style={{ color: meta.color }}>
                          <StoreBrandIcon storeId={featuredOffer.storeId} storeName={featuredOffer.storeName} size={12} />
                          <span>{featuredOffer.storeName}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {isNovidadesHome && !loading && (
          <div className="sdv-quick-cats-section">
            <div className="sdv-section-head">
              <h3>Explorar por Categoria</h3>
              <button
                type="button"
                className="sdv-see-all-btn"
                onClick={() => {
                  setActiveTab('collections');
                  setHomeZone('quick-cats');
                  setQuickCatIdx(0);
                }}
              >
                Ver Coleções ›
              </button>
            </div>
            <div className="sdv-quick-cats-grid">
              {STORE_CATEGORY_CARDS.map((card, cIdx) => {
                const isNavFocused = homeZone === 'quick-cats' && quickCatIdx === cIdx;
                return (
                  <button
                    key={`qcat-${card.id}`}
                    ref={(el) => {
                      quickCatRefs.current[cIdx] = el;
                    }}
                    type="button"
                    className={`sdv-cat-card ${isNavFocused ? 'selected' : ''}`}
                    style={{ background: card.gradient }}
                    onMouseEnter={() => {
                      setHomeZone('quick-cats');
                      setQuickCatIdx(cIdx);
                    }}
                    onClick={() => {
                      setActiveTab('featured');
                      setSelectedIdx(0);
                      setHomeZone('mosaic');
                      loadCategory(card.id);
                    }}
                  >
                    <span className="sdv-cat-card-icon" style={{ color: card.accent }}>
                      <CategorySvgIcon id={card.id} size={22} />
                    </span>
                    <div className="sdv-cat-card-text">
                      <strong>{card.label}</strong>
                      <small>{card.subtitle}</small>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {promoShelfDeals.length > 0 && !loading && (
          <div className="sdv-promo-shelf">
            <div className="sdv-section-head">
              <h3>Em promoção agora</h3>
              <span>{promoShelfDeals.length} oferta(s)</span>
            </div>
            <StoreCarousel
              slideClassName={`sdv-promo-slide cols-${promoPageSize}`}
              pageSize={promoPageSize}
              activeItemIndex={homeZone === 'promos' ? promoIdx : undefined}
              syncActiveIndex={inputMode !== 'keyboard'}
              resetKey={`promo-${storeView}-${promoPageSize}`}
            >
              {promoShelfDeals.map((game, pIdx) => {
                const { featuredOffer } = resolveDealDisplay(game, storeView);
                const meta = getStoreBrandMeta(featuredOffer?.storeId, featuredOffer?.storeName);
                const isSelected = showFooterHints && homeZone === 'promos' && promoIdx === pIdx;
                return (
                  <button
                    key={`promo-${game.id}-${pIdx}`}
                    ref={(el) => {
                      promoRefs.current[pIdx] = el;
                    }}
                    type="button"
                    className={`sdv-promo-card ${isSelected ? 'selected' : ''}`}
                    onMouseEnter={() => {
                      if (inputMode !== 'keyboard') {
                        setHomeZone('promos');
                        setPromoIdx(pIdx);
                      }
                    }}
                    onClick={() => openDetail(game)}
                  >
                    <div className="sdv-promo-art">
                      <DealCoverImg
                        src={game.coverUrl}
                        fallbackSrc={game.fallbackCoverUrl}
                        steamAppId={game.steamAppId}
                        alt={game.title}
                      />
                      {featuredOffer?.isPromo && (
                        <span className="sdv-discount-badge">-{featuredOffer.discountPercent}%</span>
                      )}
                    </div>
                    <div className="sdv-promo-info">
                      <strong>{game.title}</strong>
                      <small className="sdv-price-with-icon">
                        {featuredOffer && (
                          <span style={{ color: meta.color, display: 'inline-flex' }}>
                            <StoreBrandIcon storeId={featuredOffer.storeId} storeName={featuredOffer.storeName} size={12} />
                          </span>
                        )}
                        {featuredOffer ? shortPrice(featuredOffer.priceLabel) : ''} · {featuredOffer?.storeName}
                      </small>
                    </div>
                  </button>
                );
              })}
            </StoreCarousel>
          </div>
        )}

        {isNovidadesHome && !loading && (
          <div className="sdv-store-cards-section">
            <div className="sdv-section-head">
              <h3>Explorar por Loja</h3>
              <span>Filtro rápido</span>
            </div>
            <div className="sdv-store-cards-grid">
              {STORE_COLLECTION_CARDS.map((sc, sIdx) => {
                const isNavFocused = homeZone === 'stores' && storeCardIdx === sIdx;
                const meta = getStoreBrandMeta(sc.id);
                const count = storeViewCounts[sc.id];
                return (
                  <button
                    key={`sc-${sc.id}`}
                    ref={(el) => {
                      storeCardRefs.current[sIdx] = el;
                    }}
                    type="button"
                    className={`sdv-store-brand-card ${isNavFocused ? 'selected' : ''}`}
                    style={{ background: sc.gradient }}
                    onMouseEnter={() => {
                      setHomeZone('stores');
                      setStoreCardIdx(sIdx);
                    }}
                    onClick={() => {
                      setStoreView(sc.id);
                      setActiveTab('promos');
                      setSelectedIdx(0);
                      setHomeZone('mosaic');
                    }}
                  >
                    <span className="sdv-sbc-icon" style={{ color: meta.color }}>
                      <StoreBrandIcon storeId={sc.id} size={28} />
                    </span>
                    <div className="sdv-sbc-text">
                      <strong>{sc.label}</strong>
                      <small>
                        {count > 0 ? `${count} ofertas carregadas` : sc.subtitle}
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {showFooterHints && (
        <div className="sdv-footer-hints">
          <PromptItem mode={inputMode} action="dpad" label="Navegar (Destaques / Categorias / Lojas)" />
          <PromptItem mode={inputMode} action="prev-tab" label="Abas (L1/R1)" />
          {activeTab === 'wishlist' && (
            <PromptItem mode={inputMode} action="edit" label="Remover da lista" />
          )}
          <PromptItem mode={inputMode} action="confirm" label={homeZone === 'vision' || homeZone === 'category' || homeZone === 'quick-cats' || homeZone === 'stores' ? 'Abrir seleção' : 'Ver detalhes'} />
          <PromptItem mode={inputMode} action="back" label={activeCategory !== 'featured' || activeQuery ? 'Novidades' : 'Voltar'} />
        </div>
      )}
    </section>
  );
};

function isPs4ThemeMode(theme: UITheme): boolean {
  return theme === 'ps4';
}
