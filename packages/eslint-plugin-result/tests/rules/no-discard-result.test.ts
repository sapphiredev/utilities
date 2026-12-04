import { RuleTester } from '@typescript-eslint/rule-tester';
import { fileURLToPath, URL } from 'node:url';
import { noDiscardResult } from '../../src/rules/no-discard-result';

const ruleTester = new RuleTester({
	languageOptions: {
		parserOptions: {
			ecmaVersion: 2_024,
			tsconfigRootDir: fileURLToPath(new URL('../', import.meta.url)),
			projectService: { allowDefaultProject: ['*.ts'] }
		}
	}
});

ruleTester.run('no-discard-result', noDiscardResult, {
	valid: [
		{
			code: `import { Result, Option } from '@sapphire/result';
					declare function unrelated(): string | undefined;
					declare function optional(): Option<string> | undefined;
					declare function promised(): Promise<string | undefined> | number;
					declare function foo(): Promise<Result<string, string>> | Result<number, Error> | undefined;
					unrelated();
					optional();
					promised();
					const result = foo();
					void foo();
					function returned() { return foo(); }`,
			name: 'unrelated unions and handled Result unions are allowed'
		},
		{
			code: `import { Result } from '@sapphire/result';
					function foo() { return Result.ok('value'); }
					const bar = () => Result.err('error');
					async function asyncFoo() { return await Promise.resolve(Result.ok('value')); }
					const asyncBar = async () => await Promise.resolve(Result.err('error'));
				`,
			name: 'Result is returned explicitly or implicitly'
		},
		{
			code: `import { Option } from '@sapphire/result';
					class Result {}
					function foo(): Result { return new Result(); }
					foo();
					Option.some('value');
				`,
			name: 'unrelated types are not Results'
		},
		{
			code: `import { Result } from '@sapphire/result';
					function foo(): Result<string, string> {}
					async function bar(): Promise<Result<string, string>> {}
					const x = foo();
					let y = await bar(), z = (void 0, foo());
					y = z = await bar();
					const complex = foo() && (((Math.random() > 0.5 ? foo() : await bar()) || foo()) ?? await bar());
				`,
			name: 'Result is not discarded'
		},
		{
			code: `import { Result } from '@sapphire/result';
					function foo(): Result<string, string> {}
					void foo();
				`,
			name: 'Result is intentionally discarded'
		},
		{
			code: `import { Result } from '@sapphire/result';
					function foo(): Result<string, string> {}
					function bar(result: Result<string, string>) {}
					void bar(foo());
				`,
			name: 'Result is passed into another function'
		},
		{
			code: `import { ok } from '@sapphire/result';
					const value = ok(1).map((value) => value + 1).unwrap();
					if (ok(1).isOk()) {}
				`,
			name: 'chained Result calls are used by the outer call'
		},
		{
			code: `import { ok, type AsyncResult } from '@sapphire/result';
					declare function foo(): AsyncResult<number, string>;
					const result = foo();
					void foo();
					function returned() { return foo(); }
					const value = await ok(1).toAsync().map((value) => value + 1).unwrap();
					await foo().isOk();
				`,
			name: 'AsyncResult is not discarded'
		},
		{
			code: `import { some, type AsyncOption } from '@sapphire/result';
					declare function foo(): AsyncOption<string>;
					declare function bar(): PromiseLike<string>;
					foo();
					some(1).toAsync().map((value) => value + 1);
					bar();
				`,
			name: 'AsyncOption and unrelated thenables are not Results'
		}
	],
	invalid: [
		{
			code: `import { Result } from '@sapphire/result';
					declare function nullable(): Result<string, string> | undefined;
					declare function variants(): Result<string, string> | Result<number, Error>;
					declare function mixed(): Promise<Result<string, string>> | Result<number, Error>;
					declare function promised(): Promise<Result<string, string> | undefined>;
					declare function optionalPromise(): Promise<Result<string, string>> | undefined;
					nullable();
					variants();
					mixed();
					promised();
					optionalPromise();`,
			name: 'discarded Results in unions and promises of unions',
			errors: [
				{ messageId: 'discardedResult', line: 7 },
				{ messageId: 'discardedResult', line: 8 },
				{ messageId: 'discardedResult', line: 9 },
				{ messageId: 'discardedResult', line: 10 },
				{ messageId: 'discardedResult', line: 11 }
			]
		},
		{
			code: `import { Result as SapphireResult } from '@sapphire/result';
					type AliasedResult = SapphireResult<string, string>;
					function foo(): AliasedResult { return SapphireResult.ok('value'); }
					foo();`,
			name: 'discarded Result through import and type aliases',
			errors: [{ messageId: 'discardedResult', line: 4 }]
		},
		{
			code: `import { Result, ok, err, type Ok, type Err } from '@sapphire/result';
					function foo(): Ok<string> { return ok('value'); }
					function bar(): Err<string> { return err('error'); }
					function inferred() { return Result.ok('value'); }
					foo();
					bar();
					inferred();
					Result.ok('value');
					Result.err('error');
					ok('value');
					err('error');`,
			name: 'discarded Result variants and inferred return types',
			errors: [
				{ messageId: 'discardedResult', line: 5 },
				{ messageId: 'discardedResult', line: 6 },
				{ messageId: 'discardedResult', line: 7 },
				{ messageId: 'discardedResult', line: 8 },
				{ messageId: 'discardedResult', line: 9 },
				{ messageId: 'discardedResult', line: 10 },
				{ messageId: 'discardedResult', line: 11 }
			]
		},
		{
			code: `import { Result } from '@sapphire/result';
					function foo(): Result<string, string> {}

					foo();`,
			name: 'simple discard',
			errors: [
				{
					messageId: 'discardedResult',
					line: 4
				}
			]
		},
		{
			code: `import { Result } from '@sapphire/result';
					async function foo(): Promise<Result<string, string>> {}

					foo();`,
			name: 'unawaited async function discarded',
			errors: [
				{
					messageId: 'discardedResult',
					line: 4
				}
			]
		},
		{
			code: `import { Result } from '@sapphire/result';
					async function foo(): Promise<Result<string, string>> {}

					await foo();`,
			name: 'awaited async function discarded',
			errors: [
				{
					messageId: 'discardedResult',
					line: 4
				}
			]
		},
		{
			code: `import { Result } from '@sapphire/result';
					function foo(): Promise<Result<string, string>> {}

					(
						foo(),
						await foo()
					);`,
			name: 'double discard',
			errors: [
				{
					messageId: 'discardedResult',
					line: 5
				},
				{
					messageId: 'discardedResult',
					line: 6
				}
			]
		},
		{
			code: `import { Result } from '@sapphire/result';
					function foo(): Promise<Result<string, string>> {}

					null ?? foo();
					`,
			name: 'potential discard (??)',
			errors: [
				{
					messageId: 'discardedResult',
					line: 4
				}
			]
		},
		{
			code: `import { ok } from '@sapphire/result';
					ok(1).map((value) => value + 1);`,
			name: 'discarded chain reports only the outer call',
			errors: [
				{
					messageId: 'discardedResult',
					line: 2
				}
			]
		},
		{
			code: `import { Result } from '@sapphire/result';
					async function foo(): Promise<Result<number, string>> {}

					(await foo()).map((value) => value + 1);`,
			name: 'discarded chain on an awaited Result reports only the outer call',
			errors: [
				{
					messageId: 'discardedResult',
					line: 4
				}
			]
		},
		{
			code: `import { ok, type AsyncResult, type Result } from '@sapphire/result';
					declare function foo(): AsyncResult<number, string>;
					declare function nullable(): AsyncResult<number, string> | undefined;
					declare function thenable(): PromiseLike<Result<number, string>>;
					foo();
					await foo();
					nullable();
					thenable();
					ok(1).toAsync().map((value) => value + 1);`,
			name: 'discarded AsyncResults and Result thenables',
			errors: [
				{ messageId: 'discardedResult', line: 5 },
				{ messageId: 'discardedResult', line: 6 },
				{ messageId: 'discardedResult', line: 7 },
				{ messageId: 'discardedResult', line: 8 },
				{ messageId: 'discardedResult', line: 9 }
			]
		}
	]
});
