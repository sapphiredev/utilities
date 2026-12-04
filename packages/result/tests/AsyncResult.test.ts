/* eslint-disable promise/prefer-await-to-callbacks */
import { setTimeout } from 'node:timers/promises';
import { AsyncOption, AsyncResult, err, none, ok, ResultError, some, type Option, type Result } from '../src/index';
import { error, makeThrow } from './shared';

const later = async <T>(value: T) => setTimeout(1, value);

describe('AsyncResult', () => {
	describe('prototype', () => {
		describe('then', () => {
			test('GIVEN ok THEN resolves to the same result', async () => {
				const x = ok(2);
				await expect(x.toAsync()).resolves.toBe(x);
			});

			test('GIVEN err THEN resolves to the same result', async () => {
				const x = err('Some error message');
				await expect(x.toAsync()).resolves.toBe(x);
			});

			test('GIVEN rejected chain THEN calls onrejected', async () => {
				const x = ok(2)
					.toAsync()
					.map(() => makeThrow());

				await expect(x.then(undefined, (error_) => error_)).resolves.toBe(error);
			});

			test('GIVEN chain THEN does not await at every step', async () => {
				const x = ok(2)
					.toAsync()
					.map(async (value) => later(value * 2))
					.andThen((value) => (value > 3 ? ok(String(value)) : err(value)))
					.mapErr((value) => value * 10);

				expectTypeOf(x).toEqualTypeOf<AsyncResult<string, number>>();
				await expect(x).resolves.toEqual(ok('4'));
			});
		});

		describe('isOk', () => {
			test('GIVEN ok THEN resolves to true', async () => {
				await expect(ok(2).toAsync().isOk()).resolves.toBe(true);
			});

			test('GIVEN err THEN resolves to false', async () => {
				await expect(err('Some error message').toAsync().isOk()).resolves.toBe(false);
			});
		});

		describe('isOkAnd', () => {
			test.each([
				[ok(2), true],
				[ok(0), false],
				[err(2), false]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const cb = vi.fn(async (value: number) => later(value > 1));

				await expect(x.toAsync().isOkAnd(cb)).resolves.toBe(expected);
				expect(cb).toHaveBeenCalledTimes(x.isOk() ? 1 : 0);
			});
		});

		describe('isErr', () => {
			test('GIVEN ok THEN resolves to false', async () => {
				await expect(ok(2).toAsync().isErr()).resolves.toBe(false);
			});

			test('GIVEN err THEN resolves to true', async () => {
				await expect(err('Some error message').toAsync().isErr()).resolves.toBe(true);
			});
		});

		describe('isErrAnd', () => {
			test.each([
				[err(2), true],
				[err(0), false],
				[ok(2), false]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const cb = vi.fn(async (value: number) => later(value > 1));

				await expect(x.toAsync().isErrAnd(cb)).resolves.toBe(expected);
				expect(cb).toHaveBeenCalledTimes(x.isErr() ? 1 : 0);
			});
		});

		describe('ok', () => {
			test('GIVEN ok THEN resolves to some', async () => {
				const x = ok(2).toAsync().ok();

				expectTypeOf(x).toEqualTypeOf<AsyncOption<number>>();
				expect(x).toBeInstanceOf(AsyncOption);
				await expect(x).resolves.toEqual(some(2));
			});

			test('GIVEN err THEN resolves to none', async () => {
				await expect(err('Some error message').toAsync().ok()).resolves.toBe(none);
			});

			test('GIVEN rejected chain THEN rejects', async () => {
				await expect(AsyncResult.from(ok(2)).map(makeThrow).ok()).rejects.toBe(error);
			});
		});

		describe('err', () => {
			test('GIVEN ok THEN resolves to none', async () => {
				await expect(ok(2).toAsync().err()).resolves.toBe(none);
			});

			test('GIVEN err THEN resolves to some', async () => {
				const x = err('Some error message').toAsync().err();

				expectTypeOf(x).toEqualTypeOf<AsyncOption<string>>();
				await expect(x).resolves.toEqual(some('Some error message'));
			});
		});

		describe('map', () => {
			test('GIVEN ok AND async callback THEN resolves to mapped ok', async () => {
				const x = ok(2)
					.toAsync()
					.map(async (value) => later(value * 2));

				expectTypeOf(x).toEqualTypeOf<AsyncResult<number, any>>();
				await expect(x).resolves.toEqual(ok(4));
			});

			test('GIVEN ok AND sync callback THEN resolves to mapped ok', async () => {
				await expect(
					ok(2)
						.toAsync()
						.map((value) => value * 2)
				).resolves.toEqual(ok(4));
			});

			test('GIVEN err THEN resolves to the same err', async () => {
				const x = err('Some error message');
				const cb = vi.fn();

				await expect(x.toAsync().map(cb)).resolves.toBe(x);
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN throwing callback THEN rejects', async () => {
				await expect(ok(2).toAsync().map(makeThrow)).rejects.toBe(error);
			});

			test('GIVEN rejecting callback THEN rejects', async () => {
				await expect(
					ok(2)
						.toAsync()
						.map(async () => {
							throw error;
						})
				).rejects.toBe(error);
			});
		});

		describe('mapInto', () => {
			test.each([
				[ok(2), ok(4)],
				[ok(0), err('zero')],
				[err('Some error message'), err('Some error message')]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Result<number, string>).toAsync().mapInto(async (value) => later(value === 0 ? err('zero') : ok(value * 2)));

				expectTypeOf(y).toEqualTypeOf<AsyncResult<number, string>>();
				await expect(y).resolves.toEqual(expected);
			});

			test('GIVEN callback returning AsyncResult THEN flattens it', async () => {
				const x = ok(2)
					.toAsync()
					.mapInto((value) => ok(value * 2).toAsync());

				await expect(x).resolves.toEqual(ok(4));
			});
		});

		describe('mapOr', () => {
			test('GIVEN ok THEN resolves to mapped value', async () => {
				const x = ok('hello')
					.toAsync()
					.mapOr(42, async (value) => later(value.length));

				expectTypeOf(x).toEqualTypeOf<Promise<number>>();
				await expect(x).resolves.toBe(5);
			});

			test('GIVEN err THEN resolves to default value', async () => {
				await expect(
					err('Some error message')
						.toAsync()
						.mapOr(42, (value: string) => value.length)
				).resolves.toBe(42);
			});
		});

		describe('mapOrElse', () => {
			test('GIVEN ok THEN resolves to mapped value', async () => {
				const x = (ok('hello') as Result<string, number>).toAsync().mapOrElse(
					async (error) => later(error * 2),
					async (value) => later(value.length)
				);

				expectTypeOf(x).toEqualTypeOf<Promise<number>>();
				await expect(x).resolves.toBe(5);
			});

			test('GIVEN err THEN resolves to mapped error', async () => {
				const x = (err(21) as Result<string, number>).toAsync().mapOrElse(
					async (error) => later(error * 2),
					(value) => value.length
				);

				await expect(x).resolves.toBe(42);
			});
		});

		describe('mapErr', () => {
			test('GIVEN ok THEN resolves to the same ok', async () => {
				const x = ok(2);
				const cb = vi.fn();

				await expect(x.toAsync().mapErr(cb)).resolves.toBe(x);
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN err THEN resolves to mapped err', async () => {
				const x = err(13)
					.toAsync()
					.mapErr(async (error) => later(String(error * 2)));

				expectTypeOf(x).toEqualTypeOf<AsyncResult<any, string>>();
				await expect(x).resolves.toEqual(err('26'));
			});

			test('GIVEN throwing callback THEN rejects', async () => {
				await expect(err(13).toAsync().mapErr(makeThrow)).rejects.toBe(error);
			});
		});

		describe('mapErrInto', () => {
			test.each([
				[ok(2), ok(2)],
				[err(4), ok(8)],
				[err(0), err('zero')]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Result<number, number>).toAsync().mapErrInto(async (error) => later(error === 0 ? err('zero') : ok(error * 2)));

				expectTypeOf(y).toEqualTypeOf<AsyncResult<number, string>>();
				await expect(y).resolves.toEqual(expected);
			});
		});

		describe('inspect', () => {
			test('GIVEN ok THEN awaits callback and resolves to the same ok', async () => {
				const x = ok(2);
				let finished = false;
				const cb = vi.fn(async () => {
					await setTimeout(5);
					finished = true;
				});

				await expect(x.toAsync().inspect(cb)).resolves.toBe(x);
				expect(cb).toHaveBeenCalledWith(2);
				expect(finished).toBe(true);
			});

			test('GIVEN err THEN does not call callback', async () => {
				const x = err('Some error message');
				const cb = vi.fn();

				await expect(x.toAsync().inspect(cb)).resolves.toBe(x);
				expect(cb).not.toHaveBeenCalled();
			});
		});

		describe('inspectErr', () => {
			test('GIVEN ok THEN does not call callback', async () => {
				const x = ok(2);
				const cb = vi.fn();

				await expect(x.toAsync().inspectErr(cb)).resolves.toBe(x);
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN err THEN awaits callback and resolves to the same err', async () => {
				const x = err('Some error message');
				let finished = false;
				const cb = vi.fn(async () => {
					await setTimeout(5);
					finished = true;
				});

				await expect(x.toAsync().inspectErr(cb)).resolves.toBe(x);
				expect(cb).toHaveBeenCalledWith('Some error message');
				expect(finished).toBe(true);
			});
		});

		describe('expect', () => {
			test('GIVEN ok THEN resolves to value', async () => {
				await expect(ok(2).toAsync().expect('Whoops!')).resolves.toBe(2);
			});

			test('GIVEN err THEN rejects with ResultError', async () => {
				const x = err('Emergency failure').toAsync().expect('Whoops!');

				await expect(x).rejects.toThrowError(new ResultError('Whoops!', 'Emergency failure'));
			});
		});

		describe('expectErr', () => {
			test('GIVEN ok THEN rejects with ResultError', async () => {
				const x = ok(2).toAsync().expectErr('Whoops!');

				await expect(x).rejects.toThrowError(new ResultError('Whoops!', 2));
			});

			test('GIVEN err THEN resolves to error', async () => {
				await expect(err('Emergency failure').toAsync().expectErr('Whoops!')).resolves.toBe('Emergency failure');
			});
		});

		describe('unwrap', () => {
			test('GIVEN ok THEN resolves to value', async () => {
				const x = ok(2).toAsync().unwrap();

				expectTypeOf(x).toEqualTypeOf<Promise<number>>();
				await expect(x).resolves.toBe(2);
			});

			test('GIVEN err THEN rejects with ResultError', async () => {
				await expect(err('Emergency failure').toAsync().unwrap()).rejects.toBeInstanceOf(ResultError);
			});
		});

		describe('unwrapErr', () => {
			test('GIVEN ok THEN rejects with ResultError', async () => {
				await expect(ok(2).toAsync().unwrapErr()).rejects.toBeInstanceOf(ResultError);
			});

			test('GIVEN err THEN resolves to error', async () => {
				await expect(err('Emergency failure').toAsync().unwrapErr()).resolves.toBe('Emergency failure');
			});
		});

		describe('unwrapOr', () => {
			test('GIVEN ok THEN resolves to value', async () => {
				await expect(ok(2).toAsync().unwrapOr(5)).resolves.toBe(2);
			});

			test('GIVEN err THEN resolves to default value', async () => {
				await expect(err('Error').toAsync().unwrapOr(5)).resolves.toBe(5);
			});
		});

		describe('unwrapOrElse', () => {
			test('GIVEN ok THEN resolves to value', async () => {
				const cb = vi.fn();

				await expect(ok(2).toAsync().unwrapOrElse(cb)).resolves.toBe(2);
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN err THEN resolves to computed value', async () => {
				const x = (err('foo') as Result<number, string>).toAsync().unwrapOrElse(async (error) => later(error.length));

				expectTypeOf(x).toEqualTypeOf<Promise<number>>();
				await expect(x).resolves.toBe(3);
			});
		});

		describe('and', () => {
			test.each([
				[ok(2), err('Late error'), err('Late error')],
				[err('Early error'), ok('foo'), err('Early error')],
				[ok(2), ok('foo'), ok('foo')]
			])('GIVEN %o AND %o THEN resolves to %o', async (x, y, expected) => {
				await expect(x.toAsync().and(y)).resolves.toEqual(expected);
				await expect(x.toAsync().and(later(y))).resolves.toEqual(expected);
			});

			test('GIVEN AsyncResult THEN types the union of both errors', async () => {
				const x = (ok(2) as Result<number, number>).toAsync().and((err('Late error') as Result<string, string>).toAsync());

				expectTypeOf(x).toEqualTypeOf<AsyncResult<string, number | string>>();
				await expect(x).resolves.toEqual(err('Late error'));
			});
		});

		describe('andThen', () => {
			const parse = async (value: string) => later(Number.isNaN(Number(value)) ? err('not a number') : ok(Number(value)));

			test.each([
				[ok('4'), ok(4)],
				[ok('four'), err('not a number')],
				[err(404), err(404)]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Result<string, number>).toAsync().andThen(parse);

				expectTypeOf(y).toEqualTypeOf<AsyncResult<number, number | string>>();
				await expect(y).resolves.toEqual(expected);
			});

			test('GIVEN err THEN does not call callback', async () => {
				const x = err(404);
				const cb = vi.fn();

				await expect(x.toAsync().andThen(cb)).resolves.toBe(x);
				expect(cb).not.toHaveBeenCalled();
			});

			test('GIVEN callback returning ok only THEN keeps the original error type', () => {
				const x = (ok(2) as Result<number, number>).toAsync().andThen((value) => ok(String(value)));

				expectTypeOf(x).toEqualTypeOf<AsyncResult<string, number>>();
			});
		});

		describe('or', () => {
			test.each([
				[ok(2), err('Late error'), ok(2)],
				[err('Early error'), ok(2), ok(2)],
				[err('Early error'), err('Late error'), err('Late error')]
			])('GIVEN %o AND %o THEN resolves to %o', async (x, y, expected) => {
				await expect(x.toAsync().or(y)).resolves.toEqual(expected);
				await expect(x.toAsync().or(later(y))).resolves.toEqual(expected);
			});

			test('GIVEN typed results THEN types the union of both values', () => {
				const x = (ok(2) as Result<number, number>).toAsync().or(err('Late error') as Result<string, string>);

				expectTypeOf(x).toEqualTypeOf<AsyncResult<number | string, string>>();
			});
		});

		describe('orElse', () => {
			test.each([
				[ok(2), ok(2)],
				[err(3), ok(9)],
				[err(0), err('zero')]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				const y = (x as Result<number, number>).toAsync().orElse(async (error) => later(error === 0 ? err('zero') : ok(error * error)));

				expectTypeOf(y).toEqualTypeOf<AsyncResult<number, string>>();
				await expect(y).resolves.toEqual(expected);
			});
		});

		describe('contains', () => {
			test.each([
				[ok(2), true],
				[ok(3), false],
				[err(2), false]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				await expect((x as Result<number, number>).toAsync().contains(2)).resolves.toBe(expected);
			});
		});

		describe('containsErr', () => {
			test.each([
				[err(2), true],
				[err(3), false],
				[ok(2), false]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				await expect((x as Result<number, number>).toAsync().containsErr(2)).resolves.toBe(expected);
			});
		});

		describe('flatten', () => {
			test('GIVEN ok(ok) THEN resolves to inner ok', async () => {
				const x = ok(ok('Hello')).toAsync().flatten();

				await expect(x).resolves.toEqual(ok('Hello'));
			});

			test('GIVEN ok(err) THEN resolves to inner err', async () => {
				await expect(ok(err(6)).toAsync().flatten()).resolves.toEqual(err(6));
			});

			test('GIVEN err THEN resolves to the same err', async () => {
				const x = err(6) as Result<Result<string, number>, number>;

				await expect(x.toAsync().flatten()).resolves.toBe(x);
			});
		});

		describe('intoOkOrErr', () => {
			test.each([
				[ok(3), 3],
				[err(4), 4]
			])('GIVEN %o THEN resolves to %o', async (x, expected) => {
				await expect(x.toAsync().intoOkOrErr()).resolves.toBe(expected);
			});
		});

		describe('match', () => {
			test('GIVEN ok THEN awaits ok branch', async () => {
				const x = ok(4);
				const okBranch = vi.fn(async (value: number) => later(value * 2));
				const errBranch = vi.fn();

				const y = x.toAsync().match({ ok: okBranch, err: errBranch });

				expectTypeOf(y).toEqualTypeOf<Promise<any>>();
				await expect(y).resolves.toBe(8);
				expect(okBranch).toHaveBeenCalledWith(4);
				expect(okBranch.mock.contexts[0]).toBe(x);
				expect(errBranch).not.toHaveBeenCalled();
			});

			test('GIVEN err THEN awaits err branch', async () => {
				const x = err('Hello');
				const okBranch = vi.fn();
				const errBranch = vi.fn(async (error: string) => later(error.length));

				await expect(x.toAsync().match({ ok: okBranch, err: errBranch })).resolves.toBe(5);
				expect(errBranch).toHaveBeenCalledWith('Hello');
				expect(errBranch.mock.contexts[0]).toBe(x);
				expect(okBranch).not.toHaveBeenCalled();
			});
		});
	});

	describe('from', () => {
		test.each([
			['value', 2, ok(2)],
			['Ok', ok(2), ok(2)],
			['Err', err(2), err(2)],
			['promise of value', Promise.resolve(2), ok(2)],
			['promise of Result', Promise.resolve(err(2)), err(2)],
			['callback', () => 2, ok(2)],
			['async callback', async () => later(err(2)), err(2)],
			['AsyncResult', ok(2).toAsync(), ok(2)]
		])('GIVEN %s THEN resolves to %o', async (_, op, expected) => {
			const x = AsyncResult.from(op);

			expect(x).toBeInstanceOf(AsyncResult);
			await expect(x).resolves.toEqual(expected);
		});

		test('GIVEN throwing callback THEN resolves to err', async () => {
			await expect(AsyncResult.from(makeThrow)).resolves.toEqual(err(error));
		});

		test('GIVEN rejecting promise THEN resolves to err', async () => {
			await expect(AsyncResult.from(Promise.reject(error))).resolves.toEqual(err(error));
		});

		test('GIVEN promise of Result THEN infers its types', () => {
			const x = AsyncResult.from(later(ok(2) as Result<number, string>));

			expectTypeOf(x).toEqualTypeOf<AsyncResult<number, string>>();
		});

		test('GIVEN async callback of Option THEN keeps the Option as value', async () => {
			const x = AsyncResult.from<Option<number>>(async () => later(some(2)));

			await expect(x).resolves.toEqual(ok(some(2)));
		});
	});
});
