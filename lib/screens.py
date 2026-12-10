#!/usr/bin/env python3
"""操作录屏分析：逐 0.1 秒测画面运动（静止 / 滑动 / 局部变化 / 整屏跳转），每秒 OCR 屏幕文字，出总览图。
用法：screens.py <video> <recId> <outDir> <ocrBin>；结果写 <outDir>/<recId>.json，总览图 <outDir>/<recId>-sheetNN.jpg。
所有框都是 0-1 归一化 [x,y,w,h]，相对录屏原始画面。"""
import sys, os, json, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont

video, rid, out, ocr_bin = sys.argv[1:5]
STEP = 10  # 每秒采样次数
os.makedirs(out, exist_ok=True)

def sh(args, **kw):
    return subprocess.run(args, check=True, capture_output=True, **kw)

info = json.loads(sh(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', video]).stdout)
W, H = info['streams'][0]['width'], info['streams'][0]['height']
dur = float(info['format']['duration'])
# 运动采样用小图：长边 160
sw, shh = (round(160 * W / H / 2) * 2, 160) if H >= W else (160, round(160 * H / W / 2) * 2)
raw = sh(['ffmpeg', '-v', 'error', '-i', video, '-vf', f'fps={STEP},scale={sw}:{shh}:flags=area,format=gray', '-f', 'rawvideo', '-']).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, shh, sw).astype(np.float32)
n = len(fr)
top = int(shh * 0.05)          # 状态栏（时钟会跳）不算
band = (int(shh * 0.10), int(shh * 0.88))  # 判断滑动用中段（顶栏、底部 tab 栏不跟着滑）

steps = []
for i in range(n - 1):
    a, b = fr[i, top:], fr[i + 1, top:]
    diff = np.abs(a - b)
    d = float(diff.mean())
    kind, box, shift = 'still', None, 0
    if d >= 0.35:
        m = diff > 18
        ys, xs = np.nonzero(m)
        if len(xs):
            x0, x1, y0, y1 = xs.min() / sw, (xs.max() + 1) / sw, (ys.min() + top) / shh, (ys.max() + 1 + top) / shh
            box = [round(x0, 3), round(y0, 3), round(x1 - x0, 3), round(y1 - y0, 3)]
        A, B = fr[i, band[0]:band[1]], fr[i + 1, band[0]:band[1]]
        e0 = float(np.abs(A - B).mean())
        best, bk = e0, 0
        for k in range(-14, 15):
            if k == 0: continue
            if k > 0: e = float(np.abs(A[k:] - B[:-k]).mean())
            else: e = float(np.abs(A[:k] - B[-k:]).mean())
            if e < best: best, bk = e, k
        area = (box[2] * box[3]) if box else 0
        if bk != 0 and best < 0.55 * e0 and e0 > 0.8: kind, shift = 'scroll', bk   # 内容上移 k>0 = 手指上滑（往下看）
        elif area > 0.45 and d > 5: kind = 'page'
        else: kind = 'local'
    steps.append({'t': round(i / STEP, 2), 'd': round(d, 2), 'kind': kind, 'box': box, 'shift': shift})

# 合并成段：静止 / 操作（滑动、跳转、局部变化）。操作段之间 <0.3 秒的静止并入操作段。
segs = []
for s in steps:
    k = 'still' if s['kind'] == 'still' else 'act'
    if segs and segs[-1]['k'] == k: segs[-1]['steps'].append(s)
    else: segs.append({'k': k, 'steps': [s]})
merged = []
for g in segs:
    if merged and g['k'] == 'still' and len(g['steps']) < 3 and merged[-1]['k'] == 'act':
        merged[-1]['steps'] += g['steps']; continue
    if merged and merged[-1]['k'] == g['k']: merged[-1]['steps'] += g['steps']; continue
    merged.append(g)

def union(boxes):
    bs = [b for b in boxes if b]
    if not bs: return None
    x0 = min(b[0] for b in bs); y0 = min(b[1] for b in bs); x1 = max(b[0] + b[2] for b in bs); y1 = max(b[1] + b[3] for b in bs)
    return [round(x0, 3), round(y0, 3), round(x1 - x0, 3), round(y1 - y0, 3)]

events, spans = [], []
for g in merged:
    t0 = g['steps'][0]['t']; t1 = round(g['steps'][-1]['t'] + 1 / STEP, 2)
    if g['k'] == 'still':
        spans.append({'t0': t0, 't1': t1, 'kind': 'still'}); continue
    ks = [s['kind'] for s in g['steps'] if s['kind'] != 'still']
    if 'page' in ks: kind = 'page'
    elif ks.count('scroll') >= max(2, len(ks) * 0.4): kind = 'scroll'
    else: kind = 'local'
    ev = {'id': f'{rid}e{len(events) + 1:02d}', 't0': t0, 't1': t1, 'kind': kind, 'box': union([s['box'] for s in g['steps']])}
    if kind == 'scroll':
        tot = sum(s['shift'] for s in g['steps'] if s['kind'] == 'scroll')
        ev['dir'] = 'up' if tot > 0 else 'down'   # up：手指上滑，内容往上走（往下看）
    if kind == 'page':
        # 跳转时刻：第一个整屏变化的采样点（点击发生在它之前 0.1–0.3 秒）
        ev['at'] = next(s['t'] for s in g['steps'] if s['kind'] == 'page')
    events.append(ev); spans.append({'t0': t0, 't1': t1, 'kind': kind, 'event': ev['id']})

# 每秒 OCR（原分辨率）
fdir = os.path.join(out, f'{rid}-frames'); os.makedirs(fdir, exist_ok=True)
sh(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vf', 'fps=1', '-q:v', '2', os.path.join(fdir, '%04d.jpg')])
files = sorted(f for f in os.listdir(fdir) if f.endswith('.jpg'))
texts = {}
p = subprocess.run([ocr_bin] + [os.path.join(fdir, f) for f in files], capture_output=True, text=True, check=True)
for line in p.stdout.splitlines():
    j = json.loads(line)
    sec = int(os.path.basename(j['file'])[:-4]) - 1   # fps=1 第 k 帧 ≈ 第 k-1 秒
    items = [{'text': it['text'], 'box': [round(v, 3) for v in it['box']]} for it in j['items'] if it['conf'] >= 0.3 and it['box'][1] + it['box'][3] > 0.04]
    texts[str(sec)] = items

# 总览图：每秒一格，左上角标秒数；每张 12 列 × 4 行
cw = 150; chh = round(cw * H / W)
try: font = ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc', 18)
except Exception: font = ImageFont.load_default()
sheets = []
per = 48
for si in range(0, len(files), per):
    chunk = files[si:si + per]
    rows = (len(chunk) + 11) // 12
    im = Image.new('RGB', (cw * 12, (chh + 4) * rows), (0, 0, 0))
    dr = ImageDraw.Draw(im)
    for k, f in enumerate(chunk):
        t = si + k
        th = Image.open(os.path.join(fdir, f)).convert('RGB').resize((cw, chh))
        x, y = (k % 12) * cw, (k // 12) * (chh + 4)
        im.paste(th, (x, y))
        dr.rectangle([x, y, x + 58, y + 22], fill=(0, 0, 0))
        dr.text((x + 4, y + 1), f'{t}s', fill=(255, 220, 90), font=font)
    name = f'{rid}-sheet{si // per + 1:02d}.jpg'
    im.save(os.path.join(out, name), quality=82); sheets.append(name)

# 有效画面：随时间有变化的区域（录屏窗口的标题栏、外圈黑边/桌面不变，不要）
stack = []
for f in files[::max(1, len(files) // 60)]:
    stack.append(np.asarray(Image.open(os.path.join(fdir, f)).convert('L'), dtype=np.int16))
st = np.stack(stack); rng = st.max(0) - st.min(0)
act = rng > 14
rows = act.mean(1) > 0.2; cols = act.mean(0) > 0.2
if rows.any() and cols.any() and len(stack) > 3:
    y0, y1 = np.nonzero(rows)[0][[0, -1]]; x0, x1 = np.nonzero(cols)[0][[0, -1]]
    screen = [round(x0 / W, 4), round(y0 / H, 4), round((x1 + 1 - x0) / W, 4), round((y1 + 1 - y0) / H, 4)]
else:
    screen = [0, 0, 1, 1]

res = {'id': rid, 'width': W, 'height': H, 'screen': screen, 'duration': round(dur, 3), 'step': 1 / STEP,
       'motion': [s['d'] for s in steps], 'boxes': [s['box'] for s in steps],
       'events': events, 'spans': spans, 'texts': texts, 'sheets': sheets}
json.dump(res, open(os.path.join(out, f'{rid}.json'), 'w'), ensure_ascii=False)
print(json.dumps({'id': rid, 'duration': dur, 'events': len(events), 'sheets': sheets}))
