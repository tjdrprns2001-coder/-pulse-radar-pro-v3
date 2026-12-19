'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const HOUR = 3600000;
  const CACHE = 'pulse.market.desk.v6';
  const endpoints = {
    scan: '/api/coin-scan?mode=summary&limit=500',
    market: '/api/market?minVolume=500000',
    ai: '/api/pulse-ai?mode=brief'
  };
  const valid = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const number = (v,d=0) => valid(v) ? Number(v).toLocaleString('ko-KR',{maximumFractionDigits:d}) : '—';
  const price = v => valid(v) && v>0 ? number(v,v>=100?2:v>=1?4:9) : '—';
  const pct = v => valid(v) ? (v>0?'+':'') + Number(v).toFixed(2)+'%' : '—';
  const shade = v => !valid(v) || Number(v)===0 ? '' : v>0 ? 'up' : 'down';
  const stamp = value => new Date(value || '').getTime();
  const time = value => valid(stamp(value)) ? new Date(value).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}) : '시각 미확인';
  const name = symbol => symbol.replace(/USDT$/,'');
  const node = (tag,text,cls='') => Object.assign(document.createElement(tag),{className:cls,textContent:text});
  let current, filter, timer;
  function nav(view,symbol){
    if(window !== parent) return parent.postMessage({type:'pulse-nav',view,symbol}, location.origin);
    const params = new URLSearchParams({view});
    if(symbol) params.set('symbol',symbol);
    location.assign('/pulse-unified.html?'+params);
  }
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>nav(b.dataset.view,b.dataset.symbol));
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{
    filter=b.dataset.filter;
    if(current) showList();
  });
  function showList(){
    const {scan, groups, bySymbol,old}=current;
    for(const b of document.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed',String(b.dataset.filter===(filter||'surge')));
    const rows=groups[filter||'surge'].slice(0,5);
    const box=$('candidates');
    box.replaceChildren();
    if(scan&&old){
      box.textContent='최신 결과를 확인할 수 없어 표시를 보류했어요.';
      $('basis').textContent='';
      return;
    }
    if(!rows.length) box.append(node('p',!scan?'스캔 데이터를 불러오지 못했어요. 새로고침을 눌러 주세요.':'현재 이 조건에 맞는 종목이 없어요.','empty'));
    rows.forEach((row,i)=>{
      const x=bySymbol.get(row.symbol) || row;
      const button=node('button','','candidate');
      const delta=filter==='leaders'?row.change:x.priceChange24h;
      const info=node('span',name(row.symbol));
      const label=filter==='leaders'?'상승률 순':String(x.scanClass?.label||'관찰').replace(/^[^가-힣A-Za-z0-9]+/u,'');
      info.append(node('small',label));
      const rank=node('span',String(i+1),'rank');
      const ticker=node('span','','ticker');
      ticker.append(rank,info);
      button.append(ticker,node('span',price(x.lastPrice)),node('strong',pct(delta),shade(delta)));
      button.onclick=()=>nav('report',row.symbol);
      box.append(button);
    });
    $('basis').textContent=!scan?'':filter==='leaders'?'시장 전체 · 24시간 등락률 기준':
      '요약 '+number(bySymbol.size)+'종목 기준 · 신뢰도와 후보 점수 순';
  }
  function render(data){
    const {scan,market,ai}=data;
    const breadth=scan?.marketBreadth || {};
    const scope=scan?.marketSource==='futures-only'?'무기한 선물':
      scan?.universeMeta?.spotCount>0&&scan.universeMeta.futuresCount>0?'현물·선물':'USDT 시장';
    $('coverage').textContent=scope+' · 24시간 · '+number(scan?.scanCount)+'종목';
    const {up,down,flat,median}=breadth;
    const total=Number(up)+Number(down)+Number(flat??0);
    const known=[up,down,median].every(valid)&&total>0;
    const state=!known?'시장 정보 부족':median>=2&&up>down*1.5?'강한 상승세':median>0&&up>down?'상승 우위':
      median<=-2&&down>up*1.5?'강한 하락세':median<0&&down>up?'하락 우위':'혼조세';
    $('marketState').textContent=state;
    $('updated').textContent=scan?time(scan.updatedAt)+' KST':'다시 시도';
    $('up').textContent='상승 '+number(up);
    $('down').textContent='하락 '+number(down);
    $('flat').textContent=valid(flat)?'보합 '+number(flat):'';
    $('breadth').style.background=known?'linear-gradient(90deg,var(--mint) '+100*up/total+'%,#647182 '+100*up/total+'% '+100*(total-down)/total+'%,var(--red) '+100*(total-down)/total+'%)':'';
    const items=Array.isArray(scan?.items)?scan.items.filter(x=>x?.symbol):[];
    const bySymbol=new Map(items.map(x=>[x.symbol,x]));
    for(const id of ['btc','eth']){
      const symbol=id.toUpperCase()+'USDT';
      const x=bySymbol.get(symbol);
      const m=market?.results?.find(r=>r.symbol===symbol);
      const change=x?x.priceChange24h:m?.change24;
      $(id).className=shade(change);
      $(id).textContent=pct(change);
      $(id+'Px').textContent=price(x?x.lastPrice:m?.price);
    }
    const old=!valid(stamp(scan?.updatedAt))||Date.now()-stamp(scan?.updatedAt)>=HOUR||stamp(scan?.updatedAt)>Date.now()+60000||scan.staleFallback;
    const warning=!scan?'스캔 연결 실패':old?'이전 데이터 · 후보 표시 보류':scan.partial?'일부 데이터 미수신':'';
    $('warning').textContent=[warning,scan?.sourceWarning].filter(Boolean).join(' · ');
    $('warning').hidden=!$('warning').textContent;
    const sorted=items.filter(x=>!old&&(!x.dataState||x.dataState==='live')&&x.tradeSignal?.level!=='진입 제외')
      .sort((x,y)=>(Number(y.tradeSignal?.confidence)||0)-(Number(x.tradeSignal?.confidence)||0)||(Number(y.candidateScore)||0)-(Number(x.candidateScore)||0));
    const groups={
      surge:sorted.filter(x=>x.scanClass?.key==='PRE-SURGE'),
      watch:sorted.filter(x=>['ACCUMULATION-PRE','META-PRE','ANOMALY'].includes(x.scanClass?.key)||
        (x.scanClass?.key==='SECTOR-ROTATION'&&x.tradeSignal?.level==='관찰')),
      leaders:old?[]:(breadth.leaders||[]).filter(x=>x.symbol&&x.change>0)
    };
    current={scan,groups,bySymbol,old};
    $('surgeCount').textContent=old?'—':groups.surge.length;
    if(!filter&&scan&&!old) filter=groups.surge.length?'surge':groups.watch.length?'watch':'surge';
    showList();
    
    $('brief').textContent=ai?.summary||'현재 브리핑을 불러올 수 없어요.';
    $('briefMode').textContent=ai?(ai.aiGenerated?'AI':'규칙 기반')+' · '+time(ai.generatedAt||ai.updatedAt):'미수신';
    $('expand').hidden=$('brief').textContent.length<100;
    $('watchlist').replaceChildren();
    for(const w of (ai?.watch||[]).slice(0,7)){
      if(!w.symbol)continue;
      const button=node('button',name(w.symbol));
      button.append(node('small',w.title||w.category||'관심 종목'));
      button.onclick=()=>nav('report',w.symbol);
      $('watchlist').append(button);
    }
    $('sources').textContent='Binance '+scope+' '+number(scan?.scanCount)+'종목 · 중앙값 '+pct(median)+' · 확장 시장 '+number(market?.total)+'종목. 홈은 1시간마다 갱신됩니다. AI 브리핑의 집계 시점과 대상은 스캔과 다를 수 있습니다.';
    $('warnings').textContent=(ai?.dataWarnings||[]).join(' ');
    $('eventSummary').textContent=ai?.eventSummary||'확인된 이벤트 요약이 없어요.';
    $('events').replaceChildren();
    for(const x of (ai?.eventCatalysts||[]).slice(0,5)){
      const event=node('p',[x.symbol,x.titleKo||x.eventTypeKo].filter(Boolean).join(' · '));
      event.append(node('small',[x.timingKo,x.sourceTierKo,x.technicalStateKo].filter(Boolean).join(' · ')));
      $('events').append(event);
    }
  }
  $('expand').onclick=()=>{
    const open=$('brief').classList.toggle('open');
    $('expand').textContent=open?'접기':'더 읽기';
    $('expand').setAttribute('aria-expanded',String(open));
  };
  async function request(url){
    const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),45000);
    try{
      const res=await fetch(url,{cache:'no-store',signal:ctrl.signal});
      if(!res.ok)return null;
      const value=await res.json();
      return value.ok===false||value.status==='error'?null:value;
    } catch {return null} finally {clearTimeout(timeout)}
  }
  function schedule(ms){clearTimeout(timer);timer=setTimeout(refresh,ms)}
  async function refresh(){
    if($('refresh').disabled)return;
    $('refresh').disabled=true;
    $('updated').textContent='갱신 중';
    const data={};
    try{
      await Promise.all(Object.entries(endpoints).map(async ([key,url])=>{
        const response=await request(url);
        data[key]=key==='scan'&&!Array.isArray(response?.items)?null:response;
        if('scan' in data)render(data);
      }));
      if(data.scan && data.market && data.ai){
        try{localStorage.setItem(CACHE,JSON.stringify(data))}catch{}
      } else {try{localStorage.removeItem(CACHE)}catch{}}
    }finally{
      $('refresh').disabled=false;
      const age=Date.now()-stamp(data.scan?.updatedAt);
      schedule(age>=0&&age<HOUR ? Math.max(60000,HOUR-age) : HOUR);
    }
  }
  $('refresh').onclick=refresh;
  let cached;
  try{cached=JSON.parse(localStorage.getItem(CACHE))}catch{}
  const age=Date.now()-stamp(cached?.scan?.updatedAt);
  if(age>=0&&age<HOUR){render(cached);schedule(HOUR-age)}else refresh();
})();
