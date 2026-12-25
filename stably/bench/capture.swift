// Takes screenshots of a window, including what Core Animation does to it, together with the time that each one shows.
// Build: swiftc -O capture.swift -o capture. Run: capture <window id>. For each path read from stdin it saves raw BGRA
// pixels there and prints "<width> <height> <time shown in milliseconds since 1970>".
import Foundation
import ScreenCaptureKit

func seconds(_ machTime: UInt64) -> Double {
  var info = mach_timebase_info_data_t()
  mach_timebase_info(&info)
  return Double(machTime) * Double(info.numer) / Double(info.denom) / 1e9
}

@main
struct Capture {
  static func main() async throws {
    // Without a connection to the window server ScreenCaptureKit aborts.
    _ = CGMainDisplayID()
    let id = CGWindowID(CommandLine.arguments[1])!
    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
    let window = content.windows.first { $0.windowID == id }!
    let filter = SCContentFilter(desktopIndependentWindow: window)
    let configuration = SCStreamConfiguration()
    configuration.width = Int(filter.contentRect.width * CGFloat(filter.pointPixelScale))
    configuration.height = Int(filter.contentRect.height * CGFloat(filter.pointPixelScale))
    configuration.pixelFormat = kCVPixelFormatType_32BGRA
    configuration.showsCursor = false
    configuration.ignoreShadowsSingleWindow = true
    print("ready")
    fflush(stdout)
    while let path = readLine() {
      let sample = try await SCScreenshotManager.captureSampleBuffer(contentFilter: filter, configuration: configuration)
      let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]]
      let shown = (attachments?.first?[.displayTime] as? UInt64).map(seconds)
        ?? CMSampleBufferGetPresentationTimeStamp(sample).seconds
      let buffer = CMSampleBufferGetImageBuffer(sample)!
      CVPixelBufferLockBaseAddress(buffer, .readOnly)
      let (width, height) = (CVPixelBufferGetWidth(buffer), CVPixelBufferGetHeight(buffer))
      var pixels = Data(capacity: width * height * 4)
      for y in 0..<height {
        pixels.append(
          Data(bytes: CVPixelBufferGetBaseAddress(buffer)! + y * CVPixelBufferGetBytesPerRow(buffer), count: width * 4))
      }
      CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
      try pixels.write(to: URL(fileURLWithPath: path))
      let now = seconds(mach_absolute_time())
      print(width, height, (Date().timeIntervalSince1970 - (now - shown)) * 1000)
      fflush(stdout)
    }
  }
}
