/**
 * The one source of truth for everything that can be bought.
 * The server sends this catalog to the browser and validates every purchase
 * and every equip request against it. Prices are never trusted from clients.
 */
export const SHOP_ITEMS = [
  {
    id: 'skin-classic',
    type: 'skin',
    name: 'Klassisch',
    emoji: '⚡',
    price: 0,
    description: 'Der blaue Standard-Buzzer. Für alle von Anfang an dabei.',
    cssClass: 'skin-classic',
  },
  {
    id: 'skin-fire',
    type: 'skin',
    name: 'Feuer-Buzzer',
    emoji: '🔥',
    price: 120,
    description: 'Heißer Look mit Flammen-Glühen und Funken beim Drücken.',
    cssClass: 'skin-fire',
  },
  {
    id: 'skin-ice',
    type: 'skin',
    name: 'Eis-Buzzer',
    emoji: '❄️',
    price: 120,
    description: 'Kalt, klar und eisblau. Mit Frost-Glitzer am Rand.',
    cssClass: 'skin-ice',
  },
  {
    id: 'skin-rainbow',
    type: 'skin',
    name: 'Regenbogen-Buzzer',
    emoji: '🌈',
    price: 180,
    description: 'Ein bunter Buzzer, dessen Farben sich bewegen.',
    cssClass: 'skin-rainbow',
  },
  {
    id: 'skin-lightning',
    type: 'skin',
    name: 'Blitz-Buzzer',
    emoji: '⚡',
    price: 160,
    description: 'Dunkelblau mit gelben Blitzen. Wie ein Gewitter.',
    cssClass: 'skin-lightning',
  },
  {
    id: 'skin-diamond',
    type: 'skin',
    name: 'Diamant-Buzzer',
    emoji: '💎',
    price: 240,
    description: 'Ein glänzender Edelstein-Look mit Lichtreflexen.',
    cssClass: 'skin-diamond',
  },
  {
    id: 'skin-gold',
    type: 'skin',
    name: 'Gold-Buzzer',
    emoji: '👑',
    price: 300,
    description: 'Der königliche Gold-Buzzer mit goldenem Schein.',
    cssClass: 'skin-gold',
  },

  {
    id: 'avatar-initials',
    type: 'avatar',
    name: 'Deine Initialen',
    emoji: '🔤',
    price: 0,
    description: 'Dein Name als farbiges Profilbild.',
    cssClass: 'avatar-initials',
  },
  {
    id: 'avatar-fox',
    type: 'avatar',
    name: 'Fuchs',
    emoji: '🦊',
    price: 40,
    description: 'Schlau und schnell wie ein Fuchs.',
    cssClass: 'avatar-fox',
  },
  {
    id: 'avatar-cat',
    type: 'avatar',
    name: 'Katze',
    emoji: '🐱',
    price: 40,
    description: 'Ein flauschiger Liebling für dein Profil.',
    cssClass: 'avatar-cat',
  },
  {
    id: 'avatar-robot',
    type: 'avatar',
    name: 'Roboter',
    emoji: '🤖',
    price: 60,
    description: 'Bereit für jede Frage der Klasse.',
    cssClass: 'avatar-robot',
  },
  {
    id: 'avatar-rocket',
    type: 'avatar',
    name: 'Rakete',
    emoji: '🚀',
    price: 60,
    description: 'Ab durch die Decke mit deinem Profilbild.',
    cssClass: 'avatar-rocket',
  },
  {
    id: 'avatar-unicorn',
    type: 'avatar',
    name: 'Einhorn',
    emoji: '🦄',
    price: 80,
    description: 'Magisch, bunt und einzigartig.',
    cssClass: 'avatar-unicorn',
  },

  {
    id: 'bg-classic',
    type: 'background',
    name: 'Klassisch',
    emoji: '🧊',
    price: 0,
    description: 'Der ruhige blaue Verlauf von SchulBuzzer.',
    cssClass: 'bg-classic',
  },
  {
    id: 'bg-space',
    type: 'background',
    name: 'Weltraum',
    emoji: '🌌',
    price: 70,
    description: 'Dunkler Himmel mit Sternen und fernen Planeten.',
    cssClass: 'bg-space',
  },
  {
    id: 'bg-ocean',
    type: 'background',
    name: 'Ozean',
    emoji: '🌊',
    price: 70,
    description: 'Tiefes Wasser mit Wellen und Licht.',
    cssClass: 'bg-ocean',
  },
  {
    id: 'bg-forest',
    type: 'background',
    name: 'Zauberwald',
    emoji: '🌲',
    price: 90,
    description: 'Grüne Blätter und ein warmes Licht im Wald.',
    cssClass: 'bg-forest',
  },
  {
    id: 'bg-disco',
    type: 'background',
    name: 'Disco',
    emoji: '🪩',
    price: 110,
    description: 'Lila Neonlicht und eine Kugel voller Glitzer.',
    cssClass: 'bg-disco',
  },

  {
    id: 'effect-classic',
    type: 'effect',
    name: 'Klassisch',
    emoji: '✨',
    price: 0,
    description: 'Ein kleiner Funke beim Buzzern und Gewinnen.',
    cssClass: 'effect-classic',
  },
  {
    id: 'effect-sparks',
    type: 'effect',
    name: 'Funkenflug',
    emoji: '✨',
    price: 80,
    description: 'Goldene Funken sprühen, wenn du buzzst.',
    cssClass: 'effect-sparks',
  },
  {
    id: 'effect-coins',
    type: 'effect',
    name: 'Münzenregen',
    emoji: '🪙',
    price: 100,
    description: 'Ein Regen aus Buzzer-Coins bei deinem Gewinn.',
    cssClass: 'effect-coins',
  },
  {
    id: 'effect-fireworks',
    type: 'effect',
    name: 'Feuerwerk',
    emoji: '🎆',
    price: 120,
    description: 'Bunte Explosionen auf deinem Gewinner-Bildschirm.',
    cssClass: 'effect-fireworks',
  },

  {
    id: 'frame-classic',
    type: 'frame',
    name: 'Ohne Rahmen',
    emoji: '⚪',
    price: 0,
    description: 'Dein Profilbild ganz schlicht.',
    cssClass: 'frame-classic',
  },
  {
    id: 'frame-gold',
    type: 'frame',
    name: 'Goldrahmen',
    emoji: '🥇',
    price: 100,
    description: 'Ein glänzender Goldrahmen um dein Profilbild.',
    cssClass: 'frame-gold',
  },
  {
    id: 'frame-neon',
    type: 'frame',
    name: 'Neonrahmen',
    emoji: '💜',
    price: 80,
    description: 'Ein leuchtender Rahmen in Neonlila.',
    cssClass: 'frame-neon',
  },
  {
    id: 'frame-rainbow',
    type: 'frame',
    name: 'Regenbogenrahmen',
    emoji: '🌈',
    price: 140,
    description: 'Ein Rahmen, der in allen Regenbogenfarben leuchtet.',
    cssClass: 'frame-rainbow',
  },
];

export const ITEM_BY_ID = new Map(SHOP_ITEMS.map((item) => [item.id, item]));

export const FREE_ITEM_IDS = SHOP_ITEMS.filter((item) => item.price === 0).map((item) => item.id);

export const DEFAULT_EQUIP = {
  skin: 'skin-classic',
  avatar: 'avatar-initials',
  background: 'bg-classic',
  effect: 'effect-classic',
  frame: 'frame-classic',
};

export const ITEM_TYPE_TO_EQUIP = {
  skin: 'equipped_skin',
  avatar: 'equipped_avatar',
  background: 'equipped_background',
  effect: 'equipped_effect',
  frame: 'equipped_frame',
};

export const CATEGORY_LABEL = {
  skin: 'Buzzer-Skins',
  avatar: 'Avatare',
  background: 'Hintergründe',
  effect: 'Buzz-Effekte',
  frame: 'Profilrahmen',
};

export function itemForCategory(type, id) {
  const item = ITEM_BY_ID.get(String(id ?? ''));
  if (!item || item.type !== type) return null;
  return item;
}
