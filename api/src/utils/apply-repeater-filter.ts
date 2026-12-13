import type { ClientFilterOperator, FieldOverview, SchemaOverview } from '@wbce-d9/types';
import type { Knex } from 'knex';
import { getFilterOperatorsForType } from '@wbce-d9/utils';
import { isPlainObject } from 'lodash-es';
import { getDatabaseClient } from '../database/index.js';
import { InvalidQueryException } from '../exceptions/invalid-query.js';
import { applyFilter, generateAlias } from './apply-query.js';

/** Each child condition independently matches any entry of the JSON array. */
export function applyRepeaterFilter(
	knex: Knex,
	query: Knex.QueryBuilder,
	column: string,
	field: FieldOverview,
	filter: Record<string, any>,
	logical: 'and' | 'or'
): void {
	if (getDatabaseClient(knex) !== 'mysql') {
		throw new InvalidQueryException('Repeater child filters currently require MySQL 8');
	}

	if (field.special.includes('conceal')) throw new InvalidQueryException('Cannot filter concealed repeater children');
	const predicates: Knex.QueryBuilder[] = [];

	for (const [key, conditions] of Object.entries(filter)) {
		const child = field.repeaterFields?.find((child) => child.field === key);

		if (!child || !isPlainObject(conditions) || Object.keys(conditions).length === 0) {
			throw new InvalidQueryException(`Invalid repeater filter key "${key}" on "${column}"`);
		}

		// SQL types are selected here, never supplied by a filter or field configuration.
		const sqlTypes: Record<string, string> = {
			integer: 'DECIMAL(65,0)',
			bigInteger: 'DECIMAL(65,0)',
			float: 'DOUBLE',
			decimal: 'DECIMAL(65,20)',
			boolean: 'TINYINT',
			date: 'DATE',
			dateTime: 'DATETIME(6)',
			timestamp: 'DATETIME(6)',
			time: 'TIME(6)',
			string: 'LONGTEXT',
			text: 'LONGTEXT',
			uuid: 'VARCHAR(36)',
		};

		const sqlType = sqlTypes[child.type];
		if (!sqlType) throw new InvalidQueryException(`Unsupported repeater child type "${child.type}"`);

		for (const [operator, value] of Object.entries(conditions)) {
			if (
				!operator.startsWith('_') ||
				!getFilterOperatorsForType(child.type).includes(operator.slice(1) as ClientFilterOperator)
			) {
				throw new InvalidQueryException(`Invalid repeater filter operator "${operator}" for "${child.type}"`);
			}

			const alias = generateAlias();

			const entryQuery = knex
				.select(knex.raw('1'))
				.from(
					knex.raw(
						`JSON_TABLE(IF(JSON_TYPE(??) = 'ARRAY', ??, JSON_ARRAY()), '$[*]' COLUMNS (?? ${sqlType} PATH ? NULL ON EMPTY NULL ON ERROR)) AS ??`,
						[column, column, 'value', `$.${JSON.stringify(key)}`, alias]
					)
				);

			const scalarSchema: SchemaOverview = {
				collections: {
					[alias]: {
						collection: alias,
						primary: 'value',
						singleton: false,
						sortField: null,
						note: null,
						accountability: null,
						fields: { value: { ...field, field: 'value', type: child.type, special: child.meta?.special ?? [] } },
					},
				},
				relations: [],
			};

			const inverses: Record<string, string> = {
				_null: '_nnull',
				_nnull: '_null',
				_empty: '_nempty',
				_nempty: '_empty',
			};

			const invert = value === false && operator in inverses;

			applyFilter(
				knex,
				scalarSchema,
				entryQuery,
				{ value: { [invert ? inverses[operator]! : operator]: invert ? true : value } },
				alias,
				{}
			);

			predicates.push(entryQuery);
		}
	}

	query[logical].where((group) => {
		// A scalar subquery avoids MySQL's incorrect JSON_TABLE semijoin rewrite
		// (MySQL bug #114897). LIMIT 1 keeps the any-entry check short-circuiting.
		for (const predicate of predicates) group.whereRaw('(?) = 1', [predicate.limit(1)]);
	});
}
