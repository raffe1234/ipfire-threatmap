// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

/* Lightweight local SVG map; no external dependencies. */
(function () {
  'use strict';
  const colors = {DROP_INPUT:'#ff4569', DROP_HOSTILE:'#d78bfa', DROP_FORWARD:'#ffb34e',IPS:'#51d6ff',BLOCKLIST:'#e9c34b',DNS:'#a78bfa'};
  // CSS custom properties keep existing SVG signals responsive to Follow
  // System without rebuilding paths, gradients or marker history.
  const roomPaint=(role,native)=>`var(--room-light-${role},${native})`;
  function roomEventPalette(native,groupFirewall=false){
    const roles={DROP_INPUT:'firewall',DROP_HOSTILE:groupFirewall?'firewall':'hostile',DROP_FORWARD:groupFirewall?'firewall':'forward',IPS:'ips',BLOCKLIST:'warning',DNS:'dns'};
    return Object.fromEntries(Object.entries(native).map(([rule,color])=>[rule,roomPaint(roles[rule]||'firewall',color)]));
  }
  const key = e => JSON.stringify([e.time,e.source,e.rule,e.protocol,e.port]);
  function freshEvents(previous, events) {
    // Snapshot is newest first. Count duplicates rather than treating a key as unique.
    const counts = new Map();
    for (const e of previous) counts.set(key(e),(counts.get(key(e))||0)+1);
    const result = [];
    for (const e of events) {
      const k=key(e), n=counts.get(k)||0;
      if(n) counts.set(k,n-1); else result.push(e);
    }
    return result.reverse();
  }
  // IPS and blocklists share the mapped-peer eligibility predicate.
  // The browser does not infer direction or perform GeoIP lookups.
  function mapPeers(events,direction) {
    return events.filter(e=>(e.direction==='inbound'||e.direction==='outbound')&&(!direction||e.direction===direction)&&e.external_peer&&e.location&&validLocation(e.location.country));
  }
  function mapInboundPeers(events){return mapPeers(events,'inbound');}
  // Coordinates use the fixed 1000 x 500 map, not screen pixels. Keeping
  // control points inside the map also keeps the entire Bezier inside it.
  const MAP_WIDTH=1000, MAP_HEIGHT=500, MIN_RISE=40, MAX_RISE=90;
  function room(p,v){
    let limit=Infinity;
    for(const [i,size] of [[0,MAP_WIDTH],[1,MAP_HEIGHT]]){
      if(v[i]>0)limit=Math.min(limit,(size-p[i])/v[i]);
      if(v[i]<0)limit=Math.min(limit,-p[i]/v[i]);
    }
    return Math.max(0,limit);
  }
  const offset=(p,v,t)=>[p[0]+v[0]*t,p[1]+v[1]*t];
  const LOOP_ANGLES=[0,45,-45,90,-90,135,-135,180];
  function loopVectors(angle){
    const rad=angle*Math.PI/180, u=[Math.sin(rad),-Math.cos(rad)], v=[-u[1],u[0]];
    return {u,c:offset([76*u[0],76*u[1]],v,-44),d:offset([76*u[0],76*u[1]],v,44)};
  }
  function curve(a,b) {
    const dx=b[0]-a[0],dy=b[1]-a[1],distance=Math.hypot(dx,dy);
    const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    if(distance<1){
      // A teardrop with distinct outgoing/returning tangents. Prefer north,
      // rotate inward near map edges/corners, and scale only if necessary.
      let best;
      for(const angle of LOOP_ANGLES){
        const {c,d}=loopVectors(angle);
        const scale=Math.min(1,room(mid,c),room(mid,d));
        if(!best||scale>best.scale)best={c,d,scale};
        if(scale===1)break;
      }
      return `M${a}C${offset(mid,best.c,best.scale)} ${offset(mid,best.d,best.scale)} ${b}`;
    }
    // Perpendicular displacement at t=.5 is half the control offset.
    // Prefer upward (rightward for vertical chords); flip if it fits better.
    let n=[dy/distance,-dx/distance];
    if(n[1]>0||(n[1]===0&&n[0]<0))n=n.map(x=>-x);
    const desired=2*Math.min(MAX_RISE,Math.max(MIN_RISE,distance*.15));
    const other=n.map(x=>-x), forward=room(mid,n), backward=room(mid,other);
    if(forward<desired&&backward>forward)n=other;
    const control=offset(mid,n,Math.min(desired,room(mid,n)));
    // Deliberately use the displayed map chord, including across the date
    // line: this is a visual connection, never a geographic network route.
    return `M${a}Q${control} ${b}`;
  }
  // The first half of a slightly enlarged same-country teardrop, ending
  // at its apex. This is display geometry, not a geographic DNS endpoint.
  function dnsGeometry(a) {
    let best;
    for(const angle of LOOP_ANGLES){
      const {u,c,d}=loopVectors(angle);
      // De Casteljau subdivision of the closed cubic at t=.5.
      const p=c.map(x=>x/2), q=c.map((x,i)=>x/2+d[i]/4), apex=c.map((x,i)=>.375*(x+d[i]));
      const w1=offset(apex,u,-8), w2=offset(apex,u,8);
      // Bound the cubic control points and both ends of the barrier.
      const scale=Math.min(1.35,...[p,q,apex,w1,w2].map(v=>room(a,v)));
      if(!best||scale>best.scale)best={p,q,apex,w1,w2,scale};
      if(scale===1.35)break;
    }
    const point=v=>offset(a,v,best.scale), b=point(best.apex);
    return {d:`M${a}C${point(best.p)} ${point(best.q)} ${b}`, b,
      barrier:`M${point(best.w1)}L${point(best.w2)}`};
  }
  function project(lon,lat) {return [(lon+180)*1000/360,(90-lat)*500/180];}
  const radians=Math.PI/180, degrees=180/Math.PI;
  const wrapLongitude=lon=>((lon+180)%360+360)%360-180;
  // A stylized full-world, rounded pseudocylindrical map. Three fixed
  // central meridians keep the destination nearer the middle without hiding
  // the far hemisphere. The small inset protects markers at the map seam.
  const globeRadius=224, globeCenter=[500,250], globeMapRadius=213;
  function globeRegion(point){
    const lon=point?point[0]*.36-180:0;
    return lon < -30?'americas':lon >= 60?'asia-pacific':'atlantic';
  }
  function globeProjection(region='atlantic'){
    const center=region==='americas'?-90:region==='asia-pacific'?120:0;
    const shift=center*1000/360;
    function localPoint(x,y){
      const lon=x/500-1,lat=1-y/250;
      const h=.96*(.8*lat+.2*lat*lat*lat);
      const w=Math.sqrt(Math.max(0,1-h*h));
      const u=.55*lon+.45*Math.sin(lon*Math.PI/2);
      return [globeCenter[0]+globeMapRadius*w*u,globeCenter[1]-globeMapRadius*h*(1-.085*u*u)];
    }
    function point(x,y){return localPoint(((x-shift)%1000+1000)%1000,y);}
    return {point,localPoint,center,shift,region};
  }
  const xyString=p=>p.map(n=>n.toFixed(2)).join(',');
  const pathPoints=part=>[...part.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
  function projectedLine(points,projection,closed=false){
    if(!points.length)return '';
    const result=[projection.localPoint(...points[0])];
    const edges=closed?points.length:points.length-1;
    for(let i=0;i<edges;i++){
      const a=points[i],b=points[(i+1)%points.length];
      const n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/8));
      for(let j=1;j<=n;j++)result.push(projection.localPoint(a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n));
    }
    return 'M'+result.map(xyString).join('L')+(closed?'Z':'');
  }
  // The actual projected world footprint: both seam edges and both polar
  // edges, using the same interpolation as land and the decorative Arctic ice.
  // The larger circular clip is only a safety margin for event graphics.
  function globeSilhouette(projection){
    return projectedLine([[0,0],[500,0],[1000,0],[1000,250],[1000,500],[500,500],[0,500],[0,250]],projection,true);
  }
  // Decorative dial: 0° at the top, clockwise, independent of geography.
  // Keep the entire label ring inside the default 500 x 500 viewBox.
  function globeDial(){
    return Array.from({length:24},(_,i)=>{
      const angle=i*15,a=angle*radians,major=i%2===0;
      const at=r=>[500+r*Math.sin(a),250-r*Math.cos(a)];
      return {angle,major,start:at(major?220:224),end:at(230),label:major?at(240):null};
    });
  }
  function globeLand(path,projection){
    // Translate rings as a whole, then clip copies at the new seam. Wrapping
    // individual vertices would connect unrelated sides of the world.
    let result='';
    for(const part of path.match(/M[^Z]+Z/g)||[]){
      const points=pathPoints(part);
      for(const offset of [-1000,0,1000]){
        const shifted=points.map(([x,y])=>[x-projection.shift+offset,y]);
        if(!shifted.some(p=>p[0]>=0)||!shifted.some(p=>p[0]<=1000))continue;
        const ring=clipPolygonX(clipPolygonX(shifted,0,x=>x>=0),1000,x=>x<=1000);
        if(ring.length>=3)result+=projectedLine(ring,projection,true);
      }
    }
    return result;
  }
  // Decorative Arctic ice silhouette, not actual or seasonal ice coverage.
  function globePolarIce(projection){
    const edge=Array.from({length:181},(_,i)=>{
      const x=i*1000/180,lon=(x*.36-180+projection.center)*radians;
      const lat=79+1.6*Math.sin(lon*3)+.9*Math.cos(lon*7)+.4*Math.sin(lon*17);
      return [x,project(0,lat)[1]];
    });
    return projectedLine([[0,0],[1000,0],...edge.reverse()],projection,true);
  }
  function clipPolygonX(points,edge,keep){
    const output=[];
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],insideA=keep(a[0]),insideB=keep(b[0]);
      if(insideA)output.push(a);
      if(insideA!==insideB)output.push([edge,a[1]+(b[1]-a[1])*(edge-a[0])/(b[0]-a[0])]);
    }
    return output;
  }
  function globeSolar(sun,projection){
    // Clip the common night geometry at the selected map seam BEFORE projection.
    // Do not wrap individual vertices: that would draw false seam chords.
    const flat=solarPaths({lon:wrapLongitude(sun.lon-projection.center),lat:sun.lat});
    const shade=(flat.shade.match(/M[^Z]+Z/g)||[]).map(r=>{
      const ring=clipPolygonX(clipPolygonX(pathPoints(r),0,x=>x>=0),1000,x=>x<=1000);
      return ring.length>=3?projectedLine(ring,projection,true):'';
    }).join('');
    let terminator='';
    for(const part of flat.terminator.match(/M[^M]+/g)||[]){
      const points=pathPoints(part);let run=[];
      const flush=()=>{if(run.length>1)terminator+=projectedLine(run,projection);run=[];};
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],dx=b[0]-a[0];
        if(!dx&&(a[0]<0||a[0]>1000)){flush();continue;}
        const t0=dx?Math.max(0,Math.min((0-a[0])/dx,(1000-a[0])/dx)):0;
        const t1=dx?Math.min(1,Math.max((0-a[0])/dx,(1000-a[0])/dx)):1;
        if(t0>t1){flush();continue;}
        const at=t=>[Math.max(0,Math.min(1000,a[0]+dx*t)),a[1]+(b[1]-a[1])*t];
        if(!run.length||t0>0){flush();run=[at(t0)];}
        run.push(at(t1));if(t1<1)flush();
      }
      flush();
    }
    return {shade,terminator};
  }
  function globeCurve(a,b){
    // Bezier control points are inside the disk; the curve stays visible.
    const d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(d<1){const dx=500-a[0],dy=250-a[1],n=Math.hypot(dx,dy),u=n>1?[dx/n,dy/n]:[0,-1];const p=offset(a,u,55);return `M${a}C${offset(p,[-u[1],u[0]],24)} ${offset(p,[u[1],-u[0]],24)} ${b}`;}
    const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],c=offset(mid,[ (b[1]-a[1])/d,-(b[0]-a[0])/d],Math.min(85,d*.32));
    const r=Math.hypot(c[0]-500,c[1]-250),f=Math.min(1,(globeRadius-3)/Math.max(1,r));
    return `M${a}Q${500+(c[0]-500)*f},${250+(c[1]-250)*f} ${b}`;
  }
  function globeDNS(a){
    const dx=500-a[0],dy=250-a[1],n=Math.hypot(dx,dy),u=n>1?[dx/n,dy/n]:[0,-1];
    const b=offset(a,u,39),v=[-u[1],u[0]],p=offset(offset(a,u,14),v,15),q=offset(b,v,15);
    return {d:`M${a}C${p} ${q} ${b}`,b,barrier:`M${offset(b,v,-8)}L${offset(b,v,8)}`};
  }
  // Approximate solar coordinates from J2000, adequate for a visual geometric
  // horizon (no refraction, terrain, weather or twilight). Use UTC, not civil time.
  function solarPosition(time){
    const days=time/86400000-10957.5; // 2000-01-01 12:00 UTC
    if(!Number.isFinite(days))return null;
    const mean=wrapLongitude(280.460+0.9856474*days);
    const anomaly=wrapLongitude(357.528+0.9856003*days)*radians;
    const longitude=(mean+1.915*Math.sin(anomaly)+0.020*Math.sin(2*anomaly))*radians;
    const obliquity=(23.439-0.0000004*days)*radians;
    const rightAscension=Math.atan2(Math.cos(obliquity)*Math.sin(longitude),Math.cos(longitude))*degrees;
    const declination=Math.asin(Math.sin(obliquity)*Math.sin(longitude))*degrees;
    const sidereal=280.46061837+360.98564736629*days;
    return {lon:wrapLongitude(rightAscension-sidereal),lat:declination};
  }
  // Night is the hemisphere opposite the Sun. Sample the two horizon branches
  // in unwrapped coordinates, close the fill at the poles, and repeat across
  // the date line. The stroke excludes the artificial closure and seam edges.
  function solarPaths({lon,lat}){
    const center=project(wrapLongitude(lon+180),0)[0];
    const limit=90-Math.abs(lat), tangent=Math.tan(lat*radians);
    const horizon=[];
    if(Math.abs(lat)<1e-8){
      horizon.push([0,250],[500,250]);
    }else{
      for(let i=0;i<=180;i++){
        const latitude=limit*Math.cos(Math.PI*i/180);
        const half=i===0?(lat>0?0:180):i===180?(lat>0?180:0):Math.acos(Math.max(-1,Math.min(1,Math.tan(latitude*radians)*tangent)))*degrees;
        horizon.push([project(0,latitude)[1],half*1000/360]);
      }
    }
    const rows=[[0,horizon[0][1]],...horizon,[500,horizon.at(-1)[1]]];
    const point=(x,y)=>`${x.toFixed(3)},${y.toFixed(3)}`;
    const branch=(values,x,sign)=>values.map(([y,w])=>point(x+sign*w,y)).join('L');
    let shade='',terminator='';
    for(const offset of [-1000,0,1000]){
      const x=center+offset;
      if(x+500<0||x-500>1000)continue;
      shade+=`M${branch(rows,x,-1)}L${branch([...rows].reverse(),x,1)}Z`;
      terminator+=`M${branch(horizon,x,-1)}M${branch(horizon,x,1)}`;
    }
    return {shade,terminator};
  }
  // Hand-authored approximate urban anchors (longitude, latitude). Decorative,
  // not population, illumination, surveillance or observed traffic data.
  const urbanAnchors=Object.freeze([
    [-123,49],[-122,47],[-122,38],[-118,34],[-112,33],[-105,40],[-97,33],[-95,30],[-90,30],[-87,42],[-84,34],[-80,26],[-77,39],[-74,41],[-71,42],[-79,44],[-74,46],[-99,19],[-103,21],[-90,15],[-79,9],[-82,23],[-70,19],[-66,10],[-74,5],[-78,0],[-77,-12],[-70,-33],[-58,-34],[-56,-35],[-47,-16],[-46,-24],[-43,-23],[-38,-13],[-35,-8],[-60,-3],
    [-9,39],[-4,40],[2,41],[0,51],[2,49],[5,52],[4,51],[9,49],[13,52],[11,48],[12,56],[18,59],[25,60],[11,60],[21,52],[15,50],[16,48],[19,47],[12,42],[23,38],[26,44],[29,41],[31,50],[37,56],[30,60],[-8,34],[3,37],[10,37],[31,30],[29,31],[-17,15],[-4,5],[3,7],[15,-4],[13,-9],[28,-26],[18,-34],[37,-1],[39,-7],[39,9],[33,15],
    [35,32],[44,33],[51,36],[47,25],[55,25],[39,21],[46,25],[69,41],[77,43],[67,25],[74,31],[77,29],[73,19],[78,17],[80,13],[77,13],[88,23],[90,24],[85,28],[80,7],[96,17],[100,14],[105,21],[107,11],[102,3],[104,1],[107,-6],[113,-7],[121,15],[120,24],[114,23],[113,23],[121,31],[118,32],[116,40],[117,39],[104,31],[107,30],[114,31],[127,38],[129,35],[135,35],[140,36],[141,43],[131,43],[135,-35],[115,-32],[145,-38],[151,-34],[153,-27],[174,-37],[175,-41]
  ]);
  function solarRenderer(mode,shade,line,nightClip=null){
    let lastMinute=null;
    return time=>{
      if(mode==='off'||!Number.isFinite(time))return;
      const minute=Math.floor(time/60000);
      if(minute===lastMinute)return;
      const paths=solarPaths(solarPosition(minute*60000));
      if(mode==='shade')shade.setAttribute('d',paths.shade);
      line.setAttribute('d',paths.terminator);
      if(nightClip)nightClip.setAttribute('d',paths.shade);
      lastMinute=minute;
    };
  }
  function validLocation(code) {return typeof code==='string' && /^[A-Z]{2}$/.test(code);}
  // One monotonic last-observed time per mapped country, across eligible
  // geographic families. Not a count, severity score or historical replay.
  function thermalMemory(known,duration=300000){
    const last=new Map();
    function observe(events,now){
      if(duration<=0)return;
      for(const e of events){const code=e.location?.country;if(known.has(code))last.set(code,now);}
    }
    function levels(now){
      const result=new Map();
      for(const [code,t] of last){
        const age=now-t;
        if(age<0||age>=duration)last.delete(code);
        else result.set(code,age<duration/4?3:age<duration*7/12?2:1);
      }
      return result;
    }
    return {observe,levels,clear:()=>last.clear()};
  }
  function thermalEvents(firewall,ips,blocklists){return [...firewall,...mapInboundPeers(ips),...mapInboundPeers(blocklists)];}
  // Last newly observed event per country AND family. A snapshot never seeds
  // the clock, so old retained records cannot reappear after reconnect.
  function markerMemory(known,duration){
    const families=['firewall','ips','blocklists'],last=new Map(families.map(f=>[f,new Map()]));
    function observe(family,events,now){
      const times=last.get(family);if(!times)return;
      for(const e of events){const code=e.location?.country;if(known.has(code))times.set(code,now);}
    }
    function opacity(family,code,now){
      const times=last.get(family),t=times?.get(code),age=now-t;
      if(!Number.isFinite(age)||age<0||age>=duration){times?.delete(code);return 0;}
      // Ten discrete levels, avoiding continuous rendering or per-marker timers.
      return Math.ceil(10*(1-age/duration))/10;
    }
    function prune(now){for(const [family,times] of last)for(const code of times.keys())opacity(family,code,now);}
    return {observe,opacity,prune,clear:()=>{for(const times of last.values())times.clear();}};
  }
  function arrivalKind(e){
    if(e.rule==='IPS')return e.action==='blocked'?'shield':'detection';
    if(e.rule==='BLOCKLIST'||['DROP_INPUT','DROP_HOSTILE','DROP_FORWARD'].includes(e.rule))return 'shield';
    return 'detection';
  }
  const TACTICAL_RADII=[25,55,90,135,190], RING_ECHO_MS=700;
  // All event paths are generated locally as one quadratic or cubic Bezier.
  // Build a bounded arc-length table from that same path, without consulting
  // the SVG layout engine. No cache survives the active event's lifetime.
  function arcGeometry(d){
    const n=d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
    const cubic=d.includes('C'),steps=cubic?256:128;
    const x=new Float64Array(steps+1),y=new Float64Array(steps+1),dist=new Float64Array(steps+1);
    x[0]=n[0];y[0]=n[1];
    for(let i=1;i<=steps;i++){
      const t=i/steps,u=1-t;
      for(let j=0;j<2;j++){
        const v=cubic?u*u*u*n[j]+3*u*u*t*n[j+2]+3*u*t*t*n[j+4]+t*t*t*n[j+6]:u*u*n[j]+2*u*t*n[j+2]+t*t*n[j+4];
        (j?y:x)[i]=v;
      }
      dist[i]=dist[i-1]+Math.hypot(x[i]-x[i-1],y[i]-y[i-1]);
    }
    const length=dist[steps];
    function at(distance){
      if(distance<=0||!length)return {x:x[0],y:y[0]};
      if(distance>=length)return {x:x[steps],y:y[steps]};
      let lo=0,hi=steps;
      while(hi-lo>1){const mid=(lo+hi)>>1;if(dist[mid]<=distance)lo=mid;else hi=mid;}
      const span=dist[hi]-dist[lo],t=span?(distance-dist[lo])/span:0;
      return {x:x[lo]+(x[hi]-x[lo])*t,y:y[lo]+(y[hi]-y[lo])*t};
    }
    // Intersect the existing bounded numerical polyline with the five
    // displayed circles, only as far as the animated head will travel.
    // No SVG layout reads, per-frame search or extra animation clock.
    function ringCrossings(center,endFraction=1){
      const limit=length*Math.max(0,Math.min(1,endFraction)),hits=[],last=new Map();
      for(let i=1;i<=steps&&dist[i-1]<limit;i++){
        const px=x[i-1]-center[0],py=y[i-1]-center[1],dx=x[i]-x[i-1],dy=y[i]-y[i-1];
        const a=dx*dx+dy*dy;if(!a)continue;
        const b=2*(px*dx+py*dy),p2=px*px+py*py;
        for(const radius of TACTICAL_RADII){
          // A same-country loop can cross a circle in both directions.
          // Bound all effects to at most two crossings per displayed ring.
          let previous=last.get(radius);
          if(previous?.count>=2)continue;
          const discriminant=b*b-4*a*(p2-radius*radius);
          if(discriminant<=0)continue; // a tangent is not a crossing
          const root=Math.sqrt(discriminant);
          for(const t of [(-b-root)/(2*a),(-b+root)/(2*a)]){
            if(t<=0||t>1||previous?.count>=2)continue;
            const distance=dist[i-1]+t*(dist[i]-dist[i-1]);
            if(distance>limit||Math.abs(distance-(previous?.distance??-Infinity))<.001)continue;
            const angle=Math.atan2(py+t*dy,px+t*dx);
            hits.push({radius,distance,angle});
            previous={distance,count:(previous?.count??0)+1};last.set(radius,previous);
          }
        }
      }
      return hits.sort((a,b)=>a.distance-b.distance);
    }
    return {length,at,ringCrossings};
  }
  // Twenty map units along the circle, brightest at the crossing point
  // and symmetric dim wings. Its length stays constant for all radii.
  function reticleFlashPaths(center,radius,angle){
    const point=offset=>{
      const a=angle+offset/radius;
      return `${(center[0]+radius*Math.cos(a)).toFixed(2)} ${(center[1]+radius*Math.sin(a)).toFixed(2)}`;
    };
    return [[-10,-7,.18],[-7,-4,.48],[-4,4,1],[4,7,.48],[7,10,.18]].map(([start,end,opacity])=>({
      d:`M${point(start)}A${radius} ${radius} 0 0 1 ${point(end)}`,opacity
    }));
  }
  // Six short dashes travel with the head; no permanent line behind it.
  // Three equal bright dashes share one path, followed by three dim levels.
  // Never extrapolate before the origin or beyond the observed curve.
  function tacticalTrail(geometry,distance){
    const paths=['','','',''];
    for(let i=0;i<6;i++){
      const end=Math.min(geometry.length,distance-9*i),start=Math.max(0,end-5);
      if(end<=start)continue;
      const a=geometry.at(start),b=geometry.at(end),lane=i<3?0:i-2;
      paths[lane]+=`M${a.x.toFixed(2)} ${a.y.toFixed(2)}L${b.x.toFixed(2)} ${b.y.toFixed(2)} `;
    }
    return paths;
  }
  function minimalHeadOpacity(progress){
    return Math.max(0,Math.min(1,(.96-progress)/.23));
  }
  // Start each event on its own clock, independent of the SVG document timeline.
  function startArcMotion(path,glow,dot,schedule,cancel,onArrival=()=>{},duration=1800,onProgress,outbound=false,endFraction=1,geometry=arcGeometry(path.getAttribute('d')),tail=null,fade=false,trailGradient=null) {
    const {length,at}=geometry;
    let frame=null,start=null,stopped=false;
    if(!tail)for(const line of [path,glow]){
      // Normalize SVG dash distances to the numerical length table.
      if(length>0)line.setAttribute('pathLength',String(length));
      line.setAttribute('stroke-dasharray',`${length} ${length}`);
    }
    function draw(progress){
      const distance=length*progress*endFraction,point=at(distance);
      if(tail)tacticalTrail(geometry,distance).forEach((d,i)=>tail[i].setAttribute('d',d));
      else if(trailGradient){
        // Move a bounded visible section along the curve. The previous
        // origin is fully erased as the transparent rear follows the head.
        const trailLength=Math.min(180,length*endFraction*.48),rear=Math.max(0,distance-trailLength),visible=distance-rear;
        const a=at(rear),b=point;
        for(const [key,value] of Object.entries({x1:a.x,y1:a.y,x2:b.x,y2:b.y}))trailGradient.setAttribute(key,String(value));
        for(const line of [path,glow]){
          line.setAttribute('stroke-dasharray',`${visible} ${length+1}`);
          line.setAttribute('stroke-dashoffset',String(-rear));
          line.setAttribute('stroke-opacity',String(visible>0?(fade?minimalHeadOpacity(progress):1):0));
        }
      }else for(const line of [path,glow])line.setAttribute('stroke-dashoffset',String(length-distance));
      if(fade){
        // Incoming head vanishes just before the symbolic destination.
        const opacity=String(minimalHeadOpacity(progress));
        dot.setAttribute('opacity',opacity);
        if(tail)tail.forEach(line=>line.setAttribute('opacity',opacity));
        else if(!trailGradient&&!path.getAttribute('stroke')?.startsWith('url('))for(const line of [path,glow])line.setAttribute('stroke-opacity',opacity);
      }
      if(outbound){
        const before=at(Math.max(0,distance-1)),after=at(Math.min(length,distance+1));
        const angle=Math.atan2(after.y-before.y,after.x-before.x)*180/Math.PI;
        dot.setAttribute('transform',`translate(${point.x} ${point.y}) rotate(${angle})`);
      }else if(dot.localName==='rect'){dot.setAttribute('x',String(point.x-3.3));dot.setAttribute('y',String(point.y-3.3));}
      else if(dot.localName==='path'){dot.setAttribute('transform',`translate(${point.x} ${point.y})`);}
      else{dot.setAttribute('cx',String(point.x));dot.setAttribute('cy',String(point.y));}
    }
    function tick(now){
      if(stopped)return;
      if(start===null)start=now;
      const progress=Math.min(1,Math.max(0,(now-start)/duration));
      draw(progress);
      onProgress?.(progress);
      frame=progress<1?schedule(tick):null;
      if(progress===1){stopped=true;onArrival();}
    }
    draw(0);frame=schedule(tick);
    return ()=>{stopped=true;if(frame!==null){cancel(frame);frame=null;}};
  }
  // Retain identical marker nodes, including their current recency opacity.
  // The cache contains only the currently rendered markers, never history.
  function reconcileMarkers(parent,previous,items){
    const next=new Map();
    for(const {key,signature,create} of items){
      const old=previous.get(key);
      if(old&&old.signature===signature)next.set(key,old);
      else next.set(key,{signature,node:create()});
    }
    for(const [key,old] of previous)if(next.get(key)!==old)old.node.remove();
    let cursor=parent.firstChild;
    for(const {node} of next.values()){
      if(node===cursor)cursor=cursor.nextSibling;
      else parent.insertBefore(node,cursor);
    }
    return next;
  }
  if(typeof module!=='undefined' && module.exports) {module.exports={roomEventPalette,minimalHeadOpacity,freshEvents,curve,project,validLocation,arcGeometry,startArcMotion,tacticalTrail,reticleFlashPaths,mapPeers,mapInboundPeers,dnsGeometry,thermalMemory,thermalEvents,arrivalKind,markerMemory,reconcileMarkers,solarPosition,solarPaths,solarRenderer,globeRegion,globeProjection,globeSilhouette,globeDial,globeLand,globePolarIce,globeSolar,globeCurve,globeDNS};return;}
  const el=id=>document.getElementById(id);
  const ns='http://www.w3.org/2000/svg';
  const svg=(tag,attrs={})=>{const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));return node;};
  const map=el('world-map'), land=el('map-land'), markers=el('map-markers'), arcs=el('map-arcs'), target=el('map-target');
  const select=el('map-destination'), animate=el('map-animate'), note=el('map-note');
  const countries=new Map(), shapes=new Map();
  for(const [code,name,x,y,path] of threatMapWorld) {
    if(code) countries.set(code,{name,point:[x,y]});
    if(!path)continue;
    const shape=svg('path',{d:path,class:'country-shape'+(name==='Antarctica'||code==='GL'?' polar-land':''),'fill-rule':'evenodd'});
    const title=svg('title');title.textContent=name;shape.append(title);land.append(shape);
    if(code)shapes.set(code,shape);
  }
  for(const [code,c] of [...countries].sort((a,b)=>a[1].name.localeCompare(b[1].name))) {
    const option=document.createElement('option');option.value=code;option.textContent=c.name;select.append(option);
  }
  const roomView=document.documentElement.dataset.view==='situationroom';
  const source=document.documentElement.dataset.source, prefs=window.threatMapPreferences();
  const prefSource=roomView?'room-'+source:source;
  const feel=roomView?prefs.read(prefSource,'feel','command-center'):'';
  const sentinel=feel==='sentinel',ops=feel==='security-operations',tactical=feel==='tactical',minimal=feel==='threat-wall';
  let globe=null,baseView=[0,0,1000,500],solar=null,nightClip=null;
  const displayPoint=code=>{const p=countries.get(code)?.point;return p&&(globe?globe.point(...p):p);};
  const nativeEventColors=(tactical||minimal)?{DROP_INPUT:'#ff6681',DROP_HOSTILE:'#ff6681',DROP_FORWARD:'#ff6681',IPS:'#51d6ff',BLOCKLIST:'#e9c34b',DNS:'#a78bfa'}:sentinel?{DROP_INPUT:'#ff6486',DROP_HOSTILE:'#cf93ff',DROP_FORWARD:'#ffc45a',IPS:'#45efff',BLOCKLIST:'#fff06a',DNS:'#bb97ff'}:ops?{DROP_INPUT:'#ff365c',DROP_HOSTILE:'#e28aff',DROP_FORWARD:'#ffb74b',IPS:'#24eaff',BLOCKLIST:'#ffe05b',DNS:'#b68aff'}:colors;
  const eventColors=roomView?roomEventPalette(nativeEventColors,tactical||minimal):nativeEventColors;
  const markerColors=roomView?roomEventPalette(colors,tactical||minimal):colors;
  const heatDuration=roomView?Number(prefs.read(prefSource,'thermalDuration','300')):0;
  const heat=thermalMemory(shapes,heatDuration*1000), paintedHeat=new Map();
  const markerRecency=markerMemory(countries,roomView?Number(prefs.read(prefSource,'markerDuration','15'))*1000:0);
  function renderMarkerOpacity(now){
    if(!roomView)return;
    markerRecency.prune(now);
    for(const node of markers.children){
      const opacity=String(markerRecency.opacity(node.dataset.family,node.dataset.country,now));
      if(node.getAttribute('opacity')!==opacity)node.setAttribute('opacity',opacity);
      const visibility=opacity==='0'?'hidden':'visible';
      if(node.getAttribute('visibility')!==visibility)node.setAttribute('visibility',visibility);
    }
  }
  function tagMarker(node,family,code){if(roomView){node.dataset.family=family;node.dataset.country=code;}}
  function renderHeat(now){
    if(!roomView)return;
    const levels=heat.levels(now);
    for(const code of paintedHeat.keys())if(!levels.has(code))shapes.get(code).removeAttribute('data-heat');
    for(const [code,level] of levels)if(paintedHeat.get(code)!==level)shapes.get(code).setAttribute('data-heat',level);
    paintedHeat.clear();for(const [code,level] of levels)paintedHeat.set(code,level);
    renderMarkerOpacity(now);
  }
  function clearHeat(){heat.clear();markerRecency.clear();renderHeat(0);}
  const read=k=>prefs.read(prefSource,k,'');
  const save=(k,v)=>prefs.write(prefSource,k,v);
  const saved=prefs.read('general','destination','LU');if(countries.has(saved))select.value=saved;else if(countries.has('LU'))select.value='LU';
  // Reduced motion supplies the initial default only. The resolved per-view
  // preference (including a saved profile) controls all map/event effects.
  animate.checked=prefs.read(prefSource,'animate',String(!window.matchMedia('(prefers-reduced-motion: reduce)').matches))==='true';
  let minimalArcID=0;
  let previous=null, current=[], currentIPS=[], currentBlocklists=[], active=[], view=[0,0,1000,500];
  const MAX_ARCS=20, LIFETIME=4200, DNS_TRAVEL=1300, DNS_LIFETIME=3000;
  function removeArc(item){clearTimeout(item.timer);item.stopMotion();item.node.remove();}
  function clearArcs(){for(const item of active)removeArc(item);active=[];}
  function destination(){return displayPoint(select.value);}
  function renderTarget(){
    map.classList.toggle('motion-off',!animate.checked);
    document.documentElement.dataset.mapMotion=animate.checked?'on':'off';
    target.replaceChildren();
    if(tactical)for(const [code,shape] of shapes){if(code===select.value)shape.setAttribute('data-tactical-destination','');else shape.removeAttribute('data-tactical-destination');}
    const p=destination();if(!p)return;
    if(tactical){
      for(const r of TACTICAL_RADII)target.append(svg('circle',{cx:p[0],cy:p[1],r,class:'tactical-reticle'}));
      target.append(svg('circle',{cx:p[0],cy:p[1],r:6,class:'target-dot'}),svg('circle',{cx:p[0],cy:p[1],r:10,class:'target-ring'}));
    }else if(ops)target.append(roomGlyph(p,roomPaint('success','#55fff0'),'anchor','ops-anchor'));
    else if(sentinel)target.append(roomGlyph(p,roomPaint('success','#93ffb0'),'shield','sentinel-target'));else if(minimal)target.append(svg('circle',{cx:p[0],cy:p[1],r:3.2,class:'target-dot'}));else target.append(svg('circle',{cx:p[0],cy:p[1],r:12,class:'target-ring'}),svg('circle',{cx:p[0],cy:p[1],r:4,class:'target-dot'}));
    const t=svg('title');t.textContent='Selected destination: '+countries.get(select.value).name;target.append(t);
  }
  let renderedMarkers=new Map();
  function renderMarkers(events,ips,blocklists){
    const counts=new Map();let unmapped=0;
    for(const e of events){const c=e.location?.country;if(!validLocation(c)||!countries.has(c)){unmapped++;continue}const item=counts.get(c)||{count:0,rule:e.rule};item.count++;counts.set(c,item);}
    if(!roomView)for(const [code,shape] of shapes)shape.classList.toggle('country-active',counts.has(code));
    const items=[];
    const keep=(family,code,signature,create)=>items.push({key:family+':'+code,signature:JSON.stringify(signature),create});
    for(const [code,item] of counts){const c=countries.get(code),p=displayPoint(code);if(!p)continue;const [x,y]=p;keep('firewall',code,[x,y,item.count,item.rule],()=>{const dot=tactical?roomGlyph([x,y],eventColors[item.rule]||eventColors.DROP_INPUT,'firewall','tactical-marker'):ops?roomGlyph([x,y],eventColors[item.rule]||eventColors.DROP_INPUT,'firewall','ops-marker',Math.min(.78,.48+Math.sqrt(item.count)*.04)):svg('circle',{cx:x,cy:y,r:Math.min(7,2.2+Math.sqrt(item.count)),fill:markerColors[item.rule]||markerColors.DROP_INPUT,class:'source-dot'});const title=svg('title');title.textContent=`${c.name}: ${item.count} recent blocked packets`;dot.append(title);tagMarker(dot,'firewall',code);return dot;});}
    const ipsCounts=new Map();let mappedIPS=0;
    for(const e of mapInboundPeers(ips)){const c=e.location.country;if(!countries.has(c))continue;ipsCounts.set(c,(ipsCounts.get(c)||0)+1);mappedIPS++;}
    for(const [code,n] of ipsCounts){const c=countries.get(code),p=displayPoint(code);if(!p)continue;const [x,y]=p;const offset=counts.has(code)?7:0;const side=Math.min(9,4+Math.sqrt(n));keep('ips',code,[x,y,offset,n],()=>{const dot=tactical?roomGlyph([Math.min(992,Math.max(8,x+offset)),Math.min(492,Math.max(8,y))],eventColors.IPS,'ips','tactical-marker'):ops?roomGlyph([Math.min(992,Math.max(8,x+offset)),Math.min(492,Math.max(8,y))],eventColors.IPS,'ips','ops-marker',Math.min(.78,.48+Math.sqrt(n)*.04)):svg('rect',{x:Math.min(1000-side,Math.max(0,x+offset-side/2)),y:Math.min(500-side,Math.max(0,y-side/2)),width:side,height:side,fill:markerColors.IPS,stroke:'#fff','stroke-width':.5});const title=svg('title');title.textContent=`${c.name}: ${n} recent inbound IPS alerts`;dot.append(title);tagMarker(dot,'ips',code);return dot;});}
    const blocklistCounts=new Map();let mappedBlocklists=0;
    for(const e of mapInboundPeers(blocklists)){const c=e.location.country;if(!countries.has(c))continue;blocklistCounts.set(c,(blocklistCounts.get(c)||0)+1);mappedBlocklists++;}
    for(const [code,n] of blocklistCounts){const c=countries.get(code),p=displayPoint(code);if(!p)continue;const [x,y]=p;const offset=counts.has(code)||ipsCounts.has(code)?-9:0;const side=Math.min(7,3+Math.sqrt(n)),cx=Math.min(1000-side,Math.max(side,x+offset)),cy=Math.min(500-side,Math.max(side,y));keep('blocklists',code,[cx,cy,n],()=>{const dot=tactical?roomGlyph([cx,cy],eventColors.BLOCKLIST,'blocklists','tactical-marker'):ops?roomGlyph([cx,cy],eventColors.BLOCKLIST,'blocklists','ops-marker',Math.min(.78,.48+Math.sqrt(n)*.04)):svg('path',{d:`M${cx} ${cy-side}L${cx+side} ${cy} ${cx} ${cy+side} ${cx-side} ${cy}Z`,fill:markerColors.BLOCKLIST,stroke:'#fff','stroke-width':.5});const title=svg('title');title.textContent=`${c.name}: ${n} recent inbound blocklist drops`;dot.append(title);tagMarker(dot,'blocklists',code);return dot;});}
    renderedMarkers=reconcileMarkers(markers,renderedMarkers,items);
    if(roomView)renderMarkerOpacity(performance.now());
    const outboundCount=records=>mapPeers(records,'outbound').filter(e=>countries.has(e.location.country)).length;
    const description=(globe?'Stylized circular full-world projection (distorted geography; illustrative Arctic ice). All mapped peers are included. ':'')+(destination()?(roomView?'Arcs: newly observed mapped records; fading origin markers: inbound only. ':'Geographic arcs show new mapped events; markers show the inbound recent snapshot. '):(roomView?'Choose a destination country in Settings → General to enable arcs. ':'Choose a destination country to enable arcs. '))+`${counts.size} mapped countries · ${unmapped} of ${events.length} recent packets not mapped. IPS: ${mappedIPS} inbound / ${outboundCount(ips)} outbound mapped of ${ips.length} recent alerts. Blocklists: ${mappedBlocklists} inbound / ${outboundCount(blocklists)} outbound mapped of ${blocklists.length} recent drops.`;
    if(note.textContent!==description)note.textContent=description;
  }
  function trackArc(group,path,glow,dot,arrival,duration=1800,lifetime=LIFETIME,dnsWall=null,outbound=false,endFraction=1){
    const geometry=arcGeometry(path.getAttribute('d'));
    if(outbound){
      const {length,at}=geometry;
      // Keep a blocked event close to the anchor even on a long map chord.
      if(endFraction<1&&length>0)endFraction=Math.min(endFraction,45/length);
      const stop=at(length*endFraction);
      arrival.setAttribute('transform',`translate(${stop.x} ${stop.y})`);
    }
    let trailGradient=null;
    if(minimal&&!dnsWall){
      // A gradient travels with the head, not with the whole geographic arc.
      // Its transparent end sits at the moving rear of the visible segment.
      const id='minimal-arc-'+(++minimalArcID),color=path.getAttribute('stroke');
      trailGradient=svg('linearGradient',{id,gradientUnits:'userSpaceOnUse',x1:0,y1:0,x2:0,y2:0});
      for(const [offset,opacity] of [[0,0],[.22,.08],[.5,.36],[.78,.78],[1,1]])trailGradient.append(svg('stop',{offset,'stop-color':color,'stop-opacity':opacity}));
      const defs=svg('defs');defs.append(trailGradient);group.insertBefore(defs,group.firstChild);
      path.setAttribute('stroke',`url(#${id})`);glow.setAttribute('stroke',`url(#${id})`);
    }
    // Tactical DNS uses the same fading trail, but remains a local symbol
    // with its own barrier rather than a geographical observation.
    let tail=null;
    if(tactical){
      path.setAttribute('visibility','hidden');glow.setAttribute('visibility','hidden');
      tail=[1,.52,.25,.10].map(opacity=>svg('path',{class:'tactical-echo',stroke:path.getAttribute('stroke'),opacity,fill:'none'}));
      for(const line of tail)group.insertBefore(line,dot);
    }
    // Both geographical paths and the symbolic DNS half-loop can cross these
    // decorative rings. The latter still has no geographical endpoint.
    const center=tactical?destination():null;
    const crossings=center?geometry.ringCrossings(center,endFraction):[];
    let nextCrossing=0;
    const travel=geometry.length*endFraction;
    const onProgress=dnsWall||crossings.length?progress=>{
      if(dnsWall&&progress>=.8)dnsWall.classList.add('dns-barrier-visible');
      while(nextCrossing<crossings.length&&crossings[nextCrossing].distance<=travel*progress){
        const hit=crossings[nextCrossing++],age=(progress-hit.distance/travel)*duration;
        // A delayed frame must not replay old echoes. The CSS fade and the
        // existing arc's bounded lifetime handle all cleanup.
        if(age>=RING_ECHO_MS)continue;
        const flash=svg('g',{class:'tactical-ring-flash',stroke:roomPaint('success','#64ff45'),fill:'none','aria-hidden':'true'});
        flash.style.setProperty('--echo-age',`${-Math.max(0,age)}ms`);
        for(const attrs of reticleFlashPaths(center,hit.radius,hit.angle))flash.append(svg('path',attrs));
        flash.addEventListener('animationend',()=>flash.remove(),{once:true});
        group.insertBefore(flash,dot);
      }
    }:undefined;
    const stopMotion=startArcMotion(path,glow,dot,requestAnimationFrame.bind(window),cancelAnimationFrame.bind(window),()=>{
      arrival.classList.add('arrived');
      if(outbound)group.classList.add('outbound-arrived');
      if(sentinel&&arrival.classList.contains('glyph-shield'))group.classList.add('sentinel-blocked');
      if(dnsWall)group.classList.add('dns-arrived');
      else if(roomView){group.style.setProperty('--arc-fade',Math.max(0,lifetime-duration)+'ms');group.classList.add('room-arrived');}
    },duration,onProgress,outbound,endFraction,geometry,tail,minimal&&!dnsWall&&!outbound,trailGradient);
    arcs.append(group);
    const item={node:group,stopMotion,dns:Boolean(dnsWall),family:group.dataset.family,timer:setTimeout(()=>{removeArc(item);active=active.filter(x=>x!==item);},lifetime)};active.push(item);
  }
  // A small local glyph, with a different shape for each observed family.
  // The actual point remains at its estimated country anchor.
  function roomGlyph(point,color,kind,cssClass,scale=1){
    const g=svg('g',{transform:`translate(${point[0]} ${point[1]})${scale===1?'':` scale(${scale})`}`,class:cssClass,color});
    const glyphs={firewall:'M0 -7L7 6H-7Z M0 -2V2 M0 4V5',ips:'M-6 -6H6V6H-6Z M-3 0H3 M0 -3V3',blocklists:'M0 -8L8 0 0 8 -8 0Z M-3 0H3',dns:'M-6 4Q-6 -5 3 -5 M3 -8V7',shield:'M0 -11L9 -7V1Q8 8 0 12Q-8 8 -9 1V-7Z',detection:'M-8 -8H8V8H-8Z M-4 0H4 M0 -4V4'};
    if(tactical){
      const simple={firewall:'M-5 -5H5V5H-5Z',ips:'M0 -6L6 5H-6Z',blocklists:'M0 -6L6 0 0 6 -6 0Z',dns:'M0 -5A5 5 0 1 1 -.01 -5Z',shield:glyphs.shield,detection:'M-5 -5H5V5H-5Z'};
      g.append(svg('path',{d:simple[kind]||glyphs[kind],class:'glyph-outline tactical-glyph'}));
    }else if(ops){
      const soc={
        firewall:'M0 -9L7 -5V1Q6 7 0 10Q-6 7 -7 1V-5Z M0 -3V2 M0 5V6',
        ips:'M-7 0H-3 M3 0H7 M0 -7V-3 M0 3V7 M-2 -2L2 2 M2 -2L-2 2',
        blocklists:'M0 -9L7 -5V1Q6 7 0 10Q-6 7 -7 1V-5Z M-4 4L4 -4 M-4 -1H4',
        dns:glyphs.dns,
        shield:'M0 -10L8 -6V1Q7 7 0 10Q-7 7 -8 1V-6Z M-4 0L-1 3 4 -3',
        detection:'M-7 0H-3 M3 0H7 M0 -7V-3 M0 3V7 M0 -2A2 2 0 1 1 -.01 -2Z',
        anchor:'M0 -9L7 -5V1Q6 6 0 9Q-6 6 -7 1V-5Z M-3 0H3 M0 -3V3'
      };
      g.classList.add('soc-glyph');
      g.append(svg('circle',{r:kind==='anchor'?15:12,class:'glyph-halo'}),svg('path',{d:'M-15 -5V-12H-8 M8 -12H15V-5 M15 5V12H8 M-8 12H-15V5',class:'soc-brackets'}),svg('path',{d:soc[kind],class:'glyph-outline'}));
    }else{
      const sentinelGlyphs={
        firewall:'M0 -9L8 -4V4L0 9 -8 4V-4Z M0 -3V2 M0 5V5',
        ips:'M-7 0H7 M0 -7V7 M-4 -4H4V4H-4Z',
        blocklists:'M0 -8L7 -4V4L0 8 -7 4V-4Z M-4 -1H4 M-4 2H2',
        dns:'M-5 5Q-6 -4 0 -7Q6 -4 5 4 M0 -7V7 M-2 1H2',
        shield:'M0 -11L9 -6V1Q8 8 0 12Q-8 8 -9 1V-6Z M-3 1L-1 4 4 -2',
        detection:'M0 -8L8 0 0 8 -8 0Z M-5 0H5 M0 -5V5',
        anchor:'M0 -7A7 7 0 1 1 -.01 -7Z M-10 0H10 M0 -10V10'
      };
      if(sentinel){
        if(kind==='shield'){
          g.classList.add('glyph-shield');
          // The fixed destination is a symbol, not a perpetual impact.
          // Only a documented blocking action creates transient impact rings.
          if(cssClass==='room-intercept'){
            const rings=svg('g',{class:'sentinel-impact-rings'});
            for(const [r,opacity] of [[16,1],[24,.8],[33,.52]])rings.append(svg('circle',{r,opacity,fill:'none',stroke:'currentColor','stroke-width':1.8}));
            g.append(rings);
          }
          g.append(svg('path',{d:sentinelGlyphs.shield,class:'glyph-outline'}));
          return g;
        }
        if(cssClass==='room-origin')g.append(svg('circle',{r:8.5,class:'sentinel-emitter-core'}),svg('circle',{r:16,class:'sentinel-emitter-ring inner'}),svg('circle',{r:23,class:'sentinel-emitter-ring mid'}),svg('circle',{r:34,class:'sentinel-emitter-ring outer'}));
        else if(cssClass==='room-intercept')g.append(svg('circle',{r:6.5,class:'sentinel-emitter-core soft'}),svg('circle',{r:15,class:'sentinel-emitter-ring inner soft'}),svg('circle',{r:22,class:'sentinel-emitter-ring mid soft'}),svg('circle',{r:29,class:'sentinel-emitter-ring outer soft'}));
        g.append(
          svg('circle',{r:16,class:'glyph-halo'}),
          svg('circle',{r:19,class:'sentinel-signal-ring'}),
          svg('circle',{r:24,class:'sentinel-signal-ring outer'}),
          svg('path',{d:'M-12 -5V-11H-6 M6 -11H12V-5 M12 5V11H6 M-6 11H-12V5',class:'sentinel-glyph-frame'}),
          svg('path',{d:sentinelGlyphs[kind]||glyphs[kind],class:'glyph-outline'})
        );
      }else g.append(svg('circle',{r:kind==='shield'||kind==='detection'?16:12,class:'glyph-halo'}),svg('path',{d:glyphs[kind],class:'glyph-outline'}));
    }
    return g;
  }
  function addArc(e){
    const peer=displayPoint(e.location?.country),anchor=destination();if(!peer||!anchor)return;
    const outbound=e.direction==='outbound'&&(e.rule==='IPS'||e.rule==='BLOCKLIST');
    const [a,b]=outbound?[anchor,peer]:[peer,anchor];
    const family=e.rule==='IPS'?'ips':e.rule==='BLOCKLIST'?'blocklists':'firewall';
    if(roomView){
      // Reserve capacity for every family (including a DNS hit), no replay queue.
      if(active.length>=MAX_ARCS-1||active.filter(a=>a.family===family).length>=6)return;
    }else if(active.length>=MAX_ARCS)removeArc(active.shift());
    const d=globe?globeCurve(a,b):curve(a,b), color=eventColors[e.rule]||eventColors.DROP_INPUT, group=svg('g');group.dataset.family=family;
    if(e.rule==='IPS'||e.rule==='BLOCKLIST'){
      const title=svg('title');
      title.textContent=outbound?(e.rule==='IPS'?`Outbound IPS alert (${e.action==='blocked'?'blocked action':'action unknown'})`:'Outbound blocklist drop')+' · symbolic direction, not a network route':e.rule==='IPS'?'Inbound IPS alert':'Inbound blocklist drop';
      group.append(title);
    }
    if(outbound)group.dataset.direction='outbound';
    const glow=svg('path',{d,stroke:color,class:'event-glow'}),path=svg('path',{d,stroke:color,class:'event-arc'});
    const dot=outbound?svg('path',{d:'M-6 -5L1 0 -6 5 M0 -5L7 0 0 5',fill:'none',stroke:color,class:'outbound-arrow'}):tactical?svg('path',{d:e.rule==='IPS'?'M0 -4L4 3H-4Z':e.rule==='BLOCKLIST'?'M0 -4L4 0 0 4 -4 0Z':'M-3 -3H3V3H-3Z',fill:color,class:'travel-dot'}):e.rule==='IPS'?svg('rect',{width:6.6,height:6.6,fill:color,class:'travel-dot'}):e.rule==='BLOCKLIST'?svg('path',{d:'M0 -4L4 0 0 4 -4 0Z',fill:color,class:'travel-dot'}):svg('circle',{r:3.3,fill:color,class:'travel-dot'});
    const kind=arrivalKind(e);
    const endFraction=outbound&&kind==='shield' ? .25 : 1;
    const arrival=roomView||outbound?roomGlyph(b,kind==='shield'?(roomView?roomPaint('success',ops?'#65ffac':'#86dcb0'):(ops?'#65ffac':'#86dcb0')):color,kind,'room-intercept'):svg('circle',{cx:b[0],cy:b[1],r:9,stroke:color,class:'event-arrival'});
    // The full dashed guide indicates only the estimated peer. Known drops
    // stop within the first quarter of the symbolic curve, not at the remote peer.
    if(endFraction<1)group.append(svg('path',{d,stroke:color,class:'outbound-guide'}));
    group.append(glow,path,dot);
    if(roomView&&!outbound)group.append(roomGlyph(a,color,family,'room-origin'));
    group.append(arrival);
    if(tactical&&!active.some(item=>item.node.querySelector?.('.tactical-contact'))){
      const label=svg('g',{class:'tactical-contact',color});
      const x=Math.min(818,Math.max(4,peer[0]+12)),y=Math.min(473,Math.max(16,peer[1]-22));
      label.append(svg('path',{d:`M${peer[0]} ${peer[1]}L${x} ${y+9}`,class:'tactical-contact-leader'}),svg('rect',{x,y,width:174,height:19,rx:2,class:'tactical-contact-face'}));
      const text=svg('text',{x:x+6,y:y+13,class:'tactical-contact-text'});
      const action=e.rule==='IPS'?(e.action==='blocked'?'IPS · blocked':'IPS · action unknown'):e.rule==='BLOCKLIST'?'Blocklist · drop':e.rule;
      text.textContent=`${e.location.country} · ${action}`;label.append(text);group.append(label);
    }
    const density=roomView?document.documentElement.dataset.density:'';
    if(density==='Quiet')trackArc(group,path,glow,dot,arrival,2500,6500,null,outbound,endFraction);
    else if(density==='High Activity')trackArc(group,path,glow,dot,arrival,1100,2300,null,outbound,endFraction);
    else trackArc(group,path,glow,dot,arrival,1800,LIFETIME,null,outbound,endFraction);
  }
  function showDNSHit(fresh){
    const a=destination();
    // Coalesce bursts without a queue or displacing mapped events. No DOM
    // marker or data-dependent geographic destination is created for DNS.
    if(!fresh||previous===null||!a||!animate.checked||document.hidden||active.length>=MAX_ARCS||active.some(item=>item.dns))return;
    const {d,b,barrier}=globe?globeDNS(a):dnsGeometry(a), color=eventColors.DNS, group=svg('g',{class:'dns-effect'});
    const title=svg('title');title.textContent='DNS logged rule hit (symbolic local effect, not a network route)';
    const glow=svg('path',{d,stroke:color,class:'event-glow'}), path=svg('path',{d,stroke:color,class:'event-arc'});
    const dot=svg('circle',{r:2.6,fill:color,class:'travel-dot'});
    const wall=svg('path',{d:barrier,stroke:color,class:'dns-barrier'});
    const arrival=svg('circle',{cx:b[0],cy:b[1],r:6,stroke:color,class:'event-arrival'});
    group.append(title,glow,path,dot,wall,arrival);
    if(roomView)group.append(roomGlyph(a,color,'dns','room-origin'));
    trackArc(group,path,glow,dot,arrival,DNS_TRAVEL,DNS_LIFETIME,wall);
  }
  function update(events,fresh,reset=false,ips=[],freshIPS=[],blocklists=[],freshBlocklists=[]){
    current=Array.isArray(events)?events:[];
    currentIPS=Array.isArray(ips)?ips:[];
    currentBlocklists=Array.isArray(blocklists)?blocklists:[];
    renderMarkers(current,currentIPS,currentBlocklists);
    if(reset){clearArcs();clearHeat();}
    else if(roomView&&previous!==null&&!document.hidden){
      const now=performance.now(),newFirewall=fresh??freshEvents(previous,current);
      heat.observe(thermalEvents(newFirewall,freshIPS,freshBlocklists),now);
      markerRecency.observe('firewall',newFirewall,now);
      markerRecency.observe('ips',mapInboundPeers(freshIPS),now);
      markerRecency.observe('blocklists',mapInboundPeers(freshBlocklists),now);
      renderHeat(now);
    }
    if(!reset && previous!==null && animate.checked && !document.hidden && destination()){
      const additions=[...(fresh??freshEvents(previous,current)),...mapPeers(freshIPS).filter(e=>countries.has(e.location.country)).map(e=>({...e,rule:'IPS'})),...mapPeers(freshBlocklists).filter(e=>countries.has(e.location.country)).map(e=>({...e,rule:'BLOCKLIST'}))].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
      if(roomView){for(const e of additions.reverse())addArc(e);}else for(const e of additions.slice(-MAX_ARCS))addArc(e);
    }
    previous=current.slice();
  }
  function applyDestination(){if(globe&&globe.region!==globeRegion(countries.get(select.value)?.point)){setGlobeProjection();return;}clearArcs();renderTarget();renderMarkers(current,currentIPS,currentBlocklists);}
  select.addEventListener('change',()=>{prefs.write('general','destination',select.value);applyDestination();});
  if(!prefs.isolated)window.addEventListener('storage',e=>{if(e.key!=='ipfire-threatmap.v1.destination'&&e.key!==null)return;const value=prefs.read('general','destination','LU');if(countries.has(value)&&value!==select.value){select.value=value;applyDestination();}});
  animate.addEventListener('change',()=>{save('animate',String(animate.checked));clearArcs();renderTarget();});
  function renderUrbanLights(){
    const group=el('ops-night-lights');group.replaceChildren();
    if(!nightClip)return;
    if(sentinel&&globe){group.append(satelliteImage(globe.region,'night','sentinel-satellite-night'));return;}
    for(const [lon,lat] of urbanAnchors){
      const [cx,cy]=project(lon,lat);
      group.append(svg('circle',{cx,cy,r:5,fill:'url(#ops-city-glow)'}),svg('circle',{cx,cy,r:.85,fill:'#ffe7a2'}));
    }
  }
  function satelliteImage(region, layer, className){
    return svg('image',{x:250,y:0,width:500,height:500,href:`/assets/satellite/${region}-${layer}.webp`,class:className,'pointer-events':'none','aria-hidden':'true'});
  }
  function renderGlobeDecor(){
    const decor=el('sentinel-globe-decor'), surface=el('sentinel-satellite-surface');
    decor.replaceChildren();surface.replaceChildren();
    if(!globe)return;
    surface.append(satelliteImage(globe.region,'day','sentinel-satellite-day'));
    const grid=el('sentinel-globe-background').querySelector('.sentinel-grid');
    if(grid)surface.append(grid);
    decor.append(satelliteImage(globe.region,'cloud','sentinel-satellite-cloud'));
  }
  let globeMinute=null;
  function renderGlobeSolar(time){
    const mode=read('dayNight')||'shade',minute=Math.floor(time/60000);
    if(mode==='off'||minute===globeMinute)return;
    globeMinute=minute;const paths=globeSolar(solarPosition(minute*60000),globe);
    if(mode==='shade')el('map-night-shade').setAttribute('d',paths.shade);
    el('map-terminator').setAttribute('d',paths.terminator);
    if(nightClip)nightClip.setAttribute('d',paths.shade);
    el('sentinel-night-mask-shape').setAttribute('d',paths.shade);
  }
  function setGlobeProjection(){
    clearArcs();globeMinute=null;
    const region=globeRegion(countries.get(select.value)?.point);
    globe=globeProjection(region);
    baseView=[250,0,500,500];
    el('map-panel').classList.add('globe-mode');
    document.querySelector('.satellite-credit').hidden=false;
    el('map-projection-note').textContent='Full-world map · '+({'atlantic':'Atlantic','asia-pacific':'Asia-Pacific','americas':'Americas'}[region])+' · NASA 2004/2016 · Solar System Scope clouds (CC BY 4.0)';
    let background=el('sentinel-globe-background');
    if(!background){
      background=svg('g',{id:'sentinel-globe-background','aria-hidden':'true'});
      map.insertBefore(background,land);
      const defs=map.querySelector('defs');
      const clip=svg('clipPath',{id:'sentinel-globe-clip'});clip.append(svg('circle',{cx:500,cy:250,r:globeRadius}));defs.append(clip);
      const gradient=(id,attrs,stops)=>{const g=svg('radialGradient',{id,...attrs});for(const [offset,color,opacity] of stops)g.append(svg('stop',{offset,'stop-color':color,'stop-opacity':opacity}));defs.append(g);};
      gradient('sentinel-sea',{gradientUnits:'userSpaceOnUse',cx:500,cy:250,r:226,fx:448,fy:166},[[0,'#21597f',1],[.24,'#123d60',1],[.56,'#091f36',1],[.83,'#030e20',1],[1,'#020916',1]]);
      const limbAura=svg('linearGradient',{id:'sentinel-limb-aura',gradientUnits:'userSpaceOnUse',x1:'500',y1:'18',x2:'500',y2:'482'});
      for(const [offset,color,opacity] of [[0,'#dcffff',.98],[.16,'#84ecff',.84],[.38,'#2ec3ff',.62],[.62,'#1fa6ff',.54],[.86,'#78e5ff',.86],[1,'#f3ffff',.98]])limbAura.append(svg('stop',{offset,'stop-color':color,'stop-opacity':opacity}));defs.append(limbAura);
      const limbGlow=svg('linearGradient',{id:'sentinel-limb-glow',gradientUnits:'userSpaceOnUse',x1:'500',y1:'18',x2:'500',y2:'482'});
      for(const [offset,color,opacity] of [[0,'#6edbff',.70],[.16,'#42b8ff',.60],[.38,'#1d8eff',.48],[.62,'#1a84ff',.42],[.86,'#5fd3ff',.66],[1,'#bff7ff',.78]])limbGlow.append(svg('stop',{offset,'stop-color':color,'stop-opacity':opacity}));defs.append(limbGlow);
      const limb=svg('linearGradient',{id:'sentinel-limb-line',gradientUnits:'userSpaceOnUse',x1:'500',y1:'18',x2:'500',y2:'482'});
      for(const [offset,color,opacity] of [[0,'#efffff',1],[.18,'#baf5ff',.96],[.38,'#66d6ff',.82],[.62,'#4ac7ff',.74],[.82,'#b5f4ff',.96],[1,'#f7ffff',1]])limb.append(svg('stop',{offset,'stop-color':color,'stop-opacity':opacity}));defs.append(limb);
      gradient('sentinel-land',{gradientUnits:'userSpaceOnUse',cx:472,cy:188,r:280,fx:421,fy:128},[[0,'#9cbac1',1],[.19,'#638e9b',1],[.42,'#37657a',1],[.68,'#214359',1],[.88,'#102b40',1],[1,'#081a2b',1]]);
      gradient('sentinel-sphere-depth',{gradientUnits:'userSpaceOnUse',cx:500,cy:250,r:224,fx:454,fy:179},[[0,'#e8fbff',.20],[.20,'#abddff',.10],[.42,'#001026',0],[.66,'#001026',.18],[.85,'#001026',.44],[1,'#001026',.72]]);
      gradient('sentinel-ice',{gradientUnits:'userSpaceOnUse',cx:500,cy:250,r:235},[[0,'#669fbc',1],[.65,'#76afcd',1],[1,'#a8d7e9',1]]);
      gradient('sentinel-lift-flare',{cx:'.5',cy:'.5',r:'.5'},[[0,'#ffffff',1],[.12,'#c7ffff',.96],[.32,'#25e6ff',.65],[.63,'#0e86ff',.28],[1,'#0e86ff',0]]);
      const beam=svg('linearGradient',{id:'sentinel-lift-beam',x1:'0',y1:'1',x2:'0',y2:'0'});
      for(const [offset,color,opacity] of [[0,'#4ef5ff',.03],[.3,'#40ddff',.32],[.58,'#b4ffff',.22],[1,'#2cbaff',0]])beam.append(svg('stop',{offset,'stop-color':color,'stop-opacity':opacity}));defs.append(beam);
      gradient('sentinel-star-glow',{cx:'.5',cy:'.5',r:'.5'},[[0,'#ffffff',1],[.42,'#b9efff',.8],[1,'#89d6ff',0]]);
      // Keep the edge light above land and solar shading, below the projector
      // and event markers. It is static and rebuilt only with the projection.
      const contour=svg('g',{id:'sentinel-globe-contour','pointer-events':'none','aria-hidden':'true'});
      map.insertBefore(contour,markers);
      const decorClip=svg('clipPath',{id:'sentinel-decor-clip'});decorClip.append(svg('path'));defs.append(decorClip);
      const surface=svg('g',{id:'sentinel-satellite-surface','clip-path':'url(#sentinel-decor-clip)','pointer-events':'none','aria-hidden':'true'});
      map.insertBefore(surface,land);
      const decor=svg('g',{id:'sentinel-globe-decor','clip-path':'url(#sentinel-decor-clip)','pointer-events':'none','aria-hidden':'true'});
      map.insertBefore(decor,markers);
      // A low-radius static blur softens the calculated horizon. It changes
      // only with the existing minute tick, not on animation frames.
      // Static color/alpha adjustment of the existing historical light raster.
      // Transparent pixels stay transparent; the existing night mask is unchanged.
      const gold=svg('filter',{id:'sentinel-night-gold','color-interpolation-filters':'sRGB',x:0,y:0,width:'100%',height:'100%'});
      const transfer=svg('feComponentTransfer');
      for(const [channel,slope] of [['R',1.08],['G',1.04],['B',.88],['A',1.50]])transfer.append(svg('feFunc'+channel,{type:'linear',slope}));
      gold.append(transfer);defs.append(gold);
      const twilight=svg('filter',{id:'sentinel-twilight',filterUnits:'userSpaceOnUse',x:250,y:0,width:500,height:500});
      twilight.append(svg('feGaussianBlur',{stdDeviation:5}));defs.append(twilight);
      const mask=svg('mask',{id:'sentinel-night-mask',maskUnits:'userSpaceOnUse',x:250,y:0,width:500,height:500});
      mask.append(svg('path',{id:'sentinel-night-mask-shape',fill:'#fff',filter:'url(#sentinel-twilight)'}));defs.append(mask);
      // Foreground, after the opaque sphere and night shading, before events.
      const lift=svg('g',{id:'sentinel-globe-lift','pointer-events':'none','aria-hidden':'true'});
      lift.append(svg('ellipse',{cx:500,cy:463,rx:86,ry:50,fill:'url(#sentinel-lift-flare)',opacity:'.6'}),
        svg('path',{d:'M492 478L438 420L478 437Z M498 477L480 410L500 427Z M502 477L520 410L500 427Z M508 478L562 420L522 437Z',fill:'url(#sentinel-lift-beam)'}),
        svg('ellipse',{cx:500,cy:474,rx:178,ry:48,fill:'url(#sentinel-lift-flare)'}),
        svg('ellipse',{cx:500,cy:474,rx:116,ry:9,fill:'url(#sentinel-lift-flare)'}),
        svg('path',{d:'M416 457Q500 492 584 457',class:'sentinel-lift-edge'}),
        svg('path',{d:'M500 474L468 423M500 474L485 419M500 474L500 412M500 474L515 419M500 474L532 423',class:'sentinel-lift-rays',stroke:'url(#sentinel-lift-beam)'}),
        svg('ellipse',{cx:500,cy:474,rx:40,ry:3,fill:'#caffff'}));
      map.insertBefore(lift,markers);
      // Both SVG layers reference the same document-local clip and view box.
    }
    background.replaceChildren();
    const contour=el('sentinel-globe-contour');contour.replaceChildren();
    {
      const stars=svg('g',{class:'sentinel-stars'});
      for(let i=0;i<84;i++){
        const a=i*2.399963229728653,r=252+((i*53)%155),x=500+Math.cos(a)*r*1.05,y=250+Math.sin(a)*r*.8;
        if(Math.hypot(x-500,(y-250)*1.08)<globeRadius+18)continue;
        const radius=.55+((i*29)%10)/10,opacity=.35+((i*17)%45)/100;
        stars.append(svg('circle',{cx:x.toFixed(2),cy:y.toFixed(2),r:radius.toFixed(2),fill:'url(#sentinel-star-glow)',opacity:opacity.toFixed(2)}));
      }
      const silhouette=globeSilhouette(globe);
      el('sentinel-decor-clip').firstElementChild.setAttribute('d',silhouette);
      // A faint, narrow outer falloff follows the actual world perimeter.
      // Do not use a wide radial-gradient stroke: it reads as a solid frame.
      background.append(stars,
        svg('path',{d:silhouette,fill:'none',stroke:'url(#sentinel-limb-glow)','stroke-width':22,opacity:'.055',class:'sentinel-limb-aura'}),
        svg('path',{d:silhouette,fill:'none',stroke:'url(#sentinel-limb-glow)','stroke-width':15,opacity:'.13',class:'sentinel-limb-aura'}),
        svg('path',{d:silhouette,fill:'url(#sentinel-sea)',class:'sentinel-earth'}));
      contour.append(
        svg('path',{d:silhouette,fill:'url(#sentinel-sphere-depth)',class:'sentinel-sphere-depth'}),
        svg('path',{d:silhouette,fill:'none',stroke:'url(#sentinel-limb-glow)','stroke-width':'10',opacity:'.24',class:'sentinel-limb-aura'}),
        svg('path',{d:silhouette,fill:'none',stroke:'url(#sentinel-limb-glow)','stroke-width':'6',opacity:'.40',class:'sentinel-limb-aura'}),
        svg('path',{d:silhouette,fill:'none',stroke:'url(#sentinel-limb-aura)','stroke-width':'4.2',opacity:'.70',class:'sentinel-limb-outer-glow'}),
        svg('path',{d:silhouette,fill:'none',stroke:'url(#sentinel-limb-aura)','stroke-width':'2.1',opacity:'.88',class:'sentinel-limb-inner-glow'}),
        svg('path',{d:silhouette,fill:'none',stroke:'url(#sentinel-limb-line)','stroke-width':'.9',class:'sentinel-limb-inner-line'})
      );
      // Static instrument ticks, not geographic bearings or measured data.
      const dial=svg('g',{class:'sentinel-dial','pointer-events':'none','aria-hidden':'true'});
      let majorTicks='',minorTicks='';
      for(const {angle,major,start,end,label} of globeDial()){
        const tick=`M${xyString(start)}L${xyString(end)}`;
        if(major){
          majorTicks+=tick;
          const text=svg('text',{x:label[0].toFixed(2),y:label[1].toFixed(2),class:'sentinel-dial-label','text-anchor':'middle','dominant-baseline':'central'});
          text.textContent=angle+'°';dial.append(text);
        }else minorTicks+=tick;
      }
      dial.append(svg('path',{d:majorTicks,class:'sentinel-ticks'}),svg('path',{d:minorTicks,class:'sentinel-ticks sentinel-minor-ticks'}));
      background.append(dial);
      const grid=svg('g',{class:'sentinel-grid','clip-path':'url(#sentinel-globe-clip)'});
      function line(points){grid.append(svg('path',{d:projectedLine(points.map(p=>project(...p)),globe)}));}
      for(let lon=-180;lon<180;lon+=30)line(Array.from({length:91},(_,i)=>[lon,i*2-90]));
      for(let lat=-60;lat<=60;lat+=30)line(Array.from({length:181},(_,i)=>[i*2-180,lat]));
      background.append(grid);
    }
    const paths=threatMapWorld.filter(row=>row[4]);
    [...land.children].forEach((shape,i)=>shape.setAttribute('d',globeLand(paths[i][4],globe)));
    renderGlobeDecor();
    for(const group of [land,markers,target,arcs,el('map-night-shade').parentElement])group.setAttribute('clip-path','url(#sentinel-globe-clip)');
    el('map-night-shade').setAttribute('d','');el('map-terminator').setAttribute('d','');
    const shade=el('map-night-shade'), night=el('ops-night-lights');
    {
      shade.parentElement.setAttribute('clip-path','url(#sentinel-decor-clip)');
      shade.setAttribute('filter','url(#sentinel-twilight)');
      night.setAttribute('clip-path','url(#sentinel-decor-clip)');
      night.setAttribute('mask','url(#sentinel-night-mask)');
    }
    el('ops-night-key').textContent=' · Historical night lights';
    renderUrbanLights();
    renderGlobeSolar(Date.now());
    setView(...baseView);renderTarget();renderMarkers(current,currentIPS,currentBlocklists);
  }
  function setView(x,y,w,h){
    const [bx,by,bw,bh]=baseView,zoomed=w!==bw,reset=el('map-reset');
    if(!zoomed&&document.activeElement===reset)el('map-zoom-in').focus();
    reset.disabled=!zoomed;
    view=[Math.max(bx,Math.min(bx+bw-w,x)),Math.max(by,Math.min(by+bh-h,y)),w,h];
    map.setAttribute('viewBox',view.join(' '));
    map.setAttribute('tabindex',zoomed?'0':'-1');
    el('map-panel').classList.toggle('zoomed',zoomed);
    el('map-pan-help').hidden=!zoomed;
    if(roomView)el('map-motion-layer').setAttribute('viewBox',view.join(' '));
  }
  function zoom(factor){const [x,y,w,h]=view,nw=Math.max(baseView[2]/4,Math.min(baseView[2],w*factor)),nh=nw*baseView[3]/baseView[2];setView(x+(w-nw)/2,y+(h-nh)/2,nw,nh);}
  el('map-zoom-in').addEventListener('click',()=>zoom(.75));
  el('map-zoom-out').addEventListener('click',()=>zoom(1/.75));
  el('map-reset').addEventListener('click',()=>setView(...baseView));
  map.addEventListener('keydown',e=>{
    if(view[2]===baseView[2]||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const [x,y,w,h]=view;
    let dx=0,dy=0;
    switch(e.key){
      case 'ArrowLeft':dx=-w/10;break;
      case 'ArrowRight':dx=w/10;break;
      case 'ArrowUp':dy=-h/10;break;
      case 'ArrowDown':dy=h/10;break;
      default:return;
    }
    e.preventDefault();
    setView(x+dx,y+dy,w,h);
  });
  let drag=null;
  map.addEventListener('pointerdown',e=>{if(view[2]===baseView[2]||e.button!==0)return;drag=[e.clientX,e.clientY,...view];map.setPointerCapture(e.pointerId);});
  map.addEventListener('pointermove',e=>{if(!drag)return;const rect=map.getBoundingClientRect(),scale=Math.min(rect.width/drag[4],rect.height/drag[5]);setView(drag[2]-(e.clientX-drag[0])/scale,drag[3]-(e.clientY-drag[1])/scale,drag[4],drag[5]);});
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])map.addEventListener(ev,()=>{drag=null});
  const full=el('map-fullscreen');if(!el('map-panel').requestFullscreen)full.hidden=true;
  full.addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await el('map-panel').requestFullscreen();}catch{note.textContent='Fullscreen is unavailable in this browser.';}});
  document.addEventListener('fullscreenchange',()=>{full.textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen';});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clearArcs();clearHeat();}});
  window.addEventListener('pagehide',()=>{clearArcs();clearHeat();});
  setView(...baseView);
  renderTarget();renderMarkers([],[],[]);
  if(roomView){
    const solarMode=prefs.read(prefSource,'dayNight','shade');
    if((ops||sentinel)&&solarMode!=='off'){
      el('ops-night-key').hidden=false;
      const defs=el('ops-night-defs'),clip=svg('clipPath',{id:'ops-night-clip'});
      nightClip=svg('path',{d:''});clip.append(nightClip);defs.append(clip);
      const group=el('ops-night-lights');group.setAttribute('clip-path','url(#ops-night-clip)');
      if(ops)renderUrbanLights();
    }
    solar=solarRenderer(solarMode,el('map-night-shade'),el('map-terminator'),nightClip);
    el('solar-description').textContent=solarMode==='off'?'Day & Night Earth: Off':'Day & Night Earth: '+(solarMode==='line'?'Terminator only':'Subtle shading')+' · calculated solar horizon from display UTC, not weather or threat activity.'+(sentinel?' Sentinel globe: historical NASA Black Marble 2016 night-light texture. Not current illumination.':ops?' Decorative simulated urban lights, not measured illumination.':'');
    window.threatMapSolarTick=time=>{if(!document.hidden){if(globe)renderGlobeSolar(time);else solar(time);}};
    if(sentinel){el('map-projection-note').hidden=false;setGlobeProjection();}
    window.threatMapHeatTick=renderHeat;window.threatMapClearRoomEffects=()=>{clearArcs();clearHeat();};}
  window.threatMapUpdate=update;
  window.threatMapDNSHit=showDNSHit;
}());
