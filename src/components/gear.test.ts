import GearStorage from 'expo-sqlite/kv-store';
import { answerGear, currentGear, decideGear, isAsking, loadGear, saveGear } from './gear';

jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));
const stored = jest.mocked(GearStorage.getItemAsync);
const write = jest.mocked(GearStorage.setItemAsync);

describe('道具の答え', () => {
  it('答えがなければ両方を持っているとし、あればそれを使う', async () => {
    stored.mockResolvedValueOnce(null);
    await loadGear();
    expect(currentGear()).toEqual({ grinder: true, thermometer: true });
    stored.mockResolvedValueOnce('{"grinder":true,"thermometer":false}');
    await loadGear();
    expect(currentGear()).toEqual({ grinder: true, thermometer: false });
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
  it('切り替えを残している途中の読み直しは、残し終わるのを待ち、画面を前の答えに戻さない', async () => {
    let device = '{"grinder":true,"thermometer":true}';
    stored.mockImplementation(async () => device);
    write.mockImplementation(async (_, text) => { device = String(text); });
    const before = loadGear();
    const saving = saveGear({ grinder: false, thermometer: true });
    await before;
    expect(currentGear()).toEqual({ grinder: false, thermometer: true });
    const after = decideGear(true);
    await Promise.all([saving, after]);
    expect(currentGear()).toEqual({ grinder: false, thermometer: true });
    expect(device).toBe('{"grinder":false,"thermometer":true}');
    stored.mockReset();
    write.mockReset();
  });
  it('残せなければ例外にして、前の答えに戻す', async () => {
    stored.mockResolvedValueOnce('{"grinder":true,"thermometer":false}');
    await loadGear();
    write.mockRejectedValueOnce(new Error('残せません'));
    await expect(saveGear({ grinder: false, thermometer: false })).rejects.toThrow('残せません');
    expect(currentGear()).toEqual({ grinder: true, thermometer: false });
  });
  it('続けて切り替えて 1 つ目だけ残せなくても、画面と端末の答えは同じ', async () => {
    stored.mockResolvedValueOnce(null);
    await loadGear();
    write.mockRejectedValueOnce(new Error('残せません'));
    const first = saveGear({ grinder: false, thermometer: true });
    const second = saveGear({ grinder: false, thermometer: false });
    await expect(first).rejects.toThrow('残せません');
    await second;
    expect(write).toHaveBeenLastCalledWith('gear', JSON.stringify(currentGear()));
  });
});

describe('最初のページで聞くかどうか', () => {
  beforeEach(() => {
    stored.mockReset();
    write.mockReset();
  });
  it('答えがなく、使ったあともなければ聞き、聞いている間は残さない', async () => {
    stored.mockResolvedValue(null);
    await decideGear(false);
    await loadGear();
    expect(isAsking()).toBe(true);
    expect(write).not.toHaveBeenCalled();
  });
  it('答えは、残せたら聞き終える。残せなければ聞いたまま', async () => {
    stored.mockResolvedValue(null);
    await decideGear(false);
    write.mockRejectedValueOnce(new Error('残せません'));
    await expect(answerGear({ grinder: false, thermometer: false })).rejects.toThrow('残せません');
    expect(isAsking()).toBe(true);
    await answerGear({ grinder: false, thermometer: true });
    expect(isAsking()).toBe(false);
    expect(currentGear()).toEqual({ grinder: false, thermometer: true });
    expect(write).toHaveBeenLastCalledWith('gear', '{"grinder":false,"thermometer":true}');
  });
  it('使ったあとがあれば、聞かずに両方ありを残す', async () => {
    stored.mockResolvedValue(null);
    await decideGear(true);
    expect(currentGear()).toEqual({ grinder: true, thermometer: true });
    expect(isAsking()).toBe(false);
    expect(write).toHaveBeenLastCalledWith('gear', '{"grinder":true,"thermometer":true}');
  });
  it('答えがあれば、それを使い、書き直さない', async () => {
    stored.mockResolvedValue('{"grinder":false,"thermometer":false}');
    await decideGear(false);
    expect(currentGear()).toEqual({ grinder: false, thermometer: false });
    expect(isAsking()).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });
  it('読めないか、残せなければ例外', async () => {
    stored.mockResolvedValueOnce('壊れた値');
    await expect(decideGear(false)).rejects.toThrow();
    stored.mockResolvedValueOnce(null);
    write.mockRejectedValueOnce(new Error('残せません'));
    await expect(decideGear(true)).rejects.toThrow('残せません');
    expect(isAsking()).toBe(false);
  });
});
