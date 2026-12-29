// レシピのリンクを開くページ。中身は「#」のあとにあり、この端末の中だけで読む。通信も保存もしない。
// リンクはだれでも書けるので、1 つでも決まりから外れたら何も出さない。決まりはアプリ（src/features/presets/recipe.ts）と同じ。

const VERSION = 1;
const NAME_MAX_LENGTH = 40;
const POURS_MAX = 30;
const TIME_MAX = 5999;
const CODE = /^[A-Za-z0-9_-]{1,4096}$/;
const KEYS = 'bean,grind,name,pours,temp,v,water';
const UNUSABLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u17b4\u17b5\u180b-\u180f\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\ud800-\udfff\ue000-\uf8ff\ufe00-\ufe0e\ufeff\ufff9-\ufffb\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}\u{f0000}-\u{10ffff}]/gu;
const VISIBLE = /[^\u0020\u00a0\u115f\u1160\u1680\u2000-\u200a\u200d\u202f\u205f\u2800\u3000\u3164\ufe0f\uffa0]/u;

const isNumber = (value, min, max) => typeof value === 'number' && value >= min && value <= max && Math.round(value * 10) / 10 === value;
const isAmount = (value, min, max) => value === null || isNumber(value, min, max);
const isTime = (value) => isNumber(value, 0, TIME_MAX) && Number.isInteger(value);
const isName = (value) =>
  typeof value === 'string' && value === value.trim() && VISIBLE.test(value) && [...value].length <= NAME_MAX_LENGTH && value.search(UNUSABLE) === -1;
const isPour = (value) =>
  Array.isArray(value) && value.length === 3 && isTime(value[0]) && (value[1] === null || isTime(value[1])) && isAmount(value[2], 1, 1000);

// 時刻は前の投目から戻らず、累計湯量は減らず、湯量を超えない。
function inOrder(pours, total) {
  let time = 0;
  let poured = 0;
  return pours.every(([start, end, water]) => {
    if (start < time || (end !== null && end < start) || (water !== null && (water < poured || (total !== null && water > total)))) return false;
    time = end ?? start;
    poured = water ?? poured;
    return true;
  });
}

const encode = (text) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

function parse(code) {
  if (!CODE.test(code)) return undefined;
  try {
    const bytes = atob(code.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(code.length / 4) * 4, '='));
    const text = decodeURIComponent([...bytes].map((byte) => `%${byte.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
    return encode(text) === code ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

function readRecipe(code) {
  const data = parse(code);
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return 'bad';
  if (Number.isInteger(data.v) && data.v > VERSION) return 'newer';
  const { v, name, bean, water, grind, temp, pours } = data;
  if (Object.keys(data).sort().join() !== KEYS || v !== VERSION || !isName(name)) return 'bad';
  if (!isAmount(bean, 0.1, 100) || !isAmount(water, 1, 1000) || !isAmount(grind, 0, 500) || !isAmount(temp, 1, 100)) return 'bad';
  if (!Array.isArray(pours) || pours.length > POURS_MAX || !pours.every(isPour) || !inOrder(pours, water)) return 'bad';
  if (pours.length === 0 && [bean, water, grind, temp].every((value) => value === null)) return 'bad';
  return { v, name, bean, water, grind, temp, pours };
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// 文字は必ず文字のまま入れる。
function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function group(tag, children, className) {
  const node = element(tag, '', className);
  node.append(...children);
  return node;
}

function link(text, href, className) {
  const node = element('a', text, className);
  node.href = href;
  return node;
}

function conditions({ bean, water, grind, temp }) {
  const items = [['豆量', bean, 'g'], ['湯量', water, 'g'], ['挽き目', grind, 'クリック'], ['湯温', temp, '℃']].filter(([, value]) => value !== null);
  if (items.length === 0) return [];
  const list = group('dl', items.map(([label, value, unit]) => group('div', [element('dt', label), element('dd', `${value} ${unit}`)])));
  const note = grind === null ? [] : [element('p', '挽き目の数字は、ミルによって粗さが違います。', 'meta')];
  return [group('section', [list, ...note])];
}

// 時間（横）と累計湯量（縦）の線。時刻か累計湯量が欠けていれば引けない。
function chart(pours) {
  if (pours.some(([, end, water]) => end === null || water === null)) return [];
  const [, last, total] = pours.at(-1);
  if (last === 0) return [];
  const points = [[0, 0]];
  for (const [start, end, water] of pours) points.push([start, points.at(-1)[1]], [end, water]);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', '時間と累計湯量の図');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  line.setAttribute('points', points.map(([time, water]) => `${(time / last) * 100},${100 - (water / total) * 100}`).join(' '));
  svg.append(line);
  return [element('p', `${total} g`, 'meta'), svg, group('p', [element('span', clock(0)), element('span', clock(last))], 'meta ends')];
}

function table(pours) {
  const head = group('tr', ['投目', '注ぎ始め', '注ぎ終わり', '累計湯量'].map((name) => element('th', name)));
  const rows = pours.map(([start, end, water], index) =>
    group('tr', [String(index + 1), clock(start), end === null ? '-' : clock(end), water === null ? '-' : `${water} g`].map((text) => element('td', text))));
  return group('table', [group('thead', [head]), group('tbody', rows)]);
}

function page(recipe) {
  if (recipe === 'bad') return [element('p', 'このレシピは開けません。')];
  if (recipe === 'newer') return [element('p', '新しい版の Brewia で作られたレシピです。')];
  const { name, pours } = recipe;
  const help = group('p', [
    '開かないときは、', link('App Store で Brewia を入れるか、新しい版にしてください', 'https://apps.apple.com/jp/app/id6849790355'), '。',
  ], 'meta');
  return [
    element('p', '共有されたレシピ', 'meta'),
    element('h1', name),
    ...conditions(recipe),
    ...(pours.length === 0 ? [] : [group('section', [...chart(pours), table(pours)])]),
    // 届いた文字は使わず、確かめ終えた値から作り直す。
    link('Brewia で開く', `brewia://recipe#${encode(JSON.stringify(recipe))}`, 'button'),
    help,
    group('p', [link('プライバシーポリシー', '../privacy/')], 'meta'),
  ];
}

// 「#」のあと。% の書き方は、アプリがリンクを受け取るときと同じく 1 度だけ戻し、戻せなければそのまま確かめる。
function received() {
  const code = location.hash.slice(1);
  try {
    return decodeURIComponent(code);
  } catch {
    return code;
  }
}

const show = () => document.querySelector('main').replaceChildren(...page(readRecipe(received())));

addEventListener('hashchange', show);
show();
