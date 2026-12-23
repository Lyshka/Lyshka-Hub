export const PAGE = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lyshka Hub CS2</title>
<style>
body{margin:0;background:#101820;color:#e8f1f5;font:16px system-ui,sans-serif}
main{max-width:460px;margin:0 auto;padding:28px 18px}
h1{font-size:24px;margin:0 0 8px}
p{color:#9fb1bd;line-height:1.45;margin:0 0 12px}
input,button{box-sizing:border-box;border-radius:12px;font:inherit}
input[type=text]{width:100%;border:1px solid #38505e;background:#18252e;color:#e8f1f5;padding:12px}
button{border:0;background:#5fa8d3;color:#071218;font-weight:700;padding:10px 14px;cursor:pointer}
button.quiet{background:#263742;color:#cfdde4;font-weight:500}
button:disabled{opacity:.5;cursor:default}
.card{margin-top:16px;padding:16px;border-radius:16px;background:#18252e}
.row{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #263742}
.row:first-child{border-top:0}
.row div{flex:1;min-width:0}
.row b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row small{color:#9fb1bd}
label{display:flex;gap:10px;align-items:center}
#qr{display:block;width:240px;margin:12px auto;background:#fff;padding:10px;border-radius:12px;box-sizing:border-box}
[hidden]{display:none!important}
</style>
</head>
<body>
<main>
<h1>Рейтинг CS2</h1>
<p id="message"></p>
<form id="pair" class="card" hidden>
<p>В Lyshka Hub открой «Игры», нажми «Подключить ПК» и вставь сюда код.</p>
<input id="code" type="text" required autocomplete="off" placeholder="https://…#…" aria-label="Код подключения">
<p></p>
<button type="submit">Подключить</button>
</form>
<section id="login" class="card" hidden>
<p id="loginText"></p>
<img id="qr" alt="QR-код Steam">
<button id="cancel" class="quiet" type="button">Закрыть</button>
</section>
<section id="accounts" class="card" hidden></section>
<section id="settings" class="card" hidden>
<label><input id="auto" type="checkbox"> Запускать вместе с Windows</label>
<p></p>
<button id="sync" type="button">Обновить сейчас</button>
<button id="unpair" class="quiet" type="button">Сменить код</button>
</section>
</main>
<script>
const $=(id)=>document.getElementById(id);
let changing=false,drawn='';
async function post(path,body){
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
  const data=await response.json();
  if(data.error)alert(data.error);
  await refresh();
  return !data.error;
}
function draw(accounts){
  const key=JSON.stringify(accounts);
  if(key===drawn)return;
  drawn=key;
  $('accounts').replaceChildren(...accounts.map((account)=>{
    const row=document.createElement('div');row.className='row';
    const info=document.createElement('div');
    const name=document.createElement('b');name.textContent=account.name;
    const note=document.createElement('small');note.textContent=account.note;
    info.append(name,note);
    const button=document.createElement('button');
    button.textContent=account.linked?'Отключить':'Подключить';
    if(account.linked)button.className='quiet';
    button.onclick=()=>{
      if(account.linked&&!confirm('Отключить '+account.name+'?'))return;
      void post(account.linked?'/unlink':'/login',{steamId:account.steamId});
    };
    row.append(info,button);
    return row;
  }));
}
async function refresh(){
  let data;
  try{data=await (await fetch('/status',{cache:'no-store'})).json()}
  catch{$('message').textContent='Программа не запущена. Открой start-cs2-connector.cmd';return}
  $('message').textContent=data.message;
  $('pair').hidden=data.paired&&!changing;
  $('accounts').hidden=!data.accounts.length;
  $('settings').hidden=!data.paired;
  $('auto').checked=data.autostart;
  $('sync').disabled=data.syncing;
  $('login').hidden=!data.login;
  if(data.login){
    $('loginText').textContent=data.login.message;
    $('qr').hidden=!data.login.qr;
    if(data.login.qr&&$('qr').src!==data.login.qr)$('qr').src=data.login.qr;
  }
  draw(data.accounts);
}
$('pair').onsubmit=async(event)=>{
  event.preventDefault();
  if(await post('/pair',{code:$('code').value.trim()})){changing=false;$('code').value='';await refresh()}
};
$('cancel').onclick=()=>post('/login-cancel');
$('sync').onclick=()=>post('/sync');
$('unpair').onclick=()=>{changing=!changing;void refresh()};
$('auto').onchange=()=>post('/autostart',{enabled:$('auto').checked});
setInterval(()=>void refresh(),1500);
void refresh();
</script>
</body>
</html>`;
