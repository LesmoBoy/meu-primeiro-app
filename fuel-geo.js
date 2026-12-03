/* Geometria do Radar: posições declaradas e distâncias em linha reta.
 * Não acessa localização, rede, rotas pessoais, armazenamento ou Leaflet. */
(function(root){
  'use strict';
  const EARTH_RADIUS_METERS=6371008.8;
  const MAX_RADIUS_KM=50,MAX_MARKERS=200,MAX_STATIONS=10000;
  const SUPPORTED_SRIDS=Object.freeze(['EPSG:4326','EPSG:4674']);
  const radians=value=>value*Math.PI/180;
  const degrees=value=>value*180/Math.PI;
  const finite=value=>typeof value==='number'&&Number.isFinite(value);
  const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  const error=(code,message)=>Object.assign(new Error(message),{code});
  const order=(a,b)=>a<b?-1:a>b?1:0;
  const wrap=value=>((value+180)%360+360)%360-180;
  const frozen=value=>Object.freeze(value);
  function point(value){
    if(!object(value)||!finite(value.latitude)||!finite(value.longitude)||Math.abs(value.latitude)>90||Math.abs(value.longitude)>180)return null;
    if(value.coordinateMetadata!==undefined&&(!object(value.coordinateMetadata)||!SUPPORTED_SRIDS.includes(value.coordinateMetadata.srid)))return null;
    return {latitude:value.latitude,longitude:value.longitude};
  }
  function stationCoordinates(station){
    const p=point(station),metadata=station?.coordinateMetadata;
    if(!p||!object(metadata)||!SUPPORTED_SRIDS.includes(metadata.srid))return null;
    return frozen({...p,srid:metadata.srid,approximate:true,
      notice:metadata.srid==='EPSG:4674'
        ? 'Coordenada declarada em SIRGAS2000; visualização aproximada em mapa WGS84, sem transformação geodésica certificada.'
        : 'Coordenada declarada; precisão e posição física do posto não foram verificadas pelo Radar.'});
  }
  function distanceMeters(center,station){
    const a=point(center),b=stationCoordinates(station);
    if(!a||!b)return null;
    // Longitudes meet at a pole; floating-point cos(90°) must not create a
    // fictitious distance that excludes the same point from a zero-radius search.
    if(a.latitude===b.latitude&&(Math.abs(a.latitude)===90||wrap(a.longitude-b.longitude)===0))return 0;
    // Haversine on a mean-radius sphere. This is never driving/route distance.
    const lat=radians(b.latitude-a.latitude),lon=radians(wrap(b.longitude-a.longitude));
    const h=Math.sin(lat/2)**2+Math.cos(radians(a.latitude))*Math.cos(radians(b.latitude))*Math.sin(lon/2)**2;
    return EARTH_RADIUS_METERS*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
  }
  function bounds(center,radiusKm){
    const p=point(center);
    if(!p)throw error('GEO_COORDINATES','Informe uma localização válida para pesquisar.');
    if(!finite(radiusKm)||radiusKm<0||radiusKm>MAX_RADIUS_KM)throw error('GEO_RADIUS','O raio deve estar entre zero e 50 km.');
    const angular=radiusKm*1000/EARTH_RADIUS_METERS;
    const south=Math.max(-90,p.latitude-degrees(angular)),north=Math.min(90,p.latitude+degrees(angular));
    let west,east;
    if(south<=-90||north>=90){west=-180;east=180;}
    else{
      const width=degrees(Math.asin(Math.min(1,Math.sin(angular)/Math.cos(radians(p.latitude)))));
      west=wrap(p.longitude-width);east=wrap(p.longitude+width);
    }
    const crossesAntimeridian=west>east;
    const longitudeRanges=crossesAntimeridian?[[west,180],[-180,east]]
      : radiusKm===0&&west===-180?[[west,west],[180,180]]:[[west,east]];
    return frozen({south,north,west,east,crossesAntimeridian,
      longitudeRanges:frozen(longitudeRanges.map(range=>frozen(range))),radiusKm,distanceKind:'straight-line'});
  }
  function stations(values){
    if(!Array.isArray(values))throw error('GEO_INPUT','A lista de postos é inválida.');
    if(values.length>MAX_STATIONS)throw error('GEO_LIMIT','A consulta excede o limite local. Reduza o raio ou use a paginação.');
    const ids=new Set();
    const result=[];
    for(let index=0;index<values.length;index++){
      if(!Object.prototype.hasOwnProperty.call(values,index))throw error('GEO_STATION','A lista contém uma posição vazia.');
      const station=values[index];
      if(!object(station)||typeof station.id!=='string'||!station.id||station.id.length>120||ids.has(station.id))throw error('GEO_STATION','A lista contém um posto inválido ou repetido.');
      ids.add(station.id);result.push(station);
    }
    return result;
  }
  function withinRadius(values,center,radiusKm){
    bounds(center,radiusKm);
    const rows=stations(values).map(station=>({station,distanceMeters:distanceMeters(center,station)}))
      .filter(row=>row.distanceMeters!==null&&row.distanceMeters<=radiusKm*1000)
      .sort((a,b)=>a.distanceMeters-b.distanceMeters||order(a.station.id,b.station.id));
    return frozen(rows.map(row=>frozen({...row,distanceKind:'straight-line',approximate:true})));
  }
  function cluster(values,options={}){
    if(!object(options))throw error('GEO_OPTIONS','As opções do mapa são inválidas.');
    const zoom=options.zoom===undefined?12:options.zoom,maxMarkers=options.maxMarkers===undefined?MAX_MARKERS:options.maxMarkers;
    if(!Number.isInteger(zoom)||zoom<0||zoom>22||!Number.isInteger(maxMarkers)||maxMarkers<1||maxMarkers>MAX_MARKERS)throw error('GEO_OPTIONS','O mapa aceita zoom de zero a 22 e até 200 marcadores.');
    const world=256*2**zoom;
    const entries=stations(values).map(station=>({station,coordinate:stationCoordinates(station)})).filter(row=>row.coordinate)
      .sort((a,b)=>order(a.station.id,b.station.id)).map(row=>{
        const lat=Math.max(-85.05112878,Math.min(85.05112878,row.coordinate.latitude));
        return {...row,x:(wrap(row.coordinate.longitude)+180)/360*world,
          y:(1-Math.log(Math.tan(Math.PI/4+radians(lat)/2))/Math.PI)/2*world};
      });
    if(!entries.length)return frozen([]);
    let cellSize=64,groups;
    // Coarsen the grid instead of dropping stations when the marker budget fills.
    do{
      groups=new Map();
      for(const row of entries){
        const key=Math.floor(row.x/cellSize)+':'+Math.floor(Math.max(0,Math.min(world-Number.EPSILON,row.y))/cellSize);
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(row);
      }
      if(groups.size>maxMarkers)cellSize*=2;
    }while(groups.size>maxMarkers);
    const result=[...groups.entries()].map(([key,members])=>{
      if(members.length===1){const row=members[0];return frozen({kind:'station',id:'station:'+row.station.id,stationId:row.station.id,
        station:row.station,latitude:row.coordinate.latitude,longitude:row.coordinate.longitude,count:1,approximate:true});}
      const latitude=members.reduce((sum,row)=>sum+row.coordinate.latitude,0)/members.length;
      const sine=members.reduce((sum,row)=>sum+Math.sin(radians(row.coordinate.longitude)),0);
      const cosine=members.reduce((sum,row)=>sum+Math.cos(radians(row.coordinate.longitude)),0);
      // A cluster center identifies an aggregate, never a newly invented station.
      const longitude=Math.hypot(sine,cosine)<1e-12?members[0].coordinate.longitude:wrap(degrees(Math.atan2(sine,cosine)));
      return frozen({kind:'cluster',id:'cluster:'+cellSize+':'+key,latitude,longitude,count:members.length,
        memberIds:frozen(members.map(row=>row.station.id)),approximate:true,label:members.length+' postos agrupados'});
    });
    result.sort((a,b)=>order(a.id,b.id));
    return frozen(result);
  }
  function route(value){
    if(!object(value)||!finite(value.distanceMeters)||value.distanceMeters<0||value.distanceMeters>100000000)return null;
    for(const name of ['provider','profile','vehicleId','contextId','timeReference']){
      if(typeof value[name]!=='string'||!value[name]||value[name].length>120)return null;
    }
    const timestamp=Date.parse(value.timeReference);
    if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value.timeReference)||!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,19)!==value.timeReference.slice(0,19))return null;
    if(value.durationSeconds!==undefined&&(!finite(value.durationSeconds)||value.durationSeconds<0||value.durationSeconds>10000000))return null;
    return value;
  }
  function compareRoutes(originalRoute,viaStationRoute){
    const original=route(originalRoute),via=route(viaStationRoute);
    if(!original||!via)throw error('ROUTE_INPUT','Faltam resultados de rotas compatíveis para calcular o desvio.');
    if(['provider','profile','vehicleId','contextId','timeReference'].some(name=>original[name]!==via[name]))throw error('ROUTE_CONTEXT','Compare rotas do mesmo veículo, perfil, fornecedor e referência de cálculo.');
    if(via.distanceMeters<original.distanceMeters)throw error('ROUTE_INCONSISTENT','A rota pelo posto é menor que a referência. Confira as opções de rota antes de calcular o desvio.');
    const extraDurationSeconds=original.durationSeconds===undefined||via.durationSeconds===undefined?null:via.durationSeconds-original.durationSeconds;
    if(extraDurationSeconds!==null&&extraDurationSeconds<0)throw error('ROUTE_INCONSISTENT','O tempo da rota pelo posto é menor que a referência. Confira as opções de rota.');
    return frozen({available:true,additionalDistanceMeters:via.distanceMeters-original.distanceMeters,additionalDurationSeconds:extraDurationSeconds,
      distanceKind:'route-incremental',provider:original.provider,timeReference:original.timeReference,
      notice:'Desvio calculado pela diferença dos totais fornecidos. O Radar não verificou esses resultados em um serviço externo.'});
  }
  const routingAdapter=frozen({enabled:false,provider:null,
    async route(){throw error('ROUTING_DISABLED','O roteamento externo está desativado. Distância em linha reta não calcula desvio real.');}});
  const api=frozen({EARTH_RADIUS_METERS,MAX_RADIUS_KM,MAX_MARKERS,MAX_STATIONS,SUPPORTED_SRIDS,
    stationCoordinates,distanceMeters,bounds,withinRadius,cluster,compareRoutes,routingAdapter});
  root.RodagemFuelGeo=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
