// The five store categories (SHOP-161). Used by the home page category strip
// until it is connected to GET /categories (SHOP-191).
export const STORE_CATEGORIES = ["Vinyl", "Turntables", "Cassettes", "CDs", "Instruments"];

export const categoryPath = (name) => `/category/${encodeURIComponent(name)}`;
