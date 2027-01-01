import ExpoModulesCore
import UIKit

/// 横のスワイプを受け取る面。右へは戻る操作で、積み重ねた画面は指に付けて外し、そうでなければ、指を離したときに onBack を呼ぶ。
/// 左へは、指に付けて動かすものがなく、指を離したときに onLeft を呼ぶ。右は enabled、左は forward が立っているときだけ働く。
/// iOS の標準の戻るスワイプは、画面の幅の半分まで動かさずに離すと戻らないことが多く、積み重ねた画面でしか働かないので使わない。
final class BackSwipeView: ExpoView, UIGestureRecognizerDelegate {
  /// 縦の動きに対する横の動きの比。これより縦に寄った指は、本文を送る指とみなす。
  private static let slope: CGFloat = 1.2
  /// 指を離したときに働く長さ（pt）。速く払った指は、この秒数だけ同じ速さで進んだとみなす。引き返しながら離せば働かない。
  private static let distance: CGFloat = 48
  private static let carry: CGFloat = 0.15

  let onBack = EventDispatcher()
  let onLeft = EventDispatcher()
  var enabled = false
  var forward = false
  /// 受け取った指の向き。右が 1、左が -1。
  private var direction: CGFloat = 1
  private let pan = UIPanGestureRecognizer()
  private var slide: SlideBack?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    pan.addTarget(self, action: #selector(swiped))
    pan.delegate = self
    pan.maximumNumberOfTouches = 1
    addGestureRecognizer(pan)
  }

  /// 横に動かすもの（ダイヤル、味わいの丸）と、中に置いた別の BackSwipeView に触れた指は受け取らない。
  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    guard enabled || forward else { return false }
    return !sequence(first: touch.view, next: { $0?.superview }).prefix { $0 !== self }.contains { view in
      view is BackSwipeView || (view as? UIScrollView).map { $0.contentSize.width > $0.bounds.width } ?? false
    }
  }

  override func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    let velocity = pan.velocity(in: self)
    return abs(velocity.x) > abs(velocity.y) * Self.slope && (velocity.x > 0 ? enabled : forward)
  }

  /// 本文の縦のスクロールは、この指が横のスワイプではないと決まるまで待つ。
  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
    (other.view as? UIScrollView)?.panGestureRecognizer === other
  }

  @objc private func swiped() {
    let moved = pan.translation(in: self).x
    switch pan.state {
    case .began:
      direction = pan.velocity(in: self).x > 0 ? 1 : -1
      cancelTouches()
      slide = direction > 0 ? SlideBack(from: self) : nil
    case .changed:
      slide?.update(max(0, moved) / bounds.width)
    case .ended:
      // 引いている間に保存が始まったら（その向きが下りたら）、離しても働かない。
      end(goes: (direction > 0 ? enabled : forward) && (moved + pan.velocity(in: self).x * Self.carry) * direction > Self.distance)
    case .cancelled, .failed:
      end(goes: false)
    default:
      break
    }
  }

  private func end(goes: Bool) {
    if let slide {
      slide.end(goes: goes)
      self.slide = nil
    } else if goes {
      if direction > 0 { onBack() } else { onLeft() }
    }
  }

  /// React Native のボタンは、中で始まったほかの操作では押すのをやめないので、指を取り上げる。取り上げないと、スワイプを始めた所のボタンが押される。
  private func cancelTouches() {
    let handler = sequence(first: self as UIView, next: \.superview).lazy
      .flatMap { $0.gestureRecognizers ?? [] }
      .first { String(describing: type(of: $0)) == "RCTSurfaceTouchHandler" }
    guard let handler else { preconditionFailure("React Native の指の受け取り口が見つかりません。") }
    handler.isEnabled = false
    handler.isEnabled = true
  }
}
