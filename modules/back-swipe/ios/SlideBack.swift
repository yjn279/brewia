import UIKit

/// 積み重ねのいちばん上の画面を、指に付けて右へ外す動き。見え方は iOS の標準の戻る動きにそろえる。
/// 動かしているあいだだけ、積み重ねの動きを決める役（delegate）を引き受け、ほかの知らせは React Native Screens へそのまま渡す。
final class SlideBack: NSObject, UINavigationControllerDelegate, UIViewControllerAnimatedTransitioning {
  private static let duration: TimeInterval = 0.35
  /// 下の画面が左にずれている長さ（幅に対する比）と、暗さ。
  private static let shift: CGFloat = 0.3
  private static let shade: CGFloat = 0.08

  private let interaction = UIPercentDrivenInteractiveTransition()
  private let delegate: UINavigationControllerDelegate?

  /// view が積み重ねのいちばん上の画面にないか、戻る前の確認があるか、ほかの動きの途中なら nil。
  init?(from view: UIView) {
    guard
      let navigation = sequence(first: view as UIResponder, next: \.next).lazy.compactMap({ $0 as? UINavigationController }).first,
      navigation.viewControllers.count > 1, navigation.transitionCoordinator == nil,
      let screen = navigation.topViewController?.view, view.isDescendant(of: screen),
      // React Native Screens の画面が持つ、いま取り除けないという印（usePreventRemove）。
      screen.value(forKey: "preventNativeDismiss") as? Bool == false
    else { return nil }
    delegate = navigation.delegate
    super.init()
    navigation.delegate = self
    navigation.popViewController(animated: true)
    guard let coordinator = navigation.transitionCoordinator else { preconditionFailure("画面を外す動きが始まりません。") }
    coordinator.animate(alongsideTransition: nil) { [self, weak view] context in
      navigation.delegate = delegate
      // 元の位置へ戻す前に、保存を終えた React Native が画面を外していたら、中身のない画面が残るので、ここで外す。
      if context.isCancelled, view?.window == nil { navigation.popViewController(animated: true) }
    }
  }

  func update(_ progress: CGFloat) {
    interaction.update(progress)
  }

  func end(goes: Bool) {
    interaction.completionCurve = .easeOut
    if goes { interaction.finish() } else { interaction.cancel() }
  }

  override func responds(to selector: Selector!) -> Bool {
    super.responds(to: selector) || delegate?.responds(to: selector) == true
  }

  override func forwardingTarget(for selector: Selector!) -> Any? {
    delegate
  }

  func navigationController(
    _ navigation: UINavigationController, animationControllerFor operation: UINavigationController.Operation, from: UIViewController, to: UIViewController
  ) -> UIViewControllerAnimatedTransitioning? {
    self
  }

  func navigationController(
    _ navigation: UINavigationController, interactionControllerFor animation: UIViewControllerAnimatedTransitioning
  ) -> UIViewControllerInteractiveTransitioning? {
    interaction
  }

  func transitionDuration(using context: UIViewControllerContextTransitioning?) -> TimeInterval {
    Self.duration
  }

  func animateTransition(using context: UIViewControllerContextTransitioning) {
    guard let from = context.view(forKey: .from), let to = context.view(forKey: .to), let next = context.viewController(forKey: .to) else {
      preconditionFailure("戻る先の画面がありません。")
    }
    let container = context.containerView
    let width = container.bounds.width
    to.frame = context.finalFrame(for: next)
    container.insertSubview(to, belowSubview: from)
    let shade = UIView(frame: to.frame)
    shade.backgroundColor = .black
    shade.alpha = Self.shade
    container.insertSubview(shade, belowSubview: from)
    to.transform = CGAffineTransform(translationX: -width * Self.shift, y: 0)
    let square = roundCorners(of: from)
    UIView.animate(withDuration: Self.duration, delay: 0, options: .curveLinear) {
      from.transform = CGAffineTransform(translationX: width, y: 0)
      to.transform = .identity
      shade.alpha = 0
    } completion: { _ in
      from.transform = .identity
      to.transform = .identity
      shade.removeFromSuperview()
      square()
      context.completeTransition(!context.transitionWasCancelled)
    }
  }

  /// 動いている画面の角を、端末の画面の角と同じ丸みにする。返す関数で元に戻す。
  private func roundCorners(of view: UIView) -> () -> Void {
    guard #available(iOS 26, *) else { return {} }
    let (corners, clips) = (view.cornerConfiguration, view.clipsToBounds)
    view.cornerConfiguration = .corners(radius: .containerConcentric())
    view.clipsToBounds = true
    return {
      view.cornerConfiguration = corners
      view.clipsToBounds = clips
    }
  }
}
