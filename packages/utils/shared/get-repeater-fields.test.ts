import type { Field } from '@wbce-d9/types';
import { expect, test } from 'vitest';
import { getRepeaterFields } from './get-repeater-fields.js';

test('normalizes scalar repeater children and preserves choices', () => {
	const field = {
		collection: 'people',
		type: 'json',
		meta: {
			interface: 'list',
			options: {
				fields: [
					{ field: 'name', name: 'Name', type: 'string', meta: { interface: 'input' } },
					{ field: 'age', type: 'integer' },
					{ field: 'active', type: 'boolean', meta: { options: { choices: [{ text: 'Yes', value: true }] } } },
					{ field: 'object', type: 'json' },
					{ field: 'bad.key', type: 'string' },
					{ field: '_and', type: 'string' },
				],
			},
		},
	} as unknown as Field;

	const children = getRepeaterFields(field);

	expect(children.map(({ field, type, collection }) => ({ field, type, collection }))).toEqual([
		{ field: 'name', type: 'string', collection: 'people' },
		{ field: 'age', type: 'integer', collection: 'people' },
		{ field: 'active', type: 'boolean', collection: 'people' },
	]);

	expect(children[0]?.name).toBe('Name');
	expect(children[2]?.meta?.options?.['choices']).toEqual([{ text: 'Yes', value: true }]);
});

test('does not expose arbitrary JSON fields as repeaters', () => {
	expect(
		getRepeaterFields({
			type: 'json',
			meta: { interface: 'input-code', options: { fields: [{ field: 'name', type: 'string' }] } },
		} as unknown as Field)
	).toEqual([]);
});
