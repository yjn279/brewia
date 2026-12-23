// 触覚を返す。返せなくても操作は続け、そのことだけを残す。
export function haptic(feedback: Promise<void>) {
  feedback.catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
}
