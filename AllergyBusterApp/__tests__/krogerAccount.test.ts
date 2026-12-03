import {Linking} from 'react-native';
import {httpClient} from '../src/services/http';
import {
  connectKroger,
  disconnectKroger,
  getDeviceKey,
  getKrogerAccountStatus,
  KrogerNotConnectedError,
  sendToKrogerCart,
} from '../src/services/krogerAccount';
import {consumeSkipHomeReset} from '../src/navigation/resetGuard';
import {runMigrations} from '../src/storage/migrations';
import {setDbForTesting} from '../src/storage/db';
import {nodeDb} from '../test-utils/nodeSqlite';

jest.mock('@op-engineering/op-sqlite', () => ({open: jest.fn()}));
jest.mock('../src/services/http', () => ({httpClient: {get: jest.fn(), post: jest.fn()}}));
const mockGet = httpClient.get as jest.Mock;
const mockPost = httpClient.post as jest.Mock;
const KEY = 'a'.repeat(64);

beforeEach(async () => {
  const db = nodeDb();
  await runMigrations(db);
  setDbForTesting(db);
  mockGet.mockReset();
  mockPost.mockReset();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
});
afterAll(() => setDbForTesting(null));

describe('Kroger account connection', () => {
  it('is not connected (and asks nothing) without a device key', async () => {
    expect(await getKrogerAccountStatus()).toEqual({connected: false, connectedAt: null});
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('stores the device key, opens Kroger sign-in, and keeps the user on the screen', async () => {
    mockPost.mockResolvedValue({data: {deviceKey: KEY, authUrl: 'https://api.kroger.com/v1/connect/oauth2/authorize?x=1'}});
    await connectKroger();
    expect(mockPost.mock.calls[0][2].headers).toEqual({}); // first time: no key yet
    expect(await getDeviceKey()).toBe(KEY);
    expect(Linking.openURL).toHaveBeenCalledWith('https://api.kroger.com/v1/connect/oauth2/authorize?x=1');
    expect(consumeSkipHomeReset()).toBe(true);
    expect(consumeSkipHomeReset()).toBe(false); // only once

    // Reconnecting sends the existing key so the same connection is reused.
    await connectKroger();
    expect(mockPost.mock.calls[1][2].headers).toEqual({'X-Device-Key': KEY});
  });

  it('reports status with the device key and forgets it on disconnect', async () => {
    mockPost.mockResolvedValue({data: {deviceKey: KEY, authUrl: 'https://x'}});
    await connectKroger();
    mockGet.mockResolvedValue({data: {connected: true, connectedAt: '2026-12-03T10:00:00.000Z'}});
    expect(await getKrogerAccountStatus()).toEqual({connected: true, connectedAt: '2026-12-03T10:00:00.000Z'});
    expect(mockGet.mock.calls[0][1].headers).toEqual({'X-Device-Key': KEY});

    mockPost.mockResolvedValue({data: {connected: false}});
    await disconnectKroger();
    expect(mockPost.mock.calls[1][0]).toMatch(/\/kroger\/account\/disconnect$/);
    expect(await getDeviceKey()).toBeNull();
  });
});

describe('send to Kroger cart', () => {
  it('needs a connection, sends items with the device key, and maps 401 to not connected', async () => {
    await expect(sendToKrogerCart([{upc: '0001600027526', quantity: 2}], 'PICKUP')).rejects.toBeInstanceOf(KrogerNotConnectedError);

    mockPost.mockResolvedValueOnce({data: {deviceKey: KEY, authUrl: 'https://x'}});
    await connectKroger();
    mockPost.mockResolvedValueOnce({data: {added: 1}});
    expect(await sendToKrogerCart([{upc: '0001600027526', quantity: 2}], 'DELIVERY')).toBe(1);
    const [url, body, cfg] = mockPost.mock.calls[1];
    expect(url).toMatch(/\/kroger\/cart\/add$/);
    expect(body).toEqual({items: [{upc: '0001600027526', quantity: 2}], modality: 'DELIVERY'});
    expect(cfg.headers).toEqual({'X-Device-Key': KEY});

    mockPost.mockRejectedValueOnce({response: {status: 401}});
    await expect(sendToKrogerCart([{upc: '0001600027526', quantity: 1}], 'PICKUP')).rejects.toBeInstanceOf(KrogerNotConnectedError);
  });
});
