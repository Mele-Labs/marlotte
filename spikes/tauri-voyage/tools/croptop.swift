import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
// croptop <png> <height px>: keeps the top <height> rows, in place.
let path = CommandLine.arguments[1], h = Int(CommandLine.arguments[2])!
let url = URL(fileURLWithPath: path) as CFURL
let src = CGImageSourceCreateWithURL(url, nil)!
let img = CGImageSourceCreateImageAtIndex(src, 0, nil)!
let out = img.cropping(to: CGRect(x: 0, y: 0, width: img.width, height: min(h, img.height)))!
let dst = CGImageDestinationCreateWithURL(url, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dst, out, nil)
CGImageDestinationFinalize(dst)
