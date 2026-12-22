#!/usr/bin/env node
'use strict';

// A panel you can click, without an Atlassian account:
//
//   node tools/live-panel.cjs [port]            # then open http://127.0.0.1:8770
//
// The left side shows the comments the app posts, the right side the issue panel. The panel
// is src/ui/index.jsx running in the real @forge/react reconciler; clicks and typing go to
// the component's own handlers, and those call the resolvers in src/index.js. Only the
// Atlassian host is replaced: storage is in memory and nothing leaves this machine.

const http = require('node:http');
const { createHost } = require('./host.cjs');
const { renderPanel } = require('./render-panel.cjs');
const { paint } = require('./ui-paint.cjs');
const { adfToHtml } = require('./adf-html.cjs');

const ISSUE = 'PROC-123';

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Bid Desk, local preview</title><style>
*{box-sizing:border-box;margin:0}
body{background:#E9EBEE;color:#172B4D;font:15px/1.5 Inter,ui-sans-serif,-apple-system,"Segoe UI",sans-serif;height:100vh;display:grid;grid-template-columns:1fr 468px;overflow:hidden}
main{overflow:auto;padding:30px 34px}
main h1{font-size:24px;line-height:1.3;letter-spacing:-.01em}
main .key{color:#44546F;margin-bottom:4px}
main .ask{margin:12px 0 26px;max-width:640px}
main h2{font-size:15px;margin-bottom:10px}
.none{color:#44546F}
.comment{background:#fff;padding:18px 20px;margin-bottom:16px;overflow-x:auto}
.comment h3{font-size:17px;margin-bottom:6px}.comment h4{font-size:14px;margin:14px 0 4px}.comment p{margin-bottom:6px}
.comment table{border-collapse:collapse;margin:8px 0;font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}.comment td,.comment th{border:1px solid #C1C7D0;padding:4px 5px;text-align:left}.comment td p,.comment th p{margin:0}.comment ul{padding-left:20px}
aside{background:#fff;overflow:auto;padding:26px 24px 40px;scroll-behavior:auto}
[data-button]{cursor:pointer}[data-off]{cursor:default}
input{height:32px;width:100%;border:1px solid #8590A2;border-radius:3px;padding:0 8px;font:14px Inter,sans-serif;color:#172B4D}
</style><main id="issue"></main><aside id="panel"></aside><script>
const $=s=>document.querySelector(s);let last='';
const post=(u,b)=>fetch(u,{method:'POST',body:JSON.stringify(b)}).then(draw);
async function draw(){const t=await(await fetch('/api/view')).text();if(t===last)return;last=t;const v=JSON.parse(t);
  const f=document.activeElement&&document.activeElement.dataset?document.activeElement.dataset.key:null;
  $('#issue').innerHTML=v.issue;$('#panel').innerHTML=v.panel;
  document.querySelectorAll('[data-field]').forEach(d=>{const i=document.createElement('input');i.dataset.key=d.dataset.field;i.value=d.dataset.value;i.placeholder=d.dataset.hint;d.replaceWith(i);
    i.addEventListener('input',()=>post('/api/input',{key:i.dataset.key,value:i.value}));if(f===i.dataset.key){i.focus();i.setSelectionRange(i.value.length,i.value.length)}})}
document.addEventListener('click',e=>{const b=e.target.closest('[data-button]');if(b&&!b.dataset.off)post('/api/click',{key:b.dataset.button})});
draw();setInterval(draw,300);
</script></html>`;

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function find(node, key) {
  if (!node) return null;
  if (node.key === key) return node;
  for (const child of node.children || []) {
    const hit = find(child, key);
    if (hit) return hit;
  }
  return null;
}

async function main() {
  const port = Number(process.argv[2] || 8770);
  const host = createHost();
  const docs = await renderPanel(host);
  const current = () => docs[docs.length - 1];

  const issue = () =>
    `<p class="key">${ISSUE}</p><h1>2,000 machined brackets for line 3 (BR-114)</h1>` +
    '<p class="ask">Three suppliers have quoted. Which one do we approve?</p><h2>Comments</h2>' +
    (host.posted.length
      ? host.posted.map((c) => `<div class="comment">${adfToHtml(c.adf)}</div>`).join('')
      : `<p class="none">${esc('No comments yet.')}</p>`);

  const server = http.createServer(async (req, res) => {
    const send = (body, type = 'application/json', code = 200) => {
      res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' });
      res.end(body);
    };
    if (req.method === 'GET' && req.url === '/') return send(PAGE, 'text/html');
    if (req.method === 'GET' && req.url === '/api/view') {
      return send(JSON.stringify({ issue: issue(), panel: paint(current()) }));
    }
    if (req.method !== 'POST') return send('{}', 'application/json', 404);
    const origin = req.headers.origin;
    if (origin && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) return send('{}', 'application/json', 403);
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const { key, value } = JSON.parse(raw || '{}');
    const node = find(current(), key);
    if (node && req.url === '/api/click' && node.props.onClick) await node.props.onClick();
    if (node && req.url === '/api/input' && node.props.onChange) await node.props.onChange({ target: { value } });
    await new Promise((resolve) => setTimeout(resolve, 60));
    return send('{}');
  });
  server.listen(port, '127.0.0.1', () => process.stdout.write(`Bid Desk panel at http://127.0.0.1:${port} (Ctrl+C to stop)\n`));
}

main().catch((error) => {
  process.stderr.write(String((error && error.stack) || error) + '\n');
  process.exit(1);
});
