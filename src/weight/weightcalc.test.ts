import { describe, expect, it, test } from 'vitest';
import { Crop } from '../constants/crops.js';
import { Pest } from '../constants/pests.js';
import { CROP_WEIGHT } from '../constants/weight.js';
import { parseRawJacobContests } from '../util/jacob.js';
import { uncountedCropsFromPests } from '../util/pests.js';
import { CROP_DIVISORS, FARMING_ERAS, getEraForTimestamp, WEIGHT_CROPS, type WeightCrop } from './farming-eras.js';
import {
	ALLOWANCE_SOFT_CAP,
	CROP_LEGACY_PEST_GAP,
	KILLS_PER_2CROP_CONTEST,
	KILLS_PER_3CROP_CONTEST,
	LEGACY_PEST_BASE_RATE,
	PEST_KEPT_WEIGHT,
	PEST_PROGRESSION_TIERS,
	SINGLE_CROP_PEST_WEIGHT_SPECS,
} from './pests.js';
import type { SingleCropPestWeightSpec, WeightContestEntry } from './types.js';
import { calcWeightForCrop, createFarmingWeightCalculator } from './weightcalc.js';

function emptyCrops(): Record<WeightCrop, number> {
	return Object.fromEntries(WEIGHT_CROPS.map((crop) => [crop, 0])) as Record<WeightCrop, number>;
}

function fullCrops(amount = 1_000_000_000_000): Record<WeightCrop, number> {
	return Object.fromEntries(WEIGHT_CROPS.map((crop) => [crop, amount])) as Record<WeightCrop, number>;
}

function expectedCurrentDropAtFortune(spec: SingleCropPestWeightSpec, fortune: number, rareMult = 1.5): number {
	return 160 * (spec.base + fortune / spec.scaleCurrent) + rareMult * spec.rareAmount * 0.0075;
}

function makeLegacyContestsForAllowance(targetAllowance: number): WeightContestEntry[] {
	const c3 = Math.floor(targetAllowance / KILLS_PER_3CROP_CONTEST);
	const c2 = Math.floor((targetAllowance - c3 * KILLS_PER_3CROP_CONTEST) / KILLS_PER_2CROP_CONTEST);
	const tsBase = Math.floor(Date.parse('2025-01-01T00:00:00Z') / 1000);
	const contests: WeightContestEntry[] = [];
	for (let i = 0; i < c3; i++) {
		const ts = tsBase + i * 3600;
		contests.push({ crop: Crop.Wheat, timestamp: ts, collected: 300_000 });
		contests.push({ crop: Crop.Carrot, timestamp: ts, collected: 100_000 });
		contests.push({ crop: Crop.Potato, timestamp: ts, collected: 100_000 });
	}
	for (let i = 0; i < c2; i++) {
		const ts = tsBase + (c3 + i + 10) * 3600;
		contests.push({ crop: Crop.Wheat, timestamp: ts, collected: 300_000 });
		contests.push({ crop: Crop.Carrot, timestamp: ts, collected: 100_000 });
	}
	return contests;
}

const baseCrops = {
	[Crop.Cactus]: CROP_WEIGHT[Crop.Cactus] * 50,
	[Crop.Carrot]: CROP_WEIGHT[Crop.Carrot] * 10,
	[Crop.CocoaBeans]: CROP_WEIGHT[Crop.CocoaBeans] * 10,
	[Crop.Melon]: CROP_WEIGHT[Crop.Melon] * 10,
	[Crop.NetherWart]: CROP_WEIGHT[Crop.NetherWart] * 10,
	[Crop.Potato]: CROP_WEIGHT[Crop.Potato] * 10,
	[Crop.Pumpkin]: CROP_WEIGHT[Crop.Pumpkin] * 10,
	[Crop.SugarCane]: CROP_WEIGHT[Crop.SugarCane] * 50,
	[Crop.Wheat]: CROP_WEIGHT[Crop.Wheat] * 10,
};

describe('crop divisors and farming eras', () => {
	it('anchors Wheat divisor to 100,000 and applies Crop Fever V bumps on 2-block crops', () => {
		expect(Math.round(CROP_DIVISORS[Crop.Wheat])).toBe(100_000);
		expect(Math.round(CROP_DIVISORS[Crop.Cactus])).toBe(208_772);
		expect(Math.round(CROP_DIVISORS[Crop.SugarCane])).toBe(212_500);
		expect(Math.round(CROP_DIVISORS[Crop.Mushroom])).toBe(101_109);
		expect(CROP_WEIGHT[Crop.Wheat]).toBe(CROP_DIVISORS[Crop.Wheat]);
		expect(calcWeightForCrop(Crop.Seeds, 500_000)).toBe(0);
	});

	it('produces 10 chronologically ordered eras ending at 1.0x multiplier', () => {
		expect(FARMING_ERAS).toHaveLength(10);
		for (let i = 1; i < FARMING_ERAS.length; i++) {
			expect(FARMING_ERAS[i]!.startTimestamp).toBeGreaterThan(FARMING_ERAS[i - 1]!.startTimestamp);
			expect(FARMING_ERAS[i]!.wheatMultiplierVsCurrent).toBeLessThan(
				FARMING_ERAS[i - 1]!.wheatMultiplierVsCurrent
			);
		}
		const latest = FARMING_ERAS[FARMING_ERAS.length - 1]!;
		for (const crop of WEIGHT_CROPS) {
			expect(latest.crops[crop].multiplierVsCurrent).toBeCloseTo(1, 6);
		}
	});

	it('maps timestamps to the exact farming era', () => {
		expect(getEraForTimestamp(Math.floor(Date.parse('2020-12-01T00:00:00Z') / 1000)).id).toBe('jacob-launch');
		expect(getEraForTimestamp(Math.floor(Date.parse('2023-02-20T00:00:00Z') / 1000)).id).toBe('garden-1-0');
		expect(getEraForTimestamp(Math.floor(Date.parse('2026-10-01T00:00:00Z') / 1000)).id).toBe('greenhouse');
	});
});

test('Basic weight and flat Mushroom calculation (no Mooshroom Cow dynamic scaling)', () => {
	const weight = createFarmingWeightCalculator({
		collection: {
			...baseCrops,
			[Crop.Mushroom]: CROP_WEIGHT[Crop.Mushroom] * 10,
		},
	});

	const info = weight.getWeightInfo();
	expect(info.cropWeights[Crop.Mushroom]).toBeCloseTo(10, 6);
	expect(info.totalWeight).toBeCloseTo(180, 6);
});

test('Raw Hypixel jacob2.contests dictionary parses medals, historical bonuses, and legacy pest credits', () => {
	const rawContests = {
		'350:12_9:POTATO_ITEM': {
			collected: 1290423,
			claimed_medal: 'diamond',
			claimed_participants: 1472,
			claimed_position: 19,
			claimed_rewards: true,
		},
		'350:12_9:WHEAT': { collected: 19440 },
		'351:4_17:WHEAT': {
			collected: 77695,
			claimed_medal: 'silver',
			claimed_participants: 2255,
			claimed_position: 525,
			claimed_rewards: true,
		},
		'351:4_17:MUSHROOM_COLLECTION': { collected: 507 },
		'351:7_20:SUGAR_CANE': {
			collected: 22883,
			claimed_medal: 'bronze',
			claimed_participants: 1152,
			claimed_position: 467,
			claimed_rewards: true,
		},
		'352:4_11:MUSHROOM_COLLECTION': { collected: 62 },
		'352:4_17:INK_SACK:3': {
			collected: 44502,
			claimed_medal: 'silver',
			claimed_participants: 988,
			claimed_position: 225,
			claimed_rewards: true,
		},
		'352:4_17:MUSHROOM_COLLECTION': { collected: 5608 },
		'352:4_17:SUGAR_CANE': { collected: 2240 },
		'352:4_26:WHEAT': {
			collected: 358095,
			claimed_medal: 'platinum',
			claimed_participants: 1349,
			claimed_position: 49,
			claimed_rewards: true,
		},
	};

	const parsed = parseRawJacobContests(rawContests);
	expect(parsed).toHaveLength(10);
	expect(parsed.find((c) => c.crop === Crop.CocoaBeans)?.collected).toBe(44502);

	const weight = createFarmingWeightCalculator({
		collection: baseCrops,
		pests: { pest_fly_1: 150, pest_beetle_1: 86 },
		farmingXp: 286958923.31966937,
		levelCapUpgrade: 10,
		anitaBonusFarmingFortuneLevel: 15,
		contests: rawContests,
	});

	const info = weight.getWeightInfo();
	expect(weight.earnedMedals.diamond).toBe(1);
	expect(weight.earnedMedals.platinum).toBe(1);
	expect(info.bonusSources['Contest Medals']).toBe(0.75 + 0.5);
	expect(info.historicalContestBonus).toBeGreaterThan(0);
	expect(info.bonusSources['Historical Contests']).toBeCloseTo(info.historicalContestBonus, 9);
	expect(info.pestSummary.legacyPestAllowance).toBeGreaterThan(0);

	const uncounted = uncountedCropsFromPests({ pest_fly_1: 150, pest_beetle_1: 86 });
	expect(info.uncountedCrops[Crop.Wheat]).toBeCloseTo(uncounted[Crop.Wheat] ?? 0, 6);
	expect(info.uncountedCrops[Crop.NetherWart]).toBeCloseTo(uncounted[Crop.NetherWart] ?? 0, 6);
});

describe('FarmingWeight calculator', () => {
	it('credits pre-Greenhouse Jacob contests historically while leaving Greenhouse-era contests at +0 bonus', () => {
		const collections = emptyCrops();
		collections[Crop.Wheat] = 50_000_000;

		const result = createFarmingWeightCalculator({
			collection: collections,
			contests: [
				{
					crop: Crop.Wheat,
					timestamp: Math.floor(Date.parse('2020-11-10T00:00:00Z') / 1000),
					collected: 200_000,
				},
				{
					crop: Crop.Wheat,
					timestamp: Math.floor(Date.parse('2026-11-20T00:00:00Z') / 1000),
					collected: 10_000_000,
				},
			],
		}).getWeightInfo();

		expect(result.historicalContestBonus).toBeGreaterThan(4.5);
		expect(result.overCapContests).toBe(1);
		expect(result.totalWeight).toBeGreaterThan(504);
	});

	it('subtracts Lunar Moth across all three flowers at 3,000 FF past the 50 free kills', () => {
		const collections = emptyCrops();
		collections[Crop.Sunflower] = 50_000_000;
		collections[Crop.Moonflower] = 50_000_000;
		collections[Crop.WildRose] = 50_000_000;

		const result = createFarmingWeightCalculator({
			collection: collections,
			pests: { pest_lunar_moth_1: 1000 },
		}).getWeightInfo();

		expect(result.uncountedCrops[Crop.Sunflower]).toBeGreaterThan(35_000_000);
		expect(result.uncountedCrops[Crop.Moonflower]).toBeCloseTo(result.uncountedCrops[Crop.Sunflower], 2);
		expect(result.uncountedCrops[Crop.WildRose]).toBeGreaterThan(35_000_000);
	});

	it('floors pest-subtracted crops at their proven pre-pest Jacob contest total', () => {
		const collections = emptyCrops();
		collections[Crop.Wheat] = 5_000_000;

		const result = createFarmingWeightCalculator({
			collection: collections,
			pests: { pest_fly_1: 10_000 },
			contests: [
				{
					crop: Crop.Wheat,
					timestamp: Math.floor(Date.parse('2023-05-01T00:00:00Z') / 1000),
					collected: 250_000,
				},
				{
					crop: Crop.Wheat,
					timestamp: Math.floor(Date.parse('2023-05-02T00:00:00Z') / 1000),
					collected: 250_000,
				},
				{
					crop: Crop.Wheat,
					timestamp: Math.floor(Date.parse('2024-05-01T00:00:00Z') / 1000),
					collected: 500_000,
				},
			],
		}).getWeightInfo();

		const wheat = result.cropBreakdown[Crop.Wheat];
		expect(wheat.floored).toBe(true);
		expect(wheat.prePestFloorWeight).toBeCloseTo(5, 4);
		expect(wheat.weight).toBeCloseTo(5, 4);
		expect(result.pestDeficitWeight).toBeGreaterThan(0);
	});

	it('estimates legacy pest kills from 2-crop & 3-crop windows while ignoring tiny tap-ins and post-cutoff contests', () => {
		const collections = emptyCrops();
		collections[Crop.Wheat] = 500_000_000;

		const tsBase = Math.floor(Date.parse('2025-05-01T00:00:00Z') / 1000);
		const postCutoff = Math.floor(Date.parse('2026-12-01T00:00:00Z') / 1000);
		const contests: WeightContestEntry[] = [];
		for (let i = 0; i < 40; i++) {
			contests.push({ crop: Crop.Wheat, timestamp: tsBase + i * 3600, collected: 300_000 });
		}
		for (let i = 0; i < 20; i++) {
			const ts = tsBase + (100 + i) * 3600;
			contests.push({ crop: Crop.Wheat, timestamp: ts, collected: 300_000 });
			contests.push({ crop: Crop.Carrot, timestamp: ts, collected: 50_000 });
		}
		for (let i = 0; i < 10; i++) {
			const ts = tsBase + (200 + i) * 3600;
			contests.push({ crop: Crop.Wheat, timestamp: ts, collected: 300_000 });
			contests.push({ crop: Crop.Carrot, timestamp: ts, collected: 50_000 });
			contests.push({ crop: Crop.Potato, timestamp: ts, collected: 50_000 });
		}
		// Tiny tap-ins (< 0.03w) should be ignored
		for (let i = 0; i < 10; i++) {
			const ts = tsBase + (300 + i) * 3600;
			contests.push({ crop: Crop.Wheat, timestamp: ts, collected: 500 });
			contests.push({ crop: Crop.Carrot, timestamp: ts, collected: 500 });
			contests.push({ crop: Crop.Potato, timestamp: ts, collected: 500 });
		}
		// Post-cutoff windows cannot expand the frozen allowance
		for (let i = 0; i < 50; i++) {
			const ts = postCutoff + i * 3600;
			contests.push({ crop: Crop.Wheat, timestamp: ts, collected: 300_000 });
			contests.push({ crop: Crop.Carrot, timestamp: ts, collected: 50_000 });
			contests.push({ crop: Crop.Potato, timestamp: ts, collected: 50_000 });
		}

		const expectedAllowance = 20 * KILLS_PER_2CROP_CONTEST + 10 * KILLS_PER_3CROP_CONTEST;
		const result = createFarmingWeightCalculator({
			collection: collections,
			pests: { [Pest.Fly]: 10_000 },
			contests,
		}).getWeightInfo();

		expect(result.pestSummary.legacyPestAllowance).toBe(expectedAllowance);
		expect(result.pestSummary.legacyPestKills).toBe(expectedAllowance);
		expect(result.pestSummary.modernPestKills).toBe(10_000 - expectedAllowance);
	});

	it('never creates free weight above raw crop collections even with small kills and full credits', () => {
		const collections = emptyCrops();
		collections[Crop.Carrot] = 1_000_000;
		const contests = makeLegacyContestsForAllowance(5_000);

		const result = createFarmingWeightCalculator({
			collection: collections,
			pests: { [Pest.Cricket]: 500 },
			contests,
		}).getWeightInfo();

		const rawCarrotWeight = collections[Crop.Carrot] / CROP_DIVISORS[Crop.Carrot];
		expect(result.cropWeight).toBeLessThanOrEqual(rawCarrotWeight + 1e-9);
	});

	it('skips pest subtraction completely for the first 50 kills of any pest', () => {
		const collections = emptyCrops();
		collections[Crop.Wheat] = 1_000_000;
		collections[Crop.Sunflower] = 1_000_000;

		const result = createFarmingWeightCalculator({
			collection: collections,
			pests: { pest_fly_1: 50, pest_mouse_1: 50, pest_lunar_moth_1: 50 },
		}).getWeightInfo();

		for (const crop of WEIGHT_CROPS) {
			expect(result.uncountedCrops[crop]).toBe(0);
		}
		expect(result.pestSummary.totalCountedKills).toBe(0);
		expect(result.pestCreditWeight).toBe(0);
	});

	it('equalizes marginal weight across all 13 pests with zero cross-pest dilution', () => {
		for (const allowanceTarget of [0, 350_000, 420_000]) {
			const pests: Record<string, number> = {};
			for (const spec of SINGLE_CROP_PEST_WEIGHT_SPECS) pests[spec.pest] = 30_000;
			const contests = makeLegacyContestsForAllowance(allowanceTarget);
			const collections = fullCrops();
			const base = createFarmingWeightCalculator({ collection: collections, pests, contests }).getWeightInfo();

			const gains: number[] = [];
			for (const spec of SINGLE_CROP_PEST_WEIGHT_SPECS) {
				const nextPests = { ...pests, [spec.pest]: pests[spec.pest]! + 1_000 };
				const nextCols = {
					...collections,
					[spec.crop]: collections[spec.crop] + 1_000 * expectedCurrentDropAtFortune(spec, 3000),
				};
				const next = createFarmingWeightCalculator({
					collection: nextCols,
					pests: nextPests,
					contests,
				}).getWeightInfo();
				gains.push((next.totalWeight - base.totalWeight) / 1_000);
			}

			for (const g of gains) {
				expect(g).toBeGreaterThanOrEqual(PEST_KEPT_WEIGHT - 1e-6);
				expect(g).toBeCloseTo(gains[0]!, 6);
			}
			if (allowanceTarget <= 350_000) {
				for (const g of gains) {
					expect(g).toBeCloseTo(PEST_KEPT_WEIGHT, 6);
				}
			}
		}

		// 30k Fly + 30k Cricket + 56k legacy allowance, +1,000 Crickets vs +1,000 Flies at 3,000 FF
		const pests = { [Pest.Fly]: 30_000, [Pest.Cricket]: 30_000 };
		const contests = makeLegacyContestsForAllowance(56_000);
		const collections = fullCrops();
		const cricketSpec = SINGLE_CROP_PEST_WEIGHT_SPECS.find((s) => s.pest === Pest.Cricket)!;
		const flySpec = SINGLE_CROP_PEST_WEIGHT_SPECS.find((s) => s.pest === Pest.Fly)!;
		const before = createFarmingWeightCalculator({ collection: collections, pests, contests }).getWeightInfo();

		const afterCricket = createFarmingWeightCalculator({
			collection: {
				...collections,
				[Crop.Carrot]: collections[Crop.Carrot] + 1_000 * expectedCurrentDropAtFortune(cricketSpec, 3000),
			},
			pests: { ...pests, [Pest.Cricket]: pests[Pest.Cricket] + 1_000 },
			contests,
		}).getWeightInfo();
		const afterFly = createFarmingWeightCalculator({
			collection: {
				...collections,
				[Crop.Wheat]: collections[Crop.Wheat] + 1_000 * expectedCurrentDropAtFortune(flySpec, 3000),
			},
			pests: { ...pests, [Pest.Fly]: pests[Pest.Fly] + 1_000 },
			contests,
		}).getWeightInfo();

		const cricketGain = afterCricket.totalWeight - before.totalWeight;
		const flyGain = afterFly.totalWeight - before.totalWeight;
		expect(cricketGain).toBeGreaterThan(50);
		expect(cricketGain).toBeCloseTo(flyGain, 6);
	});

	it('treats a 30k-kill specialist switching to an untouched pest at their total-kill progression tier', () => {
		const collections = fullCrops();
		const flySpec = SINGLE_CROP_PEST_WEIGHT_SPECS.find((s) => s.pest === Pest.Fly)!;
		const cricketSpec = SINGLE_CROP_PEST_WEIGHT_SPECS.find((s) => s.pest === Pest.Cricket)!;

		const pests = { [Pest.Fly]: 30_050, [Pest.Cricket]: 50 };
		const base = createFarmingWeightCalculator({ collection: collections, pests }).getWeightInfo();

		const addFlies = createFarmingWeightCalculator({
			collection: {
				...collections,
				[Crop.Wheat]: collections[Crop.Wheat] + 1_000 * expectedCurrentDropAtFortune(flySpec, 3000),
			},
			pests: { ...pests, [Pest.Fly]: pests[Pest.Fly] + 1_000 },
		}).getWeightInfo();
		const addCrickets = createFarmingWeightCalculator({
			collection: {
				...collections,
				[Crop.Carrot]: collections[Crop.Carrot] + 1_000 * expectedCurrentDropAtFortune(cricketSpec, 3000),
			},
			pests: { ...pests, [Pest.Cricket]: pests[Pest.Cricket] + 1_000 },
		}).getWeightInfo();

		expect(addCrickets.totalWeight - base.totalWeight).toBeCloseTo(addFlies.totalWeight - base.totalWeight, 6);

		// At 100k counted kills (progression credit frozen), switching yields strictly +0.0500 w/kill
		const highPests = { [Pest.Fly]: 100_050, [Pest.Cricket]: 50 };
		const highBase = createFarmingWeightCalculator({ collection: collections, pests: highPests }).getWeightInfo();
		const highCricket = createFarmingWeightCalculator({
			collection: {
				...collections,
				[Crop.Carrot]: collections[Crop.Carrot] + 1_000 * expectedCurrentDropAtFortune(cricketSpec, 3000),
			},
			pests: { ...highPests, [Pest.Cricket]: highPests[Pest.Cricket] + 1_000 },
		}).getWeightInfo();
		expect((highCricket.totalWeight - highBase.totalWeight) / 1_000).toBeCloseTo(PEST_KEPT_WEIGHT, 6);
	});

	it('converges on +500k runs, keeps 2,500 FF no-swap net positive, and freezes progression credit at 4,386.73', () => {
		const collections = fullCrops();
		const maxedPests = { [Pest.Worm]: 260_000 };
		const base = createFarmingWeightCalculator({ collection: collections, pests: maxedPests }).getWeightInfo();
		expect(base.pestProgressionCredit).toBeCloseTo(4_386.73, 1);
		expect(PEST_PROGRESSION_TIERS[PEST_PROGRESSION_TIERS.length - 1]!.fortune).toBe(3000);

		const withFreeKills = { ...maxedPests, [Pest.Fly]: 50, [Pest.Cricket]: 50 };
		const freeBase = createFarmingWeightCalculator({
			collection: collections,
			pests: withFreeKills,
		}).getWeightInfo();
		const flySpec = SINGLE_CROP_PEST_WEIGHT_SPECS.find((s) => s.pest === Pest.Fly)!;
		const cricketSpec = SINGLE_CROP_PEST_WEIGHT_SPECS.find((s) => s.pest === Pest.Cricket)!;

		const plus500kFly = createFarmingWeightCalculator({
			collection: {
				...collections,
				[Crop.Wheat]: collections[Crop.Wheat] + 500_000 * expectedCurrentDropAtFortune(flySpec, 3000),
			},
			pests: { ...withFreeKills, [Pest.Fly]: withFreeKills[Pest.Fly] + 500_000 },
		}).getWeightInfo();
		const plus500kCricket = createFarmingWeightCalculator({
			collection: {
				...collections,
				[Crop.Carrot]: collections[Crop.Carrot] + 500_000 * expectedCurrentDropAtFortune(cricketSpec, 3000),
			},
			pests: { ...withFreeKills, [Pest.Cricket]: withFreeKills[Pest.Cricket] + 500_000 },
		}).getWeightInfo();

		expect(plus500kFly.totalWeight - freeBase.totalWeight).toBeCloseTo(25_000, 1);
		expect(plus500kCricket.totalWeight - freeBase.totalWeight).toBeCloseTo(25_000, 1);

		let mixCols = { ...collections };
		const mixPests: Record<string, number> = { ...maxedPests };
		for (const spec of SINGLE_CROP_PEST_WEIGHT_SPECS) mixPests[spec.pest] = Math.max(mixPests[spec.pest] ?? 0, 50);
		const mixBase = createFarmingWeightCalculator({ collection: mixCols, pests: mixPests }).getWeightInfo();

		const killsPerPest = Math.floor(100_000 / SINGLE_CROP_PEST_WEIGHT_SPECS.length);
		const mixPestsAfter = { ...mixPests };
		for (const spec of SINGLE_CROP_PEST_WEIGHT_SPECS) {
			mixPestsAfter[spec.pest] = (mixPestsAfter[spec.pest] ?? 0) + killsPerPest;
			mixCols = {
				...mixCols,
				[spec.crop]: mixCols[spec.crop] + killsPerPest * expectedCurrentDropAtFortune(spec, 2500),
			};
		}
		const mixAfter = createFarmingWeightCalculator({ collection: mixCols, pests: mixPestsAfter }).getWeightInfo();
		const avgNoSwapGain =
			(mixAfter.totalWeight - mixBase.totalWeight) / (killsPerPest * SINGLE_CROP_PEST_WEIGHT_SPECS.length);
		expect(avgNoSwapGain).toBeGreaterThan(0.005);
	});

	it('applies the 180k allowance soft cap while protecting rotating, single-crop, and high-streak hunters', () => {
		const tsBase = Math.floor(Date.parse('2025-01-01T00:00:00Z') / 1000);
		const sixCrops = [Crop.Wheat, Crop.Carrot, Crop.Potato, Crop.Pumpkin, Crop.Melon, Crop.SugarCane] as const;

		// 1) Unfocused low-streak farmer above 180k -> trimmed to soft cap
		const passiveContests: WeightContestEntry[] = [];
		for (let i = 0; i < 1000; i++) {
			const ts = tsBase + i * 7200;
			const c1 = sixCrops[i % 6]!;
			const c2 = sixCrops[(i + 1) % 6]!;
			const c3 = sixCrops[(i + 2) % 6]!;
			passiveContests.push({ crop: c1, timestamp: ts, collected: Math.round(CROP_DIVISORS[c1] * 2) });
			passiveContests.push({ crop: c2, timestamp: ts, collected: Math.round(CROP_DIVISORS[c2] * 0.2) });
			passiveContests.push({ crop: c3, timestamp: ts, collected: Math.round(CROP_DIVISORS[c3] * 0.1) });
		}
		const passiveRes = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 150_000 },
			contests: passiveContests,
		}).getWeightInfo();
		expect(passiveRes.pestSummary.baseLegacyAllowance).toBe(350_000);
		expect(passiveRes.pestSummary.legacyPestAllowance).toBe(ALLOWANCE_SOFT_CAP);

		// 2) Same pattern below 180k (175k) is untouched
		const smallPassiveRes = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 100_000 },
			contests: passiveContests.slice(0, 500 * 3),
		}).getWeightInfo();
		expect(smallPassiveRes.pestSummary.legacyPestAllowance).toBe(175_000);

		// 3) Rotating specialist protected by 30-day crop focus
		const rotatingContests: WeightContestEntry[] = [];
		const fourCrops = [Crop.Wheat, Crop.Carrot, Crop.Potato, Crop.Pumpkin] as const;
		for (let m = 0; m < 4; m++) {
			const monthStart = tsBase + m * 2_592_000;
			const mainCrop = fourCrops[m]!;
			const off1 = fourCrops[(m + 1) % 4]!;
			const off2 = fourCrops[(m + 2) % 4]!;
			let ts = monthStart;
			for (let i = 0; i < 250; i++) {
				ts += i % 4 === 1 ? 3600 : 7200;
				rotatingContests.push({
					crop: mainCrop,
					timestamp: ts,
					collected: Math.round(CROP_DIVISORS[mainCrop] * 2),
				});
				rotatingContests.push({
					crop: off1,
					timestamp: ts,
					collected: Math.round(CROP_DIVISORS[off1] * 0.15),
				});
				rotatingContests.push({
					crop: off2,
					timestamp: ts,
					collected: Math.round(CROP_DIVISORS[off2] * 0.15),
				});
			}
		}
		const rotatingRes = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 350_000 },
			contests: rotatingContests,
		}).getWeightInfo();
		expect(rotatingRes.pestSummary.legacyPestAllowance).toBe(350_000);

		// 4) Single-crop low-streak specialist protected by crop focus safeguard
		const singleCropLowStreak: WeightContestEntry[] = [];
		for (let i = 0; i < 1000; i++) {
			const ts = tsBase + i * 7200;
			singleCropLowStreak.push({ crop: Crop.Wheat, timestamp: ts, collected: 300_000 });
			singleCropLowStreak.push({ crop: Crop.Carrot, timestamp: ts, collected: 50_000 });
			singleCropLowStreak.push({ crop: Crop.Potato, timestamp: ts, collected: 50_000 });
		}
		const singleSafeguardRes = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 350_000 },
			contests: singleCropLowStreak,
		}).getWeightInfo();
		expect(singleSafeguardRes.pestSummary.legacyPestAllowance).toBe(350_000);

		// 5) Diversified high-streak grinder protected by isolated streak safeguard (30.9% streaks)
		const multiCropHighStreak: WeightContestEntry[] = [];
		let streakTs = tsBase;
		for (let i = 0; i < 1000; i++) {
			streakTs += i > 0 && i % 100 < 31 ? 3600 : 7200;
			const c1 = sixCrops[i % 6]!;
			const c2 = sixCrops[(i + 1) % 6]!;
			const c3 = sixCrops[(i + 2) % 6]!;
			multiCropHighStreak.push({
				crop: c1,
				timestamp: streakTs,
				collected: Math.round(CROP_DIVISORS[c1] * 2),
			});
			multiCropHighStreak.push({
				crop: c2,
				timestamp: streakTs,
				collected: Math.round(CROP_DIVISORS[c2] * 0.2),
			});
			multiCropHighStreak.push({
				crop: c3,
				timestamp: streakTs,
				collected: Math.round(CROP_DIVISORS[c3] * 0.1),
			});
		}
		const streakSafeguardRes = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 350_000 },
			contests: multiCropHighStreak,
		}).getWeightInfo();
		expect(streakSafeguardRes.pestSummary.legacyPestAllowance).toBe(350_000);
	});

	it('eliminates day-boundary sensitivity via exact 30-offset averaging across single-day shifts', () => {
		const fourCrops = [Crop.Wheat, Crop.Carrot, Crop.Potato, Crop.Pumpkin] as const;
		const baseStart = Math.floor(Date.parse('2025-01-01T00:00:00Z') / 1000);

		function buildActiveInactiveRotation(shiftDays: number): WeightContestEntry[] {
			const contests: WeightContestEntry[] = [];
			const startDayTs = baseStart + shiftDays * 86_400;
			for (let period = 0; period < 8; period++) {
				const mainCrop = fourCrops[period % 4]!;
				const off1 = fourCrops[(period + 1) % 4]!;
				const off2 = fourCrops[(period + 2) % 4]!;
				for (let d = 0; d < 24; d++) {
					const dayTs = startDayTs + (period * 30 + d) * 86_400;
					for (const hr of [0, 1, 4, 8, 12]) {
						const ts = dayTs + hr * 3600;
						contests.push({
							crop: mainCrop,
							timestamp: ts,
							collected: Math.round(CROP_DIVISORS[mainCrop] * 1.15),
						});
						contests.push({
							crop: off1,
							timestamp: ts,
							collected: Math.round(CROP_DIVISORS[off1] * 0.45),
						});
						contests.push({
							crop: off2,
							timestamp: ts,
							collected: Math.round(CROP_DIVISORS[off2] * 0.4),
						});
					}
				}
			}
			return contests;
		}

		const allowances = [0, 1, 2, 3, 4, 5, 12, 15, 22].map(
			(shiftDays) =>
				createFarmingWeightCalculator({
					collection: fullCrops(),
					pests: { [Pest.Fly]: 400_000 },
					contests: buildActiveInactiveRotation(shiftDays),
				}).getWeightInfo().pestSummary.legacyPestAllowance
		);

		for (const allowance of allowances) {
			expect(allowance).toBe(allowances[0]);
		}
	});

	it('is invariant to contest ordering and ignores post-cutoff contests for all frozen legacy signals', () => {
		const tsBase = Math.floor(Date.parse('2025-03-01T00:00:00Z') / 1000);
		const postCutoff = Math.floor(Date.parse('2026-12-01T00:00:00Z') / 1000);
		const contests: WeightContestEntry[] = [];
		let ts = tsBase;
		for (let i = 0; i < 700; i++) {
			ts += i > 0 && i % 5 === 0 ? 3600 : 7200;
			const first = i % 2 === 0 ? Crop.Wheat : Crop.Carrot;
			contests.push({ crop: first, timestamp: ts, collected: Math.round(CROP_DIVISORS[first] * 0.48) });
			contests.push({
				crop: Crop.Potato,
				timestamp: ts,
				collected: Math.round(CROP_DIVISORS[Crop.Potato] * 0.3),
			});
			contests.push({
				crop: Crop.Pumpkin,
				timestamp: ts,
				collected: Math.round(CROP_DIVISORS[Crop.Pumpkin] * 0.22),
			});
		}

		const ordered = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 300_000 },
			contests,
		}).getWeightInfo();

		const reordered = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 300_000 },
			contests: [...contests].reverse(),
		}).getWeightInfo();

		expect(reordered.pestSummary.baseLegacyAllowance).toBe(ordered.pestSummary.baseLegacyAllowance);
		expect(reordered.pestSummary.legacyPestAllowance).toBe(ordered.pestSummary.legacyPestAllowance);
		expect(reordered.pestSummary.legacyPestRate).toBeCloseTo(ordered.pestSummary.legacyPestRate, 12);
		expect(reordered.totalWeight).toBeCloseTo(ordered.totalWeight, 9);

		const withFuture = [...contests];
		for (let i = 0; i < 500; i++) {
			const futureTs = postCutoff + i * 3600;
			withFuture.push({ crop: Crop.Wheat, timestamp: futureTs, collected: 500_000 });
			withFuture.push({ crop: Crop.Carrot, timestamp: futureTs, collected: 500_000 });
			withFuture.push({ crop: Crop.Potato, timestamp: futureTs, collected: 500_000 });
		}
		const afterFuture = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 300_000 },
			contests: withFuture,
		}).getWeightInfo();

		expect(afterFuture.pestSummary.baseLegacyAllowance).toBe(ordered.pestSummary.baseLegacyAllowance);
		expect(afterFuture.pestSummary.legacyPestAllowance).toBe(ordered.pestSummary.legacyPestAllowance);
		expect(afterFuture.pestSummary.legacyPestRate).toBeCloseTo(ordered.pestSummary.legacyPestRate, 12);
		expect(afterFuture.historicalContestBonus).toBeCloseTo(ordered.historicalContestBonus, 12);
		expect(afterFuture.totalWeight).toBeCloseTo(ordered.totalWeight, 9);
	});

	it('attributes pest credits back onto crops so cropWeights always sum exactly to cropWeight', () => {
		// Mimics a legacy pest farmer whose Cactus raw post-buff subtraction exceeds collection
		// while legacy + progression credits cover the shortfall and refund remaining subtraction
		const collections = emptyCrops();
		collections[Crop.Cactus] = 1_023_900_000;
		collections[Crop.Wheat] = 1_043_300_000;
		collections[Crop.Pumpkin] = 1_014_600_000;
		collections[Crop.Melon] = 500_000_000; // zero Worm kills -> must receive 0 pest credit

		const result = createFarmingWeightCalculator({
			collection: collections,
			pests: { [Pest.Mite]: 25_984, [Pest.Fly]: 6_408, [Pest.Rat]: 14_379 },
			contests: makeLegacyContestsForAllowance(45_000),
		}).getWeightInfo();

		const sumCropWeights = Object.values(result.cropWeights).reduce((a, b) => a + b, 0);
		expect(sumCropWeights).toBeCloseTo(result.cropWeight, 9);

		// Cactus is restored to a positive weight (not floored to 0) and Melon gets 0 credit
		const cactus = result.cropBreakdown[Crop.Cactus];
		expect(cactus.floored).toBe(false);
		expect(cactus.weight).toBeGreaterThan(2_000);
		expect(cactus.pestCredit).toBeGreaterThan(0);
		expect(cactus.netUncounted).toBeLessThan(cactus.uncounted);
		expect((cactus.collection - cactus.netUncounted) / cactus.divisor).toBeCloseTo(cactus.weight, 9);

		expect(result.cropBreakdown[Crop.Melon].pestCredit).toBe(0);
		expect(result.cropBreakdown[Crop.Melon].weight).toBeCloseTo(
			collections[Crop.Melon] / CROP_DIVISORS[Crop.Melon],
			9
		);

		for (const crop of WEIGHT_CROPS) {
			const row = result.cropBreakdown[crop];
			expect(row.weight).toBeGreaterThanOrEqual(row.prePestFloorWeight - 1e-9);
			expect(row.weight).toBeLessThanOrEqual(row.collection / row.divisor + 1e-9);
			expect(row.pestCredit).toBeGreaterThanOrEqual(0);
			expect(row.pestCredit).toBeLessThanOrEqual(row.uncounted / row.divisor + 1e-9);
		}
	});

	it('uses the 1,000-crop floor before Nov 19 2024 and phases in contest crop-mix rate up to 200k allowance', () => {
		const prePatchTs = Math.floor(Date.UTC(2024, 5, 1, 0, 0, 0) / 1000);
		const postPatchTs = Math.floor(Date.UTC(2025, 5, 1, 0, 0, 0) / 1000);

		// 2,000 Melon is ~0.004w (< 0.03w), so it qualifies pre-Nov-19-2024 (>= 1,000 crops) but not after
		const contests: WeightContestEntry[] = [
			// Pre-patch 3-crop window with 2,000 Melon, 1,500 Carrot, 1,000 Potato -> qualifies (350 kills)
			{ crop: Crop.Melon, timestamp: prePatchTs, collected: 2_000 },
			{ crop: Crop.Carrot, timestamp: prePatchTs, collected: 1_500 },
			{ crop: Crop.Potato, timestamp: prePatchTs, collected: 1_000 },
			// Pre-patch window with < 1,000 crops -> ignored
			{ crop: Crop.Melon, timestamp: prePatchTs + 3600, collected: 999 },
			{ crop: Crop.Carrot, timestamp: prePatchTs + 3600, collected: 999 },
			{ crop: Crop.Potato, timestamp: prePatchTs + 3600, collected: 999 },
			// Post-patch 3-crop window with 2,000 Melon/Carrot/Potato (< 0.03w) -> ignored
			{ crop: Crop.Melon, timestamp: postPatchTs, collected: 2_000 },
			{ crop: Crop.Carrot, timestamp: postPatchTs, collected: 2_000 },
			{ crop: Crop.Potato, timestamp: postPatchTs, collected: 2_000 },
		];

		const res = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 1_000 },
			contests,
		}).getWeightInfo();

		expect(res.pestSummary.legacyPestAllowance).toBe(KILLS_PER_3CROP_CONTEST);

		// Verify 200k rate phase-in: at 100k allowance (50% of 200k), blend is 25% instead of 50%,
		// and does not shift as future pest kills increase
		const wheatOnly100k: WeightContestEntry[] = [];
		const c3Count = Math.floor(100_000 / KILLS_PER_3CROP_CONTEST); // 285 -> 99,750 allowance
		for (let i = 0; i < c3Count; i++) {
			const ts = postPatchTs + (i + 10) * 3600;
			wheatOnly100k.push({ crop: Crop.Wheat, timestamp: ts, collected: 100_000_000 });
			wheatOnly100k.push({ crop: Crop.Carrot, timestamp: ts, collected: 10_000 });
			wheatOnly100k.push({ crop: Crop.Potato, timestamp: ts, collected: 10_000 });
		}
		const lowKills = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 10_000 },
			contests: wheatOnly100k,
		}).getWeightInfo();
		const highKills = createFarmingWeightCalculator({
			collection: fullCrops(),
			pests: { [Pest.Fly]: 250_000 },
			contests: wheatOnly100k,
		}).getWeightInfo();

		const expectedAllowance = c3Count * KILLS_PER_3CROP_CONTEST;
		const expectedBlend = 0.5 * (expectedAllowance / 200_000);
		const expectedApproxRate =
			LEGACY_PEST_BASE_RATE + expectedBlend * (CROP_LEGACY_PEST_GAP[Crop.Wheat] - LEGACY_PEST_BASE_RATE);
		expect(lowKills.pestSummary.legacyPestRate).toBeCloseTo(expectedApproxRate, 3);
		// Rate must remain frozen regardless of lifetime kills
		expect(highKills.pestSummary.legacyPestRate).toBeCloseTo(lowKills.pestSummary.legacyPestRate, 12);
	});
});
