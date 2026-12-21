import { Crop } from './crops.js';

export enum Pest {
	Beetle = 'beetle',
	Cricket = 'cricket',
	Worm = 'worm',
	Fly = 'fly',
	Locust = 'locust',
	Mite = 'mite',
	Mosquito = 'mosquito',
	Moth = 'moth',
	Rat = 'rat',
	Slug = 'slug',
	Mouse = 'mouse',
	Dragonfly = 'dragonfly',
	Firefly = 'firefly',
	Mantis = 'mantis',
	LunarMoth = 'lunar_moth',
}

export enum Spray {
	Compost = 'compost',
	PlantMatter = 'plant_matter',
	Dung = 'dung',
	HoneyJar = 'honey_jar',
	TastyCheese = 'tasty_cheese',
	Jelly = 'jelly',
}

export const FORTUNE_PER_PEST_BRACKET = 0.4;

export const DEFAULT_GARDEN_BESTIARY_PEST_BRACKET: Record<number, number> = {
	1: 1,
	2: 2,
	3: 3,
	4: 5,
	5: 7,
	6: 9,
	7: 14,
	8: 17,
	9: 21,
	10: 25,
	11: 50,
	12: 80,
	13: 125,
	14: 175,
	15: 250,
};

export const FIELD_MOUSE_BESTIARY_PEST_BRACKET: Record<number, number> = {
	1: 1,
	2: 2,
	3: 3,
	4: 5,
	5: 7,
	6: 9,
	7: 11,
	8: 14,
	9: 17,
	10: 20,
	11: 30,
	12: 40,
	13: 55,
	14: 75,
	15: 100,
};

export const TIMESTALK_CLONE_BESTIARY_BRACKET: Record<number, number> = {
	1: 1,
	2: 2,
	3: 3,
	4: 5,
	5: 7,
	6: 9,
	7: 11,
	8: 14,
	9: 17,
	10: 20,
};

export const BESTIARY_PEST_BRACKETS: Record<Pest, Record<number, number>> = {
	[Pest.Beetle]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Cricket]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Worm]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Fly]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Locust]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Mite]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Mosquito]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Moth]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Rat]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Slug]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Mouse]: FIELD_MOUSE_BESTIARY_PEST_BRACKET,
	[Pest.Dragonfly]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Firefly]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.Mantis]: DEFAULT_GARDEN_BESTIARY_PEST_BRACKET,
	[Pest.LunarMoth]: FIELD_MOUSE_BESTIARY_PEST_BRACKET,
};

export const PEST_EXCHANGE_RATES = {
	0: 0,
	1: 10,
	2: 20,
	3: 30,
	4: 40,
	5: 50,
	6: 60,
	7: 70,
	8: 80,
	9: 90,
	10: 100,
	11: 105,
	12: 110,
	13: 115,
	14: 120,
	15: 125,
	16: 130,
	17: 135,
	18: 140,
	19: 145,
	20: 150,
	21: 153,
	22: 156,
	23: 159,
	24: 162,
	25: 165,
	26: 168,
	27: 171,
	28: 174,
	29: 177,
	30: 180,
	31: 182,
	32: 184,
	33: 186,
	34: 188,
	35: 190,
	36: 192,
	37: 194,
	38: 196,
	39: 198,
	40: 200,
};

export const PEST_IDS: Pest[] = [
	Pest.Beetle,
	Pest.Cricket,
	Pest.Worm,
	Pest.Fly,
	Pest.Locust,
	Pest.Mite,
	Pest.Mosquito,
	Pest.Moth,
	Pest.Rat,
	Pest.Slug,
	Pest.Mouse,
	Pest.Dragonfly,
	Pest.Firefly,
	Pest.Mantis,
	Pest.LunarMoth,
];

export const PEST_BESTIARY_IDS: Record<string, Pest | null> = {
	[`pest_${Pest.Beetle}_1`]: Pest.Beetle,
	[`pest_${Pest.Cricket}_1`]: Pest.Cricket,
	[`pest_${Pest.Worm}_1`]: Pest.Worm,
	[`pest_${Pest.Fly}_1`]: Pest.Fly,
	[`pest_${Pest.Locust}_1`]: Pest.Locust,
	[`pest_${Pest.Mite}_1`]: Pest.Mite,
	[`pest_${Pest.Mosquito}_1`]: Pest.Mosquito,
	[`pest_${Pest.Moth}_1`]: Pest.Moth,
	[`pest_${Pest.Rat}_1`]: Pest.Rat,
	[`pest_${Pest.Slug}_1`]: Pest.Slug,
	[`pest_${Pest.Mouse}_1`]: Pest.Mouse,
	[`pest_${Pest.Dragonfly}_1`]: Pest.Dragonfly,
	[`pest_${Pest.Firefly}_1`]: Pest.Firefly,
	pest_praying_mantis_1: Pest.Mantis, // oops
	[`pest_${Pest.LunarMoth}_1`]: Pest.LunarMoth,
	zombuddy_1: null,
	timestalk_clone_100: null,
};

export const GARDEN_BESTIARY_NAMES: Record<string, string> = {
	[`pest_${Pest.Beetle}_1`]: 'Beetle',
	[`pest_${Pest.Cricket}_1`]: 'Cricket',
	[`pest_${Pest.Worm}_1`]: 'Earthworm',
	[`pest_${Pest.Fly}_1`]: 'Fly',
	[`pest_${Pest.Locust}_1`]: 'Locust',
	[`pest_${Pest.Mite}_1`]: 'Mite',
	[`pest_${Pest.Mosquito}_1`]: 'Mosquito',
	[`pest_${Pest.Moth}_1`]: 'Moth',
	[`pest_${Pest.Rat}_1`]: 'Rat',
	[`pest_${Pest.Slug}_1`]: 'Slug',
	[`pest_${Pest.Mouse}_1`]: 'Field Mouse',
	[`pest_${Pest.Dragonfly}_1`]: 'Dragonfly',
	[`pest_${Pest.Firefly}_1`]: 'Firefly',
	pest_praying_mantis_1: 'Mantis',
	[`pest_${Pest.LunarMoth}_1`]: 'Lunar Moth',
	zombuddy_1: 'Zombuddy',
	timestalk_clone_100: 'Timestalk Clone',
};

export const PEST_BESTIARY_ID_BY_PEST = Object.fromEntries(
	Object.entries(PEST_BESTIARY_IDS).flatMap(([bestiaryId, pestId]) => (pestId ? [[pestId, bestiaryId]] : []))
) as Record<Pest, string>;

export function getPestName(pestId: Pest): string {
	return GARDEN_BESTIARY_NAMES[PEST_BESTIARY_ID_BY_PEST[pestId]] ?? pestId;
}

export const GARDEN_BESTIARY_BRACKETS: Record<string, Record<number, number>> = {
	zombuddy_1: FIELD_MOUSE_BESTIARY_PEST_BRACKET,
	timestalk_clone_100: TIMESTALK_CLONE_BESTIARY_BRACKET,
};

export const PEST_TO_CROP: Partial<Record<Pest, Crop>> = {
	mite: Crop.Cactus,
	cricket: Crop.Carrot,
	moth: Crop.CocoaBeans,
	worm: Crop.Melon,
	slug: Crop.Mushroom,
	beetle: Crop.NetherWart,
	locust: Crop.Potato,
	rat: Crop.Pumpkin,
	mosquito: Crop.SugarCane,
	fly: Crop.Wheat,
	dragonfly: Crop.Sunflower,
	firefly: Crop.Moonflower,
	mantis: Crop.WildRose,
};

export const CROP_TO_PEST: Record<Crop, Pest> = {
	[Crop.Cactus]: Pest.Mite,
	[Crop.Carrot]: Pest.Cricket,
	[Crop.CocoaBeans]: Pest.Moth,
	[Crop.Melon]: Pest.Worm,
	[Crop.Mushroom]: Pest.Slug,
	[Crop.NetherWart]: Pest.Beetle,
	[Crop.Potato]: Pest.Locust,
	[Crop.Pumpkin]: Pest.Rat,
	[Crop.SugarCane]: Pest.Mosquito,
	[Crop.Wheat]: Pest.Fly,
	[Crop.Seeds]: Pest.Fly,
	[Crop.Sunflower]: Pest.Dragonfly,
	[Crop.Moonflower]: Pest.Firefly,
	[Crop.WildRose]: Pest.Mantis,
};

export const SPRAY_TO_PESTS: Record<Spray, Pest[]> = {
	[Spray.Compost]: [Pest.Worm, Pest.Mosquito],
	[Spray.PlantMatter]: [Pest.Locust, Pest.Slug],
	[Spray.Dung]: [Pest.Beetle, Pest.Fly],
	[Spray.HoneyJar]: [Pest.Moth, Pest.Cricket],
	[Spray.TastyCheese]: [Pest.Rat, Pest.Mite],
	[Spray.Jelly]: [Pest.Mantis, Pest.Dragonfly, Pest.Firefly],
};

export const SPRAY_NAMES: Record<string, string> = {
	[`spray_${Spray.Compost}_1`]: 'Compost',
	[`spray_${Spray.PlantMatter}_1`]: 'Plant Matter',
	[`spray_${Spray.Dung}_1`]: 'Dung',
	[`spray_${Spray.HoneyJar}_1`]: 'Honey Jar',
	[`spray_${Spray.TastyCheese}_1`]: 'Tasty Cheese',
	[`spray_${Spray.Jelly}_1`]: 'Jelly',
};
