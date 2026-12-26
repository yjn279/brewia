import { nameToSave, SELF_ID } from './people';
import type { Person } from './types';

const person = (id: number, name: string): Person => ({ id, name, counts: [] });

describe('nameToSave', () => {
  const self = person(SELF_ID, '');
  const yui = person(2, 'ゆい');
  const haruka = person(3, 'はるか');

  it('書き換えた名前を、前後の空白を除いて返す', () => {
    expect(nameToSave(' ゆいこ ', yui, [self, haruka])).toBe('ゆいこ');
    expect(nameToSave('ゆうじ', self, [yui, haruka])).toBe('ゆうじ');
  });

  it('変わっていなければ保存しない', () => {
    expect(nameToSave('ゆい', yui, [self, haruka])).toBeNull();
    expect(nameToSave(' ゆい ', yui, [self, haruka])).toBeNull();
    expect(nameToSave('', self, [yui, haruka])).toBeNull();
  });

  it('自分の名前は空にでき、ほかの人の名前は空にできない', () => {
    expect(nameToSave(' ', { ...self, name: 'ゆうじ' }, [yui, haruka])).toBe('');
    expect(nameToSave(' ', yui, [self, haruka])).toBeNull();
  });

  it('ほかの人と同じ名前は保存しない。名前を決めていない自分は「自分」として比べる', () => {
    expect(nameToSave('はるか', yui, [self, haruka])).toBeNull();
    expect(nameToSave('自分', yui, [self, haruka])).toBeNull();
    expect(nameToSave('', { ...self, name: 'ゆうじ' }, [person(2, '自分')])).toBeNull();
  });
});
