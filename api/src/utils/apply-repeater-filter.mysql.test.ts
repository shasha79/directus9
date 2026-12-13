import type { Field, FieldOverview, Filter, SchemaOverview } from '@wbce-d9/types';
import knex from 'knex';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import applyQuery from './apply-query.js';

// Runs against an explicitly supplied disposable MySQL database, using temporary tables only.
describe.skipIf(!process.env['REPEATER_TEST_MYSQL_URL'])('MySQL repeater predicates', () => {
	const db = knex({ client: 'mysql2', connection: process.env['REPEATER_TEST_MYSQL_URL']!, pool: { min: 0, max: 1 } });

	const schema = {
		collections: {
			people: {
				collection: 'people',
				primary: 'id',
				fields: {
					id: { field: 'id', type: 'integer', special: [] },
					guests: {
						field: 'guests',
						type: 'json',
						special: [],
						repeaterFields: [
							{ field: 'name', type: 'string' },
							{ field: 'age', type: 'integer' },
							{ field: 'active', type: 'boolean' },
							{ field: 'born', type: 'date' },
						] as Field[],
					} as unknown as FieldOverview,
				},
			},
		},
		relations: [],
	} as unknown as SchemaOverview;

	const rows = [
		[
			{ name: 'Cohen', age: 9, active: true, born: '2000-01-02' },
			{ name: 'Smith', age: 100, active: false },
		],
		[{ name: 'cohen', age: 20, active: false, born: '1990-05-01' }],
		[],
		null,
		[{ name: null }],
		[{}],
		[{ name: 'null' }],
		[{ name: "O'Cohen" }],
	];

	beforeAll(async () => {
		await db.raw('CREATE TEMPORARY TABLE people (id INT PRIMARY KEY, guests JSON)');
		await db('people').insert(rows.map((row, i) => ({ id: i + 1, guests: JSON.stringify(row) })));
	});

	afterAll(() => db.destroy());

	async function ids(filter: Filter) {
		const query = db('people').select('id').orderBy('id');
		applyQuery(db, 'people', query, { filter }, schema);
		return (await query).map((row: { id: number }) => row.id);
	}

	test('matches any entry, once per record', async () => {
		expect(await ids({ guests: { name: { _eq: 'Smith' } } })).toEqual([1]);
	});

	test('matches case-insensitive child text', async () => {
		expect(await ids({ guests: { name: { _icontains: 'cohen' } } })).toEqual([1, 2, 8]);
	});

	test('compares numbers numerically rather than lexically', async () => {
		expect(await ids({ guests: { age: { _gt: 90 } } })).toEqual([1]);
		expect(await ids({ guests: { age: { _between: [10, 30] } } })).toEqual([2]);
	});

	test('compares boolean values', async () => {
		expect(await ids({ guests: { active: { _eq: true } } })).toEqual([1]);
		expect(await ids({ guests: { active: { _eq: false } } })).toEqual([1, 2]);
	});

	test('compares dates', async () => {
		expect(await ids({ guests: { born: { _lt: '1995-01-01' } } })).toEqual([2]);
	});

	test('distinguishes missing and JSON null from the string null', async () => {
		expect(await ids({ guests: { name: { _null: true } } })).toEqual([5, 6]);
		expect(await ids({ guests: { name: { _eq: 'null' } } })).toEqual([7]);
		expect(await ids({ guests: { name: { _null: false } } })).toEqual([1, 2, 7, 8]);
	});

	test('keeps negative conditions as any matching entry', async () => {
		expect(await ids({ guests: { name: { _neq: 'Smith' } } })).toEqual([1, 2, 7, 8]);
	});

	test('composes child predicates with OR and AND', async () => {
		expect(await ids({ _or: [{ guests: { name: { _eq: 'Smith' } } }, { guests: { age: { _eq: 20 } } }] })).toEqual([
			1, 2,
		]);

		expect(await ids({ _and: [{ guests: { name: { _eq: 'Smith' } } }, { guests: { age: { _gt: 90 } } }] })).toEqual([
			1,
		]);
	});

	test('filters repeaters through related collections and joined aliases', async () => {
		const relatedSchema = {
			...schema,
			collections: {
				...schema.collections,
				books: {
					collection: 'books',
					primary: 'id',
					fields: {
						id: { field: 'id', type: 'integer', special: [] },
						owner: { field: 'owner', type: 'integer', special: [] },
					},
				},
			},
			relations: [{ collection: 'books', field: 'owner', related_collection: 'people', meta: null, schema: null }],
		} as unknown as SchemaOverview;

		const query = db.select('books.id').from(db.raw('(select 10 as id, 1 as owner union all select 20, 2) as books'));
		applyQuery(db, 'books', query, { filter: { owner: { guests: { age: { _gt: 90 } } } } }, relatedSchema);
		expect((await query).map((row: { id: number }) => row.id)).toEqual([10]);
	});

	test('binds filter values safely', async () => {
		expect(await ids({ guests: { name: { _eq: "O'Cohen" } } })).toEqual([8]);
		expect(await ids({ guests: { name: { _eq: "' OR 1=1 --" } } })).toEqual([]);
	});
});
