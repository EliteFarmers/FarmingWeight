import { Crop, CROP_INFO, type CropInfo, MAX_CROP_FORTUNE } from '../constants/crops.js';
import { FarmingMechanic } from '../constants/mechanics.js';
import { MATCHING_SPECIAL_CROP, SPECIAL_CROP_INFO, type SpecialCrop } from '../constants/specialcrops.js';
import { calculateAverageSpecialCrops } from '../crops/special.js';
import { produceAddedDrops, resolveDropEffects, resolveMechanicMultiplier } from '../effects/resolver.js';
import { getCropNpcPrice } from './ratecalc.js';
import type {
	AppliedEffect,
	DropContext,
	DropTag,
	Effect,
	EffectEnvironment,
	EffectsBreakdown,
} from '../effects/types.js';

/**
 * Effect-driven detailed-drops calculator options
 */
export interface CalculateDetailedDropsFromEffectsOptions {
	crop: Crop;
	blocksBroken: number;
	farmingFortune?: number;
	dicerLevel?: 1 | 2 | 3;
	armorPieces?: 0 | 1 | 2 | 3 | 4;
	bountiful?: boolean;
	mooshroom?: boolean;
	maxTool?: boolean;
	toolReforge?: string;
	/** Fortune added when falling back to `MAX_CROP_FORTUNE` without Bountiful (Blessed minus Bountiful at the tool's max rarity). */
	maxFortuneReforgeAdjustment?: number;
	/** Replaces the NPC sell price of these crops, ex: to preview a price change. */
	npcPrices?: Partial<Record<Crop, number>>;
	/** Replaces the NPC sell price of these special crops, ex: to preview a price change. */
	specialCropNpcPrices?: Partial<Record<SpecialCrop, number>>;
	/** Replaces the tool XP divisor of these crops, ex: to preview a rebalance. */
	toolXpFactors?: Partial<Record<Crop, number>>;
	/** Effects from every active source (tools, armor, pets, chips, ...) that apply to this crop. */
	effects: readonly Effect[];
	/** Environment for the calc. Built by `buildEffectEnvironment(player, crop)`. */
	env: EffectEnvironment;
}

/**
 * Output of {@link calculateDetailedDropsFromEffects}.
 */
export interface DetailedDropsFromEffectsResult {
	npcPrice: number;
	collection: number;
	npcCoins: number;
	fortune: number;
	blocksBroken: number;
	coinSources: Record<string, number>;
	otherCollection: Record<string, number>;
	items: Record<string, number>;
	currencies: Record<string, number>;
	rngItems?: Record<string, number>;
	specialCropBonus: number;
	specialCropBonusBreakdown: Record<string, number>;
	appliedEffects: Record<string, AppliedEffect[]>;
	effectsBreakdown: EffectsBreakdown;
	bySource: Record<string, DropSourceOutput>;
}

export const BASE_DROP_SOURCE = 'Base Drops';
export const MOOSHROOM_DROP_SOURCE = 'Mooshroom Cow';
export const BOUNTIFUL_DROP_SOURCE = 'Bountiful';

export interface DropSourceOutput {
	items: Record<string, number>;
	rngItems: Record<string, number>;
	currencies: Record<string, number>;
	/** Coins paid out directly instead of by selling an item (ex: Bountiful) */
	coins: number;
}

type DropOutputKind = 'items' | 'rngItems' | 'currencies';

function getSourceOutput(result: DetailedDropsFromEffectsResult, source: string): DropSourceOutput {
	return (result.bySource[source] ??= { items: {}, rngItems: {}, currencies: {}, coins: 0 });
}

function addDrop(
	result: DetailedDropsFromEffectsResult,
	source: string,
	kind: DropOutputKind,
	itemId: string,
	amount: number
): void {
	const totals = kind === 'rngItems' ? (result.rngItems ??= {}) : result[kind];
	totals[itemId] = (totals[itemId] ?? 0) + amount;
	const sourceOutput = getSourceOutput(result, source)[kind];
	sourceOutput[itemId] = (sourceOutput[itemId] ?? 0) + amount;
}

function addDirectCoins(result: DetailedDropsFromEffectsResult, source: string, coins: number): void {
	getSourceOutput(result, source).coins += coins;
}

interface CandidateRngDrop {
	itemId: string;
	output: NonNullable<NonNullable<Effect['drop']>['output']>;
	/** Expected drops *before* per-drop effect resolution. */
	baseAmount: number;
	tags: ReadonlySet<DropTag>;
	dropKind: DropContext['dropKind'];
	fromAddDrop?: boolean;
	source?: string;
}

const DEFAULT_RNG_TAGS: readonly DropTag[] = ['overbloom', 'rare-crop'];

function tagSet(tags: readonly DropTag[] | undefined): ReadonlySet<DropTag> {
	return new Set(tags ?? DEFAULT_RNG_TAGS);
}

function getEffectiveFortune(opts: CalculateDetailedDropsFromEffectsOptions): number {
	const base = opts.farmingFortune ?? MAX_CROP_FORTUNE[opts.crop] ?? 0;
	let fortune = base + 100;
	if (!opts.bountiful && !opts.farmingFortune) {
		fortune += opts.maxFortuneReforgeAdjustment ?? 0;
	}
	return fortune;
}

function getCropInfo(crop: Crop): CropInfo {
	return CROP_INFO[crop] ?? {};
}

function buildBaseRngCandidates(cropInfo: CropInfo, env: EffectEnvironment, blocksBroken: number): CandidateRngDrop[] {
	const out: CandidateRngDrop[] = [];
	const inSeason = env.harvestFeast && env.inSeason;
	for (const drop of cropInfo.rng ?? []) {
		if (drop.only === 'harvestFeast' && !inSeason) continue;
		const tags = tagSet(drop.tags);
		const kind: DropContext['dropKind'] = drop.dropKind ?? 'rng';
		for (const [item, count] of Object.entries(drop.drops)) {
			out.push({
				itemId: item,
				output: drop.output ?? 'rng',
				baseAmount: drop.chance * blocksBroken * count,
				tags,
				dropKind: kind,
			});
		}
	}
	return out;
}

function appendAddedDropCandidates(
	candidates: CandidateRngDrop[],
	effects: readonly Effect[],
	env: EffectEnvironment,
	blocksBroken: number
): void {
	for (const { source, payload } of produceAddedDrops(effects, env)) {
		const baseAmount =
			payload.baseAmount !== undefined
				? payload.baseAmount * blocksBroken
				: payload.chance !== undefined
					? payload.chance * blocksBroken
					: 0;
		if (baseAmount <= 0) continue;
		candidates.push({
			itemId: payload.itemId,
			output: payload.output ?? 'rng',
			baseAmount,
			tags: tagSet(payload.tags),
			dropKind: payload.dropKind ?? 'rare',
			fromAddDrop: true,
			source,
		});
	}
}

function aggregateEffectsBreakdown(target: EffectsBreakdown, applied: readonly AppliedEffect[]): void {
	for (const entry of applied) {
		// Only `add-rare-pct` contributes additively to the breakdown
		if (entry.op !== 'add-rare-pct') continue;
		const prev = target[entry.source] ?? 0;
		if (entry.amount > prev) target[entry.source] = entry.amount;
	}
}

/**
 * Run the new effect-driven detailed-drops calculation.
 */
export function calculateDetailedDropsFromEffects(
	options: CalculateDetailedDropsFromEffectsOptions
): DetailedDropsFromEffectsResult {
	const calcOptions = options;
	const { crop, blocksBroken, env, effects } = calcOptions;

	const result: DetailedDropsFromEffectsResult = {
		npcPrice: 0,
		collection: 0,
		npcCoins: 0,
		fortune: 0,
		blocksBroken,
		coinSources: {},
		otherCollection: {},
		items: {},
		currencies: {},
		specialCropBonus: 0,
		specialCropBonusBreakdown: {},
		appliedEffects: {},
		effectsBreakdown: {},
		bySource: {},
	};

	result.fortune = calcOptions.farmingFortune ?? MAX_CROP_FORTUNE[crop] ?? 0;
	const fortune = getEffectiveFortune(calcOptions);
	if (fortune <= 0 || blocksBroken < 0) return result;

	const cropInfo = getCropInfo(crop);
	const { drops, breaks = 1, replenish = false } = cropInfo;
	const npc = getCropNpcPrice(crop, calcOptions.npcPrices);
	result.npcPrice = npc;
	if (!drops) return result;

	const baseDrops = blocksBroken * drops * (fortune * 0.01);
	result.otherCollection['Normal'] = Math.round(baseDrops);

	if (calcOptions.bountiful) {
		result.coinSources['Bountiful'] = Math.round(baseDrops * 0.2);
		addDirectCoins(result, BOUNTIFUL_DROP_SOURCE, result.coinSources['Bountiful']);
	}
	if (calcOptions.mooshroom) {
		const mushroomDrops = Math.round(blocksBroken * breaks);
		result.coinSources['Mooshroom'] = mushroomDrops * getCropNpcPrice(Crop.Mushroom, calcOptions.npcPrices);
		result.otherCollection['Mushroom'] = mushroomDrops;
		addDrop(result, MOOSHROOM_DROP_SOURCE, 'items', Crop.Mushroom, mushroomDrops);
	}

	const armorPieces = Math.min(Math.max(calcOptions.armorPieces ?? 4, 0), 4) as 0 | 1 | 2 | 3 | 4;
	const baseSpecialCrops = calculateAverageSpecialCrops(
		blocksBroken,
		crop,
		armorPieces,
		1,
		calcOptions.specialCropNpcPrices?.[MATCHING_SPECIAL_CROP[crop]]
	);
	result.otherCollection[baseSpecialCrops.type] = baseSpecialCrops.amount;
	addDrop(result, BASE_DROP_SOURCE, 'items', baseSpecialCrops.id, baseSpecialCrops.amount);
	result.coinSources[baseSpecialCrops.type] = baseSpecialCrops.npc;

	if (replenish) {
		result.coinSources['Collection'] = Math.round((baseDrops - blocksBroken * breaks) * npc);
		result.otherCollection['Replenish'] = -Math.round(blocksBroken * breaks);
		result.collection = Math.round(baseDrops);
		addDrop(result, BASE_DROP_SOURCE, 'items', crop, Math.round(baseDrops - blocksBroken * breaks));
	} else {
		result.coinSources['Collection'] = Math.round(baseDrops * npc);
		result.collection = Math.round(baseDrops);
		addDrop(result, BASE_DROP_SOURCE, 'items', crop, Math.round(baseDrops));
	}

	if (crop === Crop.Wheat) {
		const seedsResult = calculateDetailedDropsFromEffects({
			...calcOptions,
			crop: Crop.Seeds,
			maxTool: false,
			mooshroom: false,
			env: { ...env, crop: Crop.Seeds },
		});
		const seedCollection = seedsResult.collection - blocksBroken;
		result.otherCollection['Seeds'] = seedCollection;
		addDrop(result, BASE_DROP_SOURCE, 'items', Crop.Seeds, seedCollection);
		result.coinSources['Seeds'] = seedCollection * seedsResult.npcPrice;
		if (calcOptions.bountiful) {
			result.coinSources['Bountiful (Seeds)'] = seedsResult.coinSources['Bountiful'] ?? 0;
			addDirectCoins(result, BOUNTIFUL_DROP_SOURCE, result.coinSources['Bountiful (Seeds)']);
		}
	}

	if (calcOptions.maxTool) {
		const multiplier = resolveMechanicMultiplier(effects, FarmingMechanic.FarmingToolExperience, {
			env,
			crop,
		});
		const toolXpFactor = calcOptions.toolXpFactors?.[crop] ?? cropInfo.toolXpFactor ?? 1;
		const capsules =
			((result.collection + (result.otherCollection['Seeds'] ?? 0)) * multiplier) / toolXpFactor / 200_000;
		if (capsules > 0) {
			addDrop(result, BASE_DROP_SOURCE, 'items', 'TOOL_EXP_CAPSULE', capsules);
			result.coinSources['Tool Exp Capsule'] = capsules * 100_000;
			result.otherCollection['Tool Exp Capsule'] = capsules;
		}
	}

	const candidates = buildBaseRngCandidates(cropInfo, env, blocksBroken);
	appendAddedDropCandidates(candidates, effects, env, blocksBroken);

	for (const candidate of candidates) {
		const ctx: DropContext = {
			env,
			crop,
			dropKind: candidate.dropKind,
			itemId: candidate.itemId,
			tags: candidate.tags,
			fromAddDrop: candidate.fromAddDrop,
		};
		const { addRarePct, mulRare, mulDrop, applied } = resolveDropEffects(effects, ctx);
		const rareMultiplier = (1 + addRarePct / 100) * mulRare * mulDrop;
		const finalAmount = candidate.baseAmount * rareMultiplier;
		if (finalAmount <= 0) continue;
		const producingEffect: AppliedEffect | undefined =
			candidate.fromAddDrop && candidate.source
				? {
						source: candidate.source,
						op: 'add-drop',
						phase: 'produce-drops',
						amount: finalAmount,
					}
				: undefined;
		const appliedEffects = producingEffect ? [producingEffect, ...applied] : applied;
		const source = candidate.source ?? BASE_DROP_SOURCE;

		if (candidate.output === 'collection') {
			result.collection += finalAmount;
			addDrop(result, source, 'items', candidate.itemId, finalAmount);
			result.otherCollection[candidate.source ?? candidate.itemId] =
				(result.otherCollection[candidate.source ?? candidate.itemId] ?? 0) + finalAmount;

			const itemNpc = getCropNpcPrice(candidate.itemId as Crop, calcOptions.npcPrices);
			if (itemNpc > 0) {
				result.coinSources[candidate.source ?? candidate.itemId] =
					(result.coinSources[candidate.source ?? candidate.itemId] ?? 0) + finalAmount * itemNpc;
			}

			if (appliedEffects.length > 0) {
				result.appliedEffects[candidate.itemId] = (result.appliedEffects[candidate.itemId] ?? []).concat(
					appliedEffects
				);
				aggregateEffectsBreakdown(result.effectsBreakdown, appliedEffects);
			}
			continue;
		}

		if (candidate.output === 'currency') {
			addDrop(result, source, 'currencies', candidate.itemId, finalAmount);

			if (appliedEffects.length > 0) {
				result.appliedEffects[candidate.itemId] = (result.appliedEffects[candidate.itemId] ?? []).concat(
					appliedEffects
				);
				aggregateEffectsBreakdown(result.effectsBreakdown, appliedEffects);
			}
			continue;
		}

		addDrop(result, source, 'rngItems', candidate.itemId, finalAmount);

		if (appliedEffects.length > 0) {
			result.appliedEffects[candidate.itemId] = (result.appliedEffects[candidate.itemId] ?? []).concat(
				appliedEffects
			);
			aggregateEffectsBreakdown(result.effectsBreakdown, appliedEffects);
		}
	}

	const specialCrop = MATCHING_SPECIAL_CROP[crop];
	if (specialCrop) {
		const specialCtx: DropContext = {
			env,
			crop,
			dropKind: 'special-crop',
			itemId: SPECIAL_CROP_INFO[specialCrop].id,
			specialCropType: specialCrop as SpecialCrop,
			tags: new Set<DropTag>(['overbloom', 'rare-crop', 'special-crop']),
		};
		const { addRarePct, mulRare, mulDrop, applied } = resolveDropEffects(effects, specialCtx);
		const totalMultiplier = (1 + addRarePct / 100) * mulRare * mulDrop;
		if (totalMultiplier !== 1 && totalMultiplier > 0) {
			const newAmount = calculateAverageSpecialCrops(
				blocksBroken,
				crop,
				armorPieces,
				totalMultiplier,
				calcOptions.specialCropNpcPrices?.[specialCrop]
			);
			const specialCropId = SPECIAL_CROP_INFO[specialCrop].id;
			result.otherCollection[specialCrop] = newAmount.amount;

			const baseItems = getSourceOutput(result, BASE_DROP_SOURCE).items;
			baseItems[specialCropId] =
				(baseItems[specialCropId] ?? 0) + newAmount.amount - (result.items[specialCropId] ?? 0);
			result.items[specialCropId] = newAmount.amount;
			result.coinSources[specialCrop] = newAmount.npc;
			if (applied.length > 0) {
				result.appliedEffects[SPECIAL_CROP_INFO[specialCrop].id] = applied;
				aggregateEffectsBreakdown(result.effectsBreakdown, applied);
			}
		}
	}

	result.npcCoins = Object.values(result.coinSources).reduce((a, b) => a + b, 0);
	return result;
}
