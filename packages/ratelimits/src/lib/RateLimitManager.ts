import { RateLimit } from './RateLimit';

/**
 * The serialized form of a {@link RateLimitManager}, as produced by {@link RateLimitManager.export} and consumed by
 * {@link RateLimitManager.import}.
 *
 * @since 3.1.0
 */
export interface SerializedRateLimitManager<K = string> {
	/**
	 * The non-expired entries of the exported manager.
	 */
	entries: SerializedRateLimitEntry<K>[];

	/**
	 * The amount of times a ratelimit of the exported manager can drip before it's limited.
	 */
	limit: number;

	/**
	 * The amount of milliseconds the ratelimits of the exported manager take to expire.
	 */
	time: number;
}

/**
 * The serialized form of a single {@link RateLimit} entry.
 *
 * @since 3.1.0
 */
export interface SerializedRateLimitEntry<K = string> {
	/**
	 * The timestamp at which the entry resets back to an available state.
	 */
	expires: number;

	/**
	 * The id the entry belongs to.
	 */
	id: K;

	/**
	 * The remaining amount of times the entry can be dripped before the bucket is empty.
	 */
	remaining: number;
}

export class RateLimitManager<K = string> extends Map<K, RateLimit<K>> {
	/**
	 * The amount of milliseconds for the {@link RateLimit | ratelimits} from this manager to expire.
	 */
	public readonly time: number;

	/**
	 * The amount of times a {@link RateLimit} can drip before it's limited.
	 */
	public readonly limit: number;

	/**
	 * The interval to sweep expired {@link RateLimit | ratelimits}.
	 */
	private sweepInterval!: NodeJS.Timeout | null | undefined;

	/**
	 * @param time - The amount of milliseconds for the ratelimits from this manager to expire.
	 * @param limit - The amount of times a {@link RateLimit} can drip before it's limited.
	 */
	public constructor(time: number, limit = 1) {
		super();

		this.time = time;
		this.limit = limit;
	}

	/**
	 * Gets a {@link RateLimit} from this manager or creates it if it does not exist.
	 *
	 * @param id - The id for the {@link RateLimit}
	 */
	public acquire(id: K): RateLimit<K> {
		return this.get(id) ?? this.create(id);
	}

	/**
	 * Creates a {@link RateLimit} for this manager.
	 *
	 * @param id - The id the {@link RateLimit} belongs to
	 */
	public create(id: K): RateLimit<K> {
		const value = new RateLimit(this);
		this.set(id, value);
		return value;
	}

	/**
	 * Wraps Collection's set method to set interval to sweep inactive {@link RateLimit}s.
	 *
	 * @param id - The id the {@link RateLimit} belongs to
	 * @param value - The {@link RateLimit} to set
	 */
	public override set(id: K, value: RateLimit<K>): this {
		this.sweepInterval ??= setInterval(this.sweep.bind(this), RateLimitManager.sweepIntervalDuration);
		return super.set(id, value);
	}

	/**
	 * Wraps Collection's sweep method to clear the interval when this manager is empty.
	 */
	public sweep(): void {
		for (const [id, value] of this.entries()) {
			if (value.expired) this.delete(id);
		}

		if (this.size === 0 && this.sweepInterval !== undefined && this.sweepInterval !== null) {
			clearInterval(this.sweepInterval);
			this.sweepInterval = null;
		}
	}

	/**
	 * Returns the serialized state of this manager, discarding expired buckets.
	 *
	 * Running timers are not part of the export: the imported manager rebuilds its own state, so a round-trip through
	 * {@link RateLimitManager.import} restores every non-expired bucket's `remaining` and `expires` exactly.
	 *
	 * @example
	 * ```typescript
	 * const data = JSON.stringify(manager.export());
	 * // ...persist `data` in a database and restore it on the next boot:
	 * manager.import(JSON.parse(data));
	 * ```
	 */
	public export(): SerializedRateLimitManager<K> {
		const entries: SerializedRateLimitEntry<K>[] = [];

		for (const [id, entry] of this.entries()) {
			if (entry.expired) continue;
			entries.push({ id, remaining: entry.remaining, expires: entry.expires });
		}

		return { time: this.time, limit: this.limit, entries };
	}

	/**
	 * Restores the state produced by {@link RateLimitManager.export}.
	 *
	 * All current entries are discarded first, expired entries from the data are skipped, and the exported
	 * `time` and `limit` must match this manager's own configuration so a snapshot cannot silently change them.
	 *
	 * @param data - The data as returned by {@link RateLimitManager.export}.
	 * @throws If the data does not describe a manager with this one's `time` and `limit`.
	 */
	public import(data: SerializedRateLimitManager<K>): void {
		if (data.time !== this.time || data.limit !== this.limit) {
			throw new Error(
				`Cannot import a RateLimitManager export with time=${data.time} and limit=${data.limit} into a manager with time=${this.time} and limit=${this.limit}`
			);
		}

		this.clear();

		for (const entry of data.entries) {
			if (entry.expires <= Date.now()) continue;
			const value = this.create(entry.id);
			value.remaining = entry.remaining;
			value.expires = entry.expires;
		}
	}

	/**
	 * The delay in milliseconds for {@link RateLimitManager.sweepInterval}.
	 */
	public static sweepIntervalDuration = 30_000;
}
