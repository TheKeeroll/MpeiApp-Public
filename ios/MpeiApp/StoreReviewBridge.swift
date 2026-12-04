import React
import StoreKit
import UIKit

@objc(MpeiStoreReview)
final class StoreReviewBridge: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(requestReview:rejecter:)
  func requestReview(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter _: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async {
      guard let scene = UIApplication.shared.connectedScenes
        .compactMap({ $0 as? UIWindowScene })
        .first(where: { $0.activationState == .foregroundActive && $0.keyWindow != nil }),
        let controller = scene.keyWindow?.rootViewController,
        controller.presentedViewController == nil
      else {
        resolve(false)
        return
      }

      if #available(iOS 16.0, *) {
        AppStore.requestReview(in: scene)
      } else {
        SKStoreReviewController.requestReview(in: scene)
      }
      resolve(true)
    }
  }
}
