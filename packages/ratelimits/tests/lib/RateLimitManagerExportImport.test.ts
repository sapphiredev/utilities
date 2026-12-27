import { TimerManager } from '@sapphire/timer-manager';
import { RateLimitManager } from '../../src';

describe('RateLimitManager', () => {
	afterEach(() => TimerManager.destroy());

	describe('export', () => {
		test('GIVEN empty manager THEN exports no entries', () => {
			const manager = new RateLimitManager(1_000, 2);
			const data = manager.export();

			expect(data.time).toBe(1_000);
			expect(data.limit).toBe(2);
			expect(data.entries).toEqual([]);
		});

		test('GIVEN consumed and untouched buckets THEN exports remaining and expires of every bucket', () => {
			const manager = new RateLimitManager(30_000, 3);

			manager.acquire('one').consume().consume();
			manager.acquire('two');

			const data = manager.export();

			expect(data.time).toBe(30_000);
			expect(data.limit).toBe(3);
			expect(data.entries).toHaveLength(2);

			const one = data.entries.find((entry) => entry.id === 'one');
			const two = data.entries.find((entry) => entry.id === 'two');

			expect(one).toMatchObject({ remaining: 1 });
			expect(two).toMatchObject({ remaining: 3 });
			expect(one!.expires).toBeGreaterThan(Date.now() - 1_000);
			expect(two!.expires).toBeGreaterThan(Date.now() - 1_000);
		});
	});

	describe('import', () => {
		test('GIVEN a round trip THEN restores remaining and expires for every non-expired bucket', () => {
			const manager = new RateLimitManager(30_000, 3);
			manager.acquire('one').consume().consume();
			manager.acquire('two');

			const serialized = JSON.parse(JSON.stringify(manager.export()));

			const restored = new RateLimitManager(30_000, 3);
			restored.import(serialized);

			expect(restored.size).toBe(2);
			expect(restored.get('one')!.remaining).toBe(1);
			expect(restored.get('one')!.limited).toBe(false);
			expect(restored.get('two')!.remaining).toBe(3);
			expect(restored.get('two')!.limited).toBe(false);
			expect(restored.get('one')!.expires).toBe(manager.get('one')!.expires);
			expect(restored.get('two')!.expires).toBe(manager.get('two')!.expires);
		});

		test('GIVEN expired buckets in the data THEN skips them', () => {
			const manager = new RateLimitManager(30_000, 2);

			const restored = new RateLimitManager(30_000, 2);
			restored.import({ time: 30_000, limit: 2, entries: [{ id: 'gone', remaining: 1, expires: Date.now() - 10_000 }] });

			expect(restored.size).toBe(0);
			expect(manager.has('gone')).toBe(false);
		});

		test('GIVEN data with mismatched time or limit THEN throws', () => {
			const manager = new RateLimitManager(30_000, 2);

			expect(() => manager.import({ time: 1_000, limit: 2, entries: [] })).toThrow('Cannot import a RateLimitManager export');
			expect(() => manager.import({ time: 30_000, limit: 5, entries: [] })).toThrow('Cannot import a RateLimitManager export');
		});

		test('GIVEN a manager with entries THEN import discards current entries first', () => {
			const manager = new RateLimitManager(30_000, 2);
			manager.acquire('old').consume();

			const other = new RateLimitManager(30_000, 2);
			other.acquire('new');

			manager.import(other.export());

			expect(manager.has('old')).toBe(false);
			expect(manager.has('new')).toBe(true);
		});
	});
});
