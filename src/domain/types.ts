import type { CountryId, ProcessId, RoastId } from './choices';

/** 豆の登録・編集で入力する内容。選択項目と価格の未設定は null。 */
export type BeanInput = {
  name: string
  roaster: string
  country: CountryId | null
  region: string
  farm: string
  variety: string
  process: ProcessId | null
  roast: RoastId | null
  /** 円。0 以上の整数 */
  priceJpy: number | null
  notes: string
}

export type Bean = BeanInput & {
  id: number
  /** 登録時刻（エポックミリ秒） */
  createdAt: number
  updatedAt: number
}

/** 抽出条件。どの項目も未入力なら null。豆量・湯量は値があれば 0 より大きい。 */
export type BrewConditions = {
  /** 豆量（g） */
  beanWeight: number | null
  /** 湯量（g） */
  waterWeight: number | null
  grind: number | null
  /** 湯温（℃） */
  waterTemp: number | null
}

/** 持っている道具。ミルがあるかと、湯温を決められる（温度計か、温度を決められるケトルがある）か。 */
export type Gear = { grinder: boolean; thermometer: boolean }

/**
 * 投目 1 件。実際に注いだ記録。
 * start は注ぎ始め、end は注ぎ終わり（未記録は null）で、どちらも開始からの経過秒（0 以上の整数）。
 * water は注ぎ終えた時点の累計湯量（g、未入力は null）。
 */
export type Pour = { start: number; end: number | null; water: number | null }

/**
 * 味わい。2 軸は同時に記録する。0 は「ちょうどいい」であり、未記録とは別。
 * strength: −1 薄い・0・+1 濃い、bias: −1 酸味・0・+1 苦味。どちらも整数の 3 値。
 */
export type Taste = { strength: number; bias: number }

/** ある味わいを選んだ回数。 */
export type TasteCount = { taste: Taste; count: number }

/** 飲む人。自分も 1 人として持つ。名前は全員の中で重ならず（空の自分は「自分」として比べる）、空でよいのは自分だけ。counts はこれまでに選んだ味わいと、その回数。 */
export type Person = { id: number; name: string; counts: TasteCount[] }

/** 1 つの抽出の、1 人の味わい。notes は招待のページで書かれたその人のメモで、なければ空。 */
export type PersonTaste = { personId: number; taste: Taste; notes: string }

/**
 * ゲスト（一緒に飲んだ人）が味わいを書けるページへの招待。抽出と人の組ごとに 1 つで、personId はその招待を渡す人。
 * id は 64 桁の 16 進、url は相手に渡すページの URL、key は回答の受け取りに使う鍵、expiresAt は期限（エポックミリ秒）。
 * receivedAt は、取り込んだ回答の書かれた時刻（まだなければ 0）。これより後に書かれた回答だけを取り込む。
 */
export type Invite = { personId: number; id: string; url: string; key: string; expiresAt: number; receivedAt: number }

/** 招待に届いた回答。書き直すと置き換わる。answeredAt は書かれた時刻（エポックミリ秒）。 */
export type InviteAnswer = { taste: Taste; notes: string; answeredAt: number }

/** 招待のページで書けるメモの長さの上限（コードポイントの数）。 */
export const ANSWER_NOTES_MAX_LENGTH = 500;

export type NewBrew = BrewConditions & {
  /** 豆なしは null */
  beanId: number | null
  /** 開始時刻（エポックミリ秒） */
  startedAt: number
  /** 総抽出時間（秒）。計った値は、開始から終了までを最も近い 5 秒に丸めたもの。計っていない抽出は null */
  durationSec: number | null
  pours: Pour[]
  notes: string
}

/** 抽出の記録。tastes は味わいを記録した人だけを、invites は招待を作った人だけを、足した順に持つ。 */
export type Brew = NewBrew & {
  id: number
  tastes: PersonTaste[]
  invites: Invite[]
}

/**
 * 記録の画面で書き換えられる内容。開始時刻は変えない。
 * tastes は書き換える人の味わいで、null なら未記録に戻す。並んでいない人の味わいには触れない。
 */
export type BrewEdit = BrewConditions & {
  beanId: number | null
  /** 総抽出時間（秒）。計っていない抽出は null */
  durationSec: number | null
  pours: Pour[]
  notes: string
  tastes: { personId: number; taste: Taste | null }[]
}

/** 淹れ方のプリセットの登録と書き直しで入力する内容。名前は空でなく、ほかのプリセットと重ならない。country は、登録したときの豆の生産国で、豆には結び付かない。pours は投目の予定で、形と並びの規則は抽出の投目と同じ。 */
export type PresetInput = BrewConditions & { name: string; country: CountryId | null; pours: Pour[] };

/** 淹れ方のプリセット。selected は、タイマーで選んでいること（全体で 1 つまで）。 */
export type Preset = PresetInput & { id: number; selected: boolean };

/** 計測中の状態。経過時間は常に現在時刻 − startedAt から求める。 */
export type TimerSession = BrewConditions & {
  beanId: number | null
  startedAt: number
  pours: Pour[]
  /** 開始したときに選んでいたプリセットの名前と生産国と、そのときの湯量に合わせた投目の予定。選んでいなければ null */
  preset: Pick<PresetInput, 'name' | 'country' | 'pours'> | null
  /** 開始する前に、プリセットを選んだ直後の条件。計測をやめたあとの提案は、あればこの条件とプリセットの予定から、なければ前回の抽出の実績から始める。 */
  origin?: BrewConditions
  /** この一杯にだけ反映した投目の予定。計測した pours と、選んでいるプリセットとは分ける。 */
  suggestedPours?: Pour[]
}

/**
 * 文字の欄に入れた値の誤りの理由。text は面の右上に出す短い語句（句点なし）、spoken は読み上げで告げる全文。
 */
export type InputIssue = { text: string; spoken: string }
