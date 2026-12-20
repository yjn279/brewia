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

/** 注湯の手順の 1 段。経過秒 time で、累計湯量 water（g）に達する。 */
export type PourStep = { time: number; water: number }

/** 抽出条件。挽き目と湯温は未設定なら null。 */
export type BrewConditions = {
  /** 豆量（g） */
  beanWeight: number
  /** 湯量（g） */
  waterWeight: number
  grind: number | null
  /** 湯温（℃） */
  waterTemp: number | null
  pours: PourStep[]
}

/** ラップ 1 件。number は何投目か、seconds は開始からの経過秒。water は累計湯量（不明なら null）。 */
export type Lap = { number: number; seconds: number; water: number | null }

/**
 * 味わい。2 軸は同時に記録する。0 は「ちょうどいい」であり、未記録（Brew.taste が null）とは別。
 * strength: −1 薄い・0・+1 濃い、bias: −1 酸味・0・+1 苦味。どちらも整数の 3 値。
 */
export type Taste = { strength: number; bias: number }

export type NewBrew = BrewConditions & {
  beanId: number
  /** 開始時刻（エポックミリ秒） */
  startedAt: number
  /** 総抽出時間（秒）= 終了時刻と開始時刻の差 */
  durationSec: number
  laps: Lap[]
  notes: string
}

export type Brew = NewBrew & {
  id: number
  taste: Taste | null
}

/** 記録の詳細で修正できる条件とメモ。 */
export type BrewEdit = BrewConditions & { notes: string }

/** 計測中の状態。経過時間は常に現在時刻 − startedAt から求める。 */
export type TimerSession = BrewConditions & {
  beanId: number
  startedAt: number
  laps: Lap[]
}
