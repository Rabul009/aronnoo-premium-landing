export const queryKeys = {
  products: {
    all: ["products"] as const,
    list: (filters: Record<string, unknown>) => ["products", "list", filters] as const,
    detail: (productId: string) => ["products", "detail", productId] as const,
  },
  account: {
    all: (userId: string) => ["account", userId] as const,
    orders: (userId: string) => ["account", userId, "orders"] as const,
    order: (userId: string, reference: string) => ["account", userId, "orders", reference] as const,
  },
  admin: {
    all: ["admin"] as const,
    session: ["admin", "session"] as const,
    resource: (resource: string, filters: Record<string, unknown> = {}) =>
      ["admin", resource, filters] as const,
  },
  settings: {
    public: ["settings", "public"] as const,
  },
} as const;
