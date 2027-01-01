# ruff: noqa: E501
ADMIN_HTML = """<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>SpotMySport · Admin</title>
<style>
:root{--forest:#1F4937;--forest-soft:#EAF1E7;--cream:#F6F3EC;--paper:#FFFEFB;--text:#17271E;--muted:#6D7971;--line:#E4DED2;--orange:#D96B2B;--red:#B5452F;--shadow:0 18px 40px rgba(15,32,22,.12)}
*{box-sizing:border-box}
body{margin:0;background:var(--cream);color:var(--text);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
button{font:inherit;cursor:pointer}
a{color:var(--forest)}
.wrap{max-width:920px;margin:0 auto;padding:28px 18px 64px}
.hero{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:22px}
.brand{display:flex;align-items:center;gap:12px}
.mark{width:42px;height:42px;border-radius:14px;background:var(--forest);color:#fff;display:grid;place-items:center;font-weight:800}
h1{margin:0;font-size:24px;letter-spacing:-.5px}
.sub{margin:0;color:var(--muted);font-size:12.5px}
.card{background:var(--paper);border:1px solid rgba(255,255,255,.9);border-radius:24px;box-shadow:var(--shadow);padding:20px}
.login{max-width:460px;margin:8vh auto;text-align:center}
.login p{color:var(--muted)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid transparent;border-radius:14px;padding:10px 15px;font-weight:700;text-decoration:none;background:var(--forest);color:#fff}
.btn.secondary{background:var(--forest-soft);color:var(--forest)}
.btn.danger{background:#FBEAE5;color:var(--red)}
.btn:disabled{opacity:.5;cursor:wait}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;align-items:center}
.filter{border:1px solid var(--line);background:var(--paper);border-radius:999px;padding:8px 13px;font-weight:700;color:var(--text)}
.filter.active{background:var(--forest);border-color:var(--forest);color:#fff}
.count{display:inline-block;margin-left:6px;opacity:.7;font-size:12px}
.toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}
.muted{color:var(--muted);font-size:12.5px}
.item{padding:16px;border:1px solid var(--line);border-radius:18px;margin-bottom:12px;background:#fff}
.item-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.item h2{margin:0;font-size:17px;letter-spacing:-.25px}
.kind{display:inline-block;padding:3px 9px;border-radius:999px;background:var(--forest-soft);color:var(--forest);font-size:11px;font-weight:800;margin-bottom:6px}
.kind.report{background:#FBF0E6;color:#B45C2A}
.status{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.4px;white-space:nowrap}
.status.pending{color:var(--orange)} .status.accepted{color:#2B7A50} .status.rejected{color:var(--red)}
.meta{display:grid;grid-template-columns:130px 1fr;gap:4px 12px;margin:10px 0;font-size:13px}
.meta dt{color:var(--muted)} .meta dd{margin:0;word-break:break-word}
.message{margin:10px 0;padding:10px 12px;background:var(--cream);border-radius:12px;white-space:pre-wrap;font-size:13.5px}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.empty{text-align:center;padding:34px 18px;color:var(--muted)}
.error{background:#FBEAE5;color:var(--red);border-radius:12px;padding:10px 12px;margin-bottom:12px;display:none}
.error.show{display:block}
.login-actions{display:flex;justify-content:center;gap:10px;margin-top:16px}
.hide{display:none!important}
footer{text-align:center;color:var(--muted);font-size:11.5px;margin-top:24px}
@media(max-width:600px){.wrap{padding:18px 12px 44px}.meta{grid-template-columns:1fr}.hero{align-items:flex-start}.card{border-radius:20px;padding:15px}}
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div class="brand"><div class="mark">S</div><div><h1>SpotMySport Admin</h1><p class="sub">Validation des contributions</p></div></div>
    <button id="logout" class="btn secondary hide" type="button">Déconnexion</button>
  </div>

  <section id="loading" class="card"><p class="muted">Chargement…</p></section>

  <section id="login-view" class="card login hide">
    <h1>Administration</h1>
    <p id="login-note">Connexion réservée au compte autorisé.</p>
    <div class="login-actions"><a id="login-link" class="btn" href="/admin/auth/login">Se connecter avec GitHub</a></div>
  </section>

  <section id="app-view" class="hide">
    <div id="error" class="error" role="alert"></div>
    <div class="filters" id="filters">
      <button class="filter active" data-status="pending" type="button">En attente<span class="count" id="count-pending">0</span></button>
      <button class="filter" data-status="accepted" type="button">Acceptées<span class="count" id="count-accepted">0</span></button>
      <button class="filter" data-status="rejected" type="button">Refusées<span class="count" id="count-rejected">0</span></button>
      <button class="filter" data-status="" type="button">Toutes</button>
    </div>
    <div class="toolbar"><span id="summary" class="muted"></span><button id="refresh" class="btn secondary" type="button">Rafraîchir</button></div>
    <div id="list"></div>
    <div class="actions" id="pager"><button id="prev" class="btn secondary" type="button">Précédent</button><button id="next" class="btn secondary" type="button">Suivant</button></div>
  </section>
  <footer>SpotMySport · page privée</footer>
</div>
<script>
(function(){
  var state={session:null,filter:'pending',page:1,limit:20,busy:false};
  var $=function(id){return document.getElementById(id)};
  var kindLabels={new_place:'Nouveau lieu',report:'Signalement'};
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function showError(msg){var el=$('error');el.textContent=msg||'';el.classList.toggle('show',!!msg)}
  function api(path,options){
    options=options||{};options.credentials='same-origin';options.headers=options.headers||{};
    if(options.body!==undefined){options.headers['Content-Type']='application/json'}
    return fetch(path,options).then(function(r){return r.json().catch(function(){return {}}).then(function(body){if(!r.ok){throw new Error(body.detail||'Erreur '+r.status)}return body})})
  }
  function show(view){['loading','login-view','app-view'].forEach(function(id){$(id).classList.toggle('hide',id!==view)});$('logout').classList.toggle('hide',view!=='app-view')}
  function render(data){
    $('count-pending').textContent=data.counts.pending;$('count-accepted').textContent=data.counts.accepted;$('count-rejected').textContent=data.counts.rejected;
    $('summary').textContent=data.total+' contribution'+(data.total>1?'s':'')+' · page '+state.page;
    var list=$('list');
    if(!data.items.length){list.innerHTML='<div class="card empty">Aucune contribution pour ce filtre.</div>'}
    else{
      list.innerHTML=data.items.map(function(c){
        var meta='<dt>Ville</dt><dd>'+esc(c.city_name||'—')+'</dd><dt>Adresse</dt><dd>'+esc(c.address||'—')+'</dd><dt>Sport</dt><dd>'+esc(c.sport||'—')+'</dd><dt>Coordonnées</dt><dd>'+esc(c.lat!=null&&c.lon!=null?c.lat.toFixed(5)+', '+c.lon.toFixed(5):'—')+'</dd><dt>Reçue</dt><dd>'+esc(new Date(c.created_at).toLocaleString('fr-FR'))+'</dd>';
        if(c.place_id){meta+='<dt>Lieu lié</dt><dd>#'+esc(c.place_id)+'</dd>'}
        if(c.lat!=null&&c.lon!=null){meta+='<dt>Carte</dt><dd><a href="https://www.openstreetmap.org/?mlat='+c.lat+'&mlon='+c.lon+'#map=18/'+c.lat+'/'+c.lon+'" target="_blank" rel="noopener">Voir la position</a></dd>'}
        meta+='</dl>';
        var actions='';
        if(c.status==='pending'){actions='<div class="actions"><button class="btn accept" data-id="'+c.id+'" data-kind="'+c.kind+'" type="button">'+(c.kind==='new_place'?'Accepter et créer le lieu':'Accepter')+'</button><button class="btn danger reject" data-id="'+c.id+'" type="button">Refuser</button></div>'}
        return '<article class="item"><div class="item-head"><div><span class="kind '+(c.kind==='report'?'report':'')+'">'+esc(kindLabels[c.kind]||c.kind)+'</span><h2>'+esc(c.name)+'</h2></div><span class="status '+esc(c.status)+'">'+esc(c.status)+'</span></div><dl class="meta">'+meta+'</dl><div class="message">'+esc(c.message)+'</div>'+actions+'</article>';
      }).join('');
      list.querySelectorAll('.accept').forEach(function(b){b.addEventListener('click',function(){act(b.dataset.id,'accept',b)})});
      list.querySelectorAll('.reject').forEach(function(b){b.addEventListener('click',function(){act(b.dataset.id,'reject',b)})});
    }
    $('pager').classList.toggle('hide',data.total<=state.limit);
    $('prev').disabled=state.page<=1;
    $('next').disabled=state.page*state.limit>=data.total;
  }
  function load(){
    if(!state.session)return;
    showError('');
    api('/api/v1/admin/contributions?status='+encodeURIComponent(state.filter)+'&page='+state.page+'&limit='+state.limit).then(render).catch(function(e){showError(e.message)})
  }
  function act(id,action,button){
    if(state.busy)return;
    if(action==='reject'&&!confirm('Refuser cette contribution ?'))return;
    state.busy=true;button.disabled=true;showError('');
    api('/api/v1/admin/contributions/'+id+'/'+action,{method:'POST',headers:{'X-CSRF-Token':state.session.csrf},body:'{}'}).then(function(){state.busy=false;load()}).catch(function(e){state.busy=false;button.disabled=false;showError(e.message)})
  }
  $('filters').addEventListener('click',function(e){var b=e.target.closest('button[data-status]');if(!b)return;state.filter=b.dataset.status;state.page=1;document.querySelectorAll('.filter').forEach(function(x){x.classList.toggle('active',x===b)});load()});
  $('refresh').addEventListener('click',load);
  $('prev').addEventListener('click',function(){if(state.page>1){state.page--;load()}});
  $('next').addEventListener('click',function(){state.page++;load()});
  $('logout').addEventListener('click',function(){fetch('/admin/auth/logout',{method:'POST',credentials:'same-origin'}).finally(function(){location.reload()})});
  api('/api/v1/admin/session').then(function(s){
    if(!s.configured){show('login-view');$('login-note').textContent='Admin non configuré : variables GitHub OAuth et ADMIN_SESSION_SECRET manquantes.';$('login-link').classList.add('hide');return}
    if(!s.authenticated){show('login-view');return}
    state.session=s;show('app-view');load();
  }).catch(function(e){show('login-view');$('login-note').textContent=e.message});
})();
</script>
</body>
</html>
"""
