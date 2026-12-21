import { expect, test } from 'vitest';
import { getBestiaryLevel } from './bestiary.js';

test('Bestiary bracket 5 includes tier 9 at 25 kills', () => {
	expect(getBestiaryLevel(20, 5, 25)).toBe(8);
	expect(getBestiaryLevel(25, 5, 25)).toBe(9);
	expect(getBestiaryLevel(30, 5, 25)).toBe(10);
	expect(getBestiaryLevel(60, 5, 25)).toBe(11);
});

test('Bestiary bracket 6 uses updated thresholds', () => {
	expect(getBestiaryLevel(12, 6, 25)).toBe(7);
	expect(getBestiaryLevel(16, 6, 25)).toBe(8);
	expect(getBestiaryLevel(20, 6, 25)).toBe(9);
	expect(getBestiaryLevel(25, 6, 25)).toBe(10);
});

test('Bestiary bracket 8 thresholds and maxTier cap', () => {
	expect(getBestiaryLevel(1, 8, 25)).toBe(1);
	expect(getBestiaryLevel(8, 8, 25)).toBe(6);
	expect(getBestiaryLevel(200, 8, 25)).toBe(25);
	expect(getBestiaryLevel(200, 8, 10)).toBe(10);
});
