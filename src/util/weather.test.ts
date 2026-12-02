import { expect, test } from 'vitest';
import { SkyBlockTime } from './skyblocktime.js';
import { getWeatherForecast } from './weather.js';

const DAY = 20 * 60;

function windowOn(year: number, dayOfYear: number) {
	const start = SkyBlockTime.from(year, 1, 1).unixSeconds + (dayOfYear - 1) * DAY;
	return getWeatherForecast(start).current;
}

test('weather runs every third day', () => {
	expect(windowOn(529, 174)).not.toBeNull();
	expect(windowOn(529, 175)).toBeNull();
	expect(windowOn(529, 176)).toBeNull();
	expect(windowOn(529, 177)).not.toBeNull();
});

test('extreme weather matches in-game observations', () => {
	expect(windowOn(518, 195)?.type).toBe('extreme');
	expect(windowOn(518, 198)?.type).toBe('mild');

	expect(windowOn(529, 171)?.type).toBe('extreme');
	expect(windowOn(529, 174)?.type).toBe('mild');
	expect(windowOn(529, 177)?.type).toBe('mild');
	expect(windowOn(529, 180)?.type).toBe('extreme');
});

test('extreme cycle continues across the year boundary', () => {
	const { upcoming } = getWeatherForecast(SkyBlockTime.from(529, 12, 20).unixSeconds, 12);
	const extremes = upcoming.filter((window) => window.type === 'extreme');

	const firstStart = extremes[0]?.start ?? 0;

	expect(new SkyBlockTime((upcoming.at(-1)?.start ?? 0) * 1000).year).toBe(530);
	expect(extremes).toHaveLength(4);
	expect(extremes.map((window) => window.start)).toEqual(extremes.map((_, i) => firstStart + i * 9 * DAY));
});

test('forecast for the reported mismatch', () => {
	const { current, next, upcoming } = getWeatherForecast(1796184723);
	expect(current).toBeNull();
	expect(next.start - 1796184723).toBe(1377);
	expect(next.type).toBe('mild');
	expect(upcoming[1]?.type).toBe('extreme');
});
