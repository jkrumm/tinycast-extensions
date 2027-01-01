// Renders an SVG through macOS' own decoder (`NSImage(data:)`, CoreSVG) — the
// same one Tinycast uses. Used by scripts/chart-previews.ts `--coresvg`, which
// has already replaced the `raycast-*` names with the theme's colours; the
// theme argument only picks the background.
//
//   coresvg-render <in.svg> <dark|light> <out.png> [scale]
import AppKit

let args = CommandLine.arguments
guard args.count >= 4 else {
    FileHandle.standardError.write(Data("usage: coresvg-render <in.svg> <dark|light> <out.png> [scale]\n".utf8))
    exit(2)
}
let dark = args[2] == "dark"
let scale = args.count > 4 ? CGFloat(Double(args[4]) ?? 2) : 2

let source = try Data(contentsOf: URL(fileURLWithPath: args[1]))
guard let image = NSImage(data: source) else {
    FileHandle.standardError.write(Data("NSImage could not decode the SVG\n".utf8))
    exit(1)
}
let width = Int(image.size.width * scale)
let height = Int(image.size.height * scale)
guard
    let bitmap = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8,
        samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0
    )
else { exit(1) }

NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
(dark ? NSColor(red: 0.118, green: 0.118, blue: 0.118, alpha: 1) : NSColor.white).setFill()
NSRect(x: 0, y: 0, width: width, height: height).fill()
image.draw(in: NSRect(x: 0, y: 0, width: width, height: height))
NSGraphicsContext.restoreGraphicsState()

guard let png = bitmap.representation(using: .png, properties: [:]) else { exit(1) }
try png.write(to: URL(fileURLWithPath: args[3]))
