"""Read the same image-only piano score after clockwise and counterclockwise scan rotation."""
import os
from pathlib import Path

import pytest

pw = pytest.importorskip("playwright.sync_api")

ASSETS = Path(__file__).resolve().parents[1] / "app" / "static" / "app"
FIXTURE = Path(__file__).parent / "fixtures" / "local_pdf" / "piano-scan.pdf"


@pytest.fixture(scope="module")
def browser_driver():
    with pw.sync_playwright() as driver:
        yield driver


def test_deskew_preserves_both_hands_and_written_key():
    with pw.sync_playwright() as driver:
        if not Path(getattr(driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).executable_path).is_file():
            pytest.skip("requested Playwright browser is unavailable")
        browser = getattr(driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).launch()
        try:
            page = browser.new_page()
            page.route("http://localhost/", lambda route: route.fulfill(body="<html></html>", content_type="text/html"))
            for name in ["pdfjs-6.5.438.mjs", "pdfjs-worker-6.5.438.mjs", "local-pdf-omr.mjs", "local-pdf-scan-glyphs.mjs"]:
                page.route("http://localhost/" + name, lambda route:
                           route.fulfill(path=ASSETS / route.request.url.rsplit("/", 1)[1], content_type="text/javascript"))
            page.route("http://localhost/score.pdf", lambda route: route.fulfill(path=FIXTURE, content_type="application/pdf"))
            page.goto("http://localhost/")
            result = page.evaluate("""async () => {
              const {getDocument, GlobalWorkerOptions} = await import('/pdfjs-6.5.438.mjs');
              const {recognize} = await import('/local-pdf-omr.mjs');
              GlobalWorkerOptions.workerSrc = '/pdfjs-worker-6.5.438.mjs';
              const task = getDocument({data:await (await fetch('/score.pdf')).arrayBuffer()});
              const pdf = await task.promise;
              const page = await pdf.getPage(1);
              const viewport = page.getViewport({scale:3});
              const makeCanvas = () => {
                const canvas = document.createElement('canvas');
                canvas.width = Math.ceil(viewport.width);
                canvas.height = Math.ceil(viewport.height);
                return canvas;
              };
              const source = makeCanvas();
              await page.render({canvas:source, viewport}).promise;
              const results = [];
              for (const degrees of [2,-2]) {
                const rotated = makeCanvas(), ctx = rotated.getContext('2d');
                const {width,height} = rotated;
                ctx.fillStyle = 'white';
                ctx.fillRect(0,0,width,height);
                ctx.translate(width/2,height/2);
                ctx.rotate(degrees * Math.PI / 180);
                ctx.drawImage(source,-width/2,-height/2);
                const result = await recognize(ctx.getImageData(0,0,width,height));
                results.push(result);
              }
              // A plain double rule, a single articulation dot and a pair
              // of repeat dots share the same underlying authored piano scan.
              const repeatChecks = [];
              const sw=source.width, sh=source.height;
              const pixels=source.getContext('2d').getImageData(0,0,sw,sh).data;
              const rules=[];
              for(let y=0;y<sh && rules.length<5;y++){
                let count=0, right=0;
                for(let x=0;x<sw;x++) if(pixels[4*(y*sw+x)]<100){count++;right=x;}
                if(count>sw*.65 && (!rules.length || y-rules.at(-1).y>4)) rules.push({y,right});
              }
              const gap=(rules[4].y-rules[0].y)/4;
              const top=rules[0].y+1, last=rules[0].right;
              for(const dots of [0,1,2]){
                const marked=makeCanvas(), ctx=marked.getContext('2d');
                ctx.drawImage(source,0,0); ctx.fillStyle='black';
                const left=last-3*gap;
                ctx.fillRect(left,top,Math.max(2,gap*.17),gap*4);
                ctx.fillRect(left+.55*gap,top,Math.max(2,gap*.44),gap*4);
                for(let i=0;i<dots;i++){
                  ctx.beginPath();ctx.arc(left-.64*gap,top+(1.5+i)*gap,.22*gap,0,2*Math.PI);ctx.fill();
                }
                const parsed=await recognize(ctx.getImageData(0,0,sw,sh));
                repeatChecks.push(parsed.hasRepeats);
              }
              // Obscure the middle staff line on the bass clef at 184 PDF points.
              // A still-readable upper staff must not turn this into a one-handed score.
              const damaged = source.getContext('2d');
              damaged.fillStyle = 'white';
              damaged.fillRect(0, (184-1) * 3, source.width, 6);
              let failed = false;
              try { await recognize(damaged.getImageData(0,0,source.width,source.height)); }
              catch (error) { failed = error.code !== 'NO_STAFF'; }
              await task.destroy();
              return {results, failed, repeatChecks};
            }""")
        finally:
            browser.close()
    assert result["failed"]
    assert result["repeatChecks"] == [False, False, True]
    for decoded in result["results"]:
        assert (decoded["fifths"], decoded["meter"], decoded["lengthQ"]) == (2, "3/4", 6)
        notes = {role: [(n["midi"], n["onset_q"], n["dur_q"]) for n in events]
                 for role, events in decoded["tracks"].items()}
        assert notes == {"lead": [(62, 0, 1), (66, 1, 1), (69, 3, 1), (72, 4, 1), (74, 5, 1)],
                         "bass": [(50, 0, 2), (45, 2, 1), (50, 3, 3)]}


def test_book_spine_curl_and_grand_staff_brace_read_both_hands():
    with pw.sync_playwright() as driver:
        if not Path(getattr(driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).executable_path).is_file():
            pytest.skip("requested Playwright browser is unavailable")
        browser = getattr(driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).launch()
        try:
            page = browser.new_page()
            page.route("http://localhost/", lambda route: route.fulfill(body="<html></html>", content_type="text/html"))
            for name in ["pdfjs-6.5.438.mjs", "pdfjs-worker-6.5.438.mjs", "local-pdf-omr.mjs", "local-pdf-scan-glyphs.mjs"]:
                page.route("http://localhost/" + name, lambda route:
                           route.fulfill(path=ASSETS / route.request.url.rsplit("/", 1)[1], content_type="text/javascript"))
            page.route("http://localhost/score.pdf", lambda route: route.fulfill(path=FIXTURE, content_type="application/pdf"))
            page.goto("http://localhost/")
            result = page.evaluate("""async () => {
              const {getDocument, GlobalWorkerOptions} = await import('/pdfjs-6.5.438.mjs');
              const {recognize} = await import('/local-pdf-omr.mjs');
              GlobalWorkerOptions.workerSrc = '/pdfjs-worker-6.5.438.mjs';
              const task = getDocument({data:await (await fetch('/score.pdf')).arrayBuffer()});
              const pdf = await task.promise;
              const page = await pdf.getPage(1);
              const viewport = page.getViewport({scale:3});
              const makeCanvas = () => {
                const canvas = document.createElement('canvas');
                canvas.width = Math.ceil(viewport.width);
                canvas.height = Math.ceil(viewport.height);
                return canvas;
              };
              const source = makeCanvas();
              await page.render({canvas:source, viewport}).promise;
              const {width, height} = source;

              // Simulate a flat songbook scan with thick lines, a heavy grand-staff brace bridged
              // across the left system barline into the opening clefs, and 3px book-spine page curl.
              const braced = makeCanvas(), bctx = braced.getContext('2d');
              bctx.fillStyle = 'white';
              bctx.fillRect(0, 0, width, height);
              bctx.drawImage(source, 0, 0);
              bctx.drawImage(source, 0, 1);
              const srcImg = bctx.getImageData(0, 0, width, height);
              let leftEdge = width, topY = height, botY = 0;
              for (let y = 0; y < height; ++y) {
                let rowDark = 0;
                for (let x = 0; x < width; ++x) {
                  if (srcImg.data[(y * width + x) * 4] < 128) {
                    ++rowDark;
                    if (x < leftEdge) leftEdge = x;
                  }
                }
                if (rowDark > width * 0.25) {
                  if (y < topY) topY = y;
                  if (y > botY) botY = y;
                }
              }
              // Draw a heavy grand-staff bracket/brace and gutter speckles bridging brace -> barline -> clef
              // AND bridging the treble clef's right edge into the opening key-signature sharp.
              bctx.fillStyle = 'black';
              bctx.fillRect(Math.max(0, leftEdge - 9), topY - 4, 4, botY - topY + 8);
              bctx.fillRect(Math.max(0, leftEdge - 5), Math.round((topY + botY) / 2) - 6, 5, 12);
              bctx.fillRect(leftEdge + 1, topY + 14, 33, 2);
              bctx.fillRect(leftEdge + 69, topY + 8, 17, 2);
              bctx.fillRect(leftEdge + 1, botY - 22, 33, 2);

              // Apply 4.5px spine curl near the left margin while keeping the rest of the page flat (slope 0).
              const curled = makeCanvas(), cctx = curled.getContext('2d');
              cctx.fillStyle = 'white';
              cctx.fillRect(0, 0, width, height);
              for (let x = 0; x < width; ++x) {
                const dy = -Math.round(4.5 * Math.exp(-Math.max(0, x - leftEdge) / (width * 0.18)));
                cctx.drawImage(braced, x, 0, 1, height, x, dy, 1, height);
              }
              const decoded = await recognize(cctx.getImageData(0, 0, width, height));

              // Unthickened 1px staff lines at scale 2 with steep left-margin curl (pass-1 non-deskewed
              // truncation must retry through deskewedRows + flattenStavePage and recover both hands).
              const vp2 = page.getViewport({scale:2});
              const s2 = document.createElement('canvas');
              s2.width = Math.ceil(vp2.width);
              s2.height = Math.ceil(vp2.height);
              await page.render({canvas:s2, viewport:vp2}).promise;
              const s2Curled = document.createElement('canvas');
              s2Curled.width = s2.width;
              s2Curled.height = s2.height;
              const s2ctx = s2Curled.getContext('2d');
              s2ctx.fillStyle = 'white';
              s2ctx.fillRect(0, 0, s2.width, s2.height);
              const left2 = Math.round(leftEdge * 2 / 3);
              for (let x = 0; x < s2.width; ++x) {
                const dy = -Math.round(3.4 * Math.exp(-Math.max(0, x - left2) / (s2.width * 0.11)));
                s2ctx.drawImage(s2, x, 0, 1, s2.height, x, dy, 1, s2.height);
              }
              const thinCurled = await recognize(s2ctx.getImageData(0, 0, s2.width, s2.height));

              // Tightly cropped curled bass staff 5px from BOTH y=0 and y=eh-1 (maxDy = 6 -> tests both
              // negative and >= height clamping without NaN) with beamed + flagged 8th notes:
              const {glyphs} = await import('/local-pdf-scan-glyphs.mjs');
              const gap = 14, ew = 760, top = 5, eh = top + 4 * gap + 6;
              const edgeBase = document.createElement('canvas');
              edgeBase.width = ew; edgeBase.height = eh;
              const ectx = edgeBase.getContext('2d');
              ectx.fillStyle = 'white'; ectx.fillRect(0, 0, ew, eh);
              ectx.fillStyle = 'black';
              for (let i = 0; i < 5; ++i) ectx.fillRect(36, top + i * gap, ew - 72, 2);
              const paintGlyph = (name, xLeft, refY) => {
                const sh = glyphs[name];
                const gw = Math.round(sh.width * gap), gh = Math.round(sh.height * gap);
                const yTop = Math.round(refY + sh.top * gap);
                for (let py = 0; py < gh; ++py) {
                  const row = sh.rows[Math.min(sh.rows.length - 1, Math.floor(((py + 0.5) * sh.rows.length) / gh))];
                  for (let px = 0; px < gw; ++px) {
                    const col = Math.min(17, Math.floor(((px + 0.5) * 18) / gw));
                    if ((row >> col) & 1) ectx.fillRect(xLeft + px, yTop + py, 1, 1);
                  }
                }
              };
              const bottom = top + 4 * gap;
              paintGlyph('bass', 48, top + gap);
              paintGlyph('digit2', 108, top + gap);
              paintGlyph('digit4', 108, top + 3 * gap);
              // Two beamed down-stem 8th notes + two flagged up-stem 8th notes in 2/4 (0.5 * 4 = 2.0 beats)
              const stemXs = [], stemBots = [];
              for (const [cx, step] of [[190, 7], [260, 6]]) {
                const cy = bottom - step * 0.5 * gap;
                paintGlyph('black', Math.round(cx - 0.594 * gap), cy);
                const sx = Math.round(cx - 0.56 * gap);
                const sBot = Math.round(cy + 2.8 * gap);
                ectx.fillRect(sx, Math.round(cy), 2, sBot - Math.round(cy));
                stemXs.push(sx); stemBots.push(sBot);
              }
              for (let x = stemXs[0]; x <= stemXs[1] + 1; ++x) {
                const t = (x - stemXs[0]) / Math.max(1, stemXs[1] - stemXs[0]);
                const by = Math.round(stemBots[0] * (1 - t) + stemBots[1] * t) - 4;
                ectx.fillRect(x, by, 1, 4);
              }
              for (const [cx, step] of [[355, 1], [445, 2]]) {
                const cy = bottom - step * 0.5 * gap;
                paintGlyph('black', Math.round(cx - 0.594 * gap), cy);
                const sx = Math.round(cx + 0.56 * gap);
                const stTop = Math.round(cy - 2.8 * gap);
                ectx.fillRect(sx, stTop, 2, Math.round(2.8 * gap));
                for (let k = 0; k < Math.round(1.0 * gap); ++k) {
                  ectx.fillRect(sx + 1 + Math.floor(k * 0.75), stTop + Math.floor(k * 0.9), 2, 4);
                }
              }
              ectx.fillRect(580, top, 2, 4 * gap + 2);
              const edgeCurled = document.createElement('canvas');
              edgeCurled.width = ew; edgeCurled.height = eh;
              const ecCtx = edgeCurled.getContext('2d');
              ecCtx.fillStyle = 'white'; ecCtx.fillRect(0, 0, ew, eh);
              for (let x = 0; x < ew; ++x) {
                const dy = Math.round(2.6 * Math.exp(-Math.max(0, x - 36) / (ew * 0.2)));
                ecCtx.drawImage(edgeBase, x, 0, 1, eh, x, dy - 1, 1, eh);
              }
              const edgeDecoded = await recognize(ecCtx.getImageData(0, 0, ew, eh));

              // Non-music signature/form pages with 5, 6, 9, and 10 horizontal rules (0 clefs)
              // must ALL reject with NO_STAFF so multi-page PDFs skip cover/ToC/form pages cleanly.
              const formCodes = [];
              for (const ruleCount of [5, 6, 9, 10]) {
                const form = makeCanvas(), fctx = form.getContext('2d');
                fctx.fillStyle = 'white';
                fctx.fillRect(0, 0, width, height);
                fctx.fillStyle = 'black';
                for (let r = 0; r < ruleCount; ++r) {
                  fctx.fillRect(140, 220 + r * 14, width - 280, 2);
                }
                let code = 'NONE';
                try { await recognize(fctx.getImageData(0, 0, width, height)); }
                catch (error) { code = error.code || 'OTHER'; }
                formCodes.push(code);
              }

              await task.destroy();
              return {
                decoded,
                thinCurled,
                edgeDurs: (edgeDecoded.tracks.bass || edgeDecoded.tracks.lead).map(n => n.dur_q),
                formCodes,
              };
            }""")
        finally:
            browser.close()
    assert result["formCodes"] == ["NO_STAFF", "NO_STAFF", "NO_STAFF", "NO_STAFF"]
    assert result["edgeDurs"] == [0.5, 0.5, 0.5, 0.5]
    for decoded in (result["decoded"], result["thinCurled"]):
        assert (decoded["fifths"], decoded["meter"], decoded["lengthQ"]) == (2, "3/4", 6)
        notes = {role: [(n["midi"], n["onset_q"], n["dur_q"]) for n in events]
                 for role, events in decoded["tracks"].items()}
        assert notes == {"lead": [(62, 0, 1), (66, 1, 1), (69, 3, 1), (72, 4, 1), (74, 5, 1)],
                         "bass": [(50, 0, 2), (45, 2, 1), (50, 3, 3)]}



def test_vector_vocal_staff_and_system_braces(browser_driver):
    """Keep the singer's rests and pickup while a higher instrument plays throughout."""
    if not Path(getattr(browser_driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).executable_path).is_file():
        pytest.skip("requested Playwright browser is unavailable")
    browser = getattr(browser_driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).launch()
    try:
        page = browser.new_page()
        page.route("http://localhost/", lambda route: route.fulfill(body="<html></html>", content_type="text/html"))
        page.route("http://localhost/notation.mjs", lambda route: route.fulfill(
            path=ASSETS / "local-pdf-notation.mjs", content_type="text/javascript"))
        page.goto("http://localhost/")
        result = page.evaluate("""async () => {
          const {readNotationPages} = await import('/notation.mjs');
          const staves = [], glyphs = [], segments = [], words = [];
          for (const top of [40, 250]) {
            for (let j=0; j<3; j++) {
              const y = top+48*j;
              staves.push({top:y, bottom:y+16, left:40, right:320, gap:4});
              glyphs.push({label:j===2?'fClef':'gClef', x:46, y:y+(j===2?4:12)});
              glyphs.push({label:'timeSig4', x:54, y:y+4},{label:'timeSig4', x:54, y:y+12});
              if(j===1) {
                glyphs.push({label:'restHalf',x:90,y:y+8},
                            {label:'noteheadHalf',x:210,y:y+16});
              } else glyphs.push({label:'noteheadWhole',x:90,y:y+(j===0?0:16)});
              // Two doubled note stems fall exactly on the outer rules;
              // only the outer barlines extend across the whole system.
              if(j<2) segments.push({x1:157,x2:157,y1:y,y2:y+16,width:.45});
            }
            for(const x of [40,320]) segments.push({x1:x,x2:x,y1:top,y2:top+112,width:.8});
            glyphs.push({label:'brace', x:37,y:top+112});
          }
          words.push({text:'Voice',x:25,y:97});
          const read=readNotationPages([{width:360,height:430,staves,glyphs,segments,words}]);
          return {starts:read.measureStarts,
                  lead:read.tracks.lead.map(n=>[n.midi,n.onset_q,n.dur_q]),
                  counter:read.tracks.counter.map(n=>n.midi)};
        }""")
        cross_staff = page.evaluate("""async () => {
          const {readNotationPages}=await import('/notation.mjs');
          const staves=[60,110,150].map(top=>({top,bottom:top+16,gap:4,left:40,right:250}));
          const glyphs=staves.map(st=>({label:'gClef',x:47,y:st.top+12}));
          glyphs.push({label:'timeSig3',x:60,y:64},{label:'timeSig4',x:60,y:72},
            {label:'restQuarter',x:90,y:68},{label:'rest8th',x:90,y:118},
            {label:'noteheadBlack',x:90,y:158},{label:'noteheadBlack',x:122,y:143},
            {label:'flag8thUp',x:124.3,y:129});
          const segments=[40,250].map(x=>({x1:x,x2:x,y1:60,y2:166,width:.7}));
          segments.push({x1:124.3,x2:124.3,y1:129,y2:143,width:.5});
          const decoded=readNotationPages([{staves,glyphs,segments}]);
          return {length:decoded.lengthQ, flagged:decoded.tracks.bass.at(-1).dur_q};
        }""")
    finally:
        browser.close()
    assert cross_staff == {"length": 1, "flagged": 0.5}
    assert result == {"starts": [0, 4], "lead": [[64, 2, 2], [64, 6, 2]], "counter": [77, 77]}


def test_scan_metronome_requires_explicit_quarter_and_number(browser_driver):
    with getattr(browser_driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).launch() as browser:
        page = browser.new_page()
        page.route("http://localhost/", lambda route: route.fulfill(body="<html></html>", content_type="text/html"))
        page.route("http://localhost/tempo.mjs", lambda route: route.fulfill(
            path=ASSETS / "local-pdf-tempo.mjs", content_type="text/javascript"))
        page.goto("http://localhost/")
        rows = page.evaluate("""async () => {
          const {scanQuarterTempo} = await import('/tempo.mjs');
          const run = (unit, number, face) => {
            const w=440, h=150, canvas=document.createElement('canvas');
            canvas.width=w; canvas.height=h;
            const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,w,h);
            ctx.fillStyle='black';
            if(unit!=='none'){
              ctx.beginPath();ctx.ellipse(76,42,5.7,3.7,-.45,0,Math.PI*2);ctx.fill();
              ctx.fillRect(80,23,2,19);
              if(unit==='half'){
                ctx.fillStyle='white';ctx.beginPath();ctx.ellipse(76,42,3.5,1.5,-.45,0,Math.PI*2);ctx.fill();
                ctx.fillStyle='black';
              } else if(unit==='dotted'){ctx.beginPath();ctx.arc(85,40,1.7,0,2*Math.PI);ctx.fill();}
              else if(unit==='flagged'){ctx.beginPath();ctx.moveTo(81,23);ctx.quadraticCurveTo(93,31,85,37);
                ctx.quadraticCurveTo(89,30,80,28);ctx.fill();}
            }
            ctx.fillRect(94,31,11,2);ctx.fillRect(94,36,11,2);
            ctx.font=face;ctx.fillText(number,110,44);
            const rgba=ctx.getImageData(0,0,w,h).data;
            const ink=Uint8Array.from({length:w*h},(_,i)=>rgba[i*4]<188?1:0);
            return scanQuarterTempo({width:w,height:h,ink},{left:30,right:400,top:100,gap:12});
          };
          return [['quarter','96','bold 24px serif'],['quarter','144','bold 24px serif'],
                  ['quarter','80','24px sans-serif'],['half','96','bold 24px serif'],
                  ['flagged','144','bold 24px serif'],['dotted','72','bold 24px serif'],
                  ['none','144','bold 24px serif'],['quarter','999','bold 24px serif'],
                  ['quarter','rit.','bold 24px serif']].map(args=>run(...args));
        }""")
    assert rows == [96, 144, 80, None, None, None, None, None, None]



def test_raster_ties_require_a_near_head_arc_across_a_bar(browser_driver):
    with getattr(browser_driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).launch() as browser:
        page = browser.new_page()
        page.route("http://localhost/", lambda route: route.fulfill(body="<html></html>", content_type="text/html"))
        page.route("http://localhost/*.mjs", lambda route: route.fulfill(
            path=ASSETS / route.request.url.rsplit("/", 1)[1], content_type="text/javascript"))
        page.goto("http://localhost/")
        rows = page.evaluate("""async () => {
 const {recognize}=await import('/local-pdf-omr.mjs');
 const {glyphs}=await import('/local-pdf-scan-glyphs.mjs');
 const ret={};
 for(const scenario of ['repeat','tie','deep','different-pitch','new-system','articulated','long-slur']){
   const canvas=document.createElement('canvas');canvas.width=540;canvas.height=340;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,540,340);ctx.fillStyle='#000';
   const g=12;
   function glyph(name,x,ref){
     const s=glyphs[name], h=Math.round(s.height*g),w=Math.round(s.width*g);
     for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){
       const bits=s.rows[Math.floor((y+.5)*s.rows.length/h)];
       if((bits>>Math.floor((xx+.5)*18/w))&1)ctx.fillRect(x+xx,Math.round(ref+s.top*g)+y,1,1);
     }
   }
   for(const top of [64,205]){
     for(let i=0;i<5;i++)ctx.fillRect(20,top+i*g,500,1);
     const treble=top===64 || scenario==='new-system';
     glyph(treble?'treble':'bass',33,top+(treble?3:1)*g);
     glyph('digit2',80,top+g);glyph('digit4',80,top+3*g);
     for(const x of (scenario==='new-system' ? [130,430] : [130,223,340,430])){
       const y=top+4*g-(x===340 && scenario==='different-pitch'?1:0)*g;
       glyph('black',x,y);ctx.fillRect(x+13,Math.round(y-3*g),2,3*g+1);
     }
     for(const x of (scenario==='new-system'?[518]:[295,518]))ctx.fillRect(x,top,2,4*g);
   }
   if(scenario!=='new-system'){ctx.fillRect(20,64,2,189);ctx.fillRect(295,64,2,189);}
   else {
    ctx.lineWidth=2; ctx.beginPath();ctx.moveTo(448,117);ctx.quadraticCurveTo(475,132,510,124);ctx.stroke();
    ctx.beginPath();ctx.moveTo(104,256);ctx.quadraticCurveTo(119,266,128,257);ctx.stroke();
   }
   if(!['repeat','new-system'].includes(scenario)){
     const y=64+4*g+4;ctx.strokeStyle='#000';ctx.lineWidth=2;
     ctx.beginPath();ctx.moveTo(scenario==='long-slur'?148:242,y);
     ctx.quadraticCurveTo(290,y+(scenario==='deep'||scenario==='long-slur'?g*7:g*2.0),scenario==='long-slur'?426:334,y);ctx.stroke();
   }
   if(scenario==='articulated') {
     ctx.beginPath();ctx.arc(347,64+4*g+1.5*g,2.5,0,2*Math.PI);ctx.fill();
   }
   {
     const result=await recognize(ctx.getImageData(0,0,540,340));
     ret[scenario]=[result.bars,(result.tracks.lead||[]).map(n=>[n.onset_q,n.dur_q])];
   }
 }
 return ret;
}""")
    plain = [2, [[0, 1], [1, 1], [2, 1], [3, 1]]]
    assert rows["tie"] == [2, [[0, 1], [1, 2], [3, 1]]]
    for scenario in ["repeat", "deep", "different-pitch", "new-system", "articulated"]:
        assert rows[scenario] == plain, scenario
    assert len(rows["long-slur"][1]) == 4


def test_raster_threshold_retry_preserves_confirmed_rest_measures(browser_driver):
    """Five interior bars cross the staves in this 144-DPI vocal-rest system."""
    # OpenScore/Lieder (CC0), Haydn's Recollection, lc6474604, Git blob 160be465ae400f0a0ca6034b454b47f53a0d6ec0.
    # EXP-0287 neutral re-engraving, first page at 144 DPI, crop (124, 213, 1174, 585).
    if not Path(getattr(browser_driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).executable_path).is_file():
        pytest.skip("requested Playwright browser is unavailable")
    browser = getattr(browser_driver, os.environ.get("PDF_SCAN_BROWSER", "chromium")).launch()
    try:
        page = browser.new_page()
        page.route("http://localhost/", lambda route: route.fulfill(body="<html></html>", content_type="text/html"))
        for name in ("local-pdf-omr.mjs", "local-pdf-scan-glyphs.mjs"):
            page.route("http://localhost/" + name, lambda route: route.fulfill(
                path=ASSETS / route.request.url.rsplit("/", 1)[1], content_type="text/javascript"))
        fixture = FIXTURE.with_name("rest-system-144dpi.png")
        page.route("http://localhost/score.png", lambda route: route.fulfill(path=fixture, content_type="image/png"))
        page.goto("http://localhost/")
        result = page.evaluate("""async () => {
          const {recognize} = await import('/local-pdf-omr.mjs');
          const img = new Image(); img.src = '/score.png'; await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
          const score = await recognize(ctx.getImageData(0, 0, canvas.width, canvas.height));
          return {bars: score.measureStarts, meter: score.meter, duration: score.lengthQ};
        }""")
    finally:
        browser.close()
    assert result == {"bars": [0, 1, 4, 7, 10, 13], "meter": "3/4", "duration": 16}
