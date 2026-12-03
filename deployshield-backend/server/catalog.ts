import type { Product } from '../src/types.ts';

export const SHIELDMART_PRODUCTS: Product[] = [
  {
    id: 'prod-kettle-01',
    sku: 'SM-KTL-090',
    name: 'Stal Matte Gooseneck Kettle',
    category: 'Kitchen',
    description:
      'Precision variable-temperature pour-over kettle in matte sage steel with solid walnut handle.',
    priceCents: 14800,
    inStock: 34,
    illustrationKey: 'kettle',
  },
  {
    id: 'prod-lamp-02',
    sku: 'SM-LMP-210',
    name: 'Arbor Architectural Desk Lamp',
    category: 'Workspace',
    description:
      'Anodized forest-green aluminum task lamp with balanced brass pivot joints and warm LED diffuser.',
    priceCents: 18500,
    inStock: 19,
    illustrationKey: 'lamp',
  },
  {
    id: 'prod-keyboard-03',
    sku: 'SM-KBD-075',
    name: 'Field 75 Wireless Keyboard',
    category: 'Electronics',
    description:
      'Tactile 75% mechanical keyboard with linen-olive PBT keycaps, milled aluminum body, and USB-C.',
    priceCents: 22900,
    inStock: 26,
    illustrationKey: 'keyboard',
  },
  {
    id: 'prod-tumbler-04',
    sku: 'SM-TMB-016',
    name: 'Isola Insulated Cork Tumbler',
    category: 'Travel',
    description:
      'Double-wall vacuum stainless travel vessel in dark pine finish with natural Portuguese cork base.',
    priceCents: 4200,
    inStock: 68,
    illustrationKey: 'tumbler',
  },
];

export function findProductById(productId: string): Product | undefined {
  return SHIELDMART_PRODUCTS.find((p) => p.id === productId);
}
