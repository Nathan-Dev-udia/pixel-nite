import React from 'react';
import { UITheme, WishlistItem } from '../types';

interface WishlistLibraryGridProps {
  theme: UITheme;
  items: WishlistItem[];
  selectedIndex: number;
  checkingPromos: boolean;
  onSelectIndex: (idx: number) => void;
  onOpenInStore: (item: WishlistItem) => void;
  onOpenOfferUrl: (url: string, meta?: { storeId?: string; steamAppId?: number; title?: string }) => void;
  onRemove: (id: string) => void;
  onCheckPromos: () => void;
  onExploreStore: () => void;
}

export const WishlistLibraryGrid: React.FC<WishlistLibraryGridProps> = ({
  theme,
  items,
  selectedIndex,
  checkingPromos,
  onSelectIndex,
  onOpenInStore,
  onOpenOfferUrl,
  onRemove,
  onCheckPromos,
  onExploreStore,
}) => {
  return (
    <div className={`wlg-root wlg-theme-${theme}`}>
      <div className="wlg-header">
        <div className="wlg-summary">
          <strong>{items.length} jogo(s) na Lista de Desejos</strong>
          <span>Você será avisado nas Notificações sempre que um jogo entrar em promoção.</span>
        </div>
        <div className="wlg-head-actions">
          <button
            type="button"
            className="wlg-btn-ghost"
            onClick={onCheckPromos}
            disabled={checkingPromos || items.length === 0}
          >
            {checkingPromos ? 'Verificando...' : '↻ Verificar promoções'}
          </button>
          <button type="button" className="wlg-btn-primary" onClick={onExploreStore}>
            Explorar Loja
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="wlg-empty">
          <div className="wlg-empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          </div>
          <h3>Sua lista de desejos está vazia</h3>
          <p>
            Adicione jogos pela Loja para acompanhar preços e receber alertas automáticos de promoção.
          </p>
          <button
            type="button"
            className="wlg-btn-primary is-focused"
            onClick={onExploreStore}
          >
            Ir para a Loja
          </button>
        </div>
      ) : (
        <div className="wlg-grid">
          {items.map((item, idx) => {
            const selected = idx === selectedIndex;
            const hasPromo = item.isPromo || item.discountPercent > 0;
            const shortPrice = (item.priceLabel || '').split(' (')[0] || 'Ver preço';
            return (
              <article
                key={item.id}
                className={`wlg-card ${selected ? 'selected' : ''} ${hasPromo ? 'is-promo' : ''}`}
                onMouseEnter={() => onSelectIndex(idx)}
                onClick={() => onOpenInStore(item)}
              >
                <div className="wlg-art">
                  {item.coverUrl ? (
                    <img src={item.coverUrl} alt={item.title} loading="lazy" />
                  ) : (
                    <div className="wlg-fallback">{item.title.slice(0, 2).toUpperCase()}</div>
                  )}
                  {hasPromo && (
                    <span className="sdv-discount-badge">-{item.discountPercent}%</span>
                  )}
                  <button
                    type="button"
                    className="wlg-remove-btn"
                    title="Remover da lista de desejos (□)"
                    aria-label={`Remover ${item.title} da lista de desejos`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(item.id);
                    }}
                  >
                    ×
                  </button>
                </div>

                <div className="wlg-body">
                  <strong className="wlg-title" title={item.title}>
                    {item.title}
                  </strong>
                  <div className="wlg-price-row">
                    {hasPromo && item.originalLabel && (
                      <del>{item.originalLabel}</del>
                    )}
                    <span className={`wlg-price ${hasPromo ? 'is-promo' : ''}`}>
                      {shortPrice}
                    </span>
                    {item.storeName && <small>{item.storeName}</small>}
                  </div>
                  <div className="wlg-card-actions">
                    <button
                      type="button"
                      className="wlg-card-btn primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenInStore(item);
                      }}
                    >
                      Detalhes
                    </button>
                    {item.offerUrl && (
                      <button
                        type="button"
                        className="wlg-card-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenOfferUrl(item.offerUrl, {
                          storeId: item.storeName,
                          steamAppId: item.steamAppId,
                          title: item.title,
                        });
                        }}
                      >
                        Oferta ↗
                      </button>
                    )}
                    <button
                      type="button"
                      className="wlg-card-btn danger"
                      title="Remover da lista de desejos (□)"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(item.id);
                      }}
                    >
                      Remover
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
