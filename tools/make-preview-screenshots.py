#!/usr/bin/env python3
"""Render non-submission preview images in previews/ from real engine data.

The build environment has no Chromium/Playwright, so these are locally
rendered previews that mirror the app UI and use genuine duel data
(seed/hash/scores come from game/botarena-core.js via Node).
These are not submission screenshots and must never overwrite them.
Real captures live in screenshots/ (see shots.json for the deep links).
"""
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "previews"
OUT.mkdir(exist_ok=True)

node_code = """
const BA = require('./game/botarena-core.js');
const duel = BA.playDuel('arena-7', 'taktik-2', 'sprint');
const league = BA.leaderboard('league-1');
const cmp = BA.compareVersions('versions-1', 'taktik-1', 'taktik-2',
  ['sprint', 'marge', 'zufall-fix']);
const label = id => BA.botLabel(BA.botById(id));
console.log(JSON.stringify({ duel, league, cmp,
  labels: Object.fromEntries(BA.BOTS.map(b => [b.id, BA.botLabel(b)])) }));
"""
data = json.loads(subprocess.check_output(
    ["node", "-e", node_code], cwd=ROOT, text=True))
duel, league, cmp_, labels = data["duel"], data["league"], data["cmp"], data["labels"]

W, H = 1280, 800
BG, PANEL, LINE = (13, 16, 32), (23, 27, 49), (44, 50, 96)
INK, MUTED, ACCENT, TEAL, GOOD = (238, 240, 255), (167, 173, 214), (255, 179, 71), (77, 208, 196), (126, 224, 138)
F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FM = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"


def font(size, bold=False, mono=False):
    return ImageFont.truetype(FM if mono else (FB if bold else F), size)


def base(title, active_tab):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.text((48, 34), "Bot", font=font(44, True), fill=INK)
    d.text((48 + d.textlength("Bot", font=font(44, True)), 34), "Arena",
           font=font(44, True), fill=ACCENT)
    d.text((300, 52), "Sealed-bid delivery orders - deterministic duels",
           font=font(19), fill=MUTED)
    tabs = ["Arena", "Replay", "Leaderboard", "Version comparison", "Developer"]
    x = 48
    for t in tabs:
        w = d.textlength(t, font=font(19, t == active_tab)) + 36
        fill = ACCENT if t == active_tab else PANEL
        d.rounded_rectangle([x, 104, x + w, 146], 21, fill=fill, outline=LINE)
        d.text((x + 18, 113), t, font=font(19, t == active_tab),
               fill=(35, 22, 0) if t == active_tab else MUTED)
        x += w + 12
    d.rounded_rectangle([48, 170, W - 48, H - 44], 18, fill=PANEL, outline=LINE)
    d.text((78, 192), title, font=font(27, True), fill=INK)
    return img, d


def centre(d, cx, y, text, f, fill):
    d.text((cx - d.textlength(text, font=f) / 2, y), text, font=f, fill=fill)


def duel_image(filename, screen, step=12):
    img, d = base(screen + "  -  " + labels[duel["botA"]] + " vs " + labels[duel["botB"]], screen)
    leg = duel["legs"][0]
    rnd = leg["rounds"][step - 1]
    d.text((78, 240), f"Seed  {duel['seed']}", font=font(21, mono=True), fill=INK)
    d.text((420, 240), f"Duel log hash  {duel['hash']}", font=font(21, mono=True), fill=TEAL)
    o = rnd["order"]
    centre(d, W // 2, 292,
           f"Leg 1 - Order {step} / 30 - needs {o['size']} capacity - price cap {o['cap']} - cost {o['cost']}",
           font(23, True), INK)
    centre(d, W // 2, 330, rnd["reason"], font(19), MUTED)
    for i, bot_id in enumerate([leg["seatA"], leg["seatB"]]):
        x0 = 110 + i * 560
        winner = rnd["winner"] == bot_id
        d.rounded_rectangle([x0, 385, x0 + 500, 665], 16, fill=(11, 14, 30),
                            outline=GOOD if winner else LINE, width=3 if winner else 1)
        cx = x0 + 250
        centre(d, cx, 405, "SEAT " + ("A - TIE PRIORITY" if i == 0 else "B"), font(16), MUTED)
        centre(d, cx, 435, labels[bot_id], font(30, True), INK)
        centre(d, cx, 480, str(rnd["scoreAfter"][bot_id]), font(58, True), ACCENT)
        bid = rnd["bids"][bot_id]
        bid_text = "pass" if bid is None else f"bid {bid}" + (f" - profit +{rnd['profit']}" if winner else "")
        centre(d, cx, 560, bid_text, font(22), GOOD if winner else INK)
        cap = rnd["capacityAfter"][bot_id]
        d.rounded_rectangle([x0 + 60, 605, x0 + 440, 621], 8, fill=(35, 40, 80))
        d.rounded_rectangle([x0 + 60, 605, x0 + 60 + 380 * cap / 24, 621], 8, fill=TEAL)
        centre(d, cx, 628, f"capacity left: {cap} / 24", font(17), MUTED)
    centre(d, W // 2, 505, "VS", font(30, True), MUTED)
    centre(d, W // 2, 692, f"Order {step} / 60  (leg 1)", font(18), MUTED)
    img.save(OUT / filename)
    print("wrote", filename)


def leaderboard_image():
    img, d = base("Leaderboard - round-robin, both seatings", "Leaderboard")
    d.text((78, 240), f"League seed  {league['seed']}   -   {len(league['matches'])} matches   -   win 3 pts, draw 1 pt",
           font=font(20), fill=MUTED)
    cols = [("#", 90), ("Bot", 170), ("Played", 520), ("W", 650), ("D", 720),
            ("L", 790), ("League points", 870), ("Average score", 1060)]
    y = 300
    for name, x in cols:
        d.text((x, y), name, font=font(18, True), fill=MUTED)
    y += 16
    d.line([78, y + 30, W - 78, y + 30], fill=LINE, width=2)
    for i, r in enumerate(league["rows"]):
        y += 62
        colour = ACCENT if i == 0 else INK
        vals = [str(i + 1), r["label"], str(r["played"]), str(r["wins"]), str(r["draws"]),
                str(r["losses"]), str(r["points"]), f"{r['averageScore']:.2f}"]
        for (_, x), v in zip(cols, vals):
            d.text((x, y), v, font=font(23, i == 0), fill=colour)
    img.save(OUT / "03-leaderboard.png")
    print("wrote 03-leaderboard.png")


def versions_image():
    img, d = base("Version comparison - Taktik v1.0 (X) vs Taktik v2.0 (Y)", "Version comparison")
    opps = ", ".join(labels[o] for o in cmp_["opponents"])
    d.text((78, 240), f"Same 3 opponents ({opps}), same seeds - seed {cmp_['seed']}",
           font=font(20), fill=MUTED)
    cols = [("Version", 90), ("W", 470), ("D", 540), ("L", 610), ("Points", 690),
            ("Score for", 830), ("Score against", 1000)]
    y = 295
    for name, x in cols:
        d.text((x, y), name, font=font(18, True), fill=MUTED)
    for name, s in [("Taktik v1.0 (X)", cmp_["x"]), ("Taktik v2.0 (Y)", cmp_["y"])]:
        y += 52
        vals = [name, str(s["wins"]), str(s["draws"]), str(s["losses"]), str(s["points"]),
                str(s["scoreFor"]), str(s["scoreAgainst"])]
        for (_, x), v in zip(cols, vals):
            d.text((x, y), v, font=font(23), fill=INK)
    dpts = cmp_["y"]["points"] - cmp_["x"]["points"]
    dscore = cmp_["y"]["scoreFor"] - cmp_["x"]["scoreFor"]
    y += 70
    d.text((90, y), f"Difference (Y - X):  league points {dpts:+d}   -   total score {dscore:+d}",
           font=font(22, True), fill=ACCENT)
    y += 58
    d.text((90, y), f"Orders where the result changed: {len(cmp_['changedOrders'])} (first 5 shown)",
           font=font(21, True), fill=INK)
    for c in cmp_["changedOrders"][:5]:
        y += 40
        xb = "pass" if c["xBid"] is None else str(c["xBid"])
        yb = "pass" if c["yBid"] is None else str(c["yBid"])
        d.text((90, y),
               f"vs {labels[c['opponent']]}  leg {c['leg']}  order {c['index'] + 1}  "
               f"(size {c['order']['size']} / cap {c['order']['cap']}):  "
               f"X bid {xb} -> {c['xOutcome']}   |   Y bid {yb} -> {c['yOutcome']}",
               font=font(19), fill=MUTED)
    img.save(OUT / "04-version-comparison.png")
    print("wrote 04-version-comparison.png")


duel_image("01-live-duel.png", "Arena")
duel_image("02-replay.png", "Replay")
leaderboard_image()
versions_image()
