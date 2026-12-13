import type { Field, FieldOverview, Filter, SchemaOverview } from '@wbce-d9/types';
import knex from 'knex';
import { afterAll, expect, test } from 'vitest';
import applyQuery from './apply-query.js';

const db = knex({ client: 'mysql2' });

export const repeater = {
	field: 'guests',
	type: 'json',
	special: [],
	repeaterFields: [
		{ field: 'name', type: 'string' },
		{ field: 'age', type: 'integer' },
		{ field: 'active', type: 'boolean' },
		{ field: 'born', type: 'date' },
	] as Field[],
} as unknown as FieldOverview;
export const schema = {
	collections: {
		people: {
			collection: 'people',
			primary: 'id',
			fields: {
				id: { field: 'id', type: 'integer', special: [] },
				guests: repeater,
			},
		},
	},
	relations: [],
} as unknown as SchemaOverview;

function compile(filter: Filter, database = db) {
	const query = database('people').select('id');
	applyQuery(database, 'people', query, { filter }, schema);
	return query.toSQL();
}

afterAll(() => db.destroy());

test('compiles a child filter to a bound array predicate', () => {
	const query = compile({ guests: { name: { _contains: "O'Cohen" } } });
	expect(query.sql).toContain('(select 1 from JSON_TABLE');
	expect(query.sql).toContain('JSON_TABLE');
	expect(query.bindings).toContain('$."name"');
	expect(query.bindings).toContain("%O'Cohen%");
});

test('rejects undeclared repeater keys rather than silently ignoring the filter', () => {
	expect(() => compile({ guests: { secret: { _eq: 'x' } } })).toThrow(/repeater.*secret/i);
});

test('rejects operators that do not apply to the child type', () => {
	expect(() => compile({ guests: { age: { _contains: '1' } } })).toThrow();
});

test('keeps root JSON null checks', () => {
	expect(compile({ guests: { _null: true } }).sql).toContain('`people`.`guests` is null');
});

test('rejects unsupported database dialects', async () => {
	const pg = knex({ client: 'pg' });
	expect(() => compile({ guests: { name: { _eq: 'x' } } }, pg)).toThrow(/MySQL/);
	await pg.destroy();
});

test('does not expose concealed JSON fields through their children', () => {
	const concealedSchema = {
		...schema,
		collections: {
			people: {
				...schema.collections['people']!,
				fields: { ...schema.collections['people']!.fields, guests: { ...repeater, special: ['conceal'] } },
			},
		},
	};

	const query = db('people');

	expect(() => {
		applyQuery(db, 'people', query, { filter: { guests: { name: { _eq: 'x' } } } }, concealedSchema);
		query.toSQL();
	}).toThrow();
});
