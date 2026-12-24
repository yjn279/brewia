import ExpoModulesCore
import ImageIO
import UIKit
import Vision

/// 写真に写った文字と色を、端末の中だけで読む。
public class PhotoReaderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PhotoReader")

    // カメラのない端末で撮る画面を開くと、アプリが落ちる。
    Constant("hasCamera") {
      UIImagePickerController.isSourceTypeAvailable(.camera)
    }

    // 写真を 1 枚読み、そのファイルは消す。
    // lines は文字の行で、角の位置は写真の幅を 1 とし、左上を原点とする。pixels は、長い辺を side 画素に縮めた写真（RGBA、sRGB）。
    AsyncFunction("read") { (photo: URL, side: Int) async throws -> [String: Any] in
      let loaded = Result { try load(photo) }
      try FileManager.default.removeItem(at: photo)
      let image = try loaded.get()
      return ["lines": try await readLines(image), "pixels": try shrink(image, to: side)]
    }
  }
}

private final class UnreadablePhotoException: Exception, @unchecked Sendable {
  override var reason: String { "写真を開けませんでした。" }
}

/// 写真を、撮った向きに起こして読む。文字を読むのに足りる大きさに抑え、大きな写真でメモリを使いすぎないようにする。
private func load(_ photo: URL) throws -> CGImage {
  let options = [
    kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
    kCGImageSourceThumbnailMaxPixelSize: 4096, kCGImageSourceShouldCacheImmediately: true,
  ] as CFDictionary
  guard let source = CGImageSourceCreateWithURL(photo as CFURL, nil), let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options) else {
    throw UnreadablePhotoException()
  }
  return image
}

/// 日本語と英語の行を読む。縦書きを読めるのは、RecognizeTextRequest のある iOS 18 から。
private func readLines(_ image: CGImage) async throws -> [[String: Any]] {
  let ratio = Double(image.height) / Double(image.width)
  func line(_ text: String, _ topLeft: CGPoint, _ topRight: CGPoint, _ bottomLeft: CGPoint) -> [String: Any] {
    func corner(_ point: CGPoint) -> [Double] { [point.x, (1 - point.y) * ratio] }
    return ["text": text, "topLeft": corner(topLeft), "topRight": corner(topRight), "bottomLeft": corner(bottomLeft)]
  }
  if #available(iOS 18, *) {
    var request = RecognizeTextRequest()
    request.recognitionLanguages = [Locale.Language(identifier: "ja-JP"), Locale.Language(identifier: "en-US")]
    return try await request.perform(on: image).compactMap { found in
      found.topCandidates(1).first.map { line($0.string, found.topLeft.cgPoint, found.topRight.cgPoint, found.bottomLeft.cgPoint) }
    }
  }
  let request = VNRecognizeTextRequest()
  request.recognitionLanguages = ["ja-JP", "en-US"]
  try VNImageRequestHandler(cgImage: image).perform([request])
  return (request.results ?? []).compactMap { found in
    found.topCandidates(1).first.map { line($0.string, found.topLeft, found.topRight, found.bottomLeft) }
  }
}

private func shrink(_ image: CGImage, to side: Int) throws -> [String: Any] {
  let scale = Double(side) / Double(max(image.width, image.height))
  let width = Int((Double(image.width) * scale).rounded()), height = Int((Double(image.height) * scale).rounded())
  var data = Data(count: 4 * width * height)
  try data.withUnsafeMutableBytes { bytes in
    guard let context = CGContext(data: bytes.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 4 * width,
                                  space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else {
      throw UnreadablePhotoException()
    }
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
  }
  return ["width": width, "height": height, "data": data]
}
