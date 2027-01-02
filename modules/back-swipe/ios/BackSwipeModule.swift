import ExpoModulesCore

/// 中のどこから始めた横のスワイプでも受け取る面。右へは戻り、左へは先の画面を開く。
public class BackSwipeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackSwipe")

    View(BackSwipeView.self) {
      // 画面を指で外せないとき（確認の要る画面、下から出る面の中など）に、戻る操作を呼ぶ。指で外した画面は、React Native Screens が JavaScript に知らせる。
      // onLeft は、左へのスワイプで指を離したときに呼ぶ。
      // 画面を指で外していないスワイプは、動いている間の横の長さを onDrag で、指が離れるか取り消されたことを onDrop で知らせる。
      Events("onBack", "onLeft", "onDrag", "onDrop")

      Prop("enabled") { (view: BackSwipeView, enabled: Bool) in
        view.enabled = enabled
      }

      Prop("forward") { (view: BackSwipeView, forward: Bool) in
        view.forward = forward
      }
    }
  }
}
