import { UITheme } from '../types';

export interface ThemeDefinition {
  id: UITheme;
  label: string;
  description: string;
  layout: 'default' | 'grid' | 'ps5' | 'ps4' | 'steamdeck';
}

export const THEMES: ThemeDefinition[] = [
  {
    id: 'pixelnite',
    label: 'Pixelnite (Padrão)',
    description: 'Layout Onda Pixel com barra lateral, destaque hero e grade',
    layout: 'default',
  },
  {
    id: 'ps5',
    label: 'PlayStation 5',
    description: 'Barra superior de ícones e fundo imersivo',
    layout: 'ps5',
  },
  {
    id: 'ps4',
    label: 'PlayStation 4',
    description: 'Faixa horizontal azul clássica estilo XMB',
    layout: 'ps4',
  },
  {
    id: 'steamdeck',
    label: 'Steam Deck',
    description: 'Interface Gaming Mode do SteamOS com barra lateral e páginas de jogo',
    layout: 'steamdeck',
  },
  {
    id: 'xbox',
    label: 'Xbox',
    description: 'Carbono escuro com destaque verde Xbox',
    layout: 'grid',
  },
];

export const THEME_ORDER: UITheme[] = THEMES.map((t) => t.id);

export function getThemeDefinition(id?: string): ThemeDefinition {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}
