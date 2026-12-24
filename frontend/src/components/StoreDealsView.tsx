import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PromptItem } from './ButtonPrompt';
import { GameDealGroup, InputMode, StoreOffer, UITheme, WishlistItem } from '../types';

export type StoreTab = 'featured' | 'promos' | 'wishlist' | 'search';
type StoreFilter = 'all' | 'steam' | 'nuuvem' | 'other';
type Ps4Section = 'featured' | 'whatshot' | 'promos' | 'steam' | 'nuuvem' | 'other' | 'wishlist' | 'search';

const PS4_NAV_ITEMS: Array<{ id: Ps4Section; label: string; dividerAfter?: boolean }> = [
  { id: 'featured', label: 'Destaques' },
  { id: 'whatshot', label: 'Em Alta' },
  { id: 'promos', label: 'Promoções', dividerAfter: true },
  { id: 'steam', label: 'Steam' },
  { id: 'nuuvem', label: 'Nuuvem' },
  { id: 'other', label: 'Epic / Outras', dividerAfter: true },
  { id: 'wishlist', label: 'Lista de Desejos' },
  { id: 'search', label: 'Buscar' },
];

interface StoreDealsViewProps {
  theme: UITheme;
  inputMode: InputMode;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  wishlist: WishlistItem[];
  initialDetailDeal?: GameDealGroup | null;
  initialTab?: StoreTab;
  onClearInitialDetail?: () => void;
  onSearchDeals: (query: string) => Promise<GameDealGroup[]>;
  onGetFeaturedDeals: () => Promise<GameDealGroup[]>;
  onToggleWishlist: (deal: GameDealGroup) => Promise<void>;
  onOpenOfferUrl: (url: string) => void;
  onBack: () => void;
}

const SUGGESTIONS = ['Elden Ring', 'Cyberpunk 2077', 'Red Dead Redemption 2', 'Resident Evil', 'Hollow Knight'];

const STORE_TABS: Array<{ id: StoreTab; label: string }> = [
  { id: 'featured', label: 'Destaques' },
  { id: 'promos', label: 'Promoções' },
  { id: 'wishlist', label: 'Lista de Desejos' },
  { id: 'search', label: 'Buscar' },
];

const STORE_FILTERS: Array<{ id: StoreFilter; label: string }> = [
  { id: 'all', label: 'Todas as lojas' },
  { id: 'steam', label: 'Steam' },
  { id: 'nuuvem', label: 'Nuuvem' },
  { id: 'other', label: 'Epic / Outras' },
];

function normalizeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function dealMatchesWishlist(deal: GameDealGroup, item: WishlistItem): boolean {
  if (deal.id && item.id && deal.id === item.id) return true;
  if (deal.steamAppId > 0 && item.steamAppId > 0 && deal.steamAppId === item.steamAppId) return true;
  const a = normalizeKey(deal.title);
  const b = normalizeKey(item.title);
  return Boolean(a && b && a === b);
}

function wishlistToDeal(item: WishlistItem): GameDealGroup {
  const offer: StoreOffer = {
    storeId: item.storeName.toLowerCase().includes('nuuvem')
      ? 'nuuvem'
      : item.storeName.toLowerCase().includes('steam')
      ? 'steam'
      : 'other',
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
  return {
    id: item.id,
    title: item.title,
    coverUrl: item.coverUrl,
    heroUrl: item.heroUrl || item.coverUrl,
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

export const StoreDealsView: React.FC<StoreDealsViewProps> = ({
  theme,
  inputMode,
  navHandlerRef,
  wishlist,
  initialDetailDeal,
  initialTab,
  onClearInitialDetail,
  onSearchDeals,
  onGetFeaturedDeals,
  onToggleWishlist,
  onOpenOfferUrl,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<StoreTab>(initialTab || 'featured');
  const [searchOpen, setSearchOpen] = useState(initialTab === 'search');
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [storeFilter, setStoreFilter] = useState<StoreFilter>('all');
  const [deals, setDeals] = useState<GameDealGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  // PS4 Store dedicated state (LOJA.png / whatshot.png / image.png)
  const [ps4Section, setPs4Section] = useState<Ps4Section>('featured');
  const [ps4PaneFocus, setPs4PaneFocus] = useState<'sidebar' | 'content'>('sidebar');
  const [ps4SidebarIdx, setPs4SidebarIdx] = useState(0);
  const [ps4SpotlightIdx, setPs4SpotlightIdx] = useState(0);

  // Product detail state (PS5 detalheproduto.png style)
  const [detailDeal, setDetailDeal] = useState<GameDealGroup | null>(null);
  const [openedExternally, setOpenedExternally] = useState(false);
  const [enrichingDetail, setEnrichingDetail] = useState(false);
  const [detailFocus, setDetailFocus] = useState<'actions' | 'offers'>('actions');
  const [detailActionIdx, setDetailActionIdx] = useState(0);
  const [offerIdx, setOfferIdx] = useState(0);
  const [togglingWishlist, setTogglingWishlist] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const offerRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const offersSectionRef = useRef<HTMLDivElement | null>(null);
  const featuredLoadedRef = useRef(false);
  const enrichedIdsRef = useRef<Set<string>>(new Set());

  const loadFeatured = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    setActiveQuery('');
    try {
      const list = (await onGetFeaturedDeals()) || [];
      setDeals(list);
      setSelectedIdx(0);
    } catch (err) {
      setErrorMsg(`Não foi possível carregar ofertas: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [onGetFeaturedDeals]);

  const runSearch = useCallback(
    async (raw: string) => {
      const q = raw.trim();
      if (!q) {
        setActiveTab('featured');
        await loadFeatured();
        return;
      }
      setLoading(true);
      setErrorMsg('');
      setActiveQuery(q);
      setActiveTab('search');
      setSearchOpen(true);
      try {
        const list = (await onSearchDeals(q)) || [];
        setDeals(list);
        setSelectedIdx(0);
      } catch (err) {
        setErrorMsg(`Erro ao buscar preços: ${String(err)}`);
      } finally {
        setLoading(false);
      }
    },
    [loadFeatured, onSearchDeals]
  );

  useEffect(() => {
    if (!featuredLoadedRef.current) {
      featuredLoadedRef.current = true;
      loadFeatured();
    }
  }, [loadFeatured]);

  const enrichDetailOffers = useCallback(
    async (deal: GameDealGroup, force = false) => {
      if (!force && (enrichedIdsRef.current.has(deal.id) || deal.offers.length >= 2)) {
        return;
      }
      enrichedIdsRef.current.add(deal.id);
      setEnrichingDetail(true);
      try {
        const results = (await onSearchDeals(deal.title)) || [];
        const normTarget = normalizeKey(deal.title);
        const match =
          results.find((r) => deal.steamAppId > 0 && r.steamAppId === deal.steamAppId) ||
          results.find((r) => normalizeKey(r.title) === normTarget) ||
          results[0];
        if (match && match.offers.length > 0) {
          setDetailDeal((prev) => {
            if (!prev || prev.id !== deal.id) return prev;
            const merged = new Map<string, StoreOffer>();
            for (const o of [...prev.offers, ...match.offers]) {
              const key = o.storeId || o.storeName.toLowerCase();
              const existing = merged.get(key);
              if (!existing) {
                merged.set(key, o);
              } else if (existing.isEstimatedBrl && !o.isEstimatedBrl) {
                merged.set(key, o);
              } else if (existing.isEstimatedBrl === o.isEstimatedBrl && o.priceBrl < existing.priceBrl) {
                merged.set(key, o);
              }
            }
            const offers = Array.from(merged.values()).sort((a, b) => a.priceBrl - b.priceBrl);
            const maxDisc = offers.reduce((m, o) => Math.max(m, o.discountPercent || 0), 0);
            return {
              ...prev,
              coverUrl: prev.coverUrl || match.coverUrl,
              heroUrl: prev.heroUrl || match.heroUrl || match.coverUrl,
              steamAppId: prev.steamAppId || match.steamAppId,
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
        // silent fallback to existing offer(s)
      } finally {
        setEnrichingDetail(false);
      }
    },
    [onSearchDeals]
  );

  const openDetail = useCallback(
    (deal: GameDealGroup, fromExternal = false) => {
      setDetailDeal(deal);
      setOpenedExternally(fromExternal);
      setDetailFocus('actions');
      setDetailActionIdx(0);
      setOfferIdx(0);
      if (deal.offers.length < 2) {
        enrichDetailOffers(deal);
      }
    },
    [enrichDetailOffers]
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

  const visibleDeals = useMemo(() => {
    const base = activeTab === 'wishlist' ? wishlistDeals : deals;
    return base.filter((g) => {
      if (activeTab === 'promos' && !g.hasDiscount) return false;
      if (storeFilter === 'steam') return g.offers.some((o) => o.storeId === 'steam');
      if (storeFilter === 'nuuvem') return g.offers.some((o) => o.storeId === 'nuuvem');
      if (storeFilter === 'other') {
        return g.offers.some((o) => o.storeId !== 'steam' && o.storeId !== 'nuuvem');
      }
      return true;
    });
  }, [activeTab, deals, storeFilter, wishlistDeals]);

  const promoShelfDeals = useMemo(() => {
    if (activeTab !== 'featured' || activeQuery) return [];
    return deals.filter((g) => g.hasDiscount).slice(0, 10);
  }, [activeQuery, activeTab, deals]);

  const ps4VisibleDeals = useMemo(() => {
    if (ps4Section === 'wishlist') return wishlistDeals;
    if (ps4Section === 'promos') return deals.filter((g) => g.hasDiscount);
    if (ps4Section === 'steam') return deals.filter((g) => g.offers.some((o) => o.storeId === 'steam'));
    if (ps4Section === 'nuuvem') return deals.filter((g) => g.offers.some((o) => o.storeId === 'nuuvem'));
    if (ps4Section === 'other') {
      return deals.filter((g) => g.offers.some((o) => o.storeId !== 'steam' && o.storeId !== 'nuuvem'));
    }
    return deals;
  }, [deals, ps4Section, wishlistDeals]);

  const ps4SpotlightDeals = useMemo(() => {
    const discounted = deals.filter((g) => g.hasDiscount);
    const pool = discounted.length > 0 ? discounted : deals;
    return pool.slice(0, 6);
  }, [deals]);

  const activePs4List = ps4VisibleDeals;
  const isPs4Theme = theme === 'ps4';

  const selectPs4Section = useCallback((sec: Ps4Section, focusContent = false) => {
    setPs4Section(sec);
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
      if (selectedIdx >= activePs4List.length) {
        setSelectedIdx(Math.max(0, activePs4List.length - 1));
      }
      if (ps4SpotlightIdx >= ps4SpotlightDeals.length) {
        setPs4SpotlightIdx(Math.max(0, ps4SpotlightDeals.length - 1));
      }
    }
  }, [activePs4List.length, detailDeal, isPs4Theme, ps4SpotlightDeals.length, ps4SpotlightIdx, selectedIdx]);

  useEffect(() => {
    if (selectedIdx >= visibleDeals.length) {
      setSelectedIdx(Math.max(0, visibleDeals.length - 1));
    }
  }, [selectedIdx, visibleDeals.length]);

  useEffect(() => {
    if (!detailDeal) {
      tileRefs.current[selectedIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [detailDeal, selectedIdx]);

  useEffect(() => {
    if (detailDeal && detailFocus === 'offers') {
      offerRefs.current[offerIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [detailDeal, detailFocus, offerIdx]);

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
    visibleDeals,
    selectedIdx,
    detailDeal,
    detailFocus,
    detailActionIdx,
    offerIdx,
    isPs4Theme,
    ps4Section,
    ps4PaneFocus,
    ps4SidebarIdx,
    ps4SpotlightIdx,
    ps4SpotlightDeals,
    activePs4List,
    selectPs4Section,
    closeDetail,
    onBack,
    onOpenOfferUrl,
    openDetail,
    handleToggleWishlistClick,
    enrichDetailOffers,
  });
  stateRef.current = {
    activeTab,
    visibleDeals,
    selectedIdx,
    detailDeal,
    detailFocus,
    detailActionIdx,
    offerIdx,
    isPs4Theme,
    ps4Section,
    ps4PaneFocus,
    ps4SidebarIdx,
    ps4SpotlightIdx,
    ps4SpotlightDeals,
    activePs4List,
    selectPs4Section,
    closeDetail,
    onBack,
    onOpenOfferUrl,
    openDetail,
    handleToggleWishlistClick,
    enrichDetailOffers,
  };

  useEffect(() => {
    if (!navHandlerRef) return;
    navHandlerRef.current = (action: string) => {
      const st = stateRef.current;

      // Product Detail navigation (detalheproduto.png)
      if (st.detailDeal) {
        const offers = st.detailDeal.offers || [];
        if (action === 'back') {
          st.closeDetail();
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
              const best = offers[0];
              if (best?.url) st.onOpenOfferUrl(best.url);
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

        // Offers strip focus
        if (action === 'up') {
          if (st.offerIdx === 0) {
            setDetailFocus('actions');
          } else {
            setOfferIdx((i) => Math.max(0, i - 1));
          }
        } else if (action === 'down' && offers.length > 0) {
          setOfferIdx((i) => Math.min(offers.length - 1, i + 1));
        } else if (action === 'confirm' && offers[st.offerIdx]?.url) {
          st.onOpenOfferUrl(offers[st.offerIdx].url);
        }
        return;
      }

      // PS4 Store sidebar + stage navigation (LOJA.png / whatshot.png / image.png)
      if (st.isPs4Theme) {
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
            if (st.ps4Section === 'search') {
              inputRef.current?.focus();
            }
            setPs4PaneFocus('content');
          }
          return;
        }

        // content pane
        if (action === 'back') {
          setPs4PaneFocus('sidebar');
          return;
        }
        if (st.ps4Section === 'featured') {
          const sCount = st.ps4SpotlightDeals.length;
          if (action === 'left') {
            if (st.ps4SpotlightIdx > 0) {
              setPs4SpotlightIdx((i) => i - 1);
            } else {
              setPs4PaneFocus('sidebar');
            }
          } else if ((action === 'right' || action === 'down') && sCount > 0) {
            setPs4SpotlightIdx((i) => Math.min(sCount - 1, i + 1));
          } else if (action === 'up' && sCount > 0) {
            setPs4SpotlightIdx((i) => Math.max(0, i - 1));
          } else if (action === 'confirm' && st.ps4SpotlightDeals[st.ps4SpotlightIdx]) {
            st.openDetail(st.ps4SpotlightDeals[st.ps4SpotlightIdx]);
          }
          return;
        }

        const count = st.activePs4List.length;
        if (count === 0) {
          if (action === 'left') setPs4PaneFocus('sidebar');
          return;
        }
        const cols = st.ps4Section === 'whatshot' ? 3 : 4;
        if (action === 'left') {
          if (st.selectedIdx % cols === 0) {
            setPs4PaneFocus('sidebar');
          } else {
            setSelectedIdx((i) => Math.max(0, i - 1));
          }
        } else if (action === 'right') {
          setSelectedIdx((i) => Math.min(count - 1, i + 1));
        } else if (action === 'down') {
          setSelectedIdx((i) => Math.min(count - 1, i + cols));
        } else if (action === 'up') {
          setSelectedIdx((i) => Math.max(0, i - cols));
        } else if (action === 'confirm') {
          const chosen = st.activePs4List[st.selectedIdx];
          if (chosen) st.openDetail(chosen);
        }
        return;
      }

      // Store Home / Mosaic navigation (PS5 loja.png)
      if (action === 'back') {
        st.onBack();
        return;
      }
      if (action === 'prev-tab' || action === 'next-tab') {
        const order = STORE_TABS.map((t) => t.id);
        const curIdx = order.indexOf(st.activeTab);
        const nextIdx =
          action === 'next-tab'
            ? (curIdx + 1) % order.length
            : (curIdx - 1 + order.length) % order.length;
        const nextTab = order[nextIdx];
        setActiveTab(nextTab);
        setSelectedIdx(0);
        if (nextTab === 'search') {
          setSearchOpen(true);
        }
        return;
      }

      const count = st.visibleDeals.length;
      if (count === 0) return;
      const stepRow = st.activeTab === 'wishlist' ? 4 : 3;

      if (action === 'right') {
        setSelectedIdx((i) => Math.min(count - 1, i + 1));
      } else if (action === 'left') {
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (action === 'down') {
        setSelectedIdx((i) => Math.min(count - 1, i + stepRow));
      } else if (action === 'up') {
        setSelectedIdx((i) => Math.max(0, i - stepRow));
      } else if (action === 'confirm') {
        const chosen = st.visibleDeals[st.selectedIdx];
        if (chosen) st.openDetail(chosen);
      }
    };
    return () => {
      navHandlerRef.current = null;
    };
  }, [navHandlerRef]);

  // ── PRODUCT DETAIL VIEW (PS5 detalheproduto.png style) ──
  if (detailDeal) {
    const wishlisted = isWishlisted(detailDeal);
    const bestOffer = detailDeal.offers[0] || null;
    const heroImg = detailDeal.heroUrl || detailDeal.coverUrl;
    const hasSavings = detailDeal.hasDiscount && detailDeal.maxDiscountPercent > 0;

    return (
      <section className={`sdv-root sdv-product-root sdv-theme-${theme}`} aria-label={detailDeal.title}>
        <div className="sdv-product-backdrop" aria-hidden="true">
          {heroImg && <img src={heroImg} alt="" />}
          <div className="sdv-product-scrim" />
        </div>

        <div className="sdv-product-scroll">
          <div className="sdv-product-topbar">
            <button type="button" className="sdv-back-pill" onClick={closeDetail}>
              <span aria-hidden="true">←</span>
              <span>Voltar</span>
            </button>
            <div className="sdv-product-mini-brand">
              {detailDeal.coverUrl && (
                <img src={detailDeal.coverUrl} alt="" className="sdv-product-mini-cover" />
              )}
              <span>{detailDeal.title}</span>
            </div>
          </div>

          <div className="sdv-product-hero">
            <div className="sdv-product-left">
              <div className="sdv-product-badges">
                <span className="sdv-edition-pill">
                  Melhor oferta · {detailDeal.bestStoreName}
                </span>
                {hasSavings && (
                  <span className="sdv-discount-badge">-{detailDeal.maxDiscountPercent}%</span>
                )}
              </div>

              <h1 className="sdv-product-title">{detailDeal.title}</h1>

              <div className="sdv-product-subtitle">
                {bestOffer?.isPromo && bestOffer.originalPriceBrl > bestOffer.priceBrl && (
                  <del className="sdv-product-orig">{bestOffer.originalLabel}</del>
                )}
                <span>
                  {enrichingDetail
                    ? 'Comparando preços em Steam, Nuuvem, Epic, GOG e outras lojas...'
                    : `${detailDeal.offers.length} loja${detailDeal.offers.length === 1 ? '' : 's'} comparada${detailDeal.offers.length === 1 ? '' : 's'}`}
                </span>
              </div>

              <div className="sdv-product-actions">
                <button
                  type="button"
                  className={`sdv-price-cta ${detailFocus === 'actions' && detailActionIdx === 0 ? 'is-focused' : ''}`}
                  onMouseEnter={() => {
                    setDetailFocus('actions');
                    setDetailActionIdx(0);
                  }}
                  onClick={() => {
                    if (bestOffer?.url) onOpenOfferUrl(bestOffer.url);
                  }}
                  disabled={!bestOffer?.url}
                >
                  {shortPrice(detailDeal.bestPriceLabel)}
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
                  title={wishlisted ? 'Remover da lista de desejos' : 'Adicionar à lista de desejos'}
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
              <div className="sdv-pic-row">
                <span>Menor preço</span>
                <strong>{shortPrice(detailDeal.bestPriceLabel)}</strong>
              </div>
              <div className="sdv-pic-row">
                <span>Melhor loja</span>
                <strong>{detailDeal.bestStoreName}</strong>
              </div>
              <div className="sdv-pic-row">
                <span>Lojas</span>
                <strong>{detailDeal.offers.length}</strong>
              </div>
              {hasSavings && (
                <div className="sdv-pic-row highlight">
                  <span>Desconto máx.</span>
                  <strong>-{detailDeal.maxDiscountPercent}%</strong>
                </div>
              )}
              <small>
                Preços Steam/Nuuvem em BRL oficial. Lojas internacionais exibem conversão aproximada USD → BRL.
              </small>
            </aside>
          </div>

          <div ref={offersSectionRef} className="sdv-product-offers">
            <div className="sdv-product-offers-head">
              <h3>Comparação entre lojas</h3>
              <button
                type="button"
                className="sdv-refresh-inline"
                onClick={() => enrichDetailOffers(detailDeal, true)}
                disabled={enrichingDetail}
              >
                {enrichingDetail ? 'Atualizando...' : '↻ Atualizar ofertas'}
              </button>
            </div>

            <div className="sdv-offers-grid">
              {detailDeal.offers.map((off, idx) => {
                const isBest = idx === 0;
                const isFocused = detailFocus === 'offers' && idx === offerIdx;
                return (
                  <button
                    key={`${off.storeId}-${off.url}-${idx}`}
                    ref={(el) => {
                      offerRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`sdv-offer-card ${isBest ? 'is-best' : ''} ${isFocused ? 'focused' : ''}`}
                    onMouseEnter={() => {
                      setDetailFocus('offers');
                      setOfferIdx(idx);
                    }}
                    onClick={() => onOpenOfferUrl(off.url)}
                  >
                    <div className="sdv-offer-left">
                      <div className="sdv-offer-store-row">
                        <strong>{off.storeName}</strong>
                        {isBest && <span className="sdv-best-tag">Menor preço</span>}
                        {off.isPromo && (
                          <span className="sdv-discount-badge">-{off.discountPercent}%</span>
                        )}
                      </div>
                      <small>
                        {off.isEstimatedBrl
                          ? 'Internacional (aprox. USD → BRL)'
                          : 'Preço oficial Brasil (BRL)'}
                      </small>
                    </div>
                    <div className="sdv-offer-right">
                      {off.isPromo && off.originalPriceBrl > off.priceBrl && (
                        <del>{off.originalLabel}</del>
                      )}
                      <strong className={off.isPromo ? 'is-promo' : ''}>{off.priceLabel}</strong>
                      <span className="sdv-offer-cta">Abrir oferta ↗</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="sdv-footer-hints">
          <PromptItem mode={inputMode} action="dpad" label="Navegar" />
          <PromptItem
            mode={inputMode}
            action="confirm"
            label={
              detailFocus === 'offers'
                ? 'Abrir oferta'
                : detailActionIdx === 1
                ? wishlisted
                  ? 'Remover da lista'
                  : 'Adicionar à lista'
                : 'Selecionar'
            }
          />
          <PromptItem mode={inputMode} action="back" label="Voltar" />
        </div>
      </section>
    );
  }

  // ── PS4 STORE VIEW (arqu/ps4/LOJA.png, whatshot.png, image.png) ──
  if (isPs4Theme) {
    const spotlight = ps4SpotlightDeals[ps4SpotlightIdx] || ps4SpotlightDeals[0] || null;
    const ps4SectionLabel =
      PS4_NAV_ITEMS.find((it) => it.id === ps4Section)?.label || 'Loja';

    return (
      <section className="sdv-root ps4-store-root sdv-theme-ps4" aria-label="Loja Pixelnite PS4">
        <header className="ps4-store-topbar">
          <div className="ps4-store-brand">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M18 6h-2c0-2.21-1.79-4-4-4S8 3.79 8 6H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6-2c1.1 0 2 .9 2 2h-4c0-1.1.9-2 2-2zm0 9c-2.21 0-4-1.79-4-4h2c0 1.1.9 2 2 2s2-.9 2-2h2c0 2.21-1.79 4-4 4z" />
            </svg>
            <span>Loja Pixelnite</span>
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
            onClick={() => (activeQuery ? runSearch(activeQuery) : loadFeatured())}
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
                    <span>{item.label}</span>
                    {item.id === 'wishlist' && wishlist.length > 0 && (
                      <small>{wishlist.length}</small>
                    )}
                  </button>
                  {item.dividerAfter && <div className="ps4-store-divider" aria-hidden="true" />}
                </React.Fragment>
              );
            })}
          </aside>

          <main className="ps4-store-stage">
            {errorMsg && <div className="sdv-error">{errorMsg}</div>}

            {ps4Section === 'featured' && (
              <div className="ps4-store-featured">
                {loading && !spotlight ? (
                  <div className="sdv-empty sdv-empty-tall">
                    <div className="update-spinner" />
                    <span>Carregando destaques...</span>
                  </div>
                ) : spotlight ? (
                  <>
                    <div
                      className={`ps4-store-spotlight ${ps4PaneFocus === 'content' ? 'focused' : ''}`}
                      onClick={() => openDetail(spotlight)}
                    >
                      {(spotlight.heroUrl || spotlight.coverUrl) && (
                        <img
                          src={spotlight.heroUrl || spotlight.coverUrl}
                          alt={spotlight.title}
                        />
                      )}
                      <div className="ps4-store-spotlight-scrim" />
                      <div className="ps4-store-spotlight-content">
                        {spotlight.hasDiscount && (
                          <div className="ps4-store-spotlight-ribbon">
                            -{spotlight.maxDiscountPercent}% · {spotlight.bestStoreName}
                          </div>
                        )}
                        <h1>{spotlight.title}</h1>
                        <p>
                          Menor preço encontrado: <strong>{shortPrice(spotlight.bestPriceLabel)}</strong>{' '}
                          na loja {spotlight.bestStoreName}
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
                            Ver ofertas · {shortPrice(spotlight.bestPriceLabel)}
                          </button>
                          <button
                            type="button"
                            className={`ps4-store-cta secondary ${
                              isWishlisted(spotlight) ? 'saved' : ''
                            }`}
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
                        <button
                          type="button"
                          onClick={() => selectPs4Section('whatshot', true)}
                        >
                          VER TODOS ›
                        </button>
                      </div>
                      <div className="ps4-store-mini-row">
                        {deals.slice(0, 5).map((game) => (
                          <button
                            key={`ps4-mini-${game.id}`}
                            type="button"
                            className="ps4-store-tile"
                            onClick={() => openDetail(game)}
                          >
                            {game.coverUrl ? (
                              <img src={game.coverUrl} alt={game.title} loading="lazy" />
                            ) : (
                              <div className="sdv-tile-fallback">
                                <span>{game.title.slice(0, 2).toUpperCase()}</span>
                              </div>
                            )}
                            {game.hasDiscount && (
                              <div className="ps4-store-ribbon">
                                -{game.maxDiscountPercent}% · {game.bestStoreName}
                              </div>
                            )}
                            <div className="ps4-store-tile-footer">
                              <strong>{game.title}</strong>
                              <span>{shortPrice(game.bestPriceLabel)}</span>
                            </div>
                          </button>
                        ))}
                      </div>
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
                            loadFeatured();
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
                  <small>{activePs4List.length} JOGO(S) ›</small>
                </div>

                {loading ? (
                  <div className="sdv-empty sdv-empty-tall">
                    <div className="update-spinner" />
                    <span>Consultando preços nas lojas...</span>
                  </div>
                ) : activePs4List.length === 0 ? (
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
                    {activePs4List.map((game, idx) => {
                      const isSelected = ps4PaneFocus === 'content' && idx === selectedIdx;
                      const isLarge = ps4Section === 'whatshot' && idx === 0;
                      const saved = isWishlisted(game);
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
                          {game.coverUrl ? (
                            <img src={game.coverUrl} alt={game.title} loading="lazy" />
                          ) : (
                            <div className="sdv-tile-fallback">
                              <span>{game.title.slice(0, 2).toUpperCase()}</span>
                            </div>
                          )}
                          {game.hasDiscount && (
                            <div className="ps4-store-ribbon">
                              -{game.maxDiscountPercent}% · {game.bestStoreName}
                            </div>
                          )}
                          {saved && (
                            <span className="ps4-store-heart" title="Na lista de desejos">
                              ♥
                            </span>
                          )}
                          <div className="ps4-store-tile-footer">
                            <strong>{game.title}</strong>
                            <span>
                              {shortPrice(game.bestPriceLabel)}
                              {!game.hasDiscount && ` · ${game.bestStoreName}`}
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

        <div className="sdv-footer-hints">
          <PromptItem mode={inputMode} action="dpad" label="Navegar" />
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
      </section>
    );
  }

  // ── STORE HOME / MOSAIC VIEW (PS5 loja.png style) ──
  const showMosaic = activeTab !== 'wishlist' && visibleDeals.length >= 3;

  return (
    <section className={`sdv-root sdv-ps5-store sdv-theme-${theme}`} aria-label="Loja Pixelnite">
      <header className="sdv-store-header">
        <div className="sdv-store-brand-row">
          <div className="sdv-store-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <path d="M3 6h18" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
          </div>
          <div className="sdv-store-titles">
            <h2>Loja Pixelnite</h2>
            <span>
              {activeQuery
                ? `Resultados para "${activeQuery}"`
                : 'Compare preços em Steam, Nuuvem, Epic, GOG e mais'}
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
            onClick={() => (activeQuery ? runSearch(activeQuery) : loadFeatured())}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
        </div>
      </header>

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
              placeholder="Buscar jogo (ex.: Elden Ring, Cyberpunk, FC 25)..."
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
                  loadFeatured();
                }}
              >
                Limpar
              </button>
            )}
          </form>

          <div className="sdv-filters-row">
            <div className="sdv-filter-chips">
              {STORE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`sdv-chip ${storeFilter === f.id ? 'active' : ''}`}
                  onClick={() => {
                    setStoreFilter(f.id);
                    setSelectedIdx(0);
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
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
        </div>
      )}

      {errorMsg && <div className="sdv-error">{errorMsg}</div>}

      <div className="sdv-catalog-scroll">
        <div className="sdv-section-head">
          <h3>
            {activeTab === 'wishlist'
              ? 'Sua Lista de Desejos'
              : activeTab === 'promos'
              ? 'Promoções em destaque'
              : activeQuery
              ? `Resultados para "${activeQuery}"`
              : 'Em destaque'}
          </h3>
          <span>{visibleDeals.length} jogo(s)</span>
        </div>

        {loading ? (
          <div className="sdv-empty sdv-empty-tall">
            <div className="update-spinner" />
            <span>Consultando preços nas lojas...</span>
          </div>
        ) : visibleDeals.length === 0 ? (
          <div className="sdv-empty sdv-empty-tall">
            <strong>
              {activeTab === 'wishlist'
                ? 'Sua lista de desejos está vazia'
                : 'Nenhum jogo encontrado'}
            </strong>
            <span>
              {activeTab === 'wishlist'
                ? 'Abra qualquer jogo na Loja e pressione "Lista de Desejos" para receber avisos quando entrar em promoção.'
                : 'Tente buscar outro nome ou mude o filtro de loja.'}
            </span>
            {activeTab === 'wishlist' && (
              <button
                type="button"
                className="sdv-search-btn"
                onClick={() => setActiveTab('featured')}
              >
                Explorar Destaques
              </button>
            )}
          </div>
        ) : (
          <div className={showMosaic ? 'sdv-mosaic-grid' : 'sdv-square-grid'}>
            {visibleDeals.map((game, idx) => {
              const isSelected = idx === selectedIdx;
              const isLarge = showMosaic && idx % 3 === 0;
              const saved = isWishlisted(game);
              return (
                <button
                  key={`${game.id}-${idx}`}
                  ref={(el) => {
                    tileRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`sdv-tile ${isLarge ? 'is-large' : 'is-small'} ${isSelected ? 'selected' : ''}`}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => openDetail(game)}
                >
                  {game.coverUrl ? (
                    <img src={game.coverUrl} alt={game.title} loading="lazy" />
                  ) : (
                    <div className="sdv-tile-fallback">
                      <span>{game.title.slice(0, 2).toUpperCase()}</span>
                    </div>
                  )}
                  <div className="sdv-tile-scrim" />

                  <div className="sdv-tile-top">
                    {game.hasDiscount ? (
                      <span className="sdv-discount-badge">-{game.maxDiscountPercent}%</span>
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
                      <span className="sdv-tile-price">{shortPrice(game.bestPriceLabel)}</span>
                      <span className="sdv-tile-store">{game.bestStoreName}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {promoShelfDeals.length > 0 && !loading && (
          <div className="sdv-promo-shelf">
            <div className="sdv-section-head">
              <h3>Em promoção agora</h3>
              <span>{promoShelfDeals.length} oferta(s)</span>
            </div>
            <div className="sdv-promo-row">
              {promoShelfDeals.map((game) => (
                <button
                  key={`promo-${game.id}`}
                  type="button"
                  className="sdv-promo-card"
                  onClick={() => openDetail(game)}
                >
                  <div className="sdv-promo-art">
                    {game.coverUrl ? (
                      <img src={game.coverUrl} alt={game.title} loading="lazy" />
                    ) : (
                      <span>{game.title.slice(0, 2).toUpperCase()}</span>
                    )}
                    <span className="sdv-discount-badge">-{game.maxDiscountPercent}%</span>
                  </div>
                  <div className="sdv-promo-info">
                    <strong>{game.title}</strong>
                    <small>
                      {shortPrice(game.bestPriceLabel)} · {game.bestStoreName}
                    </small>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="sdv-footer-hints">
        <PromptItem mode={inputMode} action="dpad" label="Navegar" />
        <PromptItem mode={inputMode} action="prev-tab" label="Abas" />
        <PromptItem mode={inputMode} action="confirm" label="Ver detalhes" />
        <PromptItem mode={inputMode} action="back" label="Voltar" />
      </div>
    </section>
  );
};
