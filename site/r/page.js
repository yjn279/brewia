// レシピの公開ページ。リンクの「#」のあとを読んで表示する。リンクはだれでも書けるので、受け取った文字は文字としてだけ入れる。
import { readRecipe } from './recipe.js';

/** @import { Pour, Recipe } from './recipe.js' */

const CONDITIONS = /** @type {const} */ ([['beanWeight', '豆量', 'g'], ['waterWeight', '湯量', 'g'], ['grind', '挽き目', 'クリック'], ['waterTemp', '湯温', '℃']]);

/**
 * @param {string} tag
 * @param {Record<string, string>} props
 * @param {...(Node | string)} children
 */
function element(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** @param {number} seconds */
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** @param {Pour[]} pours */
function table(pours) {
  const head = ['投目', '注ぎ始め', '注ぎ終わり', '累計湯量'].map((name) => element('th', { scope: 'col', textContent: name }));
  const rows = pours.map(({ start, end, water }, index) => element('tr', {},
    element('th', { scope: 'row', textContent: String(index + 1) }),
    ...[clock(start), end === null ? '-' : clock(end), water === null ? '-' : `${water} g`].map((textContent) => element('td', { textContent })),
  ));
  return element('div', { className: 'face' }, element('table', {}, element('thead', {}, element('tr', {}, ...head)), element('tbody', {}, ...rows)));
}

/**
 * 読めた中身の要素。code は readRecipe が読めた文字なので、そのままリンク先にする。
 * @param {Recipe} recipe
 * @param {string} code
 */
function content(recipe, code) {
  const conditions = CONDITIONS.flatMap(([key, name, unit]) => (recipe[key] === null ? []
    : [element('div', {}, element('dt', { textContent: name }), element('dd', { textContent: `${recipe[key]} ${unit}` }))]));
  return [
    element('p', { className: 'cap', textContent: '共有されたレシピ' }),
    element('h1', { textContent: recipe.name }),
    ...(conditions.length > 0 ? [element('dl', { className: 'face' }, ...conditions)] : []),
    ...(recipe.grind !== null ? [element('p', { className: 'cap', textContent: '挽き目の数字は、ミルによって粗さが違います。' })] : []),
    ...(recipe.pours.length > 0 ? [table(recipe.pours)] : []),
    element('a', { className: 'open', href: `brewia://recipe#${code}`, textContent: 'Brewia で開く' }),
    element('p', { className: 'cap', textContent: '開かないときは、この iPhone に Brewia が入っていないか、版が古いかです。Brewia は App Store での公開を準備しています。' }),
    element('p', { className: 'cap' }, element('a', { href: '../', textContent: 'サポート' })),
    element('p', { className: 'cap' }, element('a', { href: '../privacy/', textContent: 'プライバシーポリシー' })),
  ];
}

function show() {
  const code = location.hash.slice(1);
  const recipe = readRecipe(code);
  const main = /** @type {HTMLElement} */ (document.querySelector('main'));
  main.replaceChildren(...(typeof recipe !== 'string' ? content(recipe, code)
    : [element('p', { textContent: recipe === 'newer' ? 'アプリを更新すると開けます。' : 'このレシピは開けません。' })]));
}

addEventListener('hashchange', show);
show();
