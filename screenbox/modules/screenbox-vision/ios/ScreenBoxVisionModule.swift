import ExpoModulesCore
import Photos
import Vision
import UIKit

internal final class AssetNotFoundException: GenericException<String> {
  override var reason: String { "Photo library asset \(param) was not found (or access to it is not granted)" }
}

internal final class AssetImageUnavailableException: GenericException<String> {
  override var reason: String { "Image data for \(param) is not available on this device (it may be stored only in iCloud)" }
}

internal final class VisionFailedException: GenericException<String> {
  override var reason: String { "Vision request failed: \(param)" }
}

public class ScreenBoxVisionModule: Module {
  // Limits parallel work so that analysis never starves the UI on an iPhone 13.
  private let queue: OperationQueue = {
    let q = OperationQueue()
    q.name = "screenbox.vision"
    q.maxConcurrentOperationCount = 2
    q.qualityOfService = .utility
    return q
  }()

  public func definition() -> ModuleDefinition {
    Name("ScreenBoxVision")

    // Result: { text: String, hash: String (64 hex chars), width: Int, height: Int }
    AsyncFunction("analyzeAsync") { (assetId: String, promise: Promise) in
      self.queue.addOperation {
        autoreleasepool {
          do {
            let result = try ScreenBoxAnalyzer.analyze(assetId: assetId)
            promise.resolve(result)
          } catch let error as Exception {
            promise.reject(error)
          } catch {
            promise.reject(VisionFailedException(error.localizedDescription))
          }
        }
      }
    }
  }
}

enum ScreenBoxAnalyzer {
  /// Longest side used for OCR. Large enough for small text, small enough for memory on iPhone 13.
  static let ocrMaxSide: CGFloat = 1800

  static func analyze(assetId: String) throws -> [String: Any] {
    let fetch = PHAsset.fetchAssets(withLocalIdentifiers: [assetId], options: nil)
    guard let asset = fetch.firstObject else { throw AssetNotFoundException(assetId) }

    let image = try loadImage(asset: asset, maxSide: ocrMaxSide)
    guard let cg = image.cgImage else { throw AssetImageUnavailableException(assetId) }

    let text = try recognizeText(cgImage: cg, orientation: cgOrientation(image.imageOrientation))
    let hash = differenceHash(cgImage: cg)

    return [
      "text": text,
      "hash": hash,
      "width": asset.pixelWidth,
      "height": asset.pixelHeight
    ]
  }

  private static func loadImage(asset: PHAsset, maxSide: CGFloat) throws -> UIImage {
    let options = PHImageRequestOptions()
    options.isSynchronous = true
    options.deliveryMode = .highQualityFormat
    options.resizeMode = .exact
    options.isNetworkAccessAllowed = false  // the app must work offline; iCloud-only photos are skipped
    options.version = .current

    let w = CGFloat(asset.pixelWidth), h = CGFloat(asset.pixelHeight)
    let scale = min(1, maxSide / max(w, h))
    let target = CGSize(width: max(1, (w * scale).rounded()), height: max(1, (h * scale).rounded()))

    var result: UIImage?
    PHImageManager.default().requestImage(for: asset, targetSize: target, contentMode: .aspectFit, options: options) { image, _ in
      result = image
    }
    guard let image = result else { throw AssetImageUnavailableException(asset.localIdentifier) }
    return image
  }

  private static func cgOrientation(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch o {
    case .up: return .up
    case .upMirrored: return .upMirrored
    case .down: return .down
    case .downMirrored: return .downMirrored
    case .left: return .left
    case .leftMirrored: return .leftMirrored
    case .right: return .right
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }

  private static func recognizeText(cgImage: CGImage, orientation: CGImagePropertyOrientation) throws -> String {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    if #available(iOS 16.0, *) {
      request.automaticallyDetectsLanguage = true
    }
    let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
    do {
      try handler.perform([request])
    } catch {
      throw VisionFailedException(error.localizedDescription)
    }
    let observations = request.results ?? []
    let lines = observations.compactMap { $0.topCandidates(1).first?.string }
    return lines.joined(separator: "\n")
  }

  /// 16x16 difference hash: 256 bits as 64 hex characters.
  /// Image is resampled to a 17x16 grayscale grid; each bit says whether a pixel is brighter than its right neighbour.
  static func differenceHash(cgImage: CGImage) -> String {
    let cols = 17, rows = 16
    var pixels = [UInt8](repeating: 0, count: cols * rows)
    let space = CGColorSpaceCreateDeviceGray()

    // The context keeps writing into this buffer while drawing, so the pointer must stay valid for the whole closure.
    let drawn: Bool = pixels.withUnsafeMutableBytes { raw in
      guard let ctx = CGContext(
        data: raw.baseAddress, width: cols, height: rows, bitsPerComponent: 8, bytesPerRow: cols,
        space: space, bitmapInfo: CGImageAlphaInfo.none.rawValue
      ) else { return false }
      ctx.interpolationQuality = .medium
      ctx.draw(cgImage, in: CGRect(x: 0, y: 0, width: cols, height: rows))
      return true
    }
    if !drawn { return String(repeating: "0", count: 64) }

    var bits = [UInt8](repeating: 0, count: 32)  // 256 bits
    var i = 0
    for y in 0..<rows {
      for x in 0..<(cols - 1) {
        if pixels[y * cols + x] > pixels[y * cols + x + 1] {
          bits[i / 8] |= UInt8(1 << (7 - (i % 8)))
        }
        i += 1
      }
    }
    return bits.map { String(format: "%02x", $0) }.joined()
  }
}
