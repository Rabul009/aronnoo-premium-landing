export interface ProductImage {
  id: string;
  url: string;
  alt: string;
  isPrimary: boolean;
  order: number;
  key?: string;
  width?: number;
  height?: number;
  size?: number;
  mimeType?: string;
}

export interface Product {
  id: string;
  name: string;
  description?: string;
  price: number;
  compare_price?: number;
  category?: string;
  image_url?: string;
  images?: ProductImage[] | string[];
  badge?: string;
  stock?: number;
  is_active?: boolean;
  is_featured?: boolean;
  sku?: string;
  created_at?: string;
  rating?: number;
  reviews?: number;
  img?: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}
