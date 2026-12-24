import { Crop } from '../constants/crops.js';

export type WeightCrop = Exclude<Crop, Crop.Seeds>;

export const WEIGHT_CROPS: readonly WeightCrop[] = [
	Crop.Wheat,
	Crop.Carrot,
	Crop.Potato,
	Crop.Pumpkin,
	Crop.Melon,
	Crop.Mushroom,
	Crop.CocoaBeans,
	Crop.Cactus,
	Crop.SugarCane,
	Crop.NetherWart,
	Crop.Sunflower,
	Crop.Moonflower,
	Crop.WildRose,
];

interface CropMechanicSpec {
	baseDrops: number;
	breaks: number;
	feverTier1: readonly [number, number, number, number];
	feverTier2: readonly [number, number, number, number];
}

const CROP_SPECS: Record<WeightCrop, CropMechanicSpec> = {
	[Crop.Cactus]: { baseDrops: 2, breaks: 2, feverTier1: [6, 18, 0, 0], feverTier2: [0, 0, 1, 6] },
	[Crop.Carrot]: { baseDrops: 3, breaks: 1, feverTier1: [18, 42, 0, 0], feverTier2: [0, 0, 4, 12] },
	[Crop.CocoaBeans]: { baseDrops: 3, breaks: 1, feverTier1: [6, 12, 120, 0], feverTier2: [0, 0, 0, 4] },
	[Crop.Melon]: { baseDrops: 5, breaks: 1, feverTier1: [24, 48, 0, 0], feverTier2: [0, 0, 4, 12] },
	[Crop.Moonflower]: { baseDrops: 2, breaks: 1, feverTier1: [12, 24, 0, 0], feverTier2: [0, 0, 2, 6] },
	[Crop.Mushroom]: { baseDrops: 1, breaks: 1, feverTier1: [6, 12, 120, 0], feverTier2: [0, 0, 0, 16] },
	[Crop.NetherWart]: { baseDrops: 2.5, breaks: 1, feverTier1: [18, 36, 0, 0], feverTier2: [0, 0, 2, 6] },
	[Crop.Potato]: { baseDrops: 3, breaks: 1, feverTier1: [18, 32, 0, 0], feverTier2: [0, 0, 2, 6] },
	[Crop.Pumpkin]: { baseDrops: 1, breaks: 1, feverTier1: [6, 12, 110, 0], feverTier2: [0, 0, 0, 4] },
	[Crop.SugarCane]: { baseDrops: 2, breaks: 2, feverTier1: [12, 24, 0, 0], feverTier2: [0, 0, 1, 6] },
	[Crop.Sunflower]: { baseDrops: 2, breaks: 1, feverTier1: [12, 24, 0, 0], feverTier2: [0, 0, 2, 6] },
	[Crop.Wheat]: { baseDrops: 1, breaks: 1, feverTier1: [6, 10, 120, 0], feverTier2: [0, 0, 0, 12] },
	[Crop.WildRose]: { baseDrops: 2, breaks: 1, feverTier1: [12, 24, 0, 0], feverTier2: [0, 0, 2, 6] },
};

const BLOCKS_PER_HOUR = 72_000;
const BLOCKS_PER_CONTEST = 24_000;
const FEVER_TOTAL_WEIGHT = 20_000 + 90 + 40 + 7 + 1;
const LEGACY_DICER_MELON_RNG_FF = 155.2;
const LEGACY_DICER_PUMPKIN_RNG_FF = 176.55;

interface FarmingEraInput {
	id: string;
	name: string;
	patch: string;
	startDate: string;
	summary: string;
	cropFortune: Record<WeightCrop, number>;
	hasCropFever: boolean;
}

export interface FarmingEraCropRate {
	fortune: number;
	dropsPerHour: number;
	dropsPer20Min: number;
	divisor: number;
	multiplierVsCurrent: number;
}

export interface FarmingEra extends FarmingEraInput {
	startTimestamp: number;
	endTimestamp: number;
	wheatMultiplierVsCurrent: number;
	crops: Record<WeightCrop, FarmingEraCropRate>;
}

function buildLegacyEraFortune(options: {
	base: number;
	mathHoe: number;
	dicer: number;
	cocoa: number;
	mushroom: number;
	cactus: number;
	extra?: Partial<Record<WeightCrop, number>>;
}): Record<WeightCrop, number> {
	const x = options.extra ?? {};
	return {
		[Crop.Wheat]: options.base + options.mathHoe + (x[Crop.Wheat] ?? 0),
		[Crop.Carrot]: options.base + options.mathHoe + (x[Crop.Carrot] ?? 0),
		[Crop.Potato]: options.base + options.mathHoe + (x[Crop.Potato] ?? 0),
		[Crop.SugarCane]: options.base + options.mathHoe + (x[Crop.SugarCane] ?? 0),
		[Crop.NetherWart]: options.base + options.mathHoe + (x[Crop.NetherWart] ?? 0),
		[Crop.Melon]: options.base + options.dicer + LEGACY_DICER_MELON_RNG_FF + (x[Crop.Melon] ?? 0),
		[Crop.Pumpkin]: options.base + options.dicer + LEGACY_DICER_PUMPKIN_RNG_FF + (x[Crop.Pumpkin] ?? 0),
		[Crop.CocoaBeans]: options.base + options.cocoa + (x[Crop.CocoaBeans] ?? 0),
		[Crop.Mushroom]: options.base + options.mushroom + (x[Crop.Mushroom] ?? 0),
		[Crop.Cactus]: options.base + options.cactus + (x[Crop.Cactus] ?? 0),
		// Flower crops didn't exist until Patch 0.24, just included here so the object is complete with wheat baseline
		[Crop.Sunflower]: options.base + options.mathHoe,
		[Crop.Moonflower]: options.base + options.mathHoe,
		[Crop.WildRose]: options.base + options.mathHoe,
	};
}

function buildStandardizedMaxFortune(base: number): Record<WeightCrop, number> {
	// Add permanent crop-specific bonuses (+12 crop-specific, +37 Cocoa Beans)
	return {
		[Crop.Cactus]: base + 12,
		[Crop.Carrot]: base + 12,
		[Crop.CocoaBeans]: base + 37,
		[Crop.Melon]: base,
		[Crop.Moonflower]: base,
		[Crop.Mushroom]: base + 12,
		[Crop.NetherWart]: base + 12,
		[Crop.Potato]: base,
		[Crop.Pumpkin]: base + 12,
		[Crop.SugarCane]: base,
		[Crop.Sunflower]: base,
		[Crop.Wheat]: base + 12,
		[Crop.WildRose]: base + 12,
	};
}

function buildExplicitEraFortune(
	crops: Omit<Record<WeightCrop, number>, Crop.Sunflower | Crop.Moonflower | Crop.WildRose>
): Record<WeightCrop, number> {
	return {
		...crops,
		[Crop.Sunflower]: crops[Crop.Wheat],
		[Crop.Moonflower]: crops[Crop.Wheat],
		[Crop.WildRose]: crops[Crop.Wheat],
	};
}

function calcHourlyDrops(crop: WeightCrop, fortune: number, includeCropFever: boolean): number {
	const spec = CROP_SPECS[crop];
	if (!includeCropFever) {
		return BLOCKS_PER_HOUR * spec.baseDrops * (1 + fortune / 100);
	}
	const triggerRate = 0.00005 * 20 * spec.breaks;
	const uptime = (60 * triggerRate) / (1 + 60 * triggerRate);
	// Hypercharge doubles Crop Fever's +100 temporary Fortune to +200 when active
	const effectiveFortune = fortune + 200 * uptime;
	const baseDrops = BLOCKS_PER_HOUR * spec.baseDrops * (1 + effectiveFortune / 100);
	const rolls = BLOCKS_PER_HOUR * uptime * spec.breaks;
	const tier1 =
		(90 * spec.feverTier1[0] + 40 * spec.feverTier1[1] + 7 * spec.feverTier1[2] + spec.feverTier1[3]) * 160;
	const tier2 =
		(90 * spec.feverTier2[0] + 40 * spec.feverTier2[1] + 7 * spec.feverTier2[2] + spec.feverTier2[3]) * 25_600;
	const feverDrops = (rolls * (tier1 + tier2)) / FEVER_TOTAL_WEIGHT;
	return baseDrops + feverDrops;
}

const RAW_FARMING_ERAS: readonly FarmingEraInput[] = [
	{
		id: 'jacob-launch',
		name: "Jacob's Contest Launch",
		patch: '0.9.11',
		startDate: '2020-09-15',
		summary: 'Back when double drop chance existed, with Axes, Cactus, and Mushroom lacking Harvesting and Sunder.',
		cropFortune: buildExplicitEraFortune({
			[Crop.Wheat]: 740,
			[Crop.Carrot]: 1000,
			[Crop.Potato]: 1000,
			[Crop.NetherWart]: 1060,
			[Crop.SugarCane]: 1050,
			[Crop.Cactus]: 280,
			[Crop.CocoaBeans]: 325,
			[Crop.Mushroom]: 385,
			[Crop.Pumpkin]: 350,
			[Crop.Melon]: 365,
		}),
		hasCropFever: false,
	},
	{
		id: 'cultivating-pig',
		name: 'Farming Fortune Stat',
		patch: '0.11.0 / 0.11.1',
		startDate: '2021-02-01',
		summary: 'The Farming Fortune rework (additive Elephant +180), Cultivating X, Harvesting 6 on Hoes.',
		cropFortune: buildExplicitEraFortune({
			[Crop.Wheat]: 745,
			[Crop.Carrot]: 745,
			[Crop.Potato]: 700,
			[Crop.NetherWart]: 725,
			[Crop.SugarCane]: 655,
			[Crop.Cactus]: 280,
			[Crop.CocoaBeans]: 435,
			[Crop.Mushroom]: 450,
			[Crop.Pumpkin]: 465,
			[Crop.Melon]: 480,
		}),
		hasCropFever: false,
	},
	{
		id: 'crimson-isle',
		name: 'Crimson Isle & Mooshroom Cow',
		patch: '0.13.0',
		startDate: '2022-04-20',
		summary: 'Mooshroom Cow Strength/MP scaling and pre-Garden peak (non-Hoe tools still without Sunder).',
		cropFortune: buildExplicitEraFortune({
			[Crop.Wheat]: 785,
			[Crop.Carrot]: 785,
			[Crop.Potato]: 785,
			[Crop.NetherWart]: 740,
			[Crop.SugarCane]: 710,
			[Crop.Cactus]: 480,
			[Crop.CocoaBeans]: 445,
			[Crop.Mushroom]: 500,
			[Crop.Pumpkin]: 560,
			[Crop.Melon]: 565,
		}),
		hasCropFever: false,
	},
	{
		id: 'garden-1-0',
		name: 'The Garden 1.0',
		patch: '0.18.0',
		startDate: '2023-02-14',
		summary:
			'Fermento Armor, Lotus Equipment, Plots, Crop Upgrades, and Sunder V (pre-Mossy/Green Thumb/Dedication IV).',
		cropFortune: buildExplicitEraFortune({
			[Crop.Wheat]: 1130,
			[Crop.Carrot]: 1150,
			[Crop.Potato]: 1135,
			[Crop.NetherWart]: 1110,
			[Crop.SugarCane]: 1090,
			[Crop.Cactus]: 830,
			[Crop.CocoaBeans]: 870,
			[Crop.Mushroom]: 880,
			[Crop.Pumpkin]: 930,
			[Crop.Melon]: 955,
		}),
		hasCropFever: false,
	},
	{
		id: 'garden-1-5',
		name: 'Garden 1.5',
		patch: '0.18.3',
		startDate: '2023-03-28',
		summary: 'Mossy/Rooted reforges, Green Thumb V, Dedication IV, and Fermento Artifact.',
		cropFortune: buildLegacyEraFortune({
			base: 1415,
			mathHoe: 214,
			dicer: 20,
			cocoa: -35,
			mushroom: 60,
			cactus: -15,
		}),
		hasCropFever: false,
	},
	{
		id: 'garden-pests',
		name: 'Garden Pests',
		patch: '0.19.7',
		startDate: '2023-11-14',
		summary: 'Pest Bestiary (+66), Pesterminator V (+20), Exportable Carrots (+12).',
		cropFortune: buildLegacyEraFortune({
			base: 1516,
			mathHoe: 214,
			dicer: 20,
			cocoa: 36,
			mushroom: 46,
			cactus: 16,
			extra: { [Crop.Carrot]: 12 },
		}),
		hasCropFever: false,
	},
	{
		id: 'glacite-hoppity',
		name: 'Peridot Gemstones & Hoppity',
		patch: '0.20.0 / 0.20.1',
		startDate: '2024-04-09',
		summary: 'Perfect Peridot Gemstones, Zorro Cape, Chocolate Truffles, Cocoa Fortune (+25).',
		cropFortune: buildLegacyEraFortune({
			base: 1620,
			mathHoe: 244,
			dicer: 50,
			cocoa: 52,
			mushroom: 62,
			cactus: 32,
			extra: { [Crop.Carrot]: 12, [Crop.CocoaBeans]: 25 },
		}),
		hasCropFever: false,
	},
	{
		id: 'better-mayors',
		name: 'Better Mayors & Personal Bests',
		patch: '0.20.3',
		startDate: '2024-07-02',
		summary: 'Anita Personal Bests (+100), Pesterminator VI (+48), expanded Exportable Crops (+12).',
		cropFortune: buildLegacyEraFortune({
			base: 1700,
			mathHoe: 244,
			dicer: 50,
			cocoa: 52,
			mushroom: 62,
			cactus: 32,
			extra: {
				[Crop.Carrot]: 12,
				[Crop.CocoaBeans]: 37,
				[Crop.Mushroom]: 12,
				[Crop.NetherWart]: 12,
				[Crop.Pumpkin]: 12,
				[Crop.Wheat]: 12,
			},
		}),
		hasCropFever: false,
	},
	{
		id: 'foraging-shards',
		name: 'Foraging & Attribute Shards',
		patch: '0.23.0',
		startDate: '2025-06-23',
		summary: 'Attribute Shards (+60) and Axed Forest Essence Perk (+2% Dicers).',
		cropFortune: buildLegacyEraFortune({
			base: 1750,
			mathHoe: 244,
			dicer: 55.34,
			cocoa: 52,
			mushroom: 62,
			cactus: 32,
			extra: {
				[Crop.Carrot]: 12,
				[Crop.CocoaBeans]: 37,
				[Crop.Mushroom]: 12,
				[Crop.NetherWart]: 12,
				[Crop.Pumpkin]: 12,
				[Crop.Wheat]: 12,
			},
		}),
		hasCropFever: false,
	},
	{
		id: 'greenhouse',
		name: 'Greenhouse & Tool Overhaul',
		patch: '0.24.0+',
		startDate: '2025-12-15',
		summary: 'Helianthus Armor, Blossom Equipment, Lv200 Rose Dragon, Lv50 Tools, Crop Fever V, Flower crops.',
		cropFortune: buildStandardizedMaxFortune(2629.28),
		hasCropFever: true,
	},
];

function parseUtcDateToUnixSeconds(isoDate: string): number {
	return Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / 1000);
}

function buildFarmingEras(): FarmingEra[] {
	const currentEraInput = RAW_FARMING_ERAS[RAW_FARMING_ERAS.length - 1]!;
	const currentWheatDropsHr = calcHourlyDrops(Crop.Wheat, currentEraInput.cropFortune[Crop.Wheat], true);

	const currentDivisors = {} as Record<WeightCrop, number>;
	for (const crop of WEIGHT_CROPS) {
		const hr = calcHourlyDrops(crop, currentEraInput.cropFortune[crop], true);
		currentDivisors[crop] = (hr / currentWheatDropsHr) * 100_000;
	}

	return RAW_FARMING_ERAS.map((era, index) => {
		const startTimestamp = parseUtcDateToUnixSeconds(era.startDate);
		const nextEra = RAW_FARMING_ERAS[index + 1];
		const endTimestamp = nextEra ? parseUtcDateToUnixSeconds(nextEra.startDate) : Number.MAX_SAFE_INTEGER;

		const crops = {} as Record<WeightCrop, FarmingEraCropRate>;
		for (const crop of WEIGHT_CROPS) {
			const fortune = era.cropFortune[crop];
			const dropsPerHour = calcHourlyDrops(crop, fortune, era.hasCropFever);
			const dropsPer20Min = (dropsPerHour / BLOCKS_PER_HOUR) * BLOCKS_PER_CONTEST;
			const divisor = (dropsPerHour / currentWheatDropsHr) * 100_000;
			const multiplierVsCurrent = currentDivisors[crop] / divisor;

			crops[crop] = {
				fortune,
				dropsPerHour,
				dropsPer20Min,
				divisor,
				multiplierVsCurrent,
			};
		}

		return {
			...era,
			startTimestamp,
			endTimestamp,
			wheatMultiplierVsCurrent: crops[Crop.Wheat].multiplierVsCurrent,
			crops,
		};
	});
}

export const FARMING_ERAS: readonly FarmingEra[] = buildFarmingEras();

export const CROP_DIVISORS: Record<WeightCrop, number> = Object.fromEntries(
	WEIGHT_CROPS.map((crop) => [crop, FARMING_ERAS[FARMING_ERAS.length - 1]!.crops[crop].divisor])
) as Record<WeightCrop, number>;

export const MAX_MANUAL_WEIGHT_PER_HOUR =
	FARMING_ERAS[FARMING_ERAS.length - 1]!.crops[Crop.Wheat].dropsPerHour / CROP_DIVISORS[Crop.Wheat];

export const CONTEST_CAP_HEADROOM = 1.2;

export function getEraForTimestamp(timestampSeconds: number): FarmingEra {
	for (let i = FARMING_ERAS.length - 1; i >= 0; i--) {
		const era = FARMING_ERAS[i]!;
		if (timestampSeconds >= era.startTimestamp) {
			return era;
		}
	}
	return FARMING_ERAS[0]!;
}
