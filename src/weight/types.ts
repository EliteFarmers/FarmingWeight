import type { Crop } from '../constants/crops.js';
import type { Pest } from '../constants/pests.js';
import type { JacobContestMedal, RawJacobContest } from '../util/jacob.js';
import type { WeightCrop } from './farming-eras.js';

export interface WeightContestEntry {
	crop: WeightCrop;
	timestamp: number;
	collected: number;
}

export interface PestFortuneTier {
	minKills: number;
	maxKills: number | null;
	fortune: number;
}

export interface SingleCropPestWeightSpec {
	pest: Pest;
	crop: WeightCrop;
	base: number;
	scaleLegacy: number;
	scaleCurrent: number;
	rareAmount: number;
}

export interface FieldMouseWeightDropRow {
	crop: WeightCrop;
	chance: number;
	base: number;
	scaleCurrent: number;
}

export interface FarmingWeightContestInput extends RawJacobContest {
	crop?: Crop | string;
	/** Contest start timestamp in Unix seconds. */
	timestamp?: number;
	medal?: JacobContestMedal | string | null;
}

export interface FarmingWeightInfo {
	collection?: Record<string, number>;
	farmingXp?: number;
	levelCapUpgrade?: number;
	anitaBonusFarmingFortuneLevel?: number;
	minions?: string[];
	/**
	 * Accepts either a raw Hypixel `jacob2.contests` dictionary keyed by `year:month_day:CROP_ID`
	 * or an array of structured contest entries.
	 */
	contests?: Record<string, RawJacobContest> | FarmingWeightContestInput[];
	/** Accepts Hypixel bestiary IDs (e.g. `pest_fly_1`), `Pest` enum keys, or friendly aliases. */
	pests?: Record<string, unknown>;
}

export interface EraContestSummary {
	eraId: string;
	eraName: string;
	patch: string;
	startDate: string;
	contests: number;
	overCapContests: number;
	rawContestWeight: number;
	cappedContestWeight: number;
	historicalWeight: number;
	historicalDelta: number;
	wheatMultiplier: number;
}

export interface CropWeightBreakdown {
	crop: WeightCrop;
	collection: number;
	divisor: number;
	/** Raw 3,000 Fortune pest drops subtracted before pest credits. */
	uncounted: number;
	/** Pest credit weight attributed back to this crop (from progression and legacy credits). */
	pestCredit: number;
	/** Effective pest drops subtracted after this crop's attributed pest credit. */
	netUncounted: number;
	countedCollection: number;
	weight: number;
	prePestFloor: number;
	prePestFloorWeight: number;
	floored: boolean;
	subtractionDeficit: number;
}

export interface PestWeightSummary {
	totalKills: number;
	totalCountedKills: number;
	baseLegacyAllowance: number;
	legacyPestAllowance: number;
	legacyPestKills: number;
	modernPestKills: number;
	legacyPestRate: number;
}

export interface FarmingWeightResult {
	totalWeight: number;
	bonusWeight: number;
	baseBonusWeight: number;
	historicalContestBonus: number;
	cropWeight: number;
	cropBaseWeight: number;
	pestProgressionCredit: number;
	legacyPestCredit: number;
	pestCreditWeight: number;
	pestDeficitWeight: number;
	cropWeights: Record<WeightCrop, number>;
	cropBreakdown: Record<WeightCrop, CropWeightBreakdown>;
	bonusSources: Record<string, number>;
	uncountedCrops: Record<WeightCrop, number>;
	prePestFloors: Record<WeightCrop, number>;
	pestSummary: PestWeightSummary;
	eraBreakdown: EraContestSummary[];
	totalContests: number;
	overCapContests: number;
}
