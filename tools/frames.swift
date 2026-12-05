import Foundation
import AVFoundation
import AppKit

let args = CommandLine.arguments
let path = args[1]
let outDir = args[2]
let step = args.count > 3 ? Double(args[3])! : 1.5
let url = URL(fileURLWithPath: path)
let asset = AVURLAsset(url: url)
let dur = CMTimeGetSeconds(asset.duration)
print("duration: \(dur)")
let gen = AVAssetImageGenerator(asset: asset)
gen.appliesPreferredTrackTransform = true
gen.maximumSize = CGSize(width: 1080, height: 2316)
gen.requestedTimeToleranceBefore = .zero
gen.requestedTimeToleranceAfter = CMTime(seconds: 0.1, preferredTimescale: 600)

var t = 0.0
var n = 0
while t < dur {
    let time = CMTime(seconds: t, preferredTimescale: 600)
    do {
        let cg = try gen.copyCGImage(at: time, actualTime: nil)
        let rep = NSBitmapImageRep(cgImage: cg)
        if let data = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.62]) {
            let name = String(format: "f%03d.jpg", n)
            try data.write(to: URL(fileURLWithPath: outDir + "/" + name))
            n += 1
        }
    } catch {
        print("err at \(t): \(error)")
    }
    t += step
}
print("frames: \(n)")
