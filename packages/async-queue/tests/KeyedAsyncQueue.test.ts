import { KeyedAsyncQueue, type AsyncQueueWaitOptions } from '../src';

function genNumbers(queue: KeyedAsyncQueue, key: string) {
	let i = 0;
	return async (options?: Readonly<AsyncQueueWaitOptions>): Promise<number> => {
		await queue.wait(key, options);
		try {
			return await Promise.resolve(++i);
		} finally {
			queue.shift(key);
		}
	};
}

describe('KeyedAsyncQueue', () => {
	describe('is constructed', () => {
		test('GIVEN no arguments THEN holds no keys and no entries', () => {
			const queue = new KeyedAsyncQueue();

			expect(queue.keys).toEqual([]);
			expect(queue.remaining('any')).toBe(0);
			expect(queue.queued('any')).toBe(0);
		});
	});

	describe('wait and shift', () => {
		test('GIVEN await calls on one key THEN increments after each', async () => {
			const queue = new KeyedAsyncQueue();
			const tester = genNumbers(queue, 'a');

			expect(await tester()).toBe(1);
			expect(await tester()).toBe(2);
		});

		test('GIVEN race condition on one key THEN entries are executed in queue order', async () => {
			const queue = new KeyedAsyncQueue();
			const tester = genNumbers(queue, 'a');

			const first = tester();
			const second = tester();
			const third = tester();

			expect(await Promise.race([second, first, third])).toBe(1);
		});

		test('GIVEN concurrent waits on different keys THEN each resolves without waiting for the other key', async () => {
			const queue = new KeyedAsyncQueue();
			let firstResolve: () => void = () => null;

			// Block the first key's head by parking a manual waiter:
			const blocked = new Promise<void>((resolve) => {
				firstResolve = resolve;
			});
			void (async () => {
				await blocked;
				queue.shift('first');
			})();
			void queue.wait('first');

			const tester = genNumbers(queue, 'second');

			await expect(tester()).resolves.toBe(1);

			firstResolve();
		});

		test('GIVEN shifting an unknown key THEN does not throw', () => {
			const queue = new KeyedAsyncQueue();

			expect(() => queue.shift('any')).not.toThrow();
		});

		test('GIVEN multiple calls without await on one key THEN only that key holds entries', () => {
			const queue = new KeyedAsyncQueue();
			const tester = genNumbers(queue, 'a');

			void tester();
			void tester();
			void tester();

			expect(queue.remaining('a')).toBe(3);
			expect(queue.queued('a')).toBe(2);
			expect(queue.remaining('b')).toBe(0);
			expect(queue.keys).toEqual(['a']);
		});
	});

	describe('abortAll', () => {
		test('GIVEN unknown key THEN does not throw', () => {
			const queue = new KeyedAsyncQueue();

			expect(() => queue.abortAll('any')).not.toThrow();
			expect(() => queue.abortAll()).not.toThrow();
		});

		test('GIVEN several keys with pending entries and abortAll(key) THEN only that key aborts', async () => {
			const queue = new KeyedAsyncQueue();
			const testerA = genNumbers(queue, 'a');
			const testerB = genNumbers(queue, 'b');

			const firstA = testerA();
			const secondA = testerA();
			const firstB = testerB();
			const secondB = testerB();

			expect(() => queue.abortAll('a')).not.toThrow();

			await expect(firstA).resolves.toBe(1);
			await expect(secondA).rejects.toThrow('Request aborted manually');
			await expect(firstB).resolves.toBe(1);
			await expect(secondB).resolves.toBe(2);
		});

		test('GIVEN several keys with pending entries and abortAll() THEN every key aborts its non-head entries', async () => {
			const queue = new KeyedAsyncQueue();
			const testerA = genNumbers(queue, 'a');
			const testerB = genNumbers(queue, 'b');

			const firstA = testerA();
			const secondA = testerA();
			const firstB = testerB();
			const secondB = testerB();

			expect(() => queue.abortAll()).not.toThrow();

			await expect(firstA).resolves.toBe(1);
			await expect(secondA).rejects.toThrow('Request aborted manually');
			await expect(firstB).resolves.toBe(1);
			await expect(secondB).rejects.toThrow('Request aborted manually');
		});
	});

	describe('AbortSignal', () => {
		test('GIVEN AbortSignal on one key THEN only affects that key', async () => {
			const queue = new KeyedAsyncQueue();
			const testerA = genNumbers(queue, 'a');
			const testerB = genNumbers(queue, 'b');
			const controller = new AbortController();

			const firstA = testerA();
			const secondA = testerA({ signal: controller.signal });
			const firstB = testerB();

			controller.abort();

			await expect(firstA).resolves.toBe(1);
			await expect(secondA).rejects.toThrow('Request aborted manually');
			await expect(firstB).resolves.toBe(1);
		});
	});
});
