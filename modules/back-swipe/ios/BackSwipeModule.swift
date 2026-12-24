import ExpoModulesCore

/// 中のどこから始めた右へのスワイプでも戻る面。
public class BackSwipeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackSwipe")

    View(BackSwipeView.self) {
      // 画面を指で外せないとき（確認の要る画面、下から出る面の中など）に、戻る操作を呼ぶ。指で外した画面は、React Native Screens が JavaScript に知らせる。
      Events("onBack")

      Prop("enabled") { (view: BackSwipeView, enabled: Bool) in
        view.enabled = enabled
      }
    }
  }
}
