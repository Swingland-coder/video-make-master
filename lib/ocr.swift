// 本机 OCR（macOS Vision）。用法：ocr <img...>；每张图输出一行 JSON：
// {"file":..., "items":[{"text":..., "conf":0.9, "box":[x,y,w,h]}], "people":[[x,y,w,h]], "faces":[[x,y,w,h]]}
// box 为 0-1、左上角原点。people 是人体框，faces 是人脸框（用于判断景别、给讲者打光、文字避让）。
import Foundation
import Vision
import AppKit

setvbuf(stdout, nil, _IOLBF, 0)
for path in CommandLine.arguments.dropFirst() {
  var items: [[String: Any]] = []
  var people: [[Double]] = [], faces: [[Double]] = []
  if let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) {
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.recognitionLanguages = ["zh-Hans", "en-US"]
    req.usesLanguageCorrection = true
    let body = VNDetectHumanRectanglesRequest(); body.upperBodyOnly = false
    let face = VNDetectFaceRectanglesRequest()
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req, body, face])
    let flip = { (b: CGRect) -> [Double] in [Double(b.minX), Double(1 - b.maxY), Double(b.width), Double(b.height)] }
    people = (body.results ?? []).map { flip($0.boundingBox) }
    faces = (face.results ?? []).map { flip($0.boundingBox) }
    for o in req.results ?? [] {
      guard let c = o.topCandidates(1).first else { continue }
      let b = o.boundingBox
      items.append(["text": c.string, "conf": Double(c.confidence),
                    "box": [Double(b.minX), Double(1 - b.maxY), Double(b.width), Double(b.height)]])
    }
  }
  let line: [String: Any] = ["file": path, "items": items, "people": people, "faces": faces]
  if let d = try? JSONSerialization.data(withJSONObject: line), let s = String(data: d, encoding: .utf8) { print(s) }
}
