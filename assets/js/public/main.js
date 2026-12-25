/* Cardápio público isolado: sem autenticação, PDV ou controladores administrativos. */
(()=>{'use strict';
const SUPABASE_URL='https://ucybpkbdiykuzqteuihh.supabase.co',SUPABASE_KEY='sb_publishable_XMMU_U1gFsUR7iT4KYn-Ww_T38s-MDb';
const db=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY),$=id=>document.getElementById(id);
const locationId=location.pathname.toLowerCase().endsWith('/loja.html')?'loja':'cooler';
const state={products:[],salesByProduct:new Map(),category:'Todos',query:''};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isPaused=p=>!(p.available===true||p.available==='true');
const isSoldOut=p=>{const enabled=p.stockControlEnabled===true||p.stock_control_enabled===true||p.stockControlEnabled==='true'||p.stock_control_enabled==='true';const qty=Number(p.stockQuantity??p.stock_quantity??0);return enabled&&qty<=0;};
function render(){
 const products=state.products.filter(p=>!isPaused(p));
 products.sort((a,b)=>{
  const aOut=isSoldOut(a),bOut=isSoldOut(b);
  if(aOut!==bOut)return aOut?1:-1;
  const salesDiff=(state.salesByProduct.get(String(b.id))||0)-(state.salesByProduct.get(String(a.id))||0);
  if(salesDiff!==0)return salesDiff;
  return String(a.name||'').localeCompare(String(b.name||''),'pt-BR');
 });
 const cats=['Todos',...new Set(products.map(p=>p.category).filter(Boolean))];
 if(!cats.includes(state.category))state.category='Todos';
 const multi=cats.length>2,filters=$('category-filters');filters.classList.toggle('hidden',!multi);
 filters.innerHTML=multi?cats.map(c=>'<button type="button" data-category="'+esc(c)+'" class="cat-pill shrink-0 px-4 py-2 rounded-full text-sm font-semibold border '+(c===state.category?'bg-orange-600 text-white border-orange-600':'bg-white text-[#0b2545] border-amber-200')+'">'+esc(c)+'</button>').join(''):'';
 const q=state.query.trim().toLowerCase(),shown=products.filter(p=>(state.category==='Todos'||p.category===state.category)&&(!q||[p.name,p.description,p.category].some(v=>String(v||'').toLowerCase().includes(q))));
 $('product-count-badge').textContent=shown.length+' '+(shown.length===1?'sabor exibido':'sabores exibidos');
 $('empty-state').classList.toggle('hidden',shown.length>0);
 $('products-grid').innerHTML=shown.map(p=>{
  const sold=isSoldOut(p),photo=p.photo||p.photo_url||'';
  return '<article data-id="'+esc(p.id)+'" role="button" tabindex="0" aria-label="Ampliar '+esc(p.name)+'" class="product-card group bg-white rounded-2xl border border-amber-200/80 overflow-hidden shadow-sm hover:shadow-lg hover:border-orange-400 transition cursor-zoom-in flex flex-col"><div class="relative aspect-square bg-amber-50 overflow-hidden">'+(photo?'<img src="'+esc(photo)+'" alt="'+esc(p.name)+'" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="w-full h-full object-cover '+(sold?'grayscale opacity-50':'')+'" onerror="this.style.display=\'none\';">':'<div class="w-full h-full flex items-center justify-center text-4xl">🍧</div>')+(sold?'<span class="absolute inset-0 flex items-center justify-center bg-black/35 text-center text-sm font-extrabold tracking-wider text-white">ESGOTADO</span>':'')+(multi?'<span class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold bg-[#0b2545]/90 text-amber-300">'+esc(p.category)+'</span>':'')+(p.contains_alcohol?'<span class="absolute bottom-1.5 left-1.5 px-2 py-1 rounded-lg text-[9px] font-extrabold bg-rose-700 text-white">18+ • CONTÉM ÁLCOOL</span>':'')+'<span class="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-white/90 flex items-center justify-center"><i data-lucide="zoom-in" class="w-3.5 h-3.5"></i></span></div><div class="p-2.5 sm:p-3 flex-1"><h3 class="text-xs sm:text-sm font-extrabold text-[#0b2545] line-clamp-2">'+esc(p.name)+'</h3><p class="text-[10px] sm:text-xs text-stone-600 line-clamp-1">'+esc(p.description)+'</p></div></article>';
 }).join('');
 if(window.lucide)window.lucide.createIcons();
}
function openProduct(id){
 const p=state.products.find(x=>String(x.id)===String(id));if(!p)return;
 $('modal-img').src=p.photo||p.photo_url||'';$('modal-img').alt=p.name||'';
 $('modal-category').textContent=p.category||'';$('modal-title').textContent=p.name||'';
 $('modal-desc').textContent=p.description||'';$('modal-alcohol-warning').classList.toggle('hidden',!(p.containsAlcohol??p.contains_alcohol));
 const status=$('modal-status'),sold=isSoldOut(p);status.textContent=sold?'ESGOTADO':'Disponível';
 status.className='shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold '+(sold?'bg-red-50 text-red-700':'bg-emerald-50 text-emerald-700');$('product-modal').classList.remove('hidden');
}
$('search-input').addEventListener('input',e=>{state.query=e.target.value;render();});
$('category-filters').addEventListener('click',e=>{const b=e.target.closest('[data-category]');if(b){state.category=b.dataset.category;render();}});
$('btn-clear-filters').addEventListener('click',()=>{state.category='Todos';state.query='';$('search-input').value='';render();});
$('products-grid').addEventListener('click',e=>{const c=e.target.closest('.product-card');if(c)openProduct(c.dataset.id);});
$('products-grid').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){const c=e.target.closest('.product-card');if(c){e.preventDefault();openProduct(c.dataset.id);}}});
$('btn-close-product-modal').addEventListener('click',()=>$('product-modal').classList.add('hidden'));
$('product-modal').addEventListener('click',e=>{if(e.target.id==='product-modal')$('product-modal').classList.add('hidden');});
async function loadProducts(){
 if(!db){console.error('Supabase não inicializado.');return;}
 const {data,error}=await db.from('v_public_menu_products').select('*').eq('location_id',locationId).order('name');
 if(error){console.error('Falha ao carregar produtos:',error);$('products-grid').innerHTML='<p class="col-span-full py-8 text-center">Não foi possível carregar o cardápio. Tente novamente.</p>';return;}
 const since=new Date(Date.now()-7*24*60*60*1000).toISOString();
 const {data:sales,error:salesError}=await db.from('pdv_sales').select('product_id,quantity').eq('location_id',locationId).eq('sale_type','sale').gte('created_at',since);
 if(salesError)console.warn('Não foi possível carregar o ranking semanal; os sabores serão ordenados por disponibilidade e nome.',salesError);
 state.salesByProduct=new Map();
 (sales||[]).forEach(row=>{const id=String(row.product_id);state.salesByProduct.set(id,(state.salesByProduct.get(id)||0)+Number(row.quantity||0));});
 state.products=(data||[]).map(row=>({...row,photo:row.photo_url,stockControlEnabled:row.stock_control_enabled,stockQuantity:row.stock_quantity,containsAlcohol:row.contains_alcohol}));render();
}
loadProducts();
})();