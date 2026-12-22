#!/usr/bin/env node
'use strict';

// A panel you can click, without an Atlassian account:
//
//   node tools/live-panel.cjs [port]            # then open http://127.0.0.1:8770
//
// The page is laid out like a Jira issue: title, panel, then the comments the app posts. The panel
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
body{background:#fff;color:#292A2E;font:14px/1.5 Inter,ui-sans-serif,-apple-system,"Segoe UI",sans-serif}
#page{max-width:1000px;margin:0 auto;padding:28px 24px 60px}
.key{color:#505258;margin-bottom:6px}
h1{font-size:24px;line-height:1.3;letter-spacing:-.01em;margin-bottom:10px}
.ask{margin-bottom:26px}
h2{font-size:14px;margin:0 0 12px}
#panel{margin-bottom:34px}
.none{color:#505258}
.comment{background:#F0F1F2;padding:18px 20px;margin-bottom:16px;border-radius:6px}
.comment h3{font-size:16px;margin-bottom:8px}.comment h4{font-size:14px;margin:16px 0 4px}.comment p{margin-bottom:6px}
.comment table{border-collapse:collapse;margin:8px 0;width:100%;background:#fff;font-variant-numeric:tabular-nums}.comment td,.comment th{border:1px solid #DCDFE4;padding:7px 9px;text-align:left}.comment td p,.comment th p{margin:0}.comment ul{padding-left:20px}
[data-button]{cursor:pointer}[data-off]{cursor:default}
input{height:32px;width:100%;border:1px solid #8590A2;border-radius:3px;padding:0 8px;font:14px Inter,sans-serif;color:#172B4D}
</style><div id="page"><header id="issue"></header><h2>Bid Desk</h2><section id="panel"></section><h2>Comments</h2><section id="comments"></section></div><script>
const $=s=>document.querySelector(s);let last='';
const post=(u,b)=>fetch(u,{method:'POST',body:JSON.stringify(b)}).then(draw);
async function draw(){const t=await(await fetch('/api/view')).text();if(t===last)return;last=t;const v=JSON.parse(t);
  const f=document.activeElement&&document.activeElement.dataset?document.activeElement.dataset.key:null;
  $('#issue').innerHTML=v.issue;$('#panel').innerHTML=v.panel;$('#comments').innerHTML=v.comments;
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
    '<p class="ask">Three suppliers have quoted. Which one do we approve?</p>';
  const comments = () =>
    host.posted.length
      ? host.posted.map((c) => `<div class="comment">${adfToHtml(c.adf)}</div>`).join('')
      : `<p class="none">${esc('No comments yet.')}</p>`;

  const server = http.createServer(async (req, res) => {
    const send = (body, type = 'application/json', code = 200) => {
      res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' });
      res.end(body);
    };
    if (req.method === 'GET' && req.url === '/') return send(PAGE, 'text/html');
    if (req.method === 'GET' && req.url === '/api/view') {
      return send(JSON.stringify({ issue: issue(), panel: paint(current()), comments: comments() }));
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
