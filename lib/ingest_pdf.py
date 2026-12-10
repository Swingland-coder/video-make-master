#!/usr/bin/env python3
"""PDF -> 正文文本 + 配图裁切。用法：ingest_pdf.py <source.pdf> <outDir>
文本用 pdfplumber 按页抽取；图片按 pdfplumber 的图片框，从 2x 渲染页面上裁切（兼容各种编码）。
输出 outDir/source.txt 与 outDir/media/p{页}-{序}.jpg，并打印 JSON 清单。"""
import sys, os, json, logging, unicodedata
logging.disable(logging.WARNING)
import pdfplumber
import pypdfium2 as pdfium

src, out = sys.argv[1], sys.argv[2]
media = os.path.join(out, 'media'); os.makedirs(media, exist_ok=True)
SCALE = 2.0
doc = pdfium.PdfDocument(src)
items, texts = [], []
with pdfplumber.open(src) as pdf:
    for pi, page in enumerate(pdf.pages):
        texts.append(unicodedata.normalize('NFKC', page.extract_text() or ''))
        imgs = [im for im in page.images if (im['x1'] - im['x0']) >= 120 and (im['bottom'] - im['top']) >= 80]
        if not imgs: continue
        bmp = doc[pi].render(scale=SCALE).to_pil().convert('RGB')
        for k, im in enumerate(imgs):
            box = [max(0, im['x0']), max(0, im['top']), min(page.width, im['x1']), min(page.height, im['bottom'])]
            if box[2] - box[0] < 120 or box[3] - box[1] < 80: continue
            crop = bmp.crop(tuple(int(v * SCALE) for v in box))
            name = f'p{pi + 1}-{k + 1}.jpg'
            crop.save(os.path.join(media, name), quality=92)
            items.append({'file': f'media/{name}', 'page': pi + 1, 'width': crop.width, 'height': crop.height})
with open(os.path.join(out, 'source.txt'), 'w') as f:
    f.write('\n\n'.join(texts))
print(json.dumps({'pages': len(texts), 'images': items}, ensure_ascii=False))
