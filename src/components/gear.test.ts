import GearStorage from 'expo-sqlite/kv-store';
import { currentGear, loadGear, saveGear } from './gear';

jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));
const stored = jest.mocked(GearStorage.getItemAsync);
const write = jest.mocked(GearStorage.setItemAsync);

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
  it('切り替えはすぐに画面に及び、端末の鍵 gear に残す', async () => {
    write.mockResolvedValueOnce(undefined);
    const saving = saveGear({ grinder: false, thermometer: true });
    expect(currentGear()).toEqual({ grinder: false, thermometer: true });
    await saving;
    expect(write).toHaveBeenLastCalledWith('gear', '{"grinder":false,"thermometer":true}');
  });
  it('残せなければ例外にして、前の答えに戻す', async () => {
    stored.mockResolvedValueOnce('{"grinder":true,"thermometer":false}');
    await loadGear();
    write.mockRejectedValueOnce(new Error('残せません'));
    await expect(saveGear({ grinder: false, thermometer: false })).rejects.toThrow('残せません');
    expect(currentGear()).toEqual({ grinder: true, thermometer: false });
  });
});
