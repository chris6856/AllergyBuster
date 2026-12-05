import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

/// Apps built with the iOS 27 SDK must use the UIScene lifecycle (iOS
/// otherwise stops them at launch: UIApplicationEvaluateRuntimeIssueFor-
/// NoSceneLifecycleAdoption). The app delegate creates React Native once;
/// the scene delegate below creates the window and starts React Native in it.
/// The scene is declared in Info.plist (UIApplicationSceneManifest).
@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  /// Set by SceneDelegate; kept because some libraries still read
  /// UIApplication.shared.delegate.window.
  var window: UIWindow?
  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory
    return true
  }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let factory = (UIApplication.shared.delegate as? AppDelegate)?.reactNativeFactory else {
      return
    }
    let window = UIWindow(windowScene: windowScene)
    self.window = window
    (UIApplication.shared.delegate as? AppDelegate)?.window = window
    factory.startReactNative(
      withModuleName: "AllergyBusterApp",
      in: window,
      launchOptions: nil
    )
    window.makeKeyAndVisible()
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
