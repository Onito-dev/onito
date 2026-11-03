export type HeroConfig = {
  mode?: 'products' | 'image' | 'slider';
  layout?: 'classic' | 'reverse' | 'centered';
  title?: string; description?: string; buttonText?: string; buttonUrl?: string;
  productImages?: { url: string; alt: string }[];
  images?: { url: string; alt: string; link?: string }[];
  products?: ({ id: string; slug: string; titleFa: string; coverUrl: string | null } | null)[];
};
