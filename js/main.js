// Apps Script をウェブアプリとしてデプロイしたURL（https://script.google.com/macros/s/.../exec）。
// フォームの送信先（POST）と、受講者記事のRSS取得（GET ?feed=zenn）の両方に使う
// Google アナリティクス（GA4）の測定ID（G-XXXXXXXXXX）。空のあいだは計測タグを読み込まない
const GA_ID='';
(function(){
  if(!GA_ID)return;
  const s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(GA_ID);
  document.head.appendChild(s);
  window.dataLayer=window.dataLayer||[];
  window.gtag=function(){dataLayer.push(arguments);};
  gtag('js',new Date());gtag('config',GA_ID);
})();
// 計測イベントを送る（GA_ID が空なら何もしない）
function track(name,params){if(window.gtag)gtag('event',name,params||{});}

const ENDPOINT='https://script.google.com/macros/s/AKfycby_fce2Ifn4CFkmFK7caq3FvXr_Jz-CQBrWnC4CbggsBiZOWaPSL5VBx9FV5H0JOqBXjA/exec';

(function(){
  const tabs=[...document.querySelectorAll('.tab')];
  function show(t){
    tabs.forEach(x=>{const on=x===t;x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;document.getElementById(x.getAttribute('aria-controls')).hidden=!on;});
  }
  tabs.forEach((t,i)=>{
    t.addEventListener('click',()=>show(t));
    t.addEventListener('keydown',e=>{
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){const n=tabs[(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length];show(n);n.focus();}
    });
  });
  show(tabs.find(t=>t.getAttribute('aria-selected')==='true'));
})();

/* 資料請求・無料相談モーダル → Google Apps Script 経由でスプレッドシートに転記 */
(function(){

  const dlg=document.getElementById('contact');
  if(!dlg||typeof dlg.showModal!=='function')return; // 未対応ブラウザは #cta へのリンクのまま
  const form=dlg.querySelector('#contact-form');
  const title=dlg.querySelector('#contact-title');
  const err=dlg.querySelector('.cform-error');
  const done=dlg.querySelector('.cdone');
  const submit=form.querySelector('[type=submit]');
  const TITLES={doc:'資料をダウンロード',consult:'無料で相談する'};
  const DONE={doc:'下のボタンから、資料（PDF・14ページ）をダウンロードできます。',consult:'担当者から、日程調整のご連絡を差し上げます。'};

  function setType(type){
    form.elements.type.value=type;
    title.textContent=TITLES[type];
    form.querySelectorAll('[data-for]').forEach(el=>{
      const on=el.dataset.for===type;
      el.hidden=!on;
      el.querySelectorAll('input,select,textarea').forEach(i=>i.disabled=!on); // 非表示の必須項目は検証・送信しない
    });
  }
  function reset(){
    form.reset();form.hidden=false;done.hidden=true;err.hidden=true;
    submit.disabled=false;submit.textContent='送信する';
  }
  function open(type){
    reset();setType(type);dlg.showModal();
    form.elements.company.focus();
  }

  document.addEventListener('click',e=>{
    const a=e.target.closest('[data-cta]');
    if(!a)return;
    e.preventDefault();open(a.dataset.cta);
    if(a.dataset.cat&&form.elements.category)form.elements.category.value=a.dataset.cat; // 料金・助成金などのボタンは、ご相談の種類を選んでおく
    // どこのボタンから開いたか（ヘッダー・ヒーロー・中間CTA・料金・最後のCTA）
    const where=a.closest('header,section,aside');
    track('cta_click',{cta_type:a.dataset.cta,cta_location:where?(where.id||where.classList[0]||where.tagName.toLowerCase()):'other'});
  });
  form.addEventListener('change',e=>{if(e.target.name==='type')setType(e.target.value);});
  dlg.querySelector('.modal-close').addEventListener('click',()=>dlg.close());
  dlg.querySelector('.modal-close-done').addEventListener('click',()=>dlg.close());
  dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();}); // 背景クリックで閉じる

  function showDone(type){
    form.hidden=true;done.hidden=false;
    done.querySelector('p').textContent=DONE[type];
    done.querySelector('.cdl').hidden=type!=='doc'; // 資料請求のときだけダウンロードボタンを出す
    done.focus();
  }
  function fail(msg){
    err.textContent=msg;err.hidden=false;
    submit.disabled=false;submit.textContent='送信する';
  }

  form.addEventListener('submit',async e=>{
    e.preventDefault();
    err.hidden=true;
    if(!form.reportValidity())return;
    const type=form.elements.type.value;
    const data=new URLSearchParams(new FormData(form));
    data.set('page',location.href);
    // ご相談の種類は、スプレッドシートの列を増やさずに「ご相談内容」の先頭に入れて送る
    const cat=data.get('category');
    if(cat){const msg=(data.get('message')||'').trim();data.set('message','【'+cat+'】'+(msg?'\n'+msg:''));}
    if(form.elements.website.value){showDone(type);return;} // スパム対策（人には見えない欄）
    if(!ENDPOINT){fail('送信先が設定されていません（js/main.js の ENDPOINT）。');return;}
    submit.disabled=true;submit.textContent='送信中…';
    try{
      const res=await fetch(ENDPOINT,{method:'POST',body:data});
      const json=await res.json();
      if(!json.ok)throw new Error(json.error||'error');
      track('generate_lead',{form_type:type}); // 問い合わせ完了＝コンバージョン
      showDone(type);
    }catch(_){
      fail('送信できませんでした。時間をおいて再度お試しいただくか、お電話（03-6281-5088／東京支店）でお問い合わせください。');
    }
  });
})();

/* 動き：スクロールで順に表示・数字のカウントアップ・ヒーローの視差・ヘッダーの進捗バー・カードの傾きなど。
   視差効果を減らす設定や IntersectionObserver 非対応では何もしない＝完成形のまま表示 */
(function(){
  if(!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const root=document.documentElement;
  root.classList.add('js-anim');
  const $$=(q,c=document)=>[...c.querySelectorAll(q)];

  // 1つずつ表示する要素：[セレクタ, 動きの種類]
  [
    ['main section h2,.feat-h,.zenn-head h3','wipe'],
    ['.asset-lead,.uses-head p,.process-head>div>p,.works-head p,.curr .plan>p,.zenn-head p,.zenn-head .more,.final-sub,.final .ctas,.midcta .wrap>*,.doc,.arch,.articles,.aid-banner,.sb-sub,.sb-meet-body>div,.sb-caution','up'],
    ['.problems .conclude','left'],
    ['.pr-fig,.pbox','zoom'],
    ['.support-photo','curtain']
  ].forEach(([q,t])=>$$(q).forEach(el=>{if(!el.closest('.hero,.sb-hero'))el.dataset.rv=t;}));

  // 子要素を少しずつずらして表示するグループ：[親セレクタ, 子セレクタ, 動き, 間隔(秒)]
  [
    ['.checks','li','left',.09],
    ['.flow.new .steps','span','pop',.12],
    ['.flow.old .steps','span','pop',.12],
    ['.feat',':scope>div','up',.14],
    ['.uses-list','.use','left',.12],
    ['.lv','li','left',.1],
    ['.skills','li','right',.08],
    ['.works-list','li','up',.12],
    ['.support table','tr','left',.1],
    ['.day-list','li','left',.08],
    ['.faq','details','up',.06],
    ['.sb-keys','li','up',.12],
    ['.sb-check','li','left',.08]
  ].forEach(([pq,cq,t,step])=>$$(pq).forEach(p=>$$(cq,p).forEach((el,i)=>{
    if(el.closest('.hero'))return;
    el.dataset.rv=t;el.style.setProperty('--rd',(i*step).toFixed(2)+'s');
  })));

  // 数字のカウントアップ（先頭の0や小数点以下の桁はそのまま保つ）
  $$('.pbox .amount .num,.lv .dur .num,.feat .big,.sb-keys b.num').forEach(el=>{
    const raw=el.textContent.trim();
    if(/^\d+(\.\d+)?$/.test(raw))el.dataset.count=raw;
  });
  function fmt(raw,v){
    const dec=(raw.split('.')[1]||'').length;
    let s=dec?v.toFixed(dec):Math.round(v).toLocaleString('ja-JP');
    if(/^0\d/.test(raw))s=s.padStart(raw.length,'0');
    return s;
  }
  function countUp(el){
    const raw=el.dataset.count,to=parseFloat(raw),start=performance.now(),dur=1400;
    (function tick(now){
      const t=Math.min(1,(now-start)/dur);
      el.textContent=fmt(raw,to*(1-Math.pow(1-t,3)));
      if(t<1)requestAnimationFrame(tick);
    })(start);
  }

  // clip-path で隠した要素（見出しのワイプ・写真のカーテン）は交差が0と判定されるため、親要素を見張って代わりに動かす
  // 親は大きいこともあるので、割合ではなく「画面の下から12%に入ったら」で判定する
  const proxy=new Map();
  const io2=new IntersectionObserver(entries=>{
    entries.forEach(e=>{
      if(!e.isIntersecting)return;
      proxy.get(e.target).forEach(t=>t.classList.add('is-in'));io2.unobserve(e.target);
    });
  },{threshold:0,rootMargin:'0px 0px -12% 0px'});
  const io=new IntersectionObserver(entries=>{
    entries.forEach(e=>{
      const el=e.target;
      if(el.matches('.arch')){el.classList.toggle('is-in',e.isIntersecting);return;} // 構成図は画面外で止め、戻ったら再開
      if(!e.isIntersecting)return;
      if(el.dataset.count)countUp(el);else el.classList.add('is-in'); // ほかは一度動いたら完成形のまま
      io.unobserve(el);
    });
  },{threshold:.2,rootMargin:'0px 0px -6% 0px'});
  $$('[data-anim],[data-count],[data-rv]').forEach(el=>{
    if(el.dataset.count)el.textContent=fmt(el.dataset.count,0);
    if(el.dataset.rv==='wipe'||el.dataset.rv==='curtain'){
      const p=el.parentElement;
      if(!proxy.has(p)){proxy.set(p,[]);io2.observe(p);}
      proxy.get(p).push(el);return;
    }
    io.observe(el);
  });

  // ヘッダー：スクロールで影を付け、ページの読み進み具合をバーで出す。ヒーローは写真をゆっくり動かす
  const header=document.querySelector('header.top'),hero=document.querySelector('.hero');
  let ticking=false;
  function onScroll(){
    ticking=false;
    const y=scrollY,max=document.documentElement.scrollHeight-innerHeight;
    if(header){header.classList.toggle('is-scrolled',y>8);header.style.setProperty('--sp',max>0?(y/max).toFixed(4):0);}
    if(hero&&y<innerHeight*1.5)hero.style.setProperty('--py',(y*.3).toFixed(1)+'px');
  }
  addEventListener('scroll',()=>{if(!ticking){ticking=true;requestAnimationFrame(onScroll);}},{passive:true});
  onScroll();

  // マウス操作の端末だけ：カードの傾き、ボタンの吸い付き、紺の帯でカーソルを追う光
  if(!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  $$('.works-list a,.feat>div').forEach(el=>{
    el.classList.add('tilt');
    el.addEventListener('pointermove',e=>{
      const r=el.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
      el.style.setProperty('--rx',(-y*6).toFixed(2)+'deg');el.style.setProperty('--ry',(x*8).toFixed(2)+'deg');
      el.style.setProperty('--gx',((x+.5)*100).toFixed(1)+'%');el.style.setProperty('--gy',((y+.5)*100).toFixed(1)+'%');
    });
    el.addEventListener('pointerleave',()=>{el.style.removeProperty('--rx');el.style.removeProperty('--ry');});
  });
  $$('.btn').forEach(b=>{
    b.addEventListener('pointermove',e=>{
      const r=b.getBoundingClientRect();
      b.style.setProperty('--mx',((e.clientX-r.left-r.width/2)*.18).toFixed(1)+'px');
      b.style.setProperty('--my',((e.clientY-r.top-r.height/2)*.3).toFixed(1)+'px');
    });
    b.addEventListener('pointerleave',()=>{b.style.removeProperty('--mx');b.style.removeProperty('--my');});
  });
  $$('section.tone-d,.final').forEach(s=>{
    s.classList.add('spot');
    s.addEventListener('pointermove',e=>{
      const r=s.getBoundingClientRect();
      s.style.setProperty('--sx',(e.clientX-r.left)+'px');s.style.setProperty('--sy',(e.clientY-r.top)+'px');
    });
  });
})();

/* 受講者の記事：Apps Script 経由で Zenn のRSSを読み、新しい順に差し替える。
   取得できないときは index.html に書いてある記事のまま */
(function(){
  const list=document.querySelector('.articles[data-feed]');
  if(!list||!ENDPOINT||!window.fetch)return;
  const tpl=list.querySelector('li');
  fetch(ENDPOINT+'?feed=zenn').then(r=>r.json()).then(json=>{
    const items=(json&&json.ok&&Array.isArray(json.items)?json.items:[])
      .filter(a=>/^https:\/\/zenn\.dev\//.test(a.url)&&a.title);
    if(!items.length)return;
    list.replaceChildren(...items.map(a=>{
      const li=tpl.cloneNode(true);
      const d=new Date(a.date);
      const ymd=isNaN(d)?'':[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')];
      li.querySelector('a').href=a.url;
      const img=li.querySelector('img');
      if(/^https:\/\//.test(a.image))img.src=a.image;else img.remove();
      const t=li.querySelector('time');
      t.textContent=ymd?ymd.join('.'):'';t.dateTime=ymd?ymd.join('-'):'';
      li.querySelector('b').textContent=a.title;
      li.querySelector('.art-by span').textContent=a.author||'';
      return li;
    }));
  }).catch(()=>{});
})();
