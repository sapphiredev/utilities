/* eslint-disable promise/prefer-await-to-callbacks */
/* eslint-disable jsdoc/no-undefined-types */
import { AsyncResult } from './AsyncResult';
import { pipe, returnThis, type Awaitable } from './common/utils';
import { none, Option, some, type AnyOption, type None, type OptionResolvable, type Some } from './Option';
import { err, ok } from './Result';

const PromiseProperty = Symbol.for('@sapphire/result:AsyncOption.promise');

type AsyncOptionMatchBranches<T, SomeValue, NoneValue> = {
	none(this: None): Awaitable<NoneValue>;
	some(this: Some<T>, value: T): Awaitable<SomeValue>;
};

/**
 * The value type of the `Some` variants of `O`.
 */
type SomeValueOf<O> = O extends Option<infer T, infer Exists> ? (Exists extends false ? never : T) : never;

/**
 * An {@link Option} that is not available yet, so that asynchronous operations can be chained without awaiting each
 * step. It is a thenable: `await asyncOption` returns the {@link Option}.
 *
 * Every method that returns an {@link Option} in the synchronous API returns an {@link AsyncOption} here, and every
 * other method returns a `Promise`. Callbacks may return a value or a promise of one, and are awaited. A callback that
 * throws rejects the chain, the same way the synchronous method would throw.
 *
 * @typeParam T - The option's type.
 * @example
 * ```typescript
 * const avatar = await AsyncOption.from(findMember(id))
 *   .andThen(async (member) => Option.from(await member.fetchAvatar()))
 *   .unwrapOr(DEFAULT_AVATAR);
 * ```
 * This is an extension not supported in Rust
 */
export class AsyncOption<T> implements PromiseLike<Option<T>> {
	private readonly [PromiseProperty]: Promise<Option<T>>;

	private constructor(promise: Promise<Option<T>>) {
		this[PromiseProperty] = promise;
	}

	/**
	 * Resolves to `true` if the option is `Some`.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await some(2).toAsync().isSome(), true);
	 * ```
	 * @see {@link Option.isSome}
	 */
	public async isSome(): Promise<boolean> {
		return (await this[PromiseProperty]).isSome();
	}

	/**
	 * Resolves to `true` if the option is `Some` and the value inside of it matches a predicate.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await some(2).toAsync().isSomeAnd(async (value) => value > 1), true);
	 * ```
	 * @see {@link Option.isSomeAnd}
	 */
	public async isSomeAnd(cb: (value: T) => Awaitable<boolean>): Promise<boolean> {
		return (await this[PromiseProperty]).match({ some: (value) => cb(value), none: () => false });
	}

	/**
	 * Resolves to `true` if the option is `None`.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().isNone(), true);
	 * ```
	 * @see {@link Option.isNone}
	 */
	public async isNone(): Promise<boolean> {
		return (await this[PromiseProperty]).isNone();
	}

	/**
	 * Resolves to `true` if the option is `None` or the value inside of it matches a predicate.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().isNoneOr(async (value) => value > 1), true);
	 * ```
	 * @see {@link Option.isNoneOr}
	 */
	public async isNoneOr(cb: (value: T) => Awaitable<boolean>): Promise<boolean> {
		return (await this[PromiseProperty]).match({ some: (value) => cb(value), none: () => true });
	}

	/**
	 * Resolves to the contained `Some` value, or rejects with an {@link OptionError} carrying `message`.
	 *
	 * @param message - The message for the error.
	 * @example
	 * ```typescript
	 * await assert.rejects(none.toAsync().expect('Whoops!'), OptionError);
	 * ```
	 * @see {@link Option.expect}
	 */
	public async expect(message: string): Promise<T> {
		return (await this[PromiseProperty]).expect(message);
	}

	/**
	 * Resolves to the contained `Some` value, or rejects with an {@link OptionError}.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await some(2).toAsync().unwrap(), 2);
	 * ```
	 * @see {@link Option.unwrap}
	 */
	public async unwrap(): Promise<T> {
		return (await this[PromiseProperty]).unwrap();
	}

	/**
	 * Resolves to the contained `Some` value or the provided default.
	 *
	 * @param defaultValue - The default value.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().unwrapOr('bike'), 'bike');
	 * ```
	 * @see {@link Option.unwrapOr}
	 */
	public async unwrapOr<OutputValue>(defaultValue: OutputValue): Promise<OutputValue | T> {
		return (await this[PromiseProperty]).unwrapOr(defaultValue);
	}

	/**
	 * Resolves to the contained `Some` value or computes it with `cb`.
	 *
	 * @param cb - The function that computes the value.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().unwrapOrElse(async () => 60), 60);
	 * ```
	 * @see {@link Option.unwrapOrElse}
	 */
	public async unwrapOrElse<OutputValue>(cb: () => Awaitable<OutputValue>): Promise<OutputValue | T> {
		return (await this[PromiseProperty]).unwrapOrElse(cb);
	}

	/**
	 * Maps an `AsyncOption<T>` to `AsyncOption<U>` by applying a function to a contained value.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await some('Hello, world!').toAsync().map(async (value) => value.length), some(13));
	 * ```
	 * @see {@link Option.map}
	 */
	public map<OutputValue>(cb: (value: T) => Awaitable<OutputValue>): AsyncOption<OutputValue> {
		return this.chain(async (option) => option.match({ some: async (value) => some(await cb(value)), none: returnThis }));
	}

	/**
	 * Maps an `AsyncOption<T>` to the option returned by `cb`, leaving a `None` value untouched. Unlike
	 * {@link AsyncOption.map}, the returned value is not wrapped inside `Some`.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await some(0).toAsync().mapInto(async (value) => (value === 0 ? none : some(1 / value))), none);
	 * ```
	 * @see {@link Option.mapInto}
	 */
	public mapInto<OutputOption extends AnyOption>(cb: (value: T) => Awaitable<OutputOption>): AsyncOption<SomeValueOf<OutputOption>> {
		// @ts-expect-error Complex types
		return this.chain((option) => option.mapInto(cb));
	}

	/**
	 * Resolves to the provided default (if `None`), or applies a function to the contained value (if `Some`).
	 *
	 * @param defaultValue - The default value.
	 * @param cb - The function to map the value.
	 * @example
	 * ```typescript
	 * assert.equal(await some('foo').toAsync().mapOr(42, (value) => value.length), 3);
	 * ```
	 * @see {@link Option.mapOr}
	 */
	public async mapOr<MappedOutputValue, DefaultOutputValue>(
		defaultValue: DefaultOutputValue,
		cb: (value: T) => Awaitable<MappedOutputValue>
	): Promise<DefaultOutputValue | MappedOutputValue> {
		return (await this[PromiseProperty]).mapOr<Awaitable<MappedOutputValue>, DefaultOutputValue>(defaultValue, cb);
	}

	/**
	 * Resolves to the value computed by `defaultValue` (if `None`), or by `cb` on the contained value (if `Some`).
	 *
	 * @param defaultValue - The function that computes the default value.
	 * @param cb - The function to map the value.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().mapOrElse(async () => 42, (value) => value.length), 42);
	 * ```
	 * @see {@link Option.mapOrElse}
	 */
	public async mapOrElse<OutputValue, OutputNone>(
		defaultValue: () => Awaitable<OutputNone>,
		cb: (value: T) => Awaitable<OutputValue>
	): Promise<OutputNone | OutputValue> {
		return (await this[PromiseProperty]).mapOrElse<Awaitable<OutputValue>, Awaitable<OutputNone>>(defaultValue, cb);
	}

	/**
	 * Maps a `None` to the option returned by `cb`, leaving a `Some` value untouched.
	 *
	 * @param cb - The function that computes the option.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().mapNoneInto(async () => some(13)), some(13));
	 * ```
	 * @see {@link Option.mapNoneInto}
	 */
	public mapNoneInto<OutputOption extends AnyOption>(cb: () => Awaitable<OutputOption>): AsyncOption<SomeValueOf<OutputOption> | T> {
		// @ts-expect-error Complex types
		return this.chain((option) => option.mapNoneInto(cb));
	}

	/**
	 * Calls the provided closure with the contained value (if `Some`) and awaits it, then resolves to the same option.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * await some(2).toAsync().inspect(console.log);
	 * // Logs: 2
	 * ```
	 * @see {@link Option.inspectAsync}
	 */
	public inspect(cb: (value: T) => Awaitable<unknown>): AsyncOption<T> {
		return this.chain(async (option) => option.inspectAsync(cb));
	}

	/**
	 * Transforms the `AsyncOption<T>` into an `AsyncResult<T, E>`, mapping `Some(v)` to `Ok(v)` and `None` to
	 * `Err(error)`.
	 *
	 * @param error - The error to use if the option is `None`.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().okOr(0), err(0));
	 * ```
	 * @see {@link Option.okOr}
	 */
	public okOr<ErrorValue>(error: ErrorValue): AsyncResult<T, ErrorValue> {
		// @ts-expect-error The constructor is private to keep it out of the public API
		return new AsyncResult(pipe(this[PromiseProperty], (option) => option.okOr(error)));
	}

	/**
	 * Transforms the `AsyncOption<T>` into an `AsyncResult<T, E>`, mapping `Some(v)` to `Ok(v)` and `None` to
	 * `Err(cb())`.
	 *
	 * @param cb - The function that computes the error.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().okOrElse(async () => 0), err(0));
	 * ```
	 * @see {@link Option.okOrElse}
	 */
	public okOrElse<ErrorValue>(cb: () => Awaitable<ErrorValue>): AsyncResult<T, ErrorValue> {
		// @ts-expect-error The constructor is private to keep it out of the public API
		return new AsyncResult(
			pipe(this[PromiseProperty], async (option) => option.match({ some: (value) => ok(value), none: async () => err(await cb()) }))
		);
	}

	/**
	 * Resolves to `None` if the option is `None`, otherwise to `option`.
	 *
	 * @param option - The option.
	 * @example
	 * ```typescript
	 * assert.equal(await some(2).toAsync().and(some('foo')), some('foo'));
	 * ```
	 * @see {@link Option.and}
	 */
	public and<OutputOption extends AnyOption>(option: Awaitable<OutputOption>): AsyncOption<SomeValueOf<OutputOption>> {
		// @ts-expect-error Complex types
		return this.chain((self) => self.and(option));
	}

	/**
	 * Calls `cb` with the contained value if the option is `Some`, otherwise resolves to `None`.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await some(4).toAsync().andThen(async (value) => (value > 2 ? some(value * 2) : none)), some(8));
	 * ```
	 * @see {@link Option.andThen}
	 */
	public andThen<OutputOption extends AnyOption>(cb: (value: T) => Awaitable<OutputOption>): AsyncOption<SomeValueOf<OutputOption>> {
		// @ts-expect-error Complex types
		return this.chain((option) => option.andThen(cb));
	}

	/**
	 * Resolves to the option if it contains a value, otherwise to `option`.
	 *
	 * @param option - The option.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().or(some(100)), some(100));
	 * ```
	 * @see {@link Option.or}
	 */
	public or<OutputOption extends AnyOption>(option: Awaitable<OutputOption>): AsyncOption<SomeValueOf<OutputOption> | T> {
		// @ts-expect-error Complex types
		return this.chain((self) => self.or(option));
	}

	/**
	 * Resolves to the option if it contains a value, otherwise calls `cb`.
	 *
	 * @param cb - The function that computes the option.
	 * @example
	 * ```typescript
	 * assert.equal(await none.toAsync().orElse(async () => some('vikings')), some('vikings'));
	 * ```
	 * @see {@link Option.orElse}
	 */
	public orElse<OutputOption extends AnyOption>(cb: () => Awaitable<OutputOption>): AsyncOption<SomeValueOf<OutputOption> | T> {
		// @ts-expect-error Complex types
		return this.chain((option) => option.orElse(cb));
	}

	/**
	 * Resolves to `Some` if exactly one of self or `option` is `Some`, otherwise to `None`.
	 *
	 * @param option - The option to compare.
	 * @example
	 * ```typescript
	 * assert.equal(await some(2).toAsync().xor(none), some(2));
	 * ```
	 * @see {@link Option.xor}
	 */
	public xor<OtherValue>(option: Awaitable<Option<OtherValue>>): AsyncOption<OtherValue | T> {
		return this.chain(async (self) => self.xor(await option));
	}

	/**
	 * Resolves to `None` if the option is `None`, otherwise calls `predicate` with the contained value and resolves to:
	 *
	 * - `Some(t)` if `predicate` returns `true` (where `t` is the wrapped value), and
	 * - `None` if `predicate` returns `false`.
	 *
	 * @param predicate - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await some(4).toAsync().filter(async (value) => value % 2 === 0), some(4));
	 * ```
	 * @see {@link Option.filter}
	 */
	public filter<R extends T>(predicate: (value: T) => value is R): AsyncOption<R>;
	public filter(predicate: (value: T) => Awaitable<boolean>): AsyncOption<T>;
	public filter(predicate: (value: T) => Awaitable<boolean>): AsyncOption<T> {
		return this.chain(async (option) => ((await option.match({ some: (value) => predicate(value), none: () => false })) ? option : none));
	}

	/**
	 * Resolves to `true` if the option is a `Some` and its value equals `value`.
	 *
	 * @param value - The value to compare.
	 * @example
	 * ```typescript
	 * assert.equal(await some(2).toAsync().contains(2), true);
	 * ```
	 * @see {@link Option.contains}
	 */
	public async contains(value: T): Promise<boolean> {
		return (await this[PromiseProperty]).contains(value);
	}

	/**
	 * Zips self with another option: resolves to `Some([s, o])` if both are `Some`, otherwise to `None`.
	 *
	 * @param other - The option to zip self with.
	 * @example
	 * ```typescript
	 * assert.equal(await some(1).toAsync().zip(some('hi')), some([1, 'hi']));
	 * ```
	 * @see {@link Option.zip}
	 */
	public zip<OtherValue>(other: Awaitable<Option<OtherValue>>): AsyncOption<[T, OtherValue]> {
		return this.chain(async (option) => option.zip(await other));
	}

	/**
	 * Zips self and another option with `func`: resolves to `Some(func(s, o))` if both are `Some`, otherwise to `None`.
	 *
	 * @param other - The option to zip self with.
	 * @param func - The function that computes the value, awaited.
	 * @example
	 * ```typescript
	 * assert.equal(await some(17.5).toAsync().zipWith(some(42.7), async (x, y) => ({ x, y })), some({ x: 17.5, y: 42.7 }));
	 * ```
	 * @see {@link Option.zipWith}
	 */
	public zipWith<OtherValue, ReturnValue>(
		other: Awaitable<Option<OtherValue>>,
		func: (value0: T, value1: OtherValue) => Awaitable<ReturnValue>
	): AsyncOption<ReturnValue> {
		return this.zip(other).map(([value0, value1]) => func(value0, value1));
	}

	/**
	 * Converts from `AsyncOption<Option<T>>` to `AsyncOption<T>`.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await some(some(6)).toAsync().flatten(), some(6));
	 * ```
	 * @see {@link Option.flatten}
	 */
	public flatten<InnerOption extends AnyOption>(this: AsyncOption<InnerOption>): AsyncOption<SomeValueOf<InnerOption>> {
		return this.chain((option) => option.flatten());
	}

	/**
	 * Runs and awaits `some` if self is `Some`, otherwise `none`.
	 *
	 * @param branches - The callbacks to run: `none` handles `None`, while `some` handles `Some` and receives its value.
	 * @example
	 * ```typescript
	 * const value = await some(4).toAsync().match({
	 *   some: async (v) => v,
	 *   none: () => 0
	 * });
	 * assert.equal(value, 4);
	 * ```
	 * @see {@link Option.match}
	 */
	public async match<SomeValue, NoneValue>(branches: AsyncOptionMatchBranches<T, SomeValue, NoneValue>): Promise<NoneValue | SomeValue> {
		return (await this[PromiseProperty]).match<Awaitable<SomeValue>, Awaitable<NoneValue>>(branches);
	}

	/**
	 * Attaches callbacks for the resolution and/or rejection of the underlying {@link Option}, making this class
	 * awaitable.
	 *
	 * @param onfulfilled - The callback to execute when the option is available.
	 * @param onrejected - The callback to execute when the chain rejected.
	 */
	// eslint-disable-next-line unicorn/no-thenable
	public async then<TResult1 = Option<T>, TResult2 = never>(
		onfulfilled?: ((value: Option<T>) => PromiseLike<TResult1> | TResult1) | null,
		onrejected?: ((reason: unknown) => PromiseLike<TResult2> | TResult2) | null
	): Promise<TResult1 | TResult2> {
		// eslint-disable-next-line promise/prefer-await-to-then
		return this[PromiseProperty].then(onfulfilled, onrejected);
	}

	private chain<OutputValue>(cb: (option: Option<T>) => Awaitable<Option<OutputValue>>): AsyncOption<OutputValue> {
		return new AsyncOption(pipe(this[PromiseProperty], cb));
	}

	/**
	 * Creates an {@link AsyncOption} out of a value, a promise or a callback, the same way as {@link Option.fromAsync}:
	 * `null` and `undefined` become `None`, a value that is not an {@link Option} becomes `Some`, and a thrown error or
	 * rejection becomes `None`.
	 *
	 * @typeParam T - The option's type.
	 * @example
	 * ```typescript
	 * const name = AsyncOption.from(() => cache.get(id)).map((user) => user.name);
	 * ```
	 */
	public static from<T>(this: void, op: Awaitable<OptionResolvable<T>> | (() => Awaitable<OptionResolvable<T>>)): AsyncOption<T> {
		return new AsyncOption(Option.fromAsync(op));
	}
}
