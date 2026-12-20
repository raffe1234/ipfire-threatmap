// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

/* One live transport per page. Reconnects always establish a new baseline. */
(function () {
  'use strict';
  function startLive({EventSource, fetch, schedule, cancel, apply, status, sourceName, scope}) {
    const prefix=scope?scope.prefix:sourceName?'/api/'+sourceName:'/api';
    let source=null, timer=null, stopped=false, previous=null, controller=null;
    function accept(data, mode) {
      if(!data || (scope && !scope.matches(data)) || (sourceName && Boolean(data.demo)!==(sourceName==='demo')) || !Number.isSafeInteger(data.total) || data.total<0 ||
          !Number.isSafeInteger(data.received) || data.received<data.total || !Array.isArray(data.events)) {
        throw Error('Invalid snapshot');
      }
      const ipsTotal=data.ips?.total??0;
      if(data.ips && (!Number.isSafeInteger(ipsTotal)||ipsTotal<0||!Array.isArray(data.ips.events)))throw Error('Invalid IPS snapshot');
      const blocklistTotal=data.blocklists?.total??0;
      if(data.blocklists && (!Number.isSafeInteger(blocklistTotal)||blocklistTotal<0||!Array.isArray(data.blocklists.events)))throw Error('Invalid blocklist snapshot');
      const dnsTotal=data.dns?.total??0;
      if(data.dns && (!Number.isSafeInteger(dnsTotal)||dnsTotal<0||!Array.isArray(data.dns.events)||data.dns.events.length>100||typeof data.dns.domain_details!=='boolean'||typeof data.dns.client_details!=='boolean'))throw Error('Invalid DNS snapshot');
      if(scope?.firewallId && [data.events,data.ips?.events??[],data.blocklists?.events??[],data.dns?.events??[]].some(events=>events.some(e=>!scope.matches(e))))throw Error('Wrong firewall events');
      const reset=previous===null || dnsTotal<(previous?.dns?.total??0) || blocklistTotal<(previous?.blocklists?.total??0) || ipsTotal<(previous?.ips?.total??0) || data.total<previous.total || data.received<previous.received || Boolean(data.demo)!==Boolean(previous.demo) || data.demo?.generation!==previous.demo?.generation || data.session!==previous.session;
      const count=reset?0:Math.min(data.total-previous.total,data.events.length);
      const changed=reset || data.total!==previous.total;
      const ipsChanged=reset || ipsTotal!==(previous?.ips?.total??0);
      const ipsCount=reset?0:Math.min(ipsTotal-(previous?.ips?.total??0),data.ips?.events.length??0);
      const freshIPS=(data.ips?.events??[]).slice(0,ipsCount).reverse();
      const blocklistsChanged=reset||blocklistTotal!==(previous?.blocklists?.total??0);
      const blocklistCount=reset?0:Math.min(blocklistTotal-(previous?.blocklists?.total??0),data.blocklists?.events.length??0);
      const freshBlocklists=(data.blocklists?.events??[]).slice(0,blocklistCount).reverse();
      // Aggregate-only DNS has no event ring. One signal per new snapshot,
      // regardless of the number of hits or enabled detail fields.
      const freshDNS=!reset && Boolean(data.dns && previous.dns) && dnsTotal>previous.dns.total;
      previous=data;
      apply(data,{reset,changed,ipsChanged,freshIPS,blocklistsChanged,freshBlocklists,freshDNS,fresh:data.events.slice(0,count).reverse()});
      status(mode+(data.demo?(data.demo.paused?' · Demo paused':' · Demo running'):(data.received?'':' · Waiting for IPFire logs')));
    }
    async function poll() {
      if(stopped)return;
      controller=new AbortController();
      const timeout=schedule(()=>controller?.abort(),5000);
      try {
        const response=await fetch(prefix+'/events',{cache:'no-store',signal:controller.signal});
        if(!response.ok)throw Error('HTTP '+response.status);
        const data=await response.json();
        if(!stopped)accept(data,'Polling fallback');
      } catch {
        previous=null;
        if(!stopped)status('Server unreachable · Retrying');
      } finally {
        cancel(timeout);controller=null;
        if(!stopped)timer=schedule(poll,2000);
      }
    }
    if(typeof EventSource==='function') {
      source=new EventSource(prefix+'/stream');
      source.onopen=()=>{previous=null;};
      source.addEventListener('snapshot-v1',e=>{
        if(stopped)return;
        try{accept(JSON.parse(e.data),sourceName?'Connected':'Live · Connected');}
        catch{previous=null;status('Invalid live snapshot · Waiting for update');}
      });
      source.onerror=()=>{
        if(stopped)return;
        previous=null;
        if(source.readyState===2){
          source.close();source=null;
          status('Stream unavailable · Polling fallback');poll();
        }else status('Reconnecting…');
      };
    } else { status('Polling fallback');poll(); }
    return ()=>{
      stopped=true;
      if(source){source.close();source=null;}
      if(timer!==null)cancel(timer);
      controller?.abort();
    };
  }
  if(typeof module!=='undefined' && module.exports){module.exports={startLive};return;}
  window.threatMapLive=startLive;
}());
