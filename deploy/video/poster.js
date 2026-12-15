const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(process.argv[2]);
  await p.evaluate(async () => { document.body.style.margin = 0; const v = document.querySelector('video'); v.controls = false; v.style.cssText = 'position:fixed;inset:0;width:1280px;height:720px;background:#000'; v.pause(); v.currentTime = 47; await new Promise((r) => (v.onseeked = r)); });
  await p.screenshot({ path: process.argv[3], type: 'jpeg', quality: 78 });
  await b.close();
})();
