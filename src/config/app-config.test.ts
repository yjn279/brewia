import appJson from '../../app.json';
import easJson from '../../eas.json';

describe('app.json', () => {
  const { expo } = appJson;

  it('開発サーバーが生成するルートの型に依存しない', () => {
    expect(expo).not.toHaveProperty('experiments.typedRoutes');
  });

  it('識別情報が揃っている', () => {
    expect(expo.name).toBe('Brewia');
    expect(expo.slug).toBe('brewia');
    expect(expo.owner).toBe('yjn279');
    expect(expo.ios.bundleIdentifier).toBe('com.yjn279.brewia');
  });

  it('iPhone 専用・縦向き固定・端末の外観設定に従う', () => {
    expect(expo.ios.supportsTablet).toBe(false);
    expect(expo.orientation).toBe('portrait');
    expect(expo.userInterfaceStyle).toBe('automatic');
  });
});

describe('eas.json', () => {
  it('build と submit の production がある', () => {
    expect(easJson.build.production.autoIncrement).toBe(true);
    expect(easJson.submit.production.ios).toBeDefined();
  });
});
