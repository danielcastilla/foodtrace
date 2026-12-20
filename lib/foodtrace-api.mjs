// Public project credentials only; authorization is the caller's Supabase JWT.
const base = "https://ufylyqffrncvmobcqcsh.supabase.co";
const apikey = "sb_publishable_rx_52tpo6tI2Y7vRetGxoA_4sHwsahj";
const fields = 'id,title,meal_date,meal_type,status,recipe,ingredients,kcal,protein_g,carbs_g,fat_g,saturated_g,fiber_g,groups,created_at';
const nutrients = ['kcal','protein_g','carbs_g','fat_g','saturated_g','fiber_g'];
const groups = ['Legumbres','Pescado azul','Pescado blanco','Verduras','Carne blanca','Carne roja','Huevos','Cereales integrales','Frutos secos','Fruta','Lácteos'];
class ApiError extends Error { constructor(status,message){super(message);this.status=status;} }
function check(ok,message){if(!ok)throw new ApiError(400,message);}
function str(v,max,required=false){check(typeof v==='string'&&v.length<=max&&(!required||v.trim()),'Invalid text field');return v.trim();}
function num(v){if(v==null)return null;check(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100000,'Invalid nutrition value');return v;}
function day(v){check(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Invalid date');return v;}
function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());}
function payload(b){
 check(b&&typeof b==='object'&&!Array.isArray(b),'Expected JSON object');
 check(!('user_id' in b)&&!('id' in b),'Identity fields are not accepted');
 check(['comida','cena'].includes(b.meal_type),'Invalid meal_type');
 check(b.status===undefined||b.status==='recomendada','Only recommendations can be created');
 check(Array.isArray(b.ingredients)&&b.ingredients.length>0&&b.ingredients.length<=50,'Expected 1-50 ingredients');
 const ingredients=b.ingredients.map(i=>{check(i&&typeof i==='object','Invalid ingredient');return {name:str(i.name,200,true),quantity:str(i.quantity,100,true),kcal:num(i.kcal)}});
 check(Array.isArray(b.groups)&&b.groups.every(g=>groups.includes(g)),'Invalid groups');
 const p={title:str(b.title,200,true),meal_date:day(b.meal_date??today()),meal_type:b.meal_type,status:'recomendada',recipe:str(b.recipe??'',10000),ingredients,groups:[...new Set(b.groups)]};
 for(const n of nutrients)p[n]=num(b[n]);
 if(p.kcal===null&&ingredients.every(i=>i.kcal!==null))p.kcal=ingredients.reduce((s,i)=>s+i.kcal,0);
 return p;
}
async function request(path,headers,options={}){
 const response=await fetch(base+path,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(10000)});
 if(!response.ok){if(response.status===401||response.status===403)throw new ApiError(response.status,'Access denied');throw new ApiError(502,'Supabase request failed');}
 return response.json();
}
export async function handle(req,res,statistics=false){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Vary','Authorization');
 try{
  if(!['GET',...(statistics?[]:['POST'])].includes(req.method)){res.setHeader('Allow',statistics?'GET':'GET, POST');throw new ApiError(405,'Method not allowed');}
  const authorization=req.headers.authorization;
  if(typeof authorization!=='string'||!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))throw new ApiError(401,'Supabase access token required');
  const headers={apikey,Authorization:authorization,'Content-Type':'application/json'};
  const user=await request('/auth/v1/user',headers);
  if(!user.id)throw new ApiError(401,'Invalid user');
  if(req.method==='POST'){
   let body=req.body;
   if(typeof body==='string'){try{body=JSON.parse(body)}catch{throw new ApiError(400,'Invalid JSON');}}
   check(JSON.stringify(body??{}).length<=60000,'Payload too large');
   const p=payload(body);
   const result=await request('/rest/v1/meals?select='+fields,headers,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(p)});
   return res.status(201).json({meal:result[0]});
  }
  const q=new URL(req.url,'https://localhost').searchParams;
  const filter=new URLSearchParams({select:fields,order:'meal_date.desc,created_at.desc,id.asc',user_id:'eq.'+user.id});
  if(statistics){
   const days=Number(q.get('days')??30);check([7,30,90].includes(days),'days must be 7, 30 or 90');
   const end=today(),start=new Date(end+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-days+1);
   filter.append('meal_date','gte.'+start.toISOString().slice(0,10));filter.append('meal_date','lte.'+end);filter.set('status','eq.consumida');
   filter.set('select','id,meal_date,created_at,kcal,groups');
   const rows=[];for(let offset=0;offset<10000;offset+=500){filter.set('limit','500');filter.set('offset',String(offset));const page=await request('/rest/v1/meals?'+filter,headers);rows.push(...page);if(page.length<500)break;if(offset===9500)throw new ApiError(422,'Too many records for this period');}
   const known=rows.filter(r=>r.kcal!==null);
   return res.status(200).json({days,consumed:rows.length,calorie_records:known.length,average_kcal:known.length?Math.round(known.reduce((s,r)=>s+Number(r.kcal),0)/known.length):null,groups:Object.fromEntries(groups.map(g=>[g,rows.filter(r=>r.groups.includes(g)).length]))});
  }
  const limit=Number(q.get('limit')??20),offset=Number(q.get('offset')??0);
  check(Number.isInteger(limit)&&limit>=1&&limit<=50&&Number.isInteger(offset)&&offset>=0&&offset<=10000,'Invalid pagination');
  for(const [param,op] of [['from','gte'],['to','lte']])if(q.has(param))filter.append('meal_date',op+'.'+day(q.get(param)));
  if(q.has('status')){check(['recomendada','planificada','consumida'].includes(q.get('status')),'Invalid status');filter.set('status','eq.'+q.get('status'));}
  filter.set('limit',String(limit));filter.set('offset',String(offset));
  const meals=await request('/rest/v1/meals?'+filter,headers);
  return res.status(200).json({meals,next_offset:meals.length===limit?offset+limit:null});
 }catch(e){if(!(e instanceof ApiError))console.error('FoodTrace API request failed');return res.status(e instanceof ApiError?e.status:500).json({error:e instanceof ApiError?e.message:'Internal error'});}
}
