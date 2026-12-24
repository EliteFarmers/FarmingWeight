import { CROP_DIVISORS } from '../weight/farming-eras.js';
import { Crop } from './crops.js';

export const CROP_WEIGHT: Record<Crop, number> = {
	[Crop.Cactus]: CROP_DIVISORS[Crop.Cactus],
	[Crop.Carrot]: CROP_DIVISORS[Crop.Carrot],
	[Crop.CocoaBeans]: CROP_DIVISORS[Crop.CocoaBeans],
	[Crop.Melon]: CROP_DIVISORS[Crop.Melon],
	[Crop.Mushroom]: CROP_DIVISORS[Crop.Mushroom],
	[Crop.NetherWart]: CROP_DIVISORS[Crop.NetherWart],
	[Crop.Potato]: CROP_DIVISORS[Crop.Potato],
	[Crop.Pumpkin]: CROP_DIVISORS[Crop.Pumpkin],
	[Crop.SugarCane]: CROP_DIVISORS[Crop.SugarCane],
	[Crop.Wheat]: CROP_DIVISORS[Crop.Wheat],
	[Crop.Seeds]: 0,
	[Crop.Sunflower]: CROP_DIVISORS[Crop.Sunflower],
	[Crop.Moonflower]: CROP_DIVISORS[Crop.Moonflower],
	[Crop.WildRose]: CROP_DIVISORS[Crop.WildRose],
};

export const TIER_12_MINIONS: readonly string[] = [
	'WHEAT_12',
	'CARROT_12',
	'POTATO_12',
	'PUMPKIN_12',
	'MELON_12',
	'MUSHROOM_12',
	'COCOA_12',
	'CACTUS_12',
	'SUGAR_CANE_12',
	'NETHER_WARTS_12',
	'FLOWER_12',
	'SUNFLOWER_12',
] as const;

export const BONUS_WEIGHT = {
	Farming60Bonus: 250,
	Farming50Bonus: 100,
	AnitaBuffBonusMultiplier: 2,
	GoldMedalRewardInterval: 50,
	MinionRewardTier: 12,
	MinionRewardWeight: 5,
	MaxMedalsCounted: 1000,
	WeightPerDiamondMedal: 0.75,
	WeightPerPlatinumMedal: 0.5,
	WeightPerGoldMedal: 0.25,
} as const;
