import { Crop } from '../constants/crops.js';
import { Pest } from '../constants/pests.js';
import { BONUS_WEIGHT, CROP_WEIGHT, TIER_12_MINIONS } from '../constants/weight.js';
import { calculateJacobContestMedal, type JacobContestMedal, parseRawJacobContests } from '../util/jacob.js';
import { getCropFromName } from '../util/names.js';
import {
	CONTEST_CAP_HEADROOM,
	CROP_DIVISORS,
	FARMING_ERAS,
	getEraForTimestamp,
	WEIGHT_CROPS,
	type WeightCrop,
} from './farming-eras.js';
import {
	ALLOWANCE_SOFT_CAP,
	CROP_LEGACY_PEST_GAP,
	FIELD_MOUSE_WEIGHT_DROP_ROWS,
	KILLS_PER_2CROP_CONTEST,
	KILLS_PER_3CROP_CONTEST,
	LEGACY_PEST_BASE_RATE,
	LEGACY_PEST_CONTEST_BLEND,
	LEGACY_PEST_CUTOFF_TIMESTAMP,
	LEGACY_PEST_RATE_BLEND_ALLOWANCE,
	LEGACY_PEST_TIERS,
	LUNAR_MOTH_FLOWER_CROPS,
	MIN_CONTEST_WEIGHT,
	MIN_PRE_SCALING_CONTEST_CROPS,
	normalizePestKills,
	PEST_FORTUNE_SCALING_TIMESTAMP,
	PEST_FREE_KILLS,
	PEST_KEPT_WEIGHT,
	PEST_MAX_FORTUNE,
	PEST_PROGRESSION_TIERS,
	PEST_PROGRESSION_WEIGHT_PER_KILL,
	PEST_SUBTRACTION_PER_KILL,
	PESTS_LAUNCH_TIMESTAMP,
	SINGLE_CROP_PEST_WEIGHT_SPECS,
} from './pests.js';
import type {
	CropWeightBreakdown,
	EraContestSummary,
	FarmingWeightContestInput,
	FarmingWeightInfo,
	FarmingWeightResult,
	PestWeightSummary,
	WeightContestEntry,
} from './types.js';

// Thresholds for trimming passive multi-crop contest allowances above ALLOWANCE_SOFT_CAP
const SOFT_CAP_DAY_SEC = 86_400;
const SOFT_CAP_WINDOW_DAYS = 30;
const SOFT_CAP_STREAK_GAP_SEC = 3_700;
const SOFT_CAP_FOCUS_LOW = 0.085;
const SOFT_CAP_FOCUS_HIGH = 0.1;
const SOFT_CAP_CROP_SAFEGUARD_LOW = 0.5;
const SOFT_CAP_CROP_SAFEGUARD_HIGH = 0.6;
const SOFT_CAP_STREAK_SAFEGUARD_LOW = 0.25;
const SOFT_CAP_STREAK_SAFEGUARD_HIGH = 0.3;

export function createFarmingWeightCalculator(info?: FarmingWeightInfo) {
	return new FarmingWeight(info);
}

function isWeightCrop(crop: Crop | undefined): crop is WeightCrop {
	return crop !== undefined && crop !== Crop.Seeds;
}

function emptyWeightCropMap(): Record<WeightCrop, number> {
	return Object.fromEntries(WEIGHT_CROPS.map((crop) => [crop, 0])) as Record<WeightCrop, number>;
}

function emptyPestSummary(): PestWeightSummary {
	return {
		totalKills: 0,
		totalCountedKills: 0,
		baseLegacyAllowance: 0,
		legacyPestAllowance: 0,
		legacyPestKills: 0,
		modernPestKills: 0,
		legacyPestRate: LEGACY_PEST_BASE_RATE,
	};
}

function resolveCrop(crop: Crop | string | undefined): WeightCrop | undefined {
	if (!crop) return undefined;
	if (WEIGHT_CROPS.includes(crop as WeightCrop)) return crop as WeightCrop;
	const parsed = getCropFromName(crop);
	return isWeightCrop(parsed) ? parsed : undefined;
}

function clamp01(value: number): number {
	return Math.max(0, Math.min(1, value));
}

/**
 * Calculates uncounted pest crop drops using the fixed 3,000 Fortune subtraction baseline
 * past the first 50 free kills per pest, leaving 0.05 weight per kill unsubtracted.
 */
export function calcUncountedCropsFromPests(pestKills: Record<string, unknown>): {
	uncountedCrops: Record<WeightCrop, number>;
	totalKills: number;
	totalCountedKills: number;
} {
	const normalized = normalizePestKills(pestKills);
	const drops = emptyWeightCropMap();
	let totalKills = 0;
	let totalCountedKills = 0;

	for (const spec of SINGLE_CROP_PEST_WEIGHT_SPECS) {
		const kills = normalized[spec.pest];
		totalKills += kills;
		const counted = Math.max(0, kills - PEST_FREE_KILLS);
		if (counted <= 0) continue;
		totalCountedKills += counted;
		drops[spec.crop] +=
			counted * PEST_SUBTRACTION_PER_KILL[spec.pest as Exclude<Pest, Pest.Mouse | Pest.LunarMoth>];
	}

	// Field Mouse drops one random crop per kill across 14 weighted rolls
	const mouseKills = normalized[Pest.Mouse];
	totalKills += mouseKills;
	const mouseCounted = Math.max(0, mouseKills - PEST_FREE_KILLS);
	if (mouseCounted > 0) {
		totalCountedKills += mouseCounted;
		for (const row of FIELD_MOUSE_WEIGHT_DROP_ROWS) {
			const grossPerKill = row.chance * 160 * (row.base + PEST_MAX_FORTUNE / row.scaleCurrent);
			const keptPerKill = row.chance * PEST_KEPT_WEIGHT * CROP_DIVISORS[row.crop];
			drops[row.crop] += mouseCounted * Math.max(0, grossPerKill - keptPerKill);
		}
	}

	// Lunar Moth drops all three flowers at once, splitting the 0.05 kept weight equally across them
	const lunarKills = normalized[Pest.LunarMoth];
	totalKills += lunarKills;
	const lunarCounted = Math.max(0, lunarKills - PEST_FREE_KILLS);
	if (lunarCounted > 0) {
		totalCountedKills += lunarCounted;
		const grossPerFlower = 160 * (2 + PEST_MAX_FORTUNE / 11);
		for (const flower of LUNAR_MOTH_FLOWER_CROPS) {
			const keptPerKill = (1 / 3) * PEST_KEPT_WEIGHT * CROP_DIVISORS[flower];
			drops[flower] += lunarCounted * Math.max(0, grossPerFlower - keptPerKill);
		}
	}

	return { uncountedCrops: drops, totalKills, totalCountedKills };
}

/**
 * Farming Weight calculator class.
 */
export class FarmingWeight {
	declare collection: Record<WeightCrop, number>;
	declare levelCapUpgrade: number;
	declare farmingXp: number;
	declare anitaBonusFarmingFortuneLevel: number;
	declare tier12MinionCount: number;
	declare earnedMedals: Record<'diamond' | 'platinum' | 'gold', number>;
	declare cropWeights: Record<WeightCrop, number>;
	declare bonusSources: Record<string, number>;
	declare uncountedCrops: Record<WeightCrop, number>;
	declare prePestFloors: Record<WeightCrop, number>;

	private pestKills: Record<string, unknown> = {};
	private contests: WeightContestEntry[] = [];
	private pestProgressionCredit = 0;
	private legacyPestCredit = 0;
	private pestSummary: PestWeightSummary;
	private historicalContestBonus = 0;
	private eraBreakdown: EraContestSummary[] = [];
	private totalContests = 0;
	private overCapContests = 0;

	readonly info?: FarmingWeightInfo;

	constructor(info?: FarmingWeightInfo) {
		this.info = info;

		this.collection = emptyWeightCropMap();
		this.cropWeights = emptyWeightCropMap();
		this.uncountedCrops = emptyWeightCropMap();
		this.prePestFloors = emptyWeightCropMap();
		this.pestSummary = emptyPestSummary();
		this.levelCapUpgrade = info?.levelCapUpgrade ?? 0;
		this.anitaBonusFarmingFortuneLevel = info?.anitaBonusFarmingFortuneLevel ?? 0;
		this.farmingXp = info?.farmingXp ?? 0;
		this.earnedMedals = { diamond: 0, platinum: 0, gold: 0 };
		this.tier12MinionCount = 0;
		this.bonusSources = {};

		this.setContests(info?.contests ?? []);
		this.calcUncountedCrops(info?.pests ?? {});
		this.setCropsFromCollections(info?.collection ?? {});
		this.addMinions(info?.minions ?? []);
	}

	/**
	 * Expects a dictionary of collections and amounts keyed by Hypixel SkyBlock IDs or crop names.
	 */
	setCropsFromCollections(collections: Record<string, number>): FarmingWeight {
		this.collection = emptyWeightCropMap();
		for (const crop of WEIGHT_CROPS) {
			if (collections[crop] !== undefined) {
				this.collection[crop] = Math.max(0, Number(collections[crop] ?? 0));
			}
		}
		for (const [key, value] of Object.entries(collections)) {
			if (WEIGHT_CROPS.includes(key as WeightCrop)) continue;
			const crop = resolveCrop(key);
			if (crop) {
				this.collection[crop] = Math.max(0, Number(value ?? 0));
			}
		}
		this.getCropWeights();
		return this;
	}

	setCrop = (crop: Crop, collection: number) => {
		if (isWeightCrop(crop)) {
			this.collection[crop] = Math.max(0, collection);
			this.getCropWeights();
		}
		return this;
	};

	setLevelCap = (levelCap: number) => {
		this.levelCapUpgrade = levelCap;
		return this;
	};

	setFarmingXp = (farmingXp: number) => {
		this.farmingXp = farmingXp;
		return this;
	};

	setAnitaBonusLevel = (anitaBonusFarmingFortuneLevel: number) => {
		this.anitaBonusFarmingFortuneLevel = anitaBonusFarmingFortuneLevel;
		return this;
	};

	addMinions = (minions: string[]) => {
		for (const minion of minions) {
			if (!minion.endsWith('_12')) continue;
			if (!TIER_12_MINIONS.includes(minion)) continue;

			this.tier12MinionCount++;
		}
		return this;
	};

	setEarnedMedals = ({ diamond, platinum, gold }: { diamond?: number; platinum?: number; gold?: number }) => {
		this.earnedMedals = {
			diamond: diamond ?? this.earnedMedals.diamond,
			platinum: platinum ?? this.earnedMedals.platinum,
			gold: gold ?? this.earnedMedals.gold,
		};

		return this;
	};

	setTier12MinionCount = (count: number) => {
		this.tier12MinionCount = count;
		return this;
	};

	setContests = (contests: FarmingWeightInfo['contests']) => {
		this.earnedMedals = { diamond: 0, platinum: 0, gold: 0 };
		this.contests = [];
		this.prePestFloors = emptyWeightCropMap();

		const entries: FarmingWeightContestInput[] = !contests
			? []
			: Array.isArray(contests)
				? contests
				: parseRawJacobContests(contests).map((c) => ({
						collected: c.collected,
						crop: c.crop,
						timestamp: c.timestamp,
						claimed_position: c.position,
						claimed_participants: c.participants,
						claimed_medal: c.medal,
						medal: c.medal,
					}));

		for (const contest of entries) {
			const medal = (contest.medal as JacobContestMedal | undefined) ?? calculateJacobContestMedal(contest);
			if (medal === 'diamond') {
				this.earnedMedals.diamond++;
			} else if (medal === 'platinum') {
				this.earnedMedals.platinum++;
			} else if (medal === 'gold') {
				this.earnedMedals.gold++;
			}

			const crop = resolveCrop(contest.crop);
			const timestamp = Number(contest.timestamp ?? Number.NaN);
			const collected = Number(contest.collected ?? 0);
			if (crop && Number.isFinite(timestamp) && collected > 0) {
				this.contests.push({ crop, timestamp, collected });
				// Contests before pests launched prove that collection was not earned from pests
				if (timestamp < PESTS_LAUNCH_TIMESTAMP) {
					this.prePestFloors[crop] += collected;
				}
			}
		}

		this.recomputeHistoricalContests();
		this.recomputePests();
		this.getBonusWeights();
		return this;
	};

	calcUncountedCrops = (bestiary: Record<string, unknown>) => {
		this.pestKills = bestiary ?? {};
		this.recomputePests();
		this.getCropWeights();
		return this;
	};

	setPests = (bestiary: Record<string, unknown>) => {
		return this.calcUncountedCrops(bestiary);
	};

	private recomputePests() {
		const { uncountedCrops, totalKills, totalCountedKills } = calcUncountedCropsFromPests(this.pestKills);
		const { baseLegacyAllowance, legacyPestAllowance, legacyPestRate } = this.estimateLegacyPestAllowance();
		const legacyPestKills = Math.min(totalKills, legacyPestAllowance);
		const modernPestKills = Math.max(0, totalKills - legacyPestKills);

		this.uncountedCrops = uncountedCrops;
		this.pestProgressionCredit = this.computePestProgressionCredit(totalCountedKills);
		this.legacyPestCredit = this.computeLegacyPestCredit(legacyPestKills, legacyPestRate);
		this.pestSummary = {
			totalKills,
			totalCountedKills,
			baseLegacyAllowance,
			legacyPestAllowance,
			legacyPestKills,
			modernPestKills,
			legacyPestRate,
		};
	}

	/**
	 * Refunds the gap between a player's assumed Fortune tier and the 3,000 FF subtraction baseline
	 * across their first 100,000 counted kills (shared across all pests).
	 */
	private computePestProgressionCredit(totalCountedKills: number): number {
		if (totalCountedKills <= 0) return 0;

		let credit = 0;

		for (const tier of PEST_PROGRESSION_TIERS) {
			if (tier.fortune >= PEST_MAX_FORTUNE) continue;

			const hi = tier.maxKills ?? Number.POSITIVE_INFINITY;
			const killsInTier = Math.max(0, Math.min(totalCountedKills, hi) - tier.minKills);

			if (killsInTier > 0) {
				credit +=
					killsInTier *
					((PEST_MAX_FORTUNE - tier.fortune) / PEST_MAX_FORTUNE) *
					PEST_PROGRESSION_WEIGHT_PER_KILL;
			}
		}

		return credit;
	}

	/**
	 * Credits the lower drop rates pests had before the pest Fortune buff, stepped through
	 * progressive Fortune tiers up to the player's frozen legacy kill allowance.
	 */
	private computeLegacyPestCredit(legacyPestKills: number, legacyPestRate: number): number {
		if (legacyPestKills <= 0 || legacyPestRate <= 0) return 0;

		let credit = 0;

		for (const tier of LEGACY_PEST_TIERS) {
			if (tier.fortune <= 0) continue;

			const hi = tier.maxKills ?? Number.POSITIVE_INFINITY;
			const killsInTier = Math.max(0, Math.min(legacyPestKills, hi) - tier.minKills);

			if (killsInTier > 0) {
				credit += killsInTier * (tier.fortune / PEST_MAX_FORTUNE) * legacyPestRate;
			}
		}

		return credit;
	}

	/**
	 * Estimates a player's frozen legacy pest kill allowance and blended per-kill gap rate
	 * purely from Jacob's Contests between pest launch and the pest Fortune buff.
	 */
	private estimateLegacyPestAllowance() {
		const countByTs = new Map<number, number>();
		const cropWeight = new Map<WeightCrop, number>();
		const dailyCropWeight = new Map<number, Map<WeightCrop, number>>();
		let weightedGapSum = 0;
		let contestWeightSum = 0;

		for (const contest of this.contests) {
			if (!WEIGHT_CROPS.includes(contest.crop) || contest.collected <= 0) continue;

			if (contest.timestamp < PESTS_LAUNCH_TIMESTAMP || contest.timestamp >= LEGACY_PEST_CUTOFF_TIMESTAMP) {
				continue;
			}

			const contestWeight = contest.collected / CROP_DIVISORS[contest.crop];
			// Before Patch 0.20.8 pest drops did not scale with Farming Fortune, so use a 1,000-crop floor instead of 0.03w
			const qualifies =
				contest.timestamp < PEST_FORTUNE_SCALING_TIMESTAMP
					? contest.collected >= MIN_PRE_SCALING_CONTEST_CROPS
					: contestWeight >= MIN_CONTEST_WEIGHT;
			if (!qualifies) continue;

			countByTs.set(contest.timestamp, (countByTs.get(contest.timestamp) ?? 0) + 1);
			cropWeight.set(contest.crop, (cropWeight.get(contest.crop) ?? 0) + contestWeight);

			const day = Math.floor(contest.timestamp / SOFT_CAP_DAY_SEC);
			let dayMap = dailyCropWeight.get(day);

			if (!dayMap) {
				dayMap = new Map<WeightCrop, number>();
				dailyCropWeight.set(day, dayMap);
			}

			dayMap.set(contest.crop, (dayMap.get(contest.crop) ?? 0) + contestWeight);

			weightedGapSum += contestWeight * CROP_LEGACY_PEST_GAP[contest.crop];
			contestWeightSum += contestWeight;
		}

		// Group qualifying entries by contest window to count 2-crop, 3+ crop, and back-to-back 3+ crop streaks
		const sortedWindows = [...countByTs.entries()].sort((a, b) => a[0] - b[0]);
		let c2 = 0;
		let c3 = 0;
		let c3Streaks = 0;
		let prevTs: number | null = null;
		let prevCount = 0;

		for (const [ts, count] of sortedWindows) {
			if (count === 2) {
				c2++;
			} else if (count >= 3) {
				c3++;
				if (prevTs !== null && ts - prevTs <= SOFT_CAP_STREAK_GAP_SEC && prevCount >= 3) {
					c3Streaks++;
				}
			}
			prevTs = ts;
			prevCount = count;
		}

		const baseLegacyAllowance = c2 * KILLS_PER_2CROP_CONTEST + c3 * KILLS_PER_3CROP_CONTEST;

		let maxLifetimeCropWeight = 0;
		for (const weight of cropWeight.values()) {
			if (weight > maxLifetimeCropWeight) maxLifetimeCropWeight = weight;
		}

		const overallCropFocus = contestWeightSum > 0 ? maxLifetimeCropWeight / contestWeightSum : 0;
		const contestStreakRate = c3 > 0 ? c3Streaks / c3 : 0;

		// Average 30-day crop focus across all 30 daily offsets so calendar boundaries cannot skew the data
		// This is the fallback mechanism for players above the soft cap.
		let monthlyCropFocus = overallCropFocus;
		if (
			contestWeightSum > 0 &&
			baseLegacyAllowance > ALLOWANCE_SOFT_CAP &&
			overallCropFocus < SOFT_CAP_CROP_SAFEGUARD_HIGH &&
			contestStreakRate < SOFT_CAP_STREAK_SAFEGUARD_HIGH &&
			overallCropFocus * contestStreakRate < SOFT_CAP_FOCUS_HIGH
		) {
			let bestSumAcrossOffsets = 0;

			for (let offsetDays = 0; offsetDays < SOFT_CAP_WINDOW_DAYS; offsetDays++) {
				const bucketCropWeight = new Map<number, Map<WeightCrop, number>>();

				for (const [day, dayMap] of dailyCropWeight) {
					const bucket = Math.floor((day + offsetDays) / SOFT_CAP_WINDOW_DAYS);
					let bucketMap = bucketCropWeight.get(bucket);

					if (!bucketMap) {
						bucketMap = new Map<WeightCrop, number>();
						bucketCropWeight.set(bucket, bucketMap);
					}

					for (const [crop, weight] of dayMap) {
						bucketMap.set(crop, (bucketMap.get(crop) ?? 0) + weight);
					}
				}

				for (const bucketMap of bucketCropWeight.values()) {
					let bestInBucket = 0;

					for (const weight of bucketMap.values()) {
						if (weight > bestInBucket) bestInBucket = weight;
					}

					bestSumAcrossOffsets += bestInBucket;
				}
			}

			monthlyCropFocus = bestSumAcrossOffsets / (SOFT_CAP_WINDOW_DAYS * contestWeightSum);
		}

		// Trim excess allowance above 180k when contest history is unusually dense
		const focusScore = monthlyCropFocus * contestStreakRate;
		const focusTrim = clamp01((SOFT_CAP_FOCUS_HIGH - focusScore) / (SOFT_CAP_FOCUS_HIGH - SOFT_CAP_FOCUS_LOW));
		const cropFocusSafeguard = clamp01(
			(SOFT_CAP_CROP_SAFEGUARD_HIGH - overallCropFocus) /
				(SOFT_CAP_CROP_SAFEGUARD_HIGH - SOFT_CAP_CROP_SAFEGUARD_LOW)
		);
		const streakSafeguard = clamp01(
			(SOFT_CAP_STREAK_SAFEGUARD_HIGH - contestStreakRate) /
				(SOFT_CAP_STREAK_SAFEGUARD_HIGH - SOFT_CAP_STREAK_SAFEGUARD_LOW)
		);
		const excessTrimFactor = Math.min(focusTrim, cropFocusSafeguard, streakSafeguard);
		const legacyPestAllowance = Math.floor(
			baseLegacyAllowance - Math.max(0, baseLegacyAllowance - ALLOWANCE_SOFT_CAP) * excessTrimFactor
		);

		// Phase in contest crop-mix influence linearly up to 200k legacy allowance (frozen post-trim value)
		const contestGapMean = contestWeightSum > 0 ? weightedGapSum / contestWeightSum : LEGACY_PEST_BASE_RATE;
		const contestBlend =
			LEGACY_PEST_CONTEST_BLEND * Math.min(1, legacyPestAllowance / LEGACY_PEST_RATE_BLEND_ALLOWANCE);
		const legacyPestRate = LEGACY_PEST_BASE_RATE + contestBlend * (contestGapMean - LEGACY_PEST_BASE_RATE);

		return { baseLegacyAllowance, legacyPestAllowance, legacyPestRate };
	}

	private recomputeHistoricalContests() {
		const eraMap = new Map<string, EraContestSummary>(
			FARMING_ERAS.map((era) => [
				era.id,
				{
					eraId: era.id,
					eraName: era.name,
					patch: era.patch,
					startDate: era.startDate,
					contests: 0,
					overCapContests: 0,
					rawContestWeight: 0,
					cappedContestWeight: 0,
					historicalWeight: 0,
					historicalDelta: 0,
					wheatMultiplier: era.wheatMultiplierVsCurrent,
				},
			])
		);

		let totalContests = 0;
		let overCapContests = 0;

		// Count collection earned in historical contests and credit the difference against current divisors
		for (const contest of this.contests) {
			const era = getEraForTimestamp(contest.timestamp);
			const eraCrop = era.crops[contest.crop];
			const row = eraMap.get(era.id);
			if (!row) continue;

			const cap = eraCrop.dropsPer20Min * CONTEST_CAP_HEADROOM;
			const cappedCollected = Math.min(contest.collected, cap);
			const isOverCap = contest.collected > cap;

			const rawWeight = contest.collected / CROP_DIVISORS[contest.crop];
			const cappedWeight = cappedCollected / CROP_DIVISORS[contest.crop];
			const historicalWeight = cappedCollected / eraCrop.divisor;

			row.contests += 1;

			if (isOverCap) {
				row.overCapContests += 1;
				overCapContests += 1;
			}

			row.rawContestWeight += rawWeight;
			row.cappedContestWeight += cappedWeight;
			row.historicalWeight += historicalWeight;
			row.historicalDelta += Math.max(0, historicalWeight - cappedWeight);

			totalContests += 1;
		}

		this.eraBreakdown = FARMING_ERAS.map((era) => eraMap.get(era.id)!);
		this.historicalContestBonus = this.eraBreakdown.reduce((sum, row) => sum + row.historicalDelta, 0);
		this.totalContests = totalContests;
		this.overCapContests = overCapContests;
	}

	getBonusWeights = () => {
		this.bonusSources = {};

		if (this.farmingXp >= 111_672_425 && this.levelCapUpgrade >= 10) {
			// Farming 60 bonus
			this.bonusSources['Farming 60'] = BONUS_WEIGHT.Farming60Bonus;
		} else if (this.farmingXp >= 55_172_425) {
			// Farming 50 bonus
			this.bonusSources['Farming 50'] = BONUS_WEIGHT.Farming50Bonus;
		}

		// Tier 12 minion bonus
		if (this.tier12MinionCount > 0) {
			this.bonusSources['Tier 12 Minions'] = this.tier12MinionCount * BONUS_WEIGHT.MinionRewardWeight;
		}

		// Anita bonus
		if (this.anitaBonusFarmingFortuneLevel > 0) {
			this.bonusSources['Anita Bonus'] =
				this.anitaBonusFarmingFortuneLevel * BONUS_WEIGHT.AnitaBuffBonusMultiplier;
		}

		const maxMedals = BONUS_WEIGHT.MaxMedalsCounted;
		if (this.earnedMedals.diamond >= maxMedals) {
			this.bonusSources['Contest Medals'] = BONUS_WEIGHT.WeightPerDiamondMedal * BONUS_WEIGHT.MaxMedalsCounted;
		} else {
			const diamond = this.earnedMedals.diamond;
			const platinum = Math.min(maxMedals - diamond, this.earnedMedals.platinum);
			const gold = Math.min(maxMedals - diamond - platinum, this.earnedMedals.gold);

			const medals =
				diamond * BONUS_WEIGHT.WeightPerDiamondMedal +
				platinum * BONUS_WEIGHT.WeightPerPlatinumMedal +
				gold * BONUS_WEIGHT.WeightPerGoldMedal;

			if (medals > 0) {
				this.bonusSources['Contest Medals'] = medals;
			}
		}

		if (this.historicalContestBonus > 0) {
			this.bonusSources['Historical Contests'] = this.historicalContestBonus;
		}

		return this.bonusSources;
	};

	private computeCropState() {
		const cropWeights = emptyWeightCropMap();
		const cropBreakdown = {} as Record<WeightCrop, CropWeightBreakdown>;
		const rawRows: {
			crop: WeightCrop;
			collection: number;
			divisor: number;
			uncounted: number;
			subWeight: number;
			prePestFloor: number;
			deficitWeight: number;
		}[] = [];

		let cropBaseWeight = 0;
		let unflooredCropWeight = 0;
		let totalPestSubtractedWeight = 0;
		let totalDeficitWeight = 0;

		for (const crop of WEIGHT_CROPS) {
			const collection = Math.max(0, this.collection[crop] ?? 0);
			const divisor = CROP_DIVISORS[crop];
			const uncounted = this.uncountedCrops[crop] ?? 0;

			const prePestFloor = Math.min(collection, this.prePestFloors[crop] ?? 0);
			const rawCounted = collection - uncounted;
			const floored = rawCounted < prePestFloor;

			const countedCollection = Math.max(prePestFloor, rawCounted);
			const baseWeight = countedCollection / divisor;
			const subWeight = uncounted / divisor;
			const deficitWeight = floored ? (prePestFloor - rawCounted) / divisor : 0;

			cropBaseWeight += baseWeight;
			unflooredCropWeight += rawCounted / divisor;
			totalPestSubtractedWeight += subWeight;
			totalDeficitWeight += deficitWeight;

			rawRows.push({
				crop,
				collection,
				divisor,
				uncounted,
				subWeight,
				prePestFloor,
				deficitWeight,
			});
		}

		// Cap combined pest credits at totalPestSubtractedWeight and absorb floored deficits
		// before adding any extra crop weight so floored crops cannot double-dip.
		const cappedPestCredit = Math.min(
			totalPestSubtractedWeight,
			this.pestProgressionCredit + this.legacyPestCredit
		);
		const cropWeight = Math.max(cropBaseWeight, unflooredCropWeight + cappedPestCredit);
		const pestCreditWeight = Math.max(0, cropWeight - cropBaseWeight);
		const pestDeficitWeight = Math.max(0, cropBaseWeight - (unflooredCropWeight + cappedPestCredit));

		// Attribute cappedPestCredit back onto individual crops through each crop's pest subtraction
		const hasActiveDeficit = cappedPestCredit <= totalDeficitWeight;
		const remCredit = Math.max(0, cappedPestCredit - totalDeficitWeight);
		const totalRoomWeight = Math.max(0, totalPestSubtractedWeight - totalDeficitWeight);

		for (const row of rawRows) {
			let pestCredit = 0;
			if (cappedPestCredit > 0 && row.subWeight > 0) {
				if (hasActiveDeficit) {
					pestCredit =
						totalDeficitWeight > 0 ? cappedPestCredit * (row.deficitWeight / totalDeficitWeight) : 0;
				} else {
					const roomWeight = Math.max(0, row.subWeight - row.deficitWeight);
					pestCredit =
						row.deficitWeight + (totalRoomWeight > 0 ? remCredit * (roomWeight / totalRoomWeight) : 0);
				}
			}

			const netUncounted = Math.max(0, row.uncounted - pestCredit * row.divisor);
			const rawAfterCredit = row.collection - netUncounted;
			const floored = hasActiveDeficit && row.deficitWeight > 0 && rawAfterCredit < row.prePestFloor - 1e-6;
			const countedCollection = floored ? row.prePestFloor : Math.max(row.prePestFloor, rawAfterCredit);
			const weight = countedCollection / row.divisor;

			cropWeights[row.crop] = weight;
			cropBreakdown[row.crop] = {
				crop: row.crop,
				collection: row.collection,
				divisor: row.divisor,
				uncounted: row.uncounted,
				pestCredit,
				netUncounted,
				countedCollection,
				weight,
				prePestFloor: row.prePestFloor,
				prePestFloorWeight: row.prePestFloor / row.divisor,
				floored,
				subtractionDeficit: floored ? Math.max(0, row.prePestFloor - rawAfterCredit) : 0,
			};
		}

		this.cropWeights = cropWeights;

		return {
			cropWeights,
			cropBreakdown,
			cropBaseWeight,
			cropWeight,
			pestCreditWeight,
			pestDeficitWeight,
		};
	}

	getCropWeights = (): Record<WeightCrop, number> => {
		return this.computeCropState().cropWeights;
	};

	getWeightInfo = (): FarmingWeightResult => {
		const bonusSources = this.getBonusWeights();
		const { cropWeights, cropBreakdown, cropBaseWeight, cropWeight, pestCreditWeight, pestDeficitWeight } =
			this.computeCropState();

		const bonusWeight = Object.values(bonusSources).reduce((a, b) => a + b, 0);
		const baseBonusWeight = bonusWeight - this.historicalContestBonus;

		return {
			totalWeight: bonusWeight + cropWeight,
			bonusWeight,
			baseBonusWeight,
			historicalContestBonus: this.historicalContestBonus,
			cropWeight,
			cropBaseWeight,
			pestProgressionCredit: this.pestProgressionCredit,
			legacyPestCredit: this.legacyPestCredit,
			pestCreditWeight,
			pestDeficitWeight,
			cropWeights,
			cropBreakdown,
			bonusSources,
			uncountedCrops: { ...this.uncountedCrops },
			prePestFloors: { ...this.prePestFloors },
			pestSummary: { ...this.pestSummary },
			eraBreakdown: this.eraBreakdown.map((era) => ({ ...era })),
			totalContests: this.totalContests,
			overCapContests: this.overCapContests,
		};
	};

	getCropWeight = (crop: Crop) => {
		return CROP_WEIGHT[crop];
	};
}

/**
 * Get the base weight of a single crop collection.
 * Use `createFarmingWeightCalculator` to include pest subtraction, credits, and bonuses.
 */
export function calcWeightForCrop(crop: Crop, collection: number): number {
	const divisor = CROP_WEIGHT[crop];
	if (!divisor) return 0;
	return collection / divisor;
}
