# 작은 픽셀 그림 도구: 재질 칸을 채우고, 위·왼쪽은 밝게, 아래·오른쪽은 어둡게, 바깥은 검은 테두리
from PIL import Image
import math

class Pic:
    def __init__(s, w, h):
        s.w, s.h = w, h
        s.m = [[None]*w for _ in range(h)]   # 재질 이름
        s.over = {}  # (x,y) -> 색 (점 찍기)
        s.order = {}  # 재질이 처음 쓰인 차례 (뒤에 쓰인 것이 앞)
    def _o(s, mat):
        if mat is not None and mat not in s.order: s.order[mat] = len(s.order)
    def put(s, x, y, mat):
        s._o(mat)
        x, y = int(round(x)), int(round(y))
        if 0 <= x < s.w and 0 <= y < s.h: s.m[y][x] = mat
    def ell(s, cx, cy, rx, ry, mat):
        s._o(mat)
        for y in range(s.h):
            for x in range(s.w):
                if ((x+0.5-cx)/rx)**2 + ((y+0.5-cy)/ry)**2 <= 1: s.m[y][x] = mat
    def rect(s, x0, y0, x1, y1, mat):
        s._o(mat)
        for y in range(max(0,int(y0)), min(s.h,int(y1))):
            for x in range(max(0,int(x0)), min(s.w,int(x1))): s.m[y][x] = mat
    def poly(s, pts, mat):
        s._o(mat)
        n = len(pts)
        for y in range(s.h):
            for x in range(s.w):
                px, py = x+0.5, y+0.5; ins = False
                j = n-1
                for i in range(n):
                    xi, yi = pts[i]; xj, yj = pts[j]
                    if (yi > py) != (yj > py) and px < (xj-xi)*(py-yi)/(yj-yi+1e-9)+xi: ins = not ins
                    j = i
                if ins: s.m[y][x] = mat
    def line(s, x0, y0, x1, y1, mat, w=1):
        n = int(max(abs(x1-x0), abs(y1-y0))*2)+1
        for i in range(n+1):
            t = i/n; x = x0+(x1-x0)*t; y = y0+(y1-y0)*t
            for dy in range(w):
                for dx in range(w): s.put(x+dx-(w-1)/2, y+dy-(w-1)/2, mat)
    def dot(s, x, y, col):
        s.over[(int(x), int(y))] = col
    def render(s, pal, outline=(24,14,20,255), shade=True, sep=True):
        im = Image.new('RGBA', (s.w, s.h), (0,0,0,0))
        px = im.load()
        g = lambda x, y: s.m[y][x] if 0 <= x < s.w and 0 <= y < s.h else None
        for y in range(s.h):
            for x in range(s.w):
                m = g(x, y)
                if m is None: continue
                c = pal[m.split(':')[0]]
                if sep:
                    # 앞에 놓인 다른 조각과 닿은 곳은 어둡게 끊어 조각이 붙어 보이지 않게
                    if any(g(x+dx, y+dy) not in (None, m) and s.order.get(g(x+dx, y+dy), 0) > s.order.get(m, 0) for dx, dy in ((1,0),(-1,0),(0,1),(0,-1))):
                        px[x, y] = outline if not isinstance(c[0], int) else c
                        continue
                if isinstance(c, tuple) and len(c) == 4 and isinstance(c[0], int):
                    px[x, y] = c; continue
                dark, mid, light = c[0], c[1], c[2]
                col = mid
                if shade:
                    if g(x, y+1) != m or g(x+1, y) != m or g(x, y+2) != m and g(x+1,y+1) != m: col = dark
                    elif g(x, y-1) != m or g(x-1, y) != m: col = light
                px[x, y] = col
        # 바깥 테두리
        for y in range(s.h):
            for x in range(s.w):
                if g(x, y) is not None: continue
                if any(g(x+dx, y+dy) is not None for dx, dy in ((1,0),(-1,0),(0,1),(0,-1))): px[x, y] = outline
        for (x, y), c in s.over.items():
            if 0 <= x < s.w and 0 <= y < s.h: px[x, y] = c
        return im

def hexc(h, a=255):
    h = h.lstrip('#'); return (int(h[0:2],16), int(h[2:4],16), int(h[4:6],16), a)
def tri(a, b, c): return (hexc(a), hexc(b), hexc(c))
