/* eslint-disable promise/prefer-await-to-callbacks */
/* eslint-disable jsdoc/no-undefined-types */
import { AsyncOption } from './AsyncOption';
import { pipe, returnThis, type Awaitable } from './common/utils';
import { err, ok, Result, type AnyResult, type Err, type Ok, type ResultResolvable } from './Result';

const PromiseProperty = Symbol.for('@sapphire/result:AsyncResult.promise');

type AsyncResultMatchBranches<T, E, OkValue, ErrValue> = {
	err(this: Err<E>, error: E): Awaitable<ErrValue>;
	ok(this: Ok<T>, value: T): Awaitable<OkValue>;
};

/**
 * The value type of the `Ok` variants of `R`.
 */
type OkValueOf<R> = R extends Result<infer T, any, infer Success> ? (Success extends false ? never : T) : never;

/**
 * The error type of the `Err` variants of `R`.
 */
type ErrValueOf<R> = R extends Result<any, infer E, infer Success> ? (Success extends true ? never : E) : never;

/**
 * A {@link Result} that is not available yet, so that asynchronous operations can be chained without awaiting each
 * step. It is a thenable: `await asyncResult` returns the {@link Result}.
 *
 * Every method that returns a {@link Result} in the synchronous API returns an {@link AsyncResult} here, and every
 * other method returns a `Promise`. Callbacks may return a value or a promise of one, and are awaited. A callback that
 * throws rejects the chain, the same way the synchronous method would throw.
 *
 * @typeParam T - The result's type.
 * @typeParam E - The error's type.
 * @example
 * ```typescript
 * const name = await AsyncResult.from(fetchUser(id))
 *   .map((user) => user.name)
 *   .andThen(async (name) => (await isBanned(name) ? err('banned') : ok(name)))
 *   .unwrapOr('Unknown');
 * ```
 * This is an extension not supported in Rust
 */
export class AsyncResult<T, E> implements PromiseLike<Result<T, E>> {
	private readonly [PromiseProperty]: Promise<Result<T, E>>;

	private constructor(promise: Promise<Result<T, E>>) {
		this[PromiseProperty] = promise;
	}

	/**
	 * Resolves to `true` if the result is `Ok`.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await ok(-3).toAsync().isOk(), true);
	 * ```
	 * @see {@link Result.isOk}
	 */
	public async isOk(): Promise<boolean> {
		return (await this[PromiseProperty]).isOk();
	}

	/**
	 * Resolves to `true` if the result is `Ok` and the value inside of it matches a predicate.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await ok(2).toAsync().isOkAnd(async (value) => value > 1), true);
	 * ```
	 * @see {@link Result.isOkAnd}
	 */
	public async isOkAnd(cb: (value: T) => Awaitable<boolean>): Promise<boolean> {
		return (await this[PromiseProperty]).match({ ok: (value) => cb(value), err: () => false });
	}

	/**
	 * Resolves to `true` if the result is `Err`.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await err('Some error message').toAsync().isErr(), true);
	 * ```
	 * @see {@link Result.isErr}
	 */
	public async isErr(): Promise<boolean> {
		return (await this[PromiseProperty]).isErr();
	}

	/**
	 * Resolves to `true` if the result is `Err` and the value inside of it matches a predicate.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await err(new Error('Some error message')).toAsync().isErrAnd(async (error) => error instanceof Error), true);
	 * ```
	 * @see {@link Result.isErrAnd}
	 */
	public async isErrAnd(cb: (error: E) => Awaitable<boolean>): Promise<boolean> {
		return (await this[PromiseProperty]).match({ ok: () => false, err: (error) => cb(error) });
	}

	/**
	 * Converts from `AsyncResult<T, E>` to `AsyncOption<T>`, discarding the error, if any.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await ok(2).toAsync().ok(), some(2));
	 * ```
	 * @see {@link Result.ok}
	 */
	public ok(): AsyncOption<T> {
		// @ts-expect-error The constructor is private to keep it out of the public API
		return new AsyncOption(pipe(this[PromiseProperty], (result) => result.ok()));
	}

	/**
	 * Converts from `AsyncResult<T, E>` to `AsyncOption<E>`, discarding the success value, if any.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await err('Nothing here').toAsync().err(), some('Nothing here'));
	 * ```
	 * @see {@link Result.err}
	 */
	public err(): AsyncOption<E> {
		// @ts-expect-error The constructor is private to keep it out of the public API
		return new AsyncOption(pipe(this[PromiseProperty], (result) => result.err()));
	}

	/**
	 * Maps an `AsyncResult<T, E>` to `AsyncResult<U, E>` by applying a function to a contained `Ok` value, leaving an
	 * `Err` value untouched.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await ok(2).toAsync().map(async (value) => value * 2), ok(4));
	 * ```
	 * @see {@link Result.map}
	 */
	public map<OutputValue>(cb: (value: T) => Awaitable<OutputValue>): AsyncResult<OutputValue, E> {
		return this.chain(async (result) => result.match({ ok: async (value) => ok(await cb(value)), err: returnThis }));
	}

	/**
	 * Maps an `AsyncResult<T, E>` to the result returned by `cb`, leaving an `Err` value untouched. Unlike
	 * {@link AsyncResult.map}, the returned value is not wrapped inside `Ok`.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await ok(0).toAsync().mapInto(async (value) => (value === 0 ? err('zero') : ok(1 / value))), err('zero'));
	 * ```
	 * @see {@link Result.mapInto}
	 */
	public mapInto<OutputResult extends AnyResult>(
		cb: (value: T) => Awaitable<OutputResult>
	): AsyncResult<OkValueOf<OutputResult>, E | ErrValueOf<OutputResult>> {
		// @ts-expect-error Complex types
		return this.chain((result) => result.mapInto(cb));
	}

	/**
	 * Resolves to the provided default (if `Err`), or applies a function to the contained value (if `Ok`).
	 *
	 * @param defaultValue - The default value to use.
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await ok('hello').toAsync().mapOr(42, (value) => value.length), 5);
	 * ```
	 * @see {@link Result.mapOr}
	 */
	public async mapOr<MappedOutputValue, DefaultOutputValue>(
		defaultValue: DefaultOutputValue,
		cb: (value: T) => Awaitable<MappedOutputValue>
	): Promise<DefaultOutputValue | MappedOutputValue> {
		return (await this[PromiseProperty]).mapOr<Awaitable<MappedOutputValue>, DefaultOutputValue>(defaultValue, cb);
	}

	/**
	 * Resolves to the value returned by `op` on the contained error (if `Err`), or by `cb` on the contained value
	 * (if `Ok`).
	 *
	 * @param op - The function that maps the error.
	 * @param cb - The function that maps the value.
	 * @example
	 * ```typescript
	 * assert.equal(await err('Some error').toAsync().mapOrElse((error) => error.length, (value) => value * 2), 10);
	 * ```
	 * @see {@link Result.mapOrElse}
	 */
	public async mapOrElse<OutputValue, OutputError>(
		op: (error: E) => Awaitable<OutputError>,
		cb: (value: T) => Awaitable<OutputValue>
	): Promise<OutputError | OutputValue> {
		return (await this[PromiseProperty]).mapOrElse<Awaitable<OutputValue>, Awaitable<OutputError>>(op, cb);
	}

	/**
	 * Maps an `AsyncResult<T, E>` to `AsyncResult<T, F>` by applying a function to a contained `Err` value, leaving an
	 * `Ok` value untouched.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await err(13).toAsync().mapErr(async (error) => error * 2), err(26));
	 * ```
	 * @see {@link Result.mapErr}
	 */
	public mapErr<OutputError>(cb: (error: E) => Awaitable<OutputError>): AsyncResult<T, OutputError> {
		return this.chain(async (result) => result.match({ ok: returnThis, err: async (error) => err(await cb(error)) }));
	}

	/**
	 * Maps an `AsyncResult<T, E>` to the result returned by `cb` on the contained error, leaving an `Ok` value
	 * untouched. Unlike {@link AsyncResult.mapErr}, the returned value is not wrapped inside `Err`.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await err(4).toAsync().mapErrInto(async (error) => ok(error * 2)), ok(8));
	 * ```
	 * @see {@link Result.mapErrInto}
	 */
	public mapErrInto<OutputResult extends AnyResult>(
		cb: (error: E) => Awaitable<OutputResult>
	): AsyncResult<OkValueOf<OutputResult> | T, ErrValueOf<OutputResult>> {
		// @ts-expect-error Complex types
		return this.chain((result) => result.mapErrInto(cb));
	}

	/**
	 * Calls the provided closure with the contained value (if `Ok`) and awaits it, then resolves to the same result.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * await ok(2).toAsync().inspect(console.log);
	 * // Logs: 2
	 * ```
	 * @see {@link Result.inspectAsync}
	 */
	public inspect(cb: (value: T) => Awaitable<unknown>): AsyncResult<T, E> {
		return this.chain(async (result) => result.inspectAsync(cb));
	}

	/**
	 * Calls the provided closure with the contained error (if `Err`) and awaits it, then resolves to the same result.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * await err('Some error message').toAsync().inspectErr(console.log);
	 * // Logs: Some error message
	 * ```
	 * @see {@link Result.inspectErrAsync}
	 */
	public inspectErr(cb: (error: E) => Awaitable<unknown>): AsyncResult<T, E> {
		return this.chain(async (result) => result.inspectErrAsync(cb));
	}

	/**
	 * Resolves to the contained `Ok` value, or rejects with a {@link ResultError} carrying `message` and the error.
	 *
	 * @param message - The message for the error.
	 * @example
	 * ```typescript
	 * await assert.rejects(err('Emergency failure').toAsync().expect('Testing expect'), ResultError);
	 * ```
	 * @see {@link Result.expect}
	 */
	public async expect(message: string): Promise<T> {
		return (await this[PromiseProperty]).expect(message);
	}

	/**
	 * Resolves to the contained `Err` value, or rejects with a {@link ResultError} carrying `message` and the value.
	 *
	 * @param message - The message for the error.
	 * @example
	 * ```typescript
	 * assert.equal(await err('Emergency failure').toAsync().expectErr('Testing expectErr'), 'Emergency failure');
	 * ```
	 * @see {@link Result.expectErr}
	 */
	public async expectErr(message: string): Promise<E> {
		return (await this[PromiseProperty]).expectErr(message);
	}

	/**
	 * Resolves to the contained `Ok` value, or rejects with a {@link ResultError} carrying the error.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await ok(2).toAsync().unwrap(), 2);
	 * ```
	 * @see {@link Result.unwrap}
	 */
	public async unwrap(): Promise<T> {
		return (await this[PromiseProperty]).unwrap();
	}

	/**
	 * Resolves to the contained `Err` value, or rejects with a {@link ResultError} carrying the value.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await err('Emergency failure').toAsync().unwrapErr(), 'Emergency failure');
	 * ```
	 * @see {@link Result.unwrapErr}
	 */
	public async unwrapErr(): Promise<E> {
		return (await this[PromiseProperty]).unwrapErr();
	}

	/**
	 * Resolves to the contained `Ok` value or the provided default.
	 *
	 * @param defaultValue - The default value.
	 * @example
	 * ```typescript
	 * assert.equal(await err('Error').toAsync().unwrapOr(2), 2);
	 * ```
	 * @see {@link Result.unwrapOr}
	 */
	public async unwrapOr<OutputValue>(defaultValue: OutputValue): Promise<OutputValue | T> {
		return (await this[PromiseProperty]).unwrapOr(defaultValue);
	}

	/**
	 * Resolves to the contained `Ok` value or computes it from the error with `op`.
	 *
	 * @param op - The function that computes the value.
	 * @example
	 * ```typescript
	 * assert.equal(await err('foo').toAsync().unwrapOrElse(async (error) => error.length), 3);
	 * ```
	 * @see {@link Result.unwrapOrElse}
	 */
	public async unwrapOrElse<OutputValue>(op: (error: E) => Awaitable<OutputValue>): Promise<OutputValue | T> {
		return (await this[PromiseProperty]).unwrapOrElse(op);
	}

	/**
	 * Resolves to `result` if the result is `Ok`, otherwise to the `Err` value of self.
	 *
	 * @param result - The result to check.
	 * @example
	 * ```typescript
	 * assert.equal(await ok(2).toAsync().and(err('Late error')), err('Late error'));
	 * ```
	 * @see {@link Result.and}
	 */
	public and<OutputResult extends AnyResult>(result: Awaitable<OutputResult>): AsyncResult<OkValueOf<OutputResult>, E | ErrValueOf<OutputResult>> {
		// @ts-expect-error Complex types
		return this.chain((self) => self.and(result));
	}

	/**
	 * Calls `cb` if the result is `Ok`, otherwise resolves to the `Err` value of self.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * const parse = async (value: string) => (Number.isNaN(Number(value)) ? err('not a number') : ok(Number(value)));
	 * assert.equal(await ok('4').toAsync().andThen(parse), ok(4));
	 * ```
	 * @see {@link Result.andThen}
	 */
	public andThen<OutputResult extends AnyResult>(
		cb: (value: T) => Awaitable<OutputResult>
	): AsyncResult<OkValueOf<OutputResult>, E | ErrValueOf<OutputResult>> {
		// @ts-expect-error Complex types
		return this.chain((result) => result.andThen(cb));
	}

	/**
	 * Resolves to `result` if the result is `Err`, otherwise to the `Ok` value of self.
	 *
	 * @param result - The result to check.
	 * @example
	 * ```typescript
	 * assert.equal(await err('Early error').toAsync().or(ok(2)), ok(2));
	 * ```
	 * @see {@link Result.or}
	 */
	public or<OutputResult extends AnyResult>(result: Awaitable<OutputResult>): AsyncResult<OkValueOf<OutputResult> | T, ErrValueOf<OutputResult>> {
		// @ts-expect-error Complex types
		return this.chain((self) => self.or(result));
	}

	/**
	 * Calls `cb` if the result is `Err`, otherwise resolves to the `Ok` value of self.
	 *
	 * @param cb - The predicate.
	 * @example
	 * ```typescript
	 * assert.equal(await err(3).toAsync().orElse(async (error) => ok(error * error)), ok(9));
	 * ```
	 * @see {@link Result.orElse}
	 */
	public orElse<OutputResult extends AnyResult>(
		cb: (error: E) => Awaitable<OutputResult>
	): AsyncResult<OkValueOf<OutputResult> | T, ErrValueOf<OutputResult>> {
		// @ts-expect-error Complex types
		return this.chain((result) => result.orElse(cb));
	}

	/**
	 * Resolves to `true` if the result is an `Ok` and its value equals `value`.
	 *
	 * @param value - The value to compare.
	 * @example
	 * ```typescript
	 * assert.equal(await ok(2).toAsync().contains(2), true);
	 * ```
	 * @see {@link Result.contains}
	 */
	public async contains(value: T): Promise<boolean> {
		return (await this[PromiseProperty]).isOkAnd((inner) => inner === value);
	}

	/**
	 * Resolves to `true` if the result is an `Err` and its error equals `error`.
	 *
	 * @param error - The error to compare.
	 * @example
	 * ```typescript
	 * assert.equal(await err('Some error message').toAsync().containsErr('Some error message'), true);
	 * ```
	 * @see {@link Result.containsErr}
	 */
	public async containsErr(error: E): Promise<boolean> {
		return (await this[PromiseProperty]).isErrAnd((inner) => inner === error);
	}

	/**
	 * Converts from `AsyncResult<Result<T, E>, E>` to `AsyncResult<T, E>`.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await ok(ok('Hello')).toAsync().flatten(), ok('Hello'));
	 * ```
	 * @see {@link Result.flatten}
	 */
	public flatten<InnerResult extends AnyResult>(
		this: AsyncResult<InnerResult, E>
	): AsyncResult<OkValueOf<InnerResult>, E | ErrValueOf<InnerResult>> {
		return this.chain((result) => result.flatten());
	}

	/**
	 * Resolves to the `Ok` value if self is `Ok`, and the `Err` value if self is `Err`.
	 *
	 * @example
	 * ```typescript
	 * assert.equal(await err(4).toAsync().intoOkOrErr(), 4);
	 * ```
	 * @see {@link Result.intoOkOrErr}
	 */
	public async intoOkOrErr(): Promise<E | T> {
		return (await this[PromiseProperty]).intoOkOrErr();
	}

	/**
	 * Runs and awaits `ok` if self is `Ok`, otherwise `err`.
	 *
	 * @param branches - The callbacks to run: `err` handles `Err` and receives its error value, while `ok` handles `Ok` and receives its success value.
	 * @example
	 * ```typescript
	 * const value = await ok(4).toAsync().match({
	 *   ok: async (v) => v,
	 *   err: () => 0
	 * });
	 * assert.equal(value, 4);
	 * ```
	 * @see {@link Result.match}
	 */
	public async match<OkValue, ErrValue>(branches: AsyncResultMatchBranches<T, E, OkValue, ErrValue>): Promise<ErrValue | OkValue> {
		return (await this[PromiseProperty]).match<Awaitable<OkValue>, Awaitable<ErrValue>>(branches);
	}

	/**
	 * Attaches callbacks for the resolution and/or rejection of the underlying {@link Result}, making this class
	 * awaitable.
	 *
	 * @param onfulfilled - The callback to execute when the result is available.
	 * @param onrejected - The callback to execute when the chain rejected.
	 */
	// eslint-disable-next-line unicorn/no-thenable
	public async then<TResult1 = Result<T, E>, TResult2 = never>(
		onfulfilled?: ((value: Result<T, E>) => PromiseLike<TResult1> | TResult1) | null,
		onrejected?: ((reason: unknown) => PromiseLike<TResult2> | TResult2) | null
	): Promise<TResult1 | TResult2> {
		// eslint-disable-next-line promise/prefer-await-to-then
		return this[PromiseProperty].then(onfulfilled, onrejected);
	}

	private chain<OutputValue, OutputError>(
		cb: (result: Result<T, E>) => Awaitable<Result<OutputValue, OutputError>>
	): AsyncResult<OutputValue, OutputError> {
		return new AsyncResult(pipe(this[PromiseProperty], cb));
	}

	/**
	 * Creates an {@link AsyncResult} out of a value, a promise or a callback, the same way as {@link Result.fromAsync}:
	 * a value that is not a {@link Result} becomes `Ok`, and a thrown error or rejection becomes `Err`.
	 *
	 * @typeParam T - The result's type.
	 * @typeParam E - The error's type.
	 * @example
	 * ```typescript
	 * const result = AsyncResult.from(() => fetch(url)).map((response) => response.json());
	 * ```
	 */
	public static from<T, E = unknown>(
		this: void,
		op: Awaitable<ResultResolvable<T, E>> | (() => Awaitable<ResultResolvable<T, E>>)
	): AsyncResult<T, E> {
		return new AsyncResult(Result.fromAsync(op));
	}
}
