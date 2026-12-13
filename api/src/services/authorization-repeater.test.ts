import type { Accountability, FieldOverview, SchemaOverview } from '@wbce-d9/types';
import knex from 'knex';
import { afterAll, expect, test } from 'vitest';
import type { AST } from '../types/ast.js';
import { AuthorizationService } from './authorization.js';

const db = knex({ client: 'mysql2' });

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
					repeaterFields: [{ field: 'name', type: 'string' }],
				} as unknown as FieldOverview,
			},
		},
	},
	relations: [],
} as unknown as SchemaOverview;

afterAll(() => db.destroy());

function authorize(fields: string[]) {
	const accountability = {
		role: 'editor',
		permissions: [{ collection: 'people', action: 'read', fields, permissions: {}, role: 'editor' }],
	} as Accountability;

	const ast: AST = {
		type: 'root',
		name: 'people',
		children: [{ type: 'field', name: 'id', fieldKey: 'id' }],
		query: { filter: { guests: { name: { _eq: 'Cohen' } } } },
	};

	return new AuthorizationService({ knex: db, schema, accountability }).processAST(ast);
}

test('allows filtering a repeater child with read access to its root field', async () => {
	await expect(authorize(['id', 'guests'])).resolves.toBeDefined();
});

test('denies filtering a repeater child without read access to its root field', async () => {
	await expect(authorize(['id'])).rejects.toThrow();
});
