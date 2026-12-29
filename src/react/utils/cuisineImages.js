export const CUISINE_IMAGE_MAP = [
  { keywords: ["biryani", "mughlai", "kebab", "awadhi", "hyderabadi"], url: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=800&q=80" },
  { keywords: ["pizza", "italian", "pasta", "woodfired"], url: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=800&q=80" },
  { keywords: ["burger", "fast food", "fries", "smash", "sandwich", "wrap"], url: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800&q=80" },
  { keywords: ["south indian", "dosa", "idli", "vada", "uttapam", "dakshin"], url: "https://images.unsplash.com/photo-1630383249896-424e482df921?w=800&q=80" },
  { keywords: ["chinese", "asian", "noodles", "hakka", "momos", "wok", "dragon", "manchurian"], url: "https://images.unsplash.com/photo-1585032226651-759b368d7246?w=800&q=80" },
  { keywords: ["thali", "north indian", "homestyle", "paneer", "dal", "rasoi", "curry", "indian"], url: "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=800&q=80" },
  { keywords: ["dessert", "bakery", "cake", "pastry", "waffle", "ice cream", "sweet", "gulab"], url: "https://images.unsplash.com/photo-1551024601-bec78aea704b?w=800&q=80" },
  { keywords: ["cafe", "coffee", "tea", "chai", "latte", "shake", "beverage"], url: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=800&q=80" },
  { keywords: ["healthy", "salad", "bowl", "keto", "protein"], url: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=800&q=80" },
];

export const DEFAULT_FOOD_IMAGE = "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=800&q=80";

export function getCuisineImageUrl(cuisines, name = "") {
  const haystack = `${Array.isArray(cuisines) ? cuisines.join(" ") : String(cuisines || "")} ${String(name || "")}`.toLowerCase();
  for (const entry of CUISINE_IMAGE_MAP) {
    if (entry.keywords.some((kw) => haystack.includes(kw))) {
      return entry.url;
    }
  }
  return DEFAULT_FOOD_IMAGE;
}
