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

/**
 * 投目 1 件。実際に注いだ記録。
 * start は注ぎ始め、end は注ぎ終わり（未記録は null）で、どちらも開始からの経過秒（0 以上の整数）。
 * water は注ぎ終えた時点の累計湯量（g、未入力は null）。
 */
export type Pour = { start: number; end: number | null; water: number | null }

/**
 * 味わい。2 軸は同時に記録する。0 は「ちょうどいい」であり、未記録（Brew.taste が null）とは別。
 * strength: −1 薄い・0・+1 濃い、bias: −1 酸味・0・+1 苦味。どちらも整数の 3 値。
 */
export type Taste = { strength: number; bias: number }

/**
 * 味わいの入力を頼んだ受け渡し口。id は 64 桁の 16 進、key は受け取りに使う鍵、expiresAt は期限（エポックミリ秒）。
 * 入力を頼む URL は端末に残さない。
 */
export type GuestShare = { id: string; key: string; expiresAt: number }

/**
 * 一緒に飲んだ人。名前は抽出の中で重ならない。味わいが null でよいのは、入力を頼んで待っている（share がある）ときだけ。
 * notes は受け取ったその人のメモで、空でなければ持つ。
 */
export type Guest = { name: string; taste: Taste | null; notes?: string; share?: GuestShare }

/** ゲストのメモの長さの上限（コードポイントの数）。受け渡し口の上限と同じ。 */
export const GUEST_NOTES_MAX_LENGTH = 500;

export type NewBrew = BrewConditions & {
  /** 豆なしは null */
  beanId: number | null
  /** 開始時刻（エポックミリ秒） */
  startedAt: number
  /** 総抽出時間（秒）= 終了時刻と開始時刻の差。計っていない抽出は null */
  durationSec: number | null
  pours: Pour[]
  notes: string
}

/** 抽出の記録。taste は自分の味わい（未記録は null）。 */
export type Brew = NewBrew & {
  id: number
  taste: Taste | null
  guests: Guest[]
}

/** 記録の画面で書き換えられる内容。開始時刻は変えない。 */
export type BrewEdit = BrewConditions & {
  beanId: number | null
  /** 総抽出時間（秒）。計っていない抽出は null */
  durationSec: number | null
  pours: Pour[]
  notes: string
  taste: Taste | null
  guests: Guest[]
}

/** 計測中の状態。経過時間は常に現在時刻 − startedAt から求める。 */
export type TimerSession = BrewConditions & {
  beanId: number | null
  startedAt: number
  pours: Pour[]
}

/**
 * 入力の誤りの理由。text は画面に 1 行で出す短い語句（句点なし）で、どの欄の誤りかは欄の輪郭が示す。
 * spoken は読み上げで告げる全文。
 */
export type InputIssue = { text: string; spoken: string }
