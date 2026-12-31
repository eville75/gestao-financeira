// Cria no emulador o que, no projeto real, é feito à mão no console: o primeiro administrador.
const base = 'http://127.0.0.1:8080/v1/projects/demo-gestao/databases/(default)/documents';
const r = await fetch(`${base}/autorizados/chefe@gmail.com`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { papel: { stringValue: 'admin' }, ativo: { booleanValue: true } } }) });
if (!r.ok) throw new Error(await r.text());
