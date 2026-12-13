import { createTestingPinia } from '@pinia/testing';
import { shallowMount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import type { Field } from '@wbce-d9/types';
import { beforeEach, expect, test, vi } from 'vitest';
import { i18n } from '@/lang';
import { useFieldsStore } from '@/stores/fields';
import InputComponent from './input-component.vue';
import InputGroup from './input-group.vue';
import SystemFilter from './system-filter.vue';

const FieldPicker = defineComponent({
	name: 'VFieldList',
	props: { includeRepeaterFields: Boolean },
	emits: ['add'],
	template: '<div />',
});

let pinia: ReturnType<typeof createTestingPinia>;

beforeEach(() => {
	pinia = createTestingPinia({ createSpy: vi.fn, stubActions: false });

	useFieldsStore(pinia).fields = [
		{
			collection: 'a',
			field: 'guests',
			name: 'Guests',
			type: 'json',
			meta: {
				interface: 'list',
				options: {
					fields: [
						{ field: 'name', type: 'string' },
						{ field: 'age', type: 'integer' },
						{ field: 'status', type: 'string', meta: { options: { choices: [{ text: 'Confirmed', value: 'yes' }] } } },
					],
				},
			},
		},
	] as Field[];
});

test('adds a repeater child with its typed default operator', async () => {
	const wrapper = shallowMount(SystemFilter, {
		props: { collectionName: 'a' },
		global: {
			plugins: [pinia, i18n],
			renderStubDefaultSlot: true,
			stubs: {
				VFieldList: FieldPicker,
				VList: true,
				VMenu: true,
				VNotice: true,
				VIcon: true,
				VTextOverflow: true,
				VListItemContent: true,
				VListItem: true,
				VDivider: true,
			},
		},
	});

	const picker = wrapper.findComponent(FieldPicker);
	expect(picker.props('includeRepeaterFields')).toBe(true);
	// The field picker emits the same dotted path as it does for relational fields.
	picker.vm.$emit('add', ['guests.name']);
	expect(wrapper.emitted('input')?.[0]).toEqual([{ _and: [{ guests: { name: { _contains: null } } }] }]);
	wrapper.unmount();
});

test('uses the child type and saves edited numeric values under the repeater', async () => {
	const wrapper = shallowMount(InputGroup, {
		props: { collection: 'a', field: { guests: { age: { _gte: 20 } } } },
		global: { plugins: [pinia, i18n] },
	});

	const input = wrapper.findComponent(InputComponent);
	expect(input.props('type')).toBe('integer');
	expect(input.props('is')).toBe('interface-input');
	input.vm.$emit('input', 30);
	expect(wrapper.emitted('update:field')?.[0]).toEqual([{ guests: { age: { _gte: 30 } } }]);
	wrapper.unmount();
});

test('uses configured child choices in the filter input', () => {
	const wrapper = shallowMount(InputGroup, {
		props: { collection: 'a', field: { guests: { status: { _eq: 'yes' } } } },
		global: { plugins: [pinia, i18n] },
	});

	expect(wrapper.findComponent(InputComponent).props('is')).toBe('select');
	expect(wrapper.findComponent(InputComponent).props('choices')).toEqual([{ text: 'Confirmed', value: 'yes' }]);
	wrapper.unmount();
});
