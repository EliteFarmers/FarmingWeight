# Farming Weight

NPM package for Farming Weight and fortune calculations in Hypixel SkyBlock.

Created specifically for the [EliteWebsite](https://github.com/EliteFarmers/Website) and [EliteBot](https://github.com/EliteFarmers/Bot) projects, but can be used for any project, as long as some credit is given per the license.

## Installation

```bash
npm install farming-weight
```

## Usage

This package is made with TypeScript, and has type definitions included. While there is a lack of docs, relevant types and autocomplete should help a lot with understanding the package.

### General philosophy

The goal of this package is to provide an easy way to pass in existing data and get Farming Weight information back. With this in mind, the **input data is not always raw Hypixel API responses, as those are prone to change**. While this may be inconvenient for some projects, it should be easy enough to convert the data to the format expected by this package, and it moves the burden of keeping up with Hypixel API changes out of this package.

### Farming Weight Calculator

The `createFarmingWeightCalculator` function is the main entry point for this package. It takes in a single object with the profile member data needed for the full farming weight calculation.

Passing `contests` with timestamps and crops is required for an accurate result, not just for medals. Contest history is also used to compute the Historical Contest Bonus, Pre-Pest Collection Floors, and the Legacy Pest Credit. You can pass either the raw `jacobs_contest.contests` dictionary keyed by `year:month_day:CROP_ID` or an array of structured `FarmingWeightContestInput` objects with `crop`, `timestamp` (Unix seconds), and `collected`.

```ts
import { createFarmingWeightCalculator } from 'farming-weight';

const member = // Get SkyBlock member from elsewhere (https://api.hypixel.net/)

const calculator = createFarmingWeightCalculator({
	collection: member.collection,
	farmingXp: member.player_data?.experience?.SKILL_FARMING,
	levelCapUpgrade: member.jacobs_contest?.perks?.farming_level_cap,
	anitaBonusFarmingFortuneLevel: member.jacobs_contest?.perks?.double_drops,
	minions: member.player_data?.crafted_generators, // Include minions crafted from other members on the same profile
	contests: member.jacobs_contest?.contests, // Keep the keyed dictionary (or pass { crop, timestamp, collected }[])
	pests: member.bestiary?.kills,
});

// You can still override earned medal counts directly if needed, the whole contests list is needed for weight calculation though
calculator.setEarnedMedals({
	diamond: /* Number of diamond medals */,
	platinum: /* Number of platinum medals */,
	gold: /* Number of gold medals */,
});

const weight = calculator.getWeightInfo();

console.log(weight.totalWeight);
// 10000.53 (or whatever the total weight is)

console.log(weight.bonusSources);
// { "Farming 60": 250, "Contest Medals": 123.25, "Historical Contests": 412.8, ... }

console.log(weight.pestSummary);
// { totalKills, totalCountedKills, legacyPestAllowance, legacyPestKills, modernPestKills, ... }
```

### Rates Calculator

The rates calculator turns farming fortune and a list of effects into expected drops, collection and NPC profit.

```ts
import {
	buildEffectEnvironmentFromOptions,
	calculateDetailedDropsFromEffects,
	Crop,
	type Effect,
} from 'farming-weight';

const crop = Crop.Wheat;
const env = buildEffectEnvironmentFromOptions({ selectedCrop: crop }, crop);

const effects: Effect[] = [
	// Effects from your tools, armor, pets, etc.
];

const drops = calculateDetailedDropsFromEffects({
	crop,
	blocksBroken: 24000, // 100% efficiency for 20 minutes
	farmingFortune: 2000,
	effects,
	env,
});

console.log(drops.collection);
console.log(drops.effectsBreakdown);
console.log(drops.appliedEffects);
```

Effects are resolved by the functions in `effects/resolver.ts`, which are also exported if you only need stat totals or breakdowns.
