import { Game } from '../types';

function dedupe(list: string[], exclude?: string): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const u = (raw || '').trim();
    if (!u || u === exclude || out.includes(u)) continue;
    out.push(u);
  }
  return out;
}

function isLandscapeFriendlyCover(url: string): boolean {
  return (
    Boolean(url) &&
    !url.includes('cdn.cloudflare.steamstatic.com') &&
    !url.includes('library_600x900') &&
    !url.includes('library_capsule') &&
    !url.includes('hero_capsule')
  );
}

/**
 * Landscape artwork (e.g. Steam header.jpg / capsule_616x353) for wide desktop cards.
 */
export function getLandscapeCover(game: Game): string {
  if (game.coverDataUrl) return game.coverDataUrl;
  if (game.coverUrl && isLandscapeFriendlyCover(game.coverUrl)) {
    return game.coverUrl;
  }
  if (game.steamAppId && game.steamAppId > 0) {
    return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/header.jpg`;
  }
  return game.coverUrl || game.heroDataUrl || game.heroUrl || '';
}

export function getLandscapeCoverFallbacks(game: Game, currentSrc: string): string[] {
  return dedupe(
    [
      game.coverUrl || '',
      game.heroDataUrl || '',
      game.heroUrl || '',
      game.steamAppId && game.steamAppId > 0
        ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/header.jpg`
        : '',
      game.steamAppId && game.steamAppId > 0
        ? `https://cdn.akamai.steamstatic.com/steam/apps/${game.steamAppId}/header.jpg`
        : '',
    ],
    currentSrc
  );
}

/**
 * Near-square artwork (hero_capsule ~0.835 ratio, then 2:3 library capsule)
 * for 1:1 console tiles (PS5, PS4, Switch, Xbox).
 */
export function getSquareCover(game: Game): string {
  if (game.coverDataUrl) return game.coverDataUrl;
  if (game.squareCoverUrl && !game.squareCoverUrl.includes('cdn.cloudflare.steamstatic.com')) {
    return game.squareCoverUrl;
  }
  if (game.portraitCoverUrl && !game.portraitCoverUrl.includes('cdn.cloudflare.steamstatic.com')) {
    return game.portraitCoverUrl;
  }
  if (game.steamAppId && game.steamAppId > 0) {
    return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/hero_capsule.jpg`;
  }
  return game.coverUrl || game.heroDataUrl || game.heroUrl || '';
}

export function getSquareCoverFallbacks(game: Game, currentSrc: string): string[] {
  return dedupe(
    [
      game.squareCoverUrl || '',
      game.portraitCoverUrl || '',
      game.steamAppId && game.steamAppId > 0
        ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/hero_capsule.jpg`
        : '',
      game.steamAppId && game.steamAppId > 0
        ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/library_600x900.jpg`
        : '',
      game.coverUrl || '',
      game.steamAppId && game.steamAppId > 0
        ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/header.jpg`
        : '',
      game.heroDataUrl || '',
      game.heroUrl || '',
    ],
    currentSrc
  );
}

/**
 * Vertical 2:3 portrait artwork (library_600x900) for Steam Deck / tall grid cards.
 */
export function getPortraitCover(game: Game): string {
  if (game.coverDataUrl) return game.coverDataUrl;
  if (game.portraitCoverUrl && !game.portraitCoverUrl.includes('cdn.cloudflare.steamstatic.com')) {
    return game.portraitCoverUrl;
  }
  if (game.squareCoverUrl && !game.squareCoverUrl.includes('cdn.cloudflare.steamstatic.com')) {
    return game.squareCoverUrl;
  }
  if (game.steamAppId && game.steamAppId > 0) {
    return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/library_600x900_2x.jpg`;
  }
  return game.coverUrl || game.heroDataUrl || game.heroUrl || '';
}

export function getPortraitCoverFallbacks(game: Game, currentSrc: string): string[] {
  return dedupe(
    [
      game.portraitCoverUrl || '',
      game.squareCoverUrl || '',
      game.steamAppId && game.steamAppId > 0
        ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/library_600x900_2x.jpg`
        : '',
      game.steamAppId && game.steamAppId > 0
        ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/library_600x900.jpg`
        : '',
      game.coverUrl || '',
      game.steamAppId && game.steamAppId > 0
        ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/header.jpg`
        : '',
      game.heroDataUrl || '',
      game.heroUrl || '',
    ],
    currentSrc
  );
}

/**
 * Wide background hero artwork for fullscreen showcase backdrops.
 */
export function getHeroArtwork(game?: Game | null): string {
  if (!game) return '';
  return game.heroDataUrl || game.heroUrl || game.coverUrl || game.coverDataUrl || '';
}
