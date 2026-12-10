#!/usr/bin/env python3
"""素材底层分析：有效画面、2fps 抽帧、OCR 烧录字幕 → 原话、静态叠加物、运动与清晰度。
用法：footage.py <video> <outDir> <ocrBin>；结果写 <outDir>/raw.json。"""
import sys, os, json, re, subprocess, difflib
from collections import Counter
import numpy as np
from PIL import Image

video, out, ocr_bin = sys.argv[1], sys.argv[2], sys.argv[3]
FPS = 2
os.makedirs(f'{out}/frames', exist_ok=True)

def sh(args):
    return subprocess.run(args, check=True, capture_output=True, text=True)

dur = float(sh(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video]).stdout)
W, H = [int(x) for x in sh(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', video]).stdout.strip().split(',')]

# 有效画面：在 5 个位置各取 4 秒做 cropdetect，取众数
crops = []
for k in range(5):
    t = dur * (k + 0.5) / 5
    r = subprocess.run(['ffmpeg', '-hide_banner', '-ss', str(t), '-t', '4', '-i', video, '-vf', 'cropdetect=limit=40:round=2:reset=0', '-f', 'null', '-'], capture_output=True, text=True)
    m = re.findall(r'crop=(\d+):(\d+):(\d+):(\d+)', r.stderr)
    if m: crops.append(m[-1])
cw, ch, cx, cy = [int(v) for v in Counter(crops).most_common(1)[0][0]] if crops else (W, H, 0, 0)
# 剪辑/评述剪辑的画面按 16:9 设计：横向素材收成 16:9（多出来的边裁掉，居中）。
# 竖屏素材在 cut/talk 校验时拦下，引导到场景演示模式；成片画幅由 aspect 决定，与此无关。
if cw / ch > 16 / 9:
    nw = int(ch * 16 / 9) // 2 * 2; cx += (cw - nw) // 2; cw = nw
else:
    nh = int(cw * 9 / 16) // 2 * 2; cy += (ch - nh) // 2; ch = nh

sh(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vf', f'fps={FPS},crop={cw}:{ch}:{cx}:{cy},scale=640:-2', '-q:v', '3', f'{out}/frames/%05d.jpg'])
files = sorted(os.listdir(f'{out}/frames'))
times = [round(i / FPS, 2) for i in range(len(files))]

# OCR
ocr = {}
p0 = subprocess.run([ocr_bin] + [f'{out}/frames/{f}' for f in files], capture_output=True, text=True, check=True)
for line in p0.stdout.splitlines():
    j = json.loads(line); ocr[os.path.basename(j['file'])] = j['items']

def is_sub(it):
    x, y, w, h = it['box']
    return y > 0.68 and abs(x + w / 2 - 0.5) < 0.2 and len(it['text']) >= 2

# 字幕带：首轮整帧 OCR 中底部居中文字框的范围；第二轮把这条带放大 3 倍单独 OCR（小字召回率高很多）
first = [it['box'] for f in files for it in ocr.get(f, []) if is_sub(it)]
band_ocr = {}
if first:
    a = np.array(first)
    by0 = max(0.0, float(np.percentile(a[:, 1], 5)) - 0.03); by1 = min(1.0, float(np.percentile(a[:, 1] + a[:, 3], 95)) + 0.03)
    bx0 = max(0.0, float(np.percentile(a[:, 0], 5)) - 0.12); bx1 = min(1.0, float(np.percentile(a[:, 0] + a[:, 2], 95)) + 0.12)
    os.makedirs(f'{out}/band', exist_ok=True)
    sh(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vf', f'fps={FPS},crop={cw}:{ch}:{cx}:{cy},crop=iw*{bx1-bx0:.4f}:ih*{by1-by0:.4f}:iw*{bx0:.4f}:ih*{by0:.4f},scale=iw*3:-2:flags=lanczos', f'{out}/band/%05d.png'])
    p = subprocess.run([ocr_bin] + [f'{out}/band/{f[:-4]}.png' for f in files], capture_output=True, text=True, check=True)
    for line in p.stdout.splitlines():
        j = json.loads(line)
        for it in j['items']:  # 换回整帧坐标
            x, y, w, h = it['box']; it['box'] = [bx0 + x * (bx1 - bx0), by0 + y * (by1 - by0), w * (bx1 - bx0), h * (by1 - by0)]
        band_ocr[os.path.basename(j['file'])[:-4] + '.jpg'] = [it for it in j['items'] if len(it['text']) >= 2]

# 原话：底部字幕带里的文字，相邻帧相似则合并。
# 双语字幕只取主语言那一行；直播同传常有“滚动行 + 定稿行”两行，优先居中的定稿行。
CJK = re.compile(r'[\u4e00-\u9fff]')
def cjk_ratio(t): return len(CJK.findall(t)) / max(1, len(re.sub(r'\s', '', t)))
pool_items = [it for f in files for it in (band_ocr.get(f) if band_ocr else [x for x in ocr.get(f, []) if is_sub(x)])]
zh = sum(len(CJK.findall(it['text'])) for it in pool_items) > 0.3 * sum(len(re.findall(r'[A-Za-z]', it['text'])) for it in pool_items)
def clean_line(t):
    if zh:  # 同一行里粘进来的英文同传残片
        t = re.sub(r"^[A-Za-z][A-Za-z ,.'\"-]{2,}(?=[\u4e00-\u9fff])", '', t)
        t = re.sub(r"(?<=[\u4e00-\u9fff。，！？”])\s*[A-Za-z][A-Za-z ]{3,}$", '', t)
    return t.strip()
def pick(subs):
    subs = [dict(it, text=clean_line(it['text'])) for it in subs]
    subs = [it for it in subs if len(it['text']) >= 2 and ((cjk_ratio(it['text']) >= 0.4) == zh)]
    if not subs: return None
    def score(it):
        x, y, w, h = it['box']; centered = abs(x + w / 2 - 0.5) < 0.12
        return it['conf'] * min(len(it['text']), 30) * (1.5 if centered else 1)
    return max(subs, key=score)
speech, cur = [], None
for f, t in zip(files, times):
    subs = band_ocr.get(f) if band_ocr else [it for it in ocr.get(f, []) if is_sub(it)]
    best = pick(subs)
    txt = best['text'] if best else ''
    if cur and txt and difflib.SequenceMatcher(None, cur['texts'][-1], txt).ratio() > 0.55:
        cur['texts'].append(txt); cur['conf'] = max(cur['conf'], best['conf']); cur['t1'] = t + 1 / FPS; continue
    if cur: speech.append(cur); cur = None
    if txt: cur = {'t0': t, 't1': t + 1 / FPS, 'texts': [txt], 'conf': best['conf']}
if cur: speech.append(cur)
speech = [{'t0': s['t0'], 't1': round(s['t1'], 2), 'text': Counter(s['texts']).most_common(1)[0][0]} for s in speech if (s['t1'] - s['t0'] >= 0.9 or len(s['texts']) >= 2) and s['conf'] >= 0.45]  # 低置信多为场景里的标牌文字
# 去重：滚动字幕会把同一句再显示一遍，12 秒内高度相似的合并进前一句
dedup = []
for s in speech:
    prev = next((d for d in reversed(dedup) if s['t0'] - d['t1'] < 12 and (difflib.SequenceMatcher(None, d['text'], s['text']).ratio() > 0.8 or s['text'] in d['text'])), None)
    if prev: prev['t1'] = max(prev['t1'], s['t1']); prev['text'] = max(prev['text'], s['text'], key=len)
    else: dedup.append(s)
speech = [dict(s, id=f'q{i + 1:03d}') for i, s in enumerate(dedup)]

# 字幕带：所有原话框的并集（取分位数，去离群）
sub_boxes = [it['box'] for f in files for it in (band_ocr.get(f) if band_ocr else [x for x in ocr.get(f, []) if is_sub(x)])]
subs_band = None
if sub_boxes:
    a = np.array(sub_boxes)
    subs_band = [round(float(np.percentile(a[:, 0], 3)), 3), round(float(np.percentile(a[:, 1], 3)), 3),
                 round(float(np.percentile(a[:, 0] + a[:, 2], 97) - np.percentile(a[:, 0], 3)), 3),
                 round(float(np.percentile(a[:, 1] + a[:, 3], 97) - np.percentile(a[:, 1], 3)), 3)]

# 静态叠加物（水印等）：非字幕、在 ≥30% 帧中出现在相近位置
cells = Counter()
for f in files:
    seen = set()
    for it in ocr.get(f, []):
        if is_sub(it): continue
        x, y, w, h = it['box']; key = (round(x * 10), round(y * 10))
        if key not in seen: cells[key] += 1; seen.add(key)
overlays = []
for (gx, gy), n in cells.items():
    if n >= 0.3 * len(files):
        bs = [it['box'] for f in files for it in ocr.get(f, []) if not is_sub(it) and (round(it['box'][0] * 10), round(it['box'][1] * 10)) == (gx, gy)]
        a = np.array(bs); overlays.append({'kind': 'watermark', 'box': [round(float(v), 3) for v in np.median(a, 0)], 'frames': n})

# 运动与清晰度
g_prev, motion, sharp = None, [], []
for f in files:
    g = np.asarray(Image.open(f'{out}/frames/{f}').convert('L').resize((160, 90)), dtype=np.float32)
    motion.append(0.0 if g_prev is None else round(float(np.abs(g - g_prev).mean() / 255), 4)); g_prev = g
    lap = g[1:-1, 1:-1] * 4 - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]
    sharp.append(round(float(lap.var()), 1))

# 非实拍帧（录屏/界面）：OCR 文字块很多
ui = [t for f, t in zip(files, times) if len([it for it in ocr.get(f, []) if not is_sub(it)]) >= 6]

# 每帧：人（最大的人体框、人脸框）与画面里的文字（非字幕，置信度 ≥0.5），供景别判断、打光、文字避让
pdata = {}
for line in p0.stdout.splitlines():
    j = json.loads(line); pdata[os.path.basename(j['file'])] = j
def big(bs): return max(bs, key=lambda b: b[2] * b[3]) if bs else None
person = [[round(v, 3) for v in big(pdata.get(f, {}).get('people', []))] if big(pdata.get(f, {}).get('people', [])) else None for f in files]
face = [[round(v, 3) for v in big(pdata.get(f, {}).get('faces', []))] if big(pdata.get(f, {}).get('faces', [])) else None for f in files]
texts = [[{'text': it['text'], 'box': [round(v, 3) for v in it['box']]} for it in ocr.get(f, []) if not is_sub(it) and it['conf'] >= 0.5 and len(it['text']) >= 2] for f in files]
lum = [round(float(np.asarray(Image.open(f'{out}/frames/{f}').convert('L').resize((64, 36))).mean() / 255), 3) for f in files]

# 镜头切换：ffmpeg 场景检测（低分辨率），间隔 <1.2 秒的合并
r = subprocess.run(['ffmpeg', '-hide_banner', '-i', video, '-an', '-vf', f"crop={cw}:{ch}:{cx}:{cy},scale=320:-2,select='gt(scene,0.3)',metadata=print:file=-", '-f', 'null', '-'], capture_output=True, text=True)
cuts = [float(x) for x in re.findall(r'pts_time:([0-9.]+)', r.stdout)]
merged = []
for c in cuts:
    if not merged or c - merged[-1] >= 1.2: merged.append(round(c, 2))
cuts = merged

json.dump({'src': video, 'duration': round(dur, 3), 'size': [W, H], 'crop': [cw, ch, cx, cy], 'fps': FPS, 'times': times,
           'frames': files, 'speech': speech, 'subsBand': subs_band, 'overlays': overlays, 'motion': motion, 'sharp': sharp, 'uiFrames': ui, 'person': person, 'face': face, 'texts': texts, 'lum': lum, 'cuts': cuts},
          open(f'{out}/raw.json', 'w'), ensure_ascii=False)
print(json.dumps({'duration': dur, 'crop': [cw, ch, cx, cy], 'frames': len(files), 'speech': len(speech), 'overlays': len(overlays), 'uiFrames': len(ui)}, ensure_ascii=False))
