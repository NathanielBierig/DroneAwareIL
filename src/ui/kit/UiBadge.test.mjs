import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { installVueDom } from '../../testSupport/vueDom.mjs';

let mount;
let UiBadge;
let uninstall;
before(async () => {
  uninstall = installVueDom();
  ({ mount } = await import('@vue/test-utils'));
  UiBadge = (await import('./UiBadge.vue')).default;
});
after(() => uninstall());

test('a badge carries the kit classes, Core’s and the caller’s', async () => {
  const wrapper = mount(UiBadge, {
    attrs: { id: 'cal', class: 'gev-status-badge--box', role: 'status' },
    slots: { default: 'CAL · --' },
  });
  const badge = wrapper.get('span');
  assert.deepEqual(badge.classes(), [
    'ui-badge',
    'gev-status-badge',
    'ui-badge--neutral',
    'gev-status-badge--box',
  ]);
  assert.equal(badge.attributes('role'), 'status');
  assert.equal(badge.element.textContent, 'CAL · --');
  await wrapper.setProps({ tone: 'warn' });
  assert.ok(badge.classes().includes('ui-badge--warn'));
  wrapper.unmount();
});
