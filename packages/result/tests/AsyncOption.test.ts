import { setTimeout } from 'node:timers/promises';
import { AsyncOption, AsyncResult, err, none, ok, OptionError, some, type Option } from '../src/index';
import { error, makeThrow } from './shared';

const later = async <T>(value: T) => setTimeout(1, value);

describe('AsyncOption', () => {
	describe('prototype', () => {
		describe('then', () => {
			test('GIVEN some THEN resolves to the same option', async () => {
				const x = some(2);
				await expect(x.toAsync()).resolves.toBe(x);
			});

			test('GIVEN none THEN resolves to none', async () => {
				await expect(none.toAsync()).resolves.toBe(none);
			});

			test('GIVEN rejected chain THEN calls onrejected', async () => {
				const x = some(2).toAsync().map(makeThrow);

				await expect(x.then(undefined, (error_) => error_)).resolves.toBe(error);
			});

			test('GIVEN chain THEN does not await at every step', async () => {
				const x = some(2)
					.toAsync()
					.map(async (value) => later(value * 2))
					.filter(async (value) => later(value > 3))
					.andThen((value) => (value > 10 ? none : some(String(value))));

				expectTypeOf(x).toEqualTypeOf<AsyncOption<string>>();
				await expect(x).resolves.toEqual(some('4'));
			});
		});

		describe('isSome', () => {
			test.each([
				[some(2), true],
				[none, false]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				await expect(x.toAsync().isSome()).resolves.toBe(expected);
			});
		});

		describe('isSomeAnd', () => {
			test.each([
				[some(2), true],
				[some(0), false],
				[none, false]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const cb = vi.fn(async (value: number) => later(value > 1));

				await expect((x as Option<number>).toAsync().isSomeAnd(cb)).resolves.toBe(expected);
				expect(cb).toHaveBeenCalledTimes(x.isSome() ? 1 : 0);
			});
		});

		describe('isNone', () => {
			test.each([
				[some(2), false],
				[none, true]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				await expect(x.toAsync().isNone()).resolves.toBe(expected);
			});
		});

		describe('isNoneOr', () => {
			test.each([
				[some(2), true],
				[some(0), false],
				[none, true]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const cb = vi.fn(async (value: number) => later(value > 1));

				await expect((x as Option<number>).toAsync().isNoneOr(cb)).resolves.toBe(expected);
				expect(cb).toHaveBeenCalledTimes(x.isSome() ? 1 : 0);
			});
		});

		describe('expect', () => {
			test('GIVEN some THEN resolves to value', async () => {
				await expect(some(2).toAsync().expect('Whoops!')).resolves.toBe(2);
			});

			test('GIVEN none THEN rejects with OptionError', async () => {
				await expect(none.toAsync().expect('Whoops!')).rejects.toThrowError(new OptionError('Whoops!'));
			});
		});

		describe('unwrap', () => {
			test('GIVEN some THEN resolves to value', async () => {
				const x = some(2).toAsync().unwrap();

				expectTypeOf(x).toEqualTypeOf<Promise<number>>();
				await expect(x).resolves.toBe(2);
			});

			test('GIVEN none THEN rejects with OptionError', async () => {
				await expect(none.toAsync().unwrap()).rejects.toBeInstanceOf(OptionError);
			});
		});

		describe('unwrapOr', () => {
			test.each([
				[some(2), 2],
				[none, 5]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				await expect(x.toAsync().unwrapOr(5)).resolves.toBe(expected);
			});
		});

		describe('unwrapOrElse', () => {
			test('GIVEN some THEN resolves to value', async () => {
				const cb = vi.fn();

				await expect(some(2).toAsync().unwrapOrElse(cb)).resolves.toBe(2);
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN none THEN resolves to computed value', async () => {
				await expect(none.toAsync().unwrapOrElse(async () => later(60))).resolves.toBe(60);
			});
		});

		describe('map', () => {
			test('GIVEN some AND async callback THEN resolves to mapped some', async () => {
				const x = some('Hello, world!')
					.toAsync()
					.map(async (value) => later(value.length));

				expectTypeOf(x).toEqualTypeOf<AsyncOption<number>>();
				await expect(x).resolves.toEqual(some(13));
			});

			test('GIVEN some AND sync callback THEN resolves to mapped some', async () => {
				await expect(
					some(2)
						.toAsync()
						.map((value) => value * 2)
				).resolves.toEqual(some(4));
			});

			test('GIVEN none THEN resolves to none', async () => {
				const cb = vi.fn();

				await expect(none.toAsync().map(cb)).resolves.toBe(none);
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN throwing callback THEN rejects', async () => {
				await expect(some(2).toAsync().map(makeThrow)).rejects.toBe(error);
			});
		});

		describe('mapInto', () => {
			test.each([
				[some(2), some(0.5)],
				[some(0), none],
				[none, none]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Option<number>).toAsync().mapInto(async (value) => later(value === 0 ? none : some(1 / value)));

				expectTypeOf(y).toEqualTypeOf<AsyncOption<number>>();
				await expect(y).resolves.toEqual(expected);
			});
		});

		describe('mapOr', () => {
			test.each([
				[some('foo'), 3],
				[none, 42]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Option<string>).toAsync().mapOr(42, async (value) => later(value.length));

				expectTypeOf(y).toEqualTypeOf<Promise<number>>();
				await expect(y).resolves.toBe(expected);
			});
		});

		describe('mapOrElse', () => {
			test.each([
				[some('foo'), 3],
				[none, 42]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Option<string>).toAsync().mapOrElse(
					async () => later(42),
					(value) => value.length
				);

				await expect(y).resolves.toBe(expected);
			});
		});

		describe('mapNoneInto', () => {
			test('GIVEN some THEN resolves to the same some', async () => {
				const x = some(2);
				const cb = vi.fn();

				await expect(x.toAsync().mapNoneInto(cb)).resolves.toBe(x);
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN none THEN resolves to computed option', async () => {
				const x = (none as Option<number>).toAsync().mapNoneInto(async () => later(some('13')));

				expectTypeOf(x).toEqualTypeOf<AsyncOption<number | string>>();
				await expect(x).resolves.toEqual(some('13'));
			});
		});

		describe('inspect', () => {
			test('GIVEN some THEN awaits callback and resolves to the same some', async () => {
				const x = some(2);
				let finished = false;
				const cb = vi.fn(async () => {
					await setTimeout(5);
					finished = true;
				});

				await expect(x.toAsync().inspect(cb)).resolves.toBe(x);
				expect(cb).toHaveBeenCalledWith(2);
				expect(finished).toBe(true);
			});

			test('GIVEN none THEN does not call callback', async () => {
				const cb = vi.fn();

				await expect(none.toAsync().inspect(cb)).resolves.toBe(none);
				expect(cb).not.toHaveBeenCalled();
			});
		});

		describe('okOr', () => {
			test.each([
				[some(2), ok(2)],
				[none, err(0)]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Option<number>).toAsync().okOr(0);

				expectTypeOf(y).toEqualTypeOf<AsyncResult<number, number>>();
				expect(y).toBeInstanceOf(AsyncResult);
				await expect(y).resolves.toEqual(expected);
			});

			test('GIVEN rejected chain THEN rejects', async () => {
				await expect(some(2).toAsync().map(makeThrow).okOr(0)).rejects.toBe(error);
			});
		});

		describe('okOrElse', () => {
			test('GIVEN some THEN resolves to ok', async () => {
				const cb = vi.fn();

				await expect(some(2).toAsync().okOrElse(cb)).resolves.toEqual(ok(2));
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN none THEN resolves to err with computed error', async () => {
				const x = (none as Option<number>).toAsync().okOrElse(async () => later('missing'));

				expectTypeOf(x).toEqualTypeOf<AsyncResult<number, string>>();
				await expect(x).resolves.toEqual(err('missing'));
			});

			test('GIVEN throwing callback THEN rejects', async () => {
				await expect(none.toAsync().okOrElse(makeThrow)).rejects.toBe(error);
			});
		});

		describe('and', () => {
			test.each([
				[some(2), none, none],
				[none, some('foo'), none],
				[some(2), some('foo'), some('foo')]
			])('GIVEN %o AND %o THEN resolves to %o', async (x, y, expected) => {
				await expect(x.toAsync().and(y)).resolves.toEqual(expected);
				await expect(x.toAsync().and(later(y))).resolves.toEqual(expected);
			});

			test('GIVEN AsyncOption THEN types its value', () => {
				const x = some(2).toAsync().and(some('foo').toAsync());

				expectTypeOf(x).toEqualTypeOf<AsyncOption<string>>();
			});
		});

		describe('andThen', () => {
			test.each([
				[some(4), some(8)],
				[some(1), none],
				[none, none]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Option<number>).toAsync().andThen(async (value) => later(value > 2 ? some(value * 2) : none));

				expectTypeOf(y).toEqualTypeOf<AsyncOption<number>>();
				await expect(y).resolves.toEqual(expected);
			});
		});

		describe('or', () => {
			test.each([
				[some(2), none, some(2)],
				[none, some(100), some(100)],
				[some(2), some(100), some(2)],
				[none, none, none]
			])('GIVEN %o AND %o THEN resolves to %o', async (x, y, expected) => {
				await expect(x.toAsync().or(y)).resolves.toEqual(expected);
				await expect(x.toAsync().or(later(y))).resolves.toEqual(expected);
			});

			test('GIVEN typed options THEN types the union of both values', () => {
				const x = (none as Option<number>).toAsync().or(some('foo'));

				expectTypeOf(x).toEqualTypeOf<AsyncOption<number | string>>();
			});
		});

		describe('orElse', () => {
			test.each([
				[some('barbarians'), some('barbarians')],
				[none, some('vikings')]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Option<string>).toAsync().orElse(async () => later(some('vikings')));

				expectTypeOf(y).toEqualTypeOf<AsyncOption<string>>();
				await expect(y).resolves.toEqual(expected);
			});
		});

		describe('xor', () => {
			test.each([
				[some(2), none, some(2)],
				[none, some(2), some(2)],
				[some(2), some(2), none],
				[none, none, none]
			])('GIVEN %o AND %o THEN resolves to %o', async (x, y, expected) => {
				await expect(x.toAsync().xor(y)).resolves.toEqual(expected);
				await expect(x.toAsync().xor(y.toAsync())).resolves.toEqual(expected);
			});
		});

		describe('filter', () => {
			test.each([
				[some(4), some(4)],
				[some(3), none],
				[none, none]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Option<number>).toAsync().filter(async (value) => later(value % 2 === 0));

				expectTypeOf(y).toEqualTypeOf<AsyncOption<number>>();
				await expect(y).resolves.toEqual(expected);
			});

			test('GIVEN type guard THEN narrows the value type', async () => {
				const x = (some('foo') as Option<number | string>).toAsync().filter((value): value is string => typeof value === 'string');

				expectTypeOf(x).toEqualTypeOf<AsyncOption<string>>();
				await expect(x).resolves.toEqual(some('foo'));
			});
		});

		describe('contains', () => {
			test.each([
				[some(2), true],
				[some(3), false],
				[none, false]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				await expect((x as Option<number>).toAsync().contains(2)).resolves.toBe(expected);
			});
		});

		describe('zip', () => {
			test.each([
				[some(1), some('hi'), some([1, 'hi'])],
				[some(1), none, none],
				[none, some('hi'), none]
			])('GIVEN %o AND %o THEN resolves to %o', async (x, y, expected) => {
				const z = (x as Option<number>).toAsync().zip(later(y as Option<string>));

				expectTypeOf(z).toEqualTypeOf<AsyncOption<[number, string]>>();
				await expect(z).resolves.toEqual(expected);
			});
		});

		describe('zipWith', () => {
			test.each([
				[some(17.5), some(42.7), some({ x: 17.5, y: 42.7 })],
				[some(17.5), none, none],
				[none, some(42.7), none]
			])('GIVEN %o AND %o THEN resolves to %o', async (x, y, expected) => {
				const z = (x as Option<number>).toAsync().zipWith(y as Option<number>, async (a, b) => later({ x: a, y: b }));

				expectTypeOf(z).toEqualTypeOf<AsyncOption<{ x: number; y: number }>>();
				await expect(z).resolves.toEqual(expected);
			});
		});

		describe('flatten', () => {
			test.each([
				[some(some(6)), some(6)],
				[some(none), none],
				[none, none]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Option<Option<number>>).toAsync().flatten();

				expectTypeOf(y).toEqualTypeOf<AsyncOption<number>>();
				await expect(y).resolves.toEqual(expected);
			});
		});

		describe('match', () => {
			test('GIVEN some THEN awaits some branch', async () => {
				const x = some(4);
				const someBranch = vi.fn(async (value: number) => later(value * 2));
				const noneBranch = vi.fn();

				await expect(x.toAsync().match({ some: someBranch, none: noneBranch })).resolves.toBe(8);
				expect(someBranch).toHaveBeenCalledWith(4);
				expect(someBranch.mock.contexts[0]).toBe(x);
				expect(noneBranch).not.toHaveBeenCalled();
			});

			test('GIVEN none THEN awaits none branch', async () => {
				const someBranch = vi.fn();
				const noneBranch = vi.fn(async () => later(0));

				await expect(none.toAsync().match({ some: someBranch, none: noneBranch })).resolves.toBe(0);
				expect(noneBranch.mock.contexts[0]).toBe(none);
				expect(someBranch).not.toHaveBeenCalled();
			});
		});
	});

	describe('from', () => {
		test.each([
			['value', 2, some(2)],
			['null', null, none],
			['Some', some(2), some(2)],
			['None', none, none],
			['promise of value', Promise.resolve(2), some(2)],
			['callback', () => 2, some(2)],
			['async callback', async () => later(undefined), none],
			['AsyncOption', some(2).toAsync(), some(2)]
		])('GIVEN %s THEN resolves to %o', async (_, op, expected) => {
			const x = AsyncOption.from(op);

			expect(x).toBeInstanceOf(AsyncOption);
			await expect(x).resolves.toEqual(expected);
		});

		test('GIVEN throwing callback THEN resolves to none', async () => {
			await expect(AsyncOption.from(makeThrow)).resolves.toBe(none);
		});

		test('GIVEN rejecting promise THEN resolves to none', async () => {
			await expect(AsyncOption.from(Promise.reject(error))).resolves.toBe(none);
		});

		test('GIVEN promise of Option THEN infers its type', () => {
			const x = AsyncOption.from(later(some(2) as Option<number>));

			expectTypeOf(x).toEqualTypeOf<AsyncOption<number>>();
		});
	});
});
