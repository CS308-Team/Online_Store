// SHOP-175: products without is_active (before backend SHOP-228) count as active
export const isActive = (product) => product?.is_active !== false && product?.is_active !== 0;
