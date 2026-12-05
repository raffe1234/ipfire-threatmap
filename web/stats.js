// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

/* Statistics over the existing bounded snapshot, never lifetime estimates. */
(function () {
  'use strict';
  const UNKNOWN='Unknown';
  const text=v=>typeof v==='string' && v.trim()?v.trim():'';
  const country=e=>/^[A-Z]{2}$/.test(e.location?.country||'')&&!['XX','ZZ','XD'].includes(e.location.country)?e.location.country:'';
  const countryNames=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(['en'],{type:'region',fallback:'none'}):null;
  function countryLabel(e){
    const code=country(e);
    if(!code)return UNKNOWN;
    return (countryNames?.of(code)||text(e.location?.country_name)||code)+' ('+code+')';
  }
  const asn=e=>Number.isInteger(e.location?.asn)&&e.location.asn>0?String(e.location.asn):'';
  const port=e=>(e.protocol==='TCP'||e.protocol==='UDP')?text(e.port):'';
  const dimensions={
    country:e=>[country(e),countryLabel(e)],
    source:e=>[text(e.source),text(e.source)||UNKNOWN],
    asn:e=>[asn(e),asn(e)?'AS'+asn(e)+(text(e.location?.organization)?' · '+text(e.location.organization):''):UNKNOWN],
    network:e=>[text(e.location?.network),text(e.location?.network)||UNKNOWN],
    port:e=>[port(e),port(e)||'No port / unknown'],
    rule:e=>[text(e.rule),text(e.rule)||UNKNOWN],
    protocol:e=>[text(e.protocol),text(e.protocol)||UNKNOWN]
  };
  const filterFields=['country','rule','protocol','port'];
  // Prefix the key so the missing-value bucket cannot collide with "all".
  const valueKey=key=>'v:'+key;
  function groups(events,field){
    const grouped=new Map();
    for(const e of events){
      const [key,label]=dimensions[field](e);
      if(!grouped.has(key))grouped.set(key,{key:valueKey(key),label,count:0,known:key!==''});
      const group=grouped.get(key);
      // Prefer the newest available organization name for each ASN.
      if(field==='asn'&&key&&group.label==='AS'+key&&label!==group.label)group.label=label;
      group.count++;
    }
    return [...grouped.values()].sort((a,b)=>b.count-a.count||(a.key<b.key?-1:a.key>b.key?1:0));
  }
  function summarize(events){
    const all={};
    for(const field of Object.keys(dimensions))all[field]=groups(events,field);
    return {size:events.length,distinctIPs:all.source.filter(x=>x.known).length,
      distinctCountries:all.country.filter(x=>x.known).length,
      unknownCountries:all.country.find(x=>!x.known)?.count||0,groups:all};
  }
  function filterEvents(events,filters){
    return events.filter(e=>filterFields.every(field=>!filters[field]||filters[field]===valueKey(dimensions[field](e)[0])));
  }
  function filterOptions(groups,selected,previousLabel=''){
    const options=[['','All'],...groups.map(g=>[g.key,g.label]).sort((a,b)=>a[1].localeCompare(b[1]))];
    if(selected&&!options.some(([key])=>key===selected)){
      const label=(previousLabel||selected.slice(2)).replace(/ \(not in buffer\)$/,'');
      options.push([selected,label+' (not in buffer)']);
    }
    return options;
  }
  const ruleClasses={DROP_INPUT:'rule-input',DROP_HOSTILE:'rule-hostile',DROP_FORWARD:'rule-forward'};
  function details(e){
    const loc=e.location;
    const flag=key=>typeof loc?.[key]==='boolean'?(loc[key]?'Yes':'No'):'Unknown';
    return [['Received (local time)',new Date(e.time).toLocaleString(undefined,{hourCycle:'h23'})],['Source IP',e.source],['Country',countryLabel(e)],
      ['Network prefix',text(loc?.network)||UNKNOWN],['ASN',asn(e)?'AS'+asn(e):UNKNOWN],['Organization',text(loc?.organization)||UNKNOWN],
      ['Firewall rule',e.rule],['Protocol',e.protocol],['Destination port',port(e)||'—'],
      ['GeoIP hostile flag',flag('hostile')],['GeoIP anycast flag',flag('anycast')],['GeoIP anonymous proxy flag',flag('anonymous_proxy')]];
  }
  const api={countryLabel,filterFields,groups,summarize,filterEvents,filterOptions,ruleClasses,details};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else window.threatMapStats=api;
})();
