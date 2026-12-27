// Módulo puro: no red, persistencia, endpoint, ni credenciales. Solo archivos
// originales aportados por el atleta y fuentes cuyo uso se confirmó en servidor.
const ORIGENES_PROPIOS = new Set(['fit_original_atleta', 'archivo_original_atleta']);
const ORIGENES_AUTORIZABLES = new Set(['intervals', 'garmin_directo', 'mywhoosh_directo']);
const MAX_MUESTRAS = 200_000;
const CAMPOS = Object.freeze({distanciaM:[0,2_000_000], pulso:[1,250], potenciaW:[0,3000],
  cadencia:[0,300], alturaM:[-1000,10000], velocidadMps:[0,100], izquierdaPct:[0,100]});
const num = (x, min, max) => typeof x === 'number' && Number.isFinite(x) && x>=min && x<=max;
const etiqueta = v => typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9]/g,'') : '';
const bloqueada = v => /strava/.test(etiqueta(v));

// El adaptador confiable del servidor debe construir la procedencia; nunca debe
// aceptar estos indicadores como autorización suministrada por el navegador.
export function evaluarProcedencia({origen, linaje, verificada, permisoAnalitica} = {}) {
  if (!Array.isArray(linaje) || !linaje.length || linaje.some(x=>typeof x!=='string'||!x.trim()))
    return {permitida:false, razon:'linaje_no_verificado'};
  if (bloqueada(origen) || linaje.some(bloqueada)) return {permitida:false, razon:'origen_strava_restringido'};
  if (verificada !== true) return {permitida:false, razon:'linaje_no_verificado'};
  if (ORIGENES_PROPIOS.has(origen) && linaje.every(x=>ORIGENES_PROPIOS.has(x))) return {permitida:true, razon:'archivo_propio'};
  if (ORIGENES_AUTORIZABLES.has(origen) && linaje.every(x=>ORIGENES_PROPIOS.has(x)||ORIGENES_AUTORIZABLES.has(x)) && permisoAnalitica===true)
    return {permitida:true, razon:'permiso_verificado'};
  return {permitida:false, razon:'uso_no_confirmado'};
}

export function clasificarSesion({sport, subSport} = {}) {
  const s=etiqueta(sport), u=etiqueta(subSport);
  if (/swim/.test(s)) return /lap|pool/.test(u)?'piscina':/openwater/.test(u)?'aguas_abiertas':'natacion_no_especificada';
  if (/cycl|bike|ride/.test(s)) return /virtual|indoor|stationary|trainer/.test(u)?'bici_indoor':/road|mountain|gravel/.test(u)?'bici_exterior':'bici_no_especificada';
  if (/run/.test(s)) return /track/.test(u)?'pista':/treadmill|indoor|virtual/.test(u)?'cinta_o_indoor':/trail|street|road/.test(u)?'carrera_exterior':'carrera_no_especificada';
  return 'otro';
}

// El SDK oficial entrega timestamps Date y posiciones FIT en semicircunferencias.
// Esta función no decodifica el binario: recibe únicamente los recordMesgs ya
// decodificados con escala y conversión de fecha habilitadas. No adivina unidades.
// FIT Record.leftRightBalance: bit 7 identifies right contribution. If the
// flag is absent the side is unknown, NOT left. Reject invalid and sentinel.
export function balanceIzquierdoFIT(valor) {
  if (!Number.isInteger(valor)||valor<0||valor>254||(valor&128)===0) return null;
  const derecha=valor&127;
  return derecha<=100?100-derecha:null;
}
export function adaptarRegistrosFIT(recordMesgs) {
  if(!Array.isArray(recordMesgs)||recordMesgs.length>MAX_MUESTRAS) throw new Error('lote_invalido');
  const primer=recordMesgs.find(r=>r?.timestamp instanceof Date&&Number.isFinite(r.timestamp.getTime()))?.timestamp.getTime();
  if(primer==null) return [];
  const deg=x=>num(x,-2147483648,2147483646)?x*180/2147483648:null;
  return recordMesgs.map(r=>({
    t:r?.timestamp instanceof Date?(r.timestamp.getTime()-primer)/1000:null,
    distanciaM:r?.distance, pulso:r?.heartRate,potenciaW:r?.power,cadencia:r?.cadence,
    alturaM:r?.enhancedAltitude??r?.altitude, velocidadMps:r?.enhancedSpeed??r?.speed,
    izquierdaPct:balanceIzquierdoFIT(r?.leftRightBalance),
    gps:[deg(r?.positionLat),deg(r?.positionLong)]
  }));
}

const gpsValido = p => Array.isArray(p)&&p.length===2&&num(p[0],-90,90)&&num(p[1],-180,180)&&!(p[0]===0&&p[1]===0);
const interno = new Set(['piscina','bici_indoor','cinta_o_indoor']);
// Solo devuelve un inventario de calidad, nunca coordenadas ni identificador ni fecha.
// Las muestras se mantienen alineadas por tiempo; no se rellenan huecos con ficción.
export function auditarSeries({procedencia, sesion, muestras} = {}) {
  const permiso=evaluarProcedencia(procedencia);
  if(!permiso.permitida) return {estado:'bloqueado',razon:permiso.razon};
  if(!Array.isArray(muestras)||muestras.length>MAX_MUESTRAS) throw new Error('lote_invalido');
  const tipo=clasificarSesion(sesion), campos=Object.fromEntries(Object.keys(CAMPOS).map(k=>[k,0]));
  let conjunta=0, aceptadas=0, descartadas=0, gps=0, segmentos=0, anterior=-1, ultimoGps=null, puntosSeg=0, tramos=0;
  for(const p of muestras){
    if(!p||!num(p.t,0,172800)||p.t<=anterior){descartadas++;continue;}
    anterior=p.t; aceptadas++;
    if(num(p.potenciaW,0,3000)&&p.potenciaW>0&&num(p.izquierdaPct,0,100)) conjunta++;
    for(const [k,[lo,hi]] of Object.entries(CAMPOS)) if(num(p[k],lo,hi)) campos[k]++;
    if(!interno.has(tipo)&&gpsValido(p.gps)){
      gps++;
      if(ultimoGps===null || p.t-ultimoGps>60){if(puntosSeg>=2)tramos++;segmentos++;puntosSeg=0;}
      puntosSeg++;ultimoGps=p.t;
    }else{if(puntosSeg>=2)tramos++;puntosSeg=0;ultimoGps=null;}
  }
  if(puntosSeg>=2)tramos++;
  const cobertura=Object.fromEntries(Object.entries(campos).map(([k,n])=>[k,{muestras:n,pct:aceptadas?Math.round(n*1000/aceptadas)/10:null}]));
  return {estado:aceptadas?'disponible':'sin_muestras',tipo,muestras:aceptadas,descartadas,cobertura,
    coberturaConjuntaPotenciaBalance:{muestras:conjunta,pct:aceptadas?Math.round(conjunta*1000/aceptadas)/10:null},
    ruta:{estado:interno.has(tipo)?'no_aplica':tramos?'registrada':gps?'insuficiente':'no_disponible',muestras:gps,segmentos,tramos}};
}
