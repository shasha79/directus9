import type { Field, Type } from '@wbce-d9/types';

const scalarTypes: Type[] = [
	'string',
	'text',
	'uuid',
	'integer',
	'bigInteger',
	'float',
	'decimal',
	'boolean',
	'date',
	'dateTime',
	'time',
	'timestamp',
];

/** Configured scalar children that can be used in repeater filters. */
export function getRepeaterFields(field: Partial<Field>): Field[] {
	if (field.type !== 'json' || !['list', 'inline-repeater-interface'].includes(field.meta?.interface ?? '')) return [];
	const children = field.meta?.options?.['fields'];
	if (!Array.isArray(children)) return [];

	return children
		.filter(
			(child) =>
				child &&
				typeof child.field === 'string' &&
				/^[a-zA-Z0-9]+[a-zA-Z0-9_]*$/.test(child.field) &&
				scalarTypes.includes(child.type) &&
				!child.meta?.special?.some((special: string) => ['alias', 'no-data', 'conceal'].includes(special))
		)
		.map((child) => ({
			...child,
			collection: field.collection,
			name: child.name || child.field,
			meta: { ...child.meta, collection: field.collection, field: child.field },
		}));
}
