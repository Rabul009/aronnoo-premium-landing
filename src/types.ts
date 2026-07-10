export interface Product {
  id: string;
  name: string;
  description?: string;
  price: number;
  compare_price?: number;
  category?: string;
  image_url?: string;
  images?: string[];
  badge?: string;
  stock?: number;
  is_active?: boolean;
  is_featured?: boolean;
  sku?: string;
  rating?: number;
  reviews?: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
}
