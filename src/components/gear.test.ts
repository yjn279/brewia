import GearStorage from 'expo-sqlite/kv-store';
import { loadGear } from './gear';

jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemAsync: jest.fn() } }));
const stored = jest.mocked(GearStorage.getItemAsync);

describe('道具の答え', () => {
  it('答えがなければ両方を持っているとし、あればそれを使う', async () => {
    stored.mockResolvedValueOnce(null);
    expect(await loadGear()).toEqual({ grinder: true, thermometer: true });
    stored.mockResolvedValueOnce('{"grinder":true,"thermometer":false}');
    expect(await loadGear()).toEqual({ grinder: true, thermometer: false });
  });
  it.each(['', '{}', '{"grinder":1,"thermometer":true}'])('読めない答え %j は例外にする', async (text) => {
    stored.mockResolvedValueOnce(text);
    await expect(loadGear()).rejects.toThrow();
  });
});
