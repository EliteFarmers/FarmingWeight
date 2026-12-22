import { Crop } from '../constants/crops.js';
import { PEST_BESTIARY_IDS, PEST_IDS, Pest } from '../constants/pests.js';
import { CROP_DIVISORS, type WeightCrop } from './farming-eras.js';
import type { FieldMouseWeightDropRow, PestFortuneTier, SingleCropPestWeightSpec } from './types.js';

export const PEST_FREE_KILLS = 50;
export const PEST_KEPT_WEIGHT = 0.05;
export const PEST_MAX_FORTUNE = 3000;
/** Baseline Overbloom assumed for pest rare crop drops (50 Overbloom = 1.5x on 0.75% base chance). */
export const PEST_RARE_DROP_OVERBLOOM = 50;
export const PEST_RARE_DROP_BASE_CHANCE = 0.0075;
export const PEST_PROGRESSION_WEIGHT_PER_KILL = 0.232;
export const KILLS_PER_2CROP_CONTEST = 20;
export const KILLS_PER_3CROP_CONTEST = 350;
export const ALLOWANCE_SOFT_CAP = 180_000;
export const LEGACY_PEST_BASE_RATE = 0.165;
export const LEGACY_PEST_CONTEST_BLEND = 0.5;
/** Legacy allowance at which the contest crop-mix rate blend reaches its full 50% weight. */
export const LEGACY_PEST_RATE_BLEND_ALLOWANCE = 200_000;

export const PESTS_LAUNCH_TIMESTAMP = Math.floor(Date.UTC(2023, 10, 14) / 1000);
/** Patch 0.20.8 (Nov 19, 2024 15:00 UTC), when pest crop drops began scaling with Farming Fortune. */
export const PEST_FORTUNE_SCALING_TIMESTAMP = Math.floor(Date.UTC(2024, 10, 19, 15, 0, 0) / 1000);
export const LEGACY_PEST_CUTOFF_TIMESTAMP = Math.floor(Date.UTC(2026, 10, 17, 15, 0, 0) / 1000);
export const MIN_PRE_SCALING_CONTEST_CROPS = 1_000;
export const MIN_CONTEST_WEIGHT = 0.03;

const RARE_OVERBLOOM_MULTIPLIER = 1 + PEST_RARE_DROP_OVERBLOOM / 100;

export const SINGLE_CROP_PEST_WEIGHT_SPECS: readonly SingleCropPestWeightSpec[] = [
	{ pest: Pest.Beetle, crop: Crop.NetherWart, base: 3, scaleLegacy: 18, scaleCurrent: 8.25, rareAmount: 230_400 },
	{ pest: Pest.Cricket, crop: Crop.Carrot, base: 3, scaleLegacy: 15.75, scaleCurrent: 8.25, rareAmount: 245_760 },
	{ pest: Pest.Fly, crop: Crop.Wheat, base: 1, scaleLegacy: 52.5, scaleCurrent: 13.5, rareAmount: 76_800 },
	{ pest: Pest.Locust, crop: Crop.Potato, base: 3, scaleLegacy: 15.75, scaleCurrent: 8.25, rareAmount: 256_000 },
	{ pest: Pest.Mite, crop: Crop.Cactus, base: 2, scaleLegacy: 26.25, scaleCurrent: 8.25, rareAmount: 153_600 },
	{ pest: Pest.Mosquito, crop: Crop.SugarCane, base: 2, scaleLegacy: 26.25, scaleCurrent: 8.25, rareAmount: 153_600 },
	{ pest: Pest.Moth, crop: Crop.CocoaBeans, base: 3, scaleLegacy: 18, scaleCurrent: 5.5, rareAmount: 225_280 },
	{ pest: Pest.Rat, crop: Crop.Pumpkin, base: 1, scaleLegacy: 52.5, scaleCurrent: 16, rareAmount: 76_800 },
	{ pest: Pest.Slug, crop: Crop.Mushroom, base: 1, scaleLegacy: 52.5, scaleCurrent: 18.75, rareAmount: 76_800 },
	{ pest: Pest.Worm, crop: Crop.Melon, base: 5, scaleLegacy: 10.5, scaleCurrent: 2.75, rareAmount: 384_000 },
	{ pest: Pest.Dragonfly, crop: Crop.Sunflower, base: 2, scaleLegacy: 26.25, scaleCurrent: 11, rareAmount: 153_600 },
	{ pest: Pest.Firefly, crop: Crop.Moonflower, base: 2, scaleLegacy: 26.25, scaleCurrent: 11, rareAmount: 153_600 },
	{ pest: Pest.Mantis, crop: Crop.WildRose, base: 2, scaleLegacy: 26.25, scaleCurrent: 11, rareAmount: 153_600 },
];

export const FIELD_MOUSE_WEIGHT_DROP_ROWS: readonly FieldMouseWeightDropRow[] = [
	{ crop: Crop.Wheat, chance: 1 / 14, base: 1.5, scaleCurrent: 9 },
	{ crop: Crop.Carrot, chance: 1 / 14, base: 4.5, scaleCurrent: 5.5 },
	{ crop: Crop.Potato, chance: 1 / 14, base: 4.5, scaleCurrent: 5.5 },
	{ crop: Crop.Pumpkin, chance: 1 / 14, base: 1.5, scaleCurrent: 10.666667 },
	{ crop: Crop.Melon, chance: 1 / 14, base: 7.5, scaleCurrent: 1.833333 },
	{ crop: Crop.Mushroom, chance: 2 / 14, base: 1.5, scaleCurrent: 12.5 },
	{ crop: Crop.CocoaBeans, chance: 1 / 14, base: 4.5, scaleCurrent: 3.666667 },
	{ crop: Crop.Cactus, chance: 1 / 14, base: 3, scaleCurrent: 5.5 },
	{ crop: Crop.SugarCane, chance: 1 / 14, base: 3, scaleCurrent: 5.5 },
	{ crop: Crop.NetherWart, chance: 1 / 14, base: 4.5, scaleCurrent: 5.5 },
	{ crop: Crop.Sunflower, chance: 1 / 14, base: 3, scaleCurrent: 7.333333 },
	{ crop: Crop.Moonflower, chance: 1 / 14, base: 3, scaleCurrent: 7.333333 },
	{ crop: Crop.WildRose, chance: 1 / 14, base: 3, scaleCurrent: 7.333333 },
];

export const LUNAR_MOTH_FLOWER_CROPS = [Crop.Sunflower, Crop.Moonflower, Crop.WildRose] as const;

/**
 * Shared Fortune tiers across a player's total counted pest kills (past the 50 free kills per pest).
 * Freezes permanently at 100,000 counted kills (4,386.73 max one-time credit).
 */
export const PEST_PROGRESSION_TIERS: readonly PestFortuneTier[] = [
	{ minKills: 0, maxKills: 500, fortune: 350 },
	{ minKills: 500, maxKills: 2_000, fortune: 600 },
	{ minKills: 2_000, maxKills: 5_000, fortune: 900 },
	{ minKills: 5_000, maxKills: 10_000, fortune: 1350 },
	{ minKills: 10_000, maxKills: 25_000, fortune: 1850 },
	{ minKills: 25_000, maxKills: 50_000, fortune: 2400 },
	{ minKills: 50_000, maxKills: 100_000, fortune: 2900 },
	{ minKills: 100_000, maxKills: null, fortune: 3000 },
];

/** Progressive Fortune tiers converging at 100k kills for the Legacy Pest Credit. */
export const LEGACY_PEST_TIERS: readonly PestFortuneTier[] = [
	{ minKills: 0, maxKills: 500, fortune: 0 },
	{ minKills: 500, maxKills: 1_000, fortune: 350 },
	{ minKills: 1_000, maxKills: 2_500, fortune: 600 },
	{ minKills: 2_500, maxKills: 5_000, fortune: 900 },
	{ minKills: 5_000, maxKills: 10_000, fortune: 1350 },
	{ minKills: 10_000, maxKills: 25_000, fortune: 1850 },
	{ minKills: 25_000, maxKills: 50_000, fortune: 2400 },
	{ minKills: 50_000, maxKills: 100_000, fortune: 2900 },
	{ minKills: 100_000, maxKills: null, fortune: 3000 },
];

/** Exact weight difference per kill at 3,000 FF between current and legacy pest drop scaling. */
export const CROP_LEGACY_PEST_GAP: Record<WeightCrop, number> = Object.fromEntries(
	SINGLE_CROP_PEST_WEIGHT_SPECS.map((spec) => [
		spec.crop,
		(160 * PEST_MAX_FORTUNE * (1 / spec.scaleCurrent - 1 / spec.scaleLegacy)) / CROP_DIVISORS[spec.crop],
	])
) as Record<WeightCrop, number>;

/** Fixed crops subtracted per kill past the 50 free kills for each single-crop pest. */
export const PEST_SUBTRACTION_PER_KILL: Record<Exclude<Pest, Pest.Mouse | Pest.LunarMoth>, number> = Object.fromEntries(
	SINGLE_CROP_PEST_WEIGHT_SPECS.map((spec) => {
		const grossPerKill =
			160 * (spec.base + PEST_MAX_FORTUNE / spec.scaleCurrent) +
			RARE_OVERBLOOM_MULTIPLIER * spec.rareAmount * PEST_RARE_DROP_BASE_CHANCE;
		const keptPerKill = PEST_KEPT_WEIGHT * CROP_DIVISORS[spec.crop];
		return [spec.pest, Math.max(0, grossPerKill - keptPerKill)];
	})
) as Record<Exclude<Pest, Pest.Mouse | Pest.LunarMoth>, number>;

const PEST_KEY_ALIASES: Record<string, Pest> = {
	...Object.fromEntries(
		Object.entries(PEST_BESTIARY_IDS).flatMap(([bestiaryId, pest]) => (pest ? [[bestiaryId, pest]] : []))
	),
	...Object.fromEntries(PEST_IDS.map((pest) => [pest, pest])),
	earthworm: Pest.Worm,
	lunarMoth: Pest.LunarMoth,
	lunarmoth: Pest.LunarMoth,
	fieldMouse: Pest.Mouse,
	fieldmouse: Pest.Mouse,
	praying_mantis: Pest.Mantis,
	pest_mantis_1: Pest.Mantis,
};

/** Maps Hypixel bestiary keys, enum IDs, and common aliases into a canonical pest kill map. */
export function normalizePestKills(pests: Record<string, unknown>): Record<Pest, number> {
	const result = Object.fromEntries(PEST_IDS.map((pest) => [pest, 0])) as Record<Pest, number>;
	for (const [key, rawValue] of Object.entries(pests)) {
		if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) continue;
		const pest = PEST_KEY_ALIASES[key];
		if (!pest) continue;
		const kills = Math.max(0, Math.floor(rawValue));
		if (kills > result[pest]) {
			result[pest] = kills;
		}
	}
	return result;
}
