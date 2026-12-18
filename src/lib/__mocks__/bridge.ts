import { vi } from 'vitest';

// The pretend Electron bridge every test uses. In a test: `vi.mock('@/lib/bridge')`, then
// `const { request } = await import('@/lib/__mocks__/bridge')` and give `request` the answers that test needs.
export const isNative = true;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each test answers with its own shapes.
export const request = vi.fn(async (_action: string, _payload?: any): Promise<any> => ({}));
export const onEvent = vi.fn(() => () => {});
export const pickFolder = vi.fn(async () => null);
export const setPowerSave = vi.fn(async () => {});
