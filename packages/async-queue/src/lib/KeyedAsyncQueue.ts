import { AsyncQueue, type AsyncQueueWaitOptions } from './AsyncQueue';

/**
 * A queue of asynchronous work that is sequentialized per key, so each named channel
 * holds its own lock while different keys never block one another.
 *
 * @example
 * ```typescript
 * const queue = new KeyedAsyncQueue();
 *
 * async function request(url: string, options: RequestInit) {
 *     const key = new URL(url).host;
 *     await queue.wait(key);
 *     try {
 *         return await fetch(url, options);
 *     } finally {
 *         queue.shift(key);
 *     }
 * }
 * ```
 */
export class KeyedAsyncQueue {
	/**
	 * The queues backing each key that has been waited on at least once.
	 */
	private readonly queues = new Map<string, AsyncQueue>();

	/**
	 * The amount of entries queued for `key`, including the head.
	 *
	 * @param key - The key to look up.
	 */
	public remaining(key: string): number {
		return this.queues.get(key)?.remaining ?? 0;
	}

	/**
	 * The amount of queued entries for `key`, excluding the head.
	 *
	 * @param key - The key to look up.
	 */
	public queued(key: string): number {
		return this.queues.get(key)?.queued ?? 0;
	}

	/**
	 * The keys that currently hold at least one entry.
	 */
	public get keys(): string[] {
		return [...this.queues.keys()];
	}

	/**
	 * Waits for the last promise queued under `key` and queues a new one for it.
	 *
	 * @param key - The key to wait for.
	 * @param options - Additional options for the wait.
	 */
	public async wait(key: string, options?: Readonly<AsyncQueueWaitOptions>): Promise<void> {
		return this.#queueFor(key).wait(options);
	}

	/**
	 * Unlocks the head lock of `key` and transfers the next lock (if any) to the head.
	 *
	 * @param key - The key to release.
	 */
	public shift(key: string): void {
		this.queues.get(key)?.shift();
	}

	/**
	 * Aborts all the pending promises of `key`, or of every key when omitted.
	 *
	 * To avoid race conditions, this does **not** unlock the head lock.
	 *
	 * @param key - The key to abort, or omitted to abort all keys.
	 */
	public abortAll(key?: string): void {
		if (key === undefined) {
			for (const queue of this.queues.values()) queue.abortAll();
			return;
		}

		this.queues.get(key)?.abortAll();
	}

	#queueFor(key: string): AsyncQueue {
		let queue = this.queues.get(key);
		if (queue === undefined) {
			queue = new AsyncQueue();
			this.queues.set(key, queue);
		}

		return queue;
	}
}
