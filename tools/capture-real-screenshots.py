"""Capture the real BotArena screens; requires Python Playwright and an installed Chrome.
Usage: python -B tools/capture-real-screenshots.py --repo PATH --out PATH --chrome PATH
Writes only to the output directory and an automatically cleaned temporary profile.
"""
import argparse, json, os, pathlib, re, shutil, struct, tempfile
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser()
for k in ('repo','out','chrome'): p.add_argument('--'+k,required=True,type=pathlib.Path)
a=p.parse_args()
root=a.repo.resolve(); out=a.out.resolve()
if out.is_relative_to(root/'screenshots') or out==root:
    p.error('Use a separate output directory, not the repository or its submission screenshots/.')
out.mkdir(parents=True,exist_ok=True)
entries=json.loads((root/'shots.json').read_text(encoding='utf-8-sig'))
if not 3<=len(entries)<=4: raise RuntimeError('wrong number of requested screenshots')
imgs=[]; names=set()
with tempfile.TemporaryDirectory(dir=out,prefix='capture-temp-') as t:
    os.environ['TEMP']=os.environ['TMP']=os.environ['TMPDIR']=t
    with sync_playwright() as pw:
        br=pw.chromium.launch(executable_path=str(a.chrome),args=['--disable-component-update','--no-first-run','--disable-background-networking'])
        ctx=br.new_context(viewport={'width':1280,'height':800},device_scale_factor=1,offline=True,service_workers='block',reduced_motion='reduce')
        for shot in entries:
            name=shot['name']; q=shot['query']; keys=parse_qs(urlsplit(q).query); screen=keys['screen'][0]
            if pathlib.Path(name).name!=name or not name.endswith('.png') or name in names: raise ValueError(name)
            names.add(name); req=[]; errs=[]; page=ctx.new_page()
            page.on('request',lambda r: req.append(urlsplit(r.url).scheme))
            page.on('pageerror',lambda err: errs.append(str(err)))
            page.goto((root/'game/index.html').as_uri()+q,wait_until='load')
            if not page.locator('#screen-'+screen).is_visible(): raise RuntimeError('wrong screen: '+screen)
            report={'name':name,'screen':screen,'query':q}
            if screen in ('arena','replay'):
                el1=page.locator('#'+screen+'-seed-show'); el2=page.locator('#'+screen+'-hash')
                sv=el1.inner_text(); hv=el2.inner_text()
                if sv!=keys['seed'][0] or not re.fullmatch('[a-fA-F0-9]{16}',hv): raise RuntimeError('seed/hash not rendered')
                for el in (el1,el2):
                    b=el.bounding_box()
                    if not(b and 0<=b['x'] and b['x']+b['width']<=1280 and 0<=b['y'] and b['y']+b['height']<=800): raise RuntimeError('seed/hash cropped')
                step=page.locator('#'+screen+'-slider').input_value()
                if step!=keys['step'][0]: raise RuntimeError('wrong step')
                report.update(seed=sv,hash=hv,step=int(step))
            elif screen in ('versions','leaderboard'):
                n=page.locator('#screen-'+screen+' tr').count()
                if n<4: raise RuntimeError('table not rendered')
                report['tableRows']=n
            if errs or not req or any(s!='file' for s in req): raise RuntimeError(str((errs,req)))
            f=pathlib.Path(t)/name
            page.screenshot(path=f,animations='disabled')
            data=f.read_bytes(); width,height=struct.unpack('>II',data[16:24])
            if data[:8]!=bytes.fromhex('89504e470d0a1a0a') or len(data)>262144 or min(width,height)<480 or max(width,height)>1280: raise RuntimeError(name+' outside size requirements')
            report.update(width=width,height=height,bytes=len(data),requestSchemes=req,pageErrors=errs)
            imgs.append(report); page.close()
        report={'browser':br.version,'contextOffline':True,'images':imgs}
        br.close()
    for item in imgs: (pathlib.Path(t)/item['name']).replace(out/item['name'])
(out/'capture-verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report,indent=2))
