// Starbucks Vietnam menu — reference prices (thousand VND) for Tall 12oz / Grande 16oz / Venti 20oz.
// Source: Starbucks VN menu listings published by AEON Mall (2026). Every price stays editable in the app,
// so the bill can always be matched to the real receipt.
// kind: 'hot' = paper cup, 'iced' = clear cup + straw, 'frap' = dome lid + straw. liq = drink colour for the cup art.
export const SIZES = ['T', 'G', 'V'];
export const SIZE_NAMES = { T: 'Tall', G: 'Grande', V: 'Venti' };

export const MENU = [
  {
    cat: 'espresso',
    items: [
      { id: 'americano', name: 'Caffè Americano', p: [65, 77, 89], kind: 'hot' },
      { id: 'latte', name: 'Caffè Latte', p: [75, 87, 99], kind: 'hot' },
      { id: 'flatwhite', name: 'Flat White', p: [80, 92, 104], kind: 'hot' },
      { id: 'caramelmac', name: 'Caramel Macchiato', p: [85, 97, 109], kind: 'hot' },
      { id: 'asiandolce', name: 'Asian Dolce Latte', p: [80, 92, 104], kind: 'hot' },
      { id: 'hazellatte', name: 'Almondmilk Hazelnut Latte', p: [80, 92, 104], kind: 'hot' },
      { id: 'brewed', name: 'Freshly Brewed Coffee', p: [55, 67, 79], kind: 'hot' },
      { id: 'coldbrew', name: 'Cold Brew', p: [65, 77, 89], kind: 'iced', liq: '#5a3622' },
      { id: 'vscb', name: 'Vanilla Sweet Cream Cold Brew', p: [75, 87, 99], kind: 'iced', liq: '#8a5a3b' },
    ],
  },
  {
    cat: 'frap',
    items: [
      { id: 'coffeefrap', name: 'Coffee Frappuccino', p: [80, 92, 104], kind: 'frap', liq: '#b88a62' },
      { id: 'caramelfrap', name: 'Caramel Frappuccino', p: [90, 102, 114], kind: 'frap', liq: '#c99a5b' },
      { id: 'mochafrap', name: 'Mocha Frappuccino', p: [90, 102, 114], kind: 'frap', liq: '#7a4a32' },
      { id: 'javachip', name: 'Java Chip Frappuccino', p: [100, 112, 124], kind: 'frap', liq: '#6b4230' },
      { id: 'hazelfrap', name: 'Almondmilk Hazelnut Cream Frappuccino', p: [90, 102, 114], kind: 'frap', liq: '#d2b48c' },
      { id: 'mangofrap', name: 'Mango Passion Fruit Frappuccino', p: [80, 92, 104], kind: 'frap', liq: '#f6a93b' },
    ],
  },
  {
    cat: 'tea',
    items: [
      { id: 'matcha', name: 'Pure Matcha Latte', p: [80, 92, 104], kind: 'iced', liq: '#8fbf5a' },
      { id: 'chai', name: 'Chai Tea Latte', p: [75, 87, 99], kind: 'hot' },
      { id: 'grapefruit', name: 'Ruby Grapefruit & Honey Black Tea', p: [75, 87, 99], kind: 'iced', liq: '#e86a5a' },
      { id: 'hibiscus', name: 'Iced Pomegranate Pearls Hibiscus', p: [75, 87, 99], kind: 'iced', liq: '#d6456b' },
      { id: 'strawgreen', name: 'Iced Strawberry Green Tea Lemonade', p: [75, 87, 99], kind: 'iced', liq: '#f08a8a' },
      { id: 'tealemonade', name: 'Iced Tea Lemonade', p: [65, 77, 89], kind: 'iced', liq: '#e0b04a' },
      { id: 'pinkdrink', name: 'Pink Drink', p: [80, 92, 104], kind: 'iced', liq: '#f5a3c0' },
      { id: 'acai', name: 'Strawberry Açaí Lemonade', p: [75, 87, 99], kind: 'iced', liq: '#e0507a' },
      { id: 'mangodragon', name: 'Mango Dragonfruit Lemonade', p: [75, 87, 99], kind: 'iced', liq: '#e0559a' },
      { id: 'hottea', name: 'Earl Grey / English Breakfast Tea', p: [55, 67, 79], kind: 'hot' },
    ],
  },
];

const BY_ID = {};
for (const c of MENU) for (const d of c.items) BY_ID[d.id] = { ...d, cat: c.cat };

export function findDrink(id) {
  return BY_ID[id] || null;
}

export function allDrinkIds() {
  return Object.keys(BY_ID);
}

/** Reference price in thousand VND. */
export function priceK(id, size = 'G') {
  const d = BY_ID[id];
  if (!d) return 0;
  return d.p[Math.max(0, SIZES.indexOf(size))];
}

export function drinkLabel(o) {
  const d = BY_ID[o.drink];
  if (!d) return '';
  return `${d.name} (${SIZE_NAMES[o.size] || 'Grande'})`;
}

/** Cup art style for a chosen drink id ('' = undecided, 'none' = not drinking). */
export function cupStyle(id) {
  if (id === 'none') return { kind: 'none' };
  const d = BY_ID[id];
  if (!d) return { kind: 'hot' };
  return { kind: d.kind, liq: d.liq };
}
