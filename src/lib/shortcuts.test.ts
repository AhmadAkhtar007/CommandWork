// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { ownsShortcut } from './shortcuts';

describe('ownsShortcut', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('claims the shortcut when focus is inside the viewer', () => {
    document.body.innerHTML = '<div id="viewer"><button id="inside"></button></div><textarea id="composer"></textarea>';
    (document.getElementById('inside') as HTMLElement).focus();
    expect(ownsShortcut(document.getElementById('viewer'))).toBe(true);
  });

  it('leaves the shortcut alone while typing elsewhere', () => {
    document.body.innerHTML = '<div id="viewer"></div><textarea id="composer"></textarea>';
    (document.getElementById('composer') as HTMLElement).focus();
    expect(ownsShortcut(document.getElementById('viewer'))).toBe(false);
  });

  it('ignores a viewer that is not mounted', () => {
    expect(ownsShortcut(null)).toBe(false);
  });
});
