import Foundation
import AVFoundation
let url = URL(fileURLWithPath: CommandLine.arguments[1])
let a = AVURLAsset(url: url)
let t = a.tracks(withMediaType: .video).first!
print("size:", t.naturalSize, "fps:", t.nominalFrameRate, "dur:", CMTimeGetSeconds(a.duration))
