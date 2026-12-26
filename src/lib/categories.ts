export const CATEGORIES = [
  'music',
  'food-drink',
  'arts',
  'sports',
  'tech',
  'outdoors',
  'family',
  'community',
  'comedy',
  'business',
] as const

export type Category = (typeof CATEGORIES)[number]
