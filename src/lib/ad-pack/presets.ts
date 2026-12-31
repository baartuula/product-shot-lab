import type { AdFormatId, AdFormatSpec, AdProductPreset } from './types.ts';

export const AD_FORMATS: AdFormatSpec[] = [
  {
    id: '1:1',
    label: '1:1 Feed square',
    channel: 'Meta / IG Feed',
    width: 1080,
    height: 1080,
    safeInsetTop: 56,
    safeInsetBottom: 56,
    safeInsetSide: 56,
    preferredZone: 'top-left',
  },
  {
    id: '4:5',
    label: '4:5 Feed portrait',
    channel: 'Meta / IG Feed',
    width: 1080,
    height: 1350,
    safeInsetTop: 64,
    safeInsetBottom: 64,
    safeInsetSide: 56,
    preferredZone: 'top-bar',
  },
  {
    id: '9:16',
    label: '9:16 Stories / Reels',
    channel: 'IG Stories / Reels',
    width: 1080,
    height: 1920,
    safeInsetTop: 250,
    safeInsetBottom: 320,
    safeInsetSide: 56,
    preferredZone: 'top-bar',
  },
];

export const AD_FORMAT_MAP: Record<AdFormatId, AdFormatSpec> = {
  '1:1': AD_FORMATS[0]!,
  '4:5': AD_FORMATS[1]!,
  '9:16': AD_FORMATS[2]!,
};

/**
 * Three ready-made products from src/assets/work/.
 * Credits and seconds match src/data/work.ts verbatim.
 */
export const AD_PRODUCT_PRESETS: AdProductPreset[] = [
  {
    id: 'coffee',
    name: 'Ground coffee',
    namePl: 'Kawa mielona',
    assetFile: 'src/assets/work/coffee-ad.jpg',
    sourceWidth: 1440,
    sourceHeight: 1440,
    productBox: { x: 0.43, y: 0.11, width: 0.43, height: 0.72 },
    backdropHex: '#5a4637',
    zoneTones: {
      'top-left': '#7c6b5c',
      'top-bar': '#7a6858',
      'bottom-bar': '#573d29',
      'bottom-left': '#5d422d',
    },
    baseCredits: 8.31,
    baseSeconds: 30.4,
    defaultBenefitEn: 'Bright citrus and maple notes, ready for your morning pour-over',
    defaultBenefitPl: 'Jasne nuty cytrusow i klonu, gotowe na poranny przelew',
    proofFactEn: 'Allegro Colombia light roast, 340 g bag',
    proofFactPl: 'Allegro Colombia jasne palenie, paczka 340 g',
    painHookEn: 'Flat, bitter morning coffee?',
    painHookPl: 'Plaska, gorzka kawa o poranku?',
    outcomeHookEn: 'A bright cup in three minutes.',
    outcomeHookPl: 'Jasna, czysta kawa w trzy minuty.',
    proofHookEn: 'Single-origin Colombia, light roast.',
    proofHookPl: 'Kolumbia single-origin, jasne palenie.',
    ctaEn: {
      pain: 'Switch your roast',
      outcome: 'Shop light roast',
      proof: 'See the 340 g bag',
    },
    ctaPl: {
      pain: 'Zmien poranna kawe',
      outcome: 'Sprawdz jasne palenie',
      proof: 'Zobacz paczke 340 g',
    },
  },
  {
    id: 'oil',
    name: 'Eucalyptus oil',
    namePl: 'Olejek eukaliptusowy',
    assetFile: 'src/assets/work/oil-ad.jpg',
    sourceWidth: 912,
    sourceHeight: 1620,
    productBox: { x: 0.28, y: 0.11, width: 0.52, height: 0.75 },
    backdropHex: '#7d8a7e',
    zoneTones: {
      'top-left': '#7e8a7f',
      'top-bar': '#828e83',
      'bottom-bar': '#cfc7be',
      'bottom-left': '#cbc3ba',
    },
    baseCredits: 8.43,
    baseSeconds: 30.9,
    defaultBenefitEn: '100% pure steam-distilled eucalyptus for clear evening air',
    defaultBenefitPl: '100% czysty olejek eukaliptusowy dla swiezego powietrza wieczorem',
    proofFactEn: '59 ml amber glass bottle, single ingredient',
    proofFactPl: 'Buteleczka 59 ml z ciemnego szkla, jeden skladnik',
    painHookEn: 'Stuffy room after a long day?',
    painHookPl: 'Duszne powietrze po calym dniu?',
    outcomeHookEn: 'Crisp eucalyptus in two drops.',
    outcomeHookPl: 'Swiezy eukaliptus w dwoch kroplach.',
    proofHookEn: '100% pure oil, nothing added.',
    proofHookPl: '100% czysty olejek, bez dodatkow.',
    ctaEn: {
      pain: 'Clear the room',
      outcome: 'Try 59 ml bottle',
      proof: 'Read the label',
    },
    ctaPl: {
      pain: 'Odswiez pokoj',
      outcome: 'Wybierz butelke 59 ml',
      proof: 'Sprawdz sklad',
    },
  },
  {
    id: 'lamp',
    name: 'Brass desk lamp',
    namePl: 'Mosiezna lampka biurkowa',
    assetFile: 'src/assets/work/lamp-ad.jpg',
    sourceWidth: 1440,
    sourceHeight: 1440,
    productBox: { x: 0.26, y: 0.14, width: 0.48, height: 0.76 },
    backdropHex: '#25352d',
    zoneTones: {
      'top-left': '#283930',
      'top-bar': '#25352d',
      'bottom-bar': '#6e4e35',
      'bottom-left': '#65462f',
    },
    baseCredits: 8.81,
    baseSeconds: 32.2,
    defaultBenefitEn: 'Warm focused desk light with a built-in wireless charging pad',
    defaultBenefitPl: 'Cieple swiatlo na biurko z wbudowana ladowarka indukcyjna',
    proofFactEn: 'Brushed brass finish with integrated Qi base',
    proofFactPl: 'Szczotkowany mosiadz z wbudowana baza Qi',
    painHookEn: 'Harsh glare and tangled cables?',
    painHookPl: 'Ostre swiatlo i platanina kabli?',
    outcomeHookEn: 'Warm desk light, phone charged.',
    outcomeHookPl: 'Cieple swiatlo i naladowany telefon.',
    proofHookEn: 'Brushed brass with a Qi pad.',
    proofHookPl: 'Szczotkowany mosiadz z baza Qi.',
    ctaEn: {
      pain: 'Tidy your desk',
      outcome: 'Shop the lamp',
      proof: 'See the brass base',
    },
    ctaPl: {
      pain: 'Uporzadkuj biurko',
      outcome: 'Zobacz lampke',
      proof: 'Sprawdz baze Qi',
    },
  },
];

export function getPreset(id: string): AdProductPreset {
  return AD_PRODUCT_PRESETS.find((p) => p.id === id) ?? AD_PRODUCT_PRESETS[0]!;
}
