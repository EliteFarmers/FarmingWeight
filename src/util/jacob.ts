import type { Crop } from '../constants/crops.js';
import { getCropFromContestKey } from './names.js';
import { SkyBlockTime } from './skyblocktime.js';

export type JacobContestMedal = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

export interface RawJacobContest {
	collected: number;
	claimed_rewards?: boolean;
	claimed_position?: number;
	claimed_participants?: number;
	claimed_medal?: JacobContestMedal | string;
}

export interface JacobContest {
	collected: number;
	crop?: Crop;
	timestamp?: number;
	position?: number;
	participants?: number;
	medal?: JacobContestMedal;
}

export function formatJacobContests(contests: RawJacobContest[] | Record<string, RawJacobContest>): JacobContest[] {
	if (Array.isArray(contests)) {
		return contests.map((contest) => ({
			collected: contest.collected,
			position: contest.claimed_position,
			participants: contest.claimed_participants,
			medal: calculateJacobContestMedal(contest),
		}));
	}

	return parseRawJacobContests(contests);
}

/**
 * Parse a raw Hypixel API `jacob2.contests` dictionary keyed by `year:month_day:CROP_ID`
 * into structured contest entries.
 */
export function parseRawJacobContests(contests: Record<string, RawJacobContest>): JacobContest[] {
	const parsed: JacobContest[] = [];
	for (const [key, contest] of Object.entries(contests)) {
		if (!contest || typeof contest.collected !== 'number') continue;
		const crop = getCropFromContestKey(key);
		const timestamp = SkyBlockTime.fromContestKey(key).unixSeconds;
		parsed.push({
			collected: contest.collected,
			crop,
			timestamp,
			position: contest.claimed_position,
			participants: contest.claimed_participants,
			medal: calculateJacobContestMedal(contest),
		});
	}
	return parsed;
}

export function calculateJacobContestMedal(contest: RawJacobContest): JacobContestMedal | undefined {
	if (contest.claimed_medal) {
		return contest.claimed_medal as JacobContestMedal;
	}

	const { claimed_position: position, claimed_participants: participants } = contest;

	if (position === undefined || participants === undefined) {
		return undefined;
	}

	if (position <= Math.floor(participants * 0.02)) return 'diamond';
	if (position <= Math.floor(participants * 0.05)) return 'platinum';
	if (position <= Math.floor(participants * 0.1)) return 'gold';
	if (position <= Math.floor(participants * 0.3)) return 'silver';
	if (position <= Math.floor(participants * 0.6)) return 'bronze';

	return undefined;
}
