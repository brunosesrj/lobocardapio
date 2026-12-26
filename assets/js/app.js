/*
 * SACOLÉ LOBISOMEM — CONTROLADOR DO PDV E ADMINISTRAÇÃO
 * Mapa de responsabilidades:
 * 1. Configuração/estado: cliente Supabase, estado local e parâmetros.
 * 2. Catálogo/arquivos: leitura de products, upload de fotos e importação.
 * 3. Identidade: sessão Supabase, perfil em pdv_users e permissões de interface.
 * 4. Operação: frente de caixa, carrinho, vendas e estoque.
 * 5. Relatórios: repasses e desempenho por sabor.
 * 6. Interface: renderHeader(), renderViews() e renderAdminView().
 * 7. Eventos: listeners de formulários, botões e navegação.
 * 8. Bootstrap: restauração INITIAL_SESSION e tratamento SIGNED_OUT.
 *
 * Contratos de manutenção:
 * - IDs do HTML usados por getElementById() devem permanecer sincronizados.
 * - Esconder controles não substitui autorização no Supabase, RLS ou RPC.
 * - Operações financeiras e de estoque precisam de validação no backend.
 * - Nunca colocar service_role, tokens privados ou segredos no navegador.
 * - Não substituir dados reais por demonstração silenciosamente quando houver erro.
 * - Este arquivo ainda é um controlador legado concentrado; os comentários não
 *   significam que a modularização interna já foi concluída.
 */

    // 1) CONFIGURAÇÃO DO BACKEND E ESTADO INICIAL
    // A chave publishable/anon é pública; RLS e Auth fazem a proteção real.
    // Configure estes dois valores depois de criar o projeto no Supabase.
    const SUPABASE_URL = 'https://ucybpkbdiykuzqteuihh.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_XMMU_U1gFsUR7iT4KYn-Ww_T38s-MDb';
    const STORAGE_BUCKET = 'fotos-produtos';
    const supabaseClient = (window.supabase && SUPABASE_URL.startsWith('https://') && !SUPABASE_URL.includes('COLE_AQUI') && !SUPABASE_ANON_KEY.includes('COLE_AQUI'))
      ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

    const STORAGE_KEY = 'cardapio_lobisomem_praiano_v3';

    const DEFAULT_STATE = {
      settings: {
        storeName: 'Sacolé Lobisomem de Bambuí',
        storeSubtitle: 'Um tsunami de sabor!'
      },
      products: [
        {
          id: 'prod-1',
          name: 'Ninho com Nutella',
          category: 'Sacolés',
          description: 'Base super cremosa de Leite Ninho integral combinada com uma camada generosa de Nutella pura.',
          photo: '',
          available: true
        },
        {
          id: 'prod-2',
          name: 'Morango com Nutella',
          category: 'Sacolés',
          description: 'Cremosidade irresistível de morango com recheio marcante de creme de avelã Nutella.',
          photo: '',
          available: true
        },
        {
          id: 'prod-3',
          name: 'Maracujá com Nutella',
          category: 'Sacolés',
          description: 'O azedinho refrescante da fruta do maracujá equilibrado com a doçura da Nutella.',
          photo: '',
          available: true
        },
        {
          id: 'prod-4',
          name: 'Prestígio',
          category: 'Sacolés',
          description: 'Combinação clássica de coco cremoso com chocolate intenso, inspirado no famoso bombom.',
          photo: '',
          available: true
        },
        {
          id: 'prod-5',
          name: 'ChicaBon',
          category: 'Sacolés',
          description: 'Sabor intenso e cremoso de chocolate com malte, trazendo toda a nostalgia do picolé clássico.',
          photo: '',
          available: true
        },
        {
          id: 'prod-6',
          name: 'Paçoquita',
          category: 'Sacolés',
          description: 'Feito com paçoca de amendoim de verdade, textura macia e sabor marcante de festa.',
          photo: '',
          available: true
        },
        {
          id: 'prod-7',
          name: 'Mousse de Morango',
          category: 'Sacolés',
          description: 'Mousse aerado e cremoso de morango com calda artesanal da fruta no topo.',
          photo: '',
          available: true
        },
        {
          id: 'prod-8',
          name: 'Mousse de Maracujá',
          category: 'Sacolés',
          description: 'Mousse refrescante de maracujá finalizado com redução natural da polpa com sementes.',
          photo: '',
          available: true
        },
        {
          id: 'prod-9',
          name: 'Açaí',
          category: 'Sacolés',
          description: 'Açaí encorpado, puro e refrescante — energia e sabor para curtir o calor na praia.',
          photo: '',
          available: true
        },
        {
          id: 'prod-10',
          name: 'Coco',
          category: 'Sacolés',
          description: '100% artesanal e super cremoso, preparado com coco selecionado para refrescar seu dia.',
          photo: '',
          available: true
        }
      ]
    };

    let appState = loadState();
    let isLoggedIn = false;
    let currentView = 'public'; // 'public' | 'admin'
    let activeAdminTab = 'products';
    let currentUser = null;
    let currentPdvUser = null;
    let currentLocationId = 'cooler';
    let currentUserLocations = [];
    let inventoryRowsForTransfer = [];
    let pdvSettings = { sale_price: 7, courtesy_discount_percent: 50, cost_per_unit: 3.5, commission_per_unit: 1 };
    let pdvCart = [];
    let pdvDiscountTypes = [];
    // Mantém a mesma chave durante uma tentativa/repetição do mesmo carrinho.
    let pendingSaleTransactionId = null;
    let activeCategory = 'Todos';
    let searchQuery = '';
    let pendingPhotoDataUrl = '';
    let pendingDeleteId = null;

    function loadState() {
      return JSON.parse(JSON.stringify(DEFAULT_STATE));
    }

    async function saveState() {
      // Os dados são gravados diretamente no Supabase pelas operações de cadastro.
      return true;
    }

    function ensureCloudConfigured() {
      if (!supabaseClient) {
        showToast('Configure a URL e a chave do Supabase no início do arquivo.', 'error');
        return false;
      }
      return true;
    }

    function mapCloudProduct(row) {
      return { id: row.id, name: row.name, category: row.category, description: row.description || '', photo: row.photo_url, available: !!row.available, stockControlEnabled: !!row.stock_control_enabled, stockQuantity: Number(row.stock_quantity || 0), stockMinimum: Number(row.stock_minimum || 0), containsAlcohol: !!row.contains_alcohol };
    }

    // 2) CATÁLOGO E ARMAZENAMENTO DE FOTOS
    // products é a fonte do catálogo; falhas não devem exibir dados fictícios.
    async function loadProductsFromCloud() {
      if (!ensureCloudConfigured()) return;
      if (isLoggedIn && !currentLocationId) { appState.products=[]; renderViews(); return; }
      const { data, error } = await supabaseClient.from('products').select('*').order('created_at', { ascending: false });
      if (error) {
        console.error('Falha ao carregar produtos do Supabase:', error);
        appState.products = [];
        renderViews();
        showToast('Não foi possível sincronizar os produtos. Confira a conexão antes de continuar.', 'error');
        return;
      }
      const { data: pdv, error: pdvError } = await supabaseClient.from('pdvs').select('id').eq('slug', currentLocationId).single();
      if (pdvError) throw pdvError;
      const { data: associations, error: associationError } = await supabaseClient.from('pdv_produtos')
        .select('produto_id,preco_venda,estoque_minimo').eq('pdv_id', pdv.id).eq('ativo', true);
      if (associationError) throw associationError;
      const associatedIds = new Set((associations || []).map(row => row.produto_id));
      const associationByProduct = new Map((associations || []).map(row => [row.produto_id, row]));
      const { data: inventory, error: inventoryError } = await supabaseClient.from('pdv_product_inventory').select('product_id,quantity,minimum').eq('location_id', currentLocationId);
      if (inventoryError) throw inventoryError;
      const byProduct = new Map((inventory || []).map(row => [row.product_id, row]));
      appState.products = (data || []).map(row => {
        const association = associationByProduct.get(row.id), stock = byProduct.get(row.id);
        return {...mapCloudProduct(row), isAssociated:associatedIds.has(row.id), salePrice:association?Number(association.preco_venda):0,
          stockQuantity:Number(stock?.quantity || 0), stockMinimum:Number(association?.estoque_minimo ?? stock?.minimum ?? 0), stockControlEnabled:true};
      });
      renderViews();
    }

    async function uploadPhoto(photo) {
      if (!photo) throw new Error('Adicione uma foto do produto.');
      if (/^https?:\/\//i.test(photo)) return photo;
      const response = await fetch(photo);
      const blob = await response.blob();
      const ext = blob.type.includes('png') ? 'png' : 'jpg';
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabaseClient.storage.from(STORAGE_BUCKET).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
      if (error) throw error;
      const { data } = supabaseClient.storage.from(STORAGE_BUCKET).getPublicUrl(path);
      return data.publicUrl;
    }

    async function importProductsToCloud(parsed) {
      if (!parsed || !Array.isArray(parsed.products)) throw new Error('Arquivo de produtos inválido.');
      for (const item of parsed.products) {
        const photoUrl = await uploadPhoto(item.photo || item.photo_url);
        const payload = { name: item.name, category: item.category, description: item.description || '', photo_url: photoUrl, available: item.available !== false, contains_alcohol: item.contains_alcohol === true };
        const { error } = await supabaseClient.from('products').insert(payload);
        if (error) throw error;
      }
      await loadProductsFromCloud();
    }

    function showToast(message, type = 'success') {
      const container = document.getElementById('toast-container');
      const toast = document.createElement('div');
      const bg = type === 'error' ? 'bg-red-600' : 'bg-[#0b2545]';
      toast.className = `${bg} text-white text-sm font-medium px-4 py-3 rounded-xl shadow-lg pointer-events-auto flex items-center gap-2 transition-opacity duration-300 border border-white/10`;
      toast.textContent = message;
      container.appendChild(toast);
      setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
      }, 2800);
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function getCategories() {
      const cats = new Set();
      appState.products.forEach(p => {
        if (p.category && p.category.trim()) cats.add(p.category.trim());
      });
      return ['Todos', ...Array.from(cats)];
    }

    const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));
    const todayISO = () => new Date().toLocaleDateString('en-CA');
    const dateRangeFilter = (start, end) => {
      let q = supabaseClient.from('pdv_sales').select('*, pdv_users(display_name)').order('created_at', { ascending: false });
      if (currentLocationId) q = q.eq('location_id', currentLocationId);
      if (start) q = q.gte('created_at', new Date(`${start}T00:00:00`).toISOString());
      if (end) { const next = new Date(`${end}T00:00:00`); next.setDate(next.getDate()+1); q = q.lt('created_at', next.toISOString()); }
      return q;
    };
    // 3) IDENTIDADE, PERFIL E AUTORIZAÇÃO DA INTERFACE
    // Auth identifica a sessão; pdv_users define o papel operacional.
    async function loadPdvIdentity() {
      const { data: auth } = await supabaseClient.auth.getUser();
      currentUser = auth.user;
      if (!currentUser) throw new Error('Sessão não encontrada.');
      const { data, error } = await supabaseClient.from('pdv_users').select('*').eq('id', currentUser.id).eq('active', true).single();
      if (error || !data) throw new Error('Este login ainda não está habilitado no PDV. Peça ao administrador para vinculá-lo.');
      currentPdvUser = data;
      const { data: assigned, error: locationError } = await supabaseClient.from('pdv_user_locations').select('location_id,pdv_locations(name)').eq('user_id', currentUser.id);
      if (locationError) throw locationError;
      currentUserLocations = assigned || [];
      if (!currentUserLocations.length) throw new Error('Este usuário não possui ponto de venda associado.');
      currentLocationId = currentUserLocations.length === 1
        ? currentUserLocations[0].location_id
        : (currentUserLocations.some(x => x.location_id === 'loja') ? 'loja' : currentUserLocations[0].location_id);
      const selector = document.getElementById('pdv-location');
      if (selector) {
        selector.innerHTML = currentUserLocations.map(x => `<option value="${x.location_id}">${escapeHtml(x.pdv_locations?.name || x.location_id)}</option>`).join('');
        selector.value = currentLocationId;
        selector.classList.toggle('hidden', currentUserLocations.length < 2);
      }
    }
    async function loadPdvSettings() {
      const settingsQuery = currentPdvUser?.role === 'admin'
        ? supabaseClient.from('pdv_settings').select('*').eq('id', 1).maybeSingle()
        : supabaseClient.rpc('pdv_get_public_settings');
      const { data: settingsData, error } = await settingsQuery;
      const data = Array.isArray(settingsData) ? settingsData[0] : settingsData;
      if (error) throw error;
      if (data) pdvSettings = data;
      document.getElementById('setting-sale').value = pdvSettings.sale_price;
      document.getElementById('setting-discount').value = pdvSettings.courtesy_discount_percent ?? 50;
      document.getElementById('setting-cost').value = pdvSettings.cost_per_unit ?? 3.5;
      document.getElementById('setting-commission').value = pdvSettings.commission_per_unit;
      updatePdvPreview();
    }
    async function callPdvUserAdmin(body) {
      const { data, error } = await supabaseClient.functions.invoke('pdv-user-admin', { body });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    }
    async function loadPdvUsers() {
      const { data, error } = await supabaseClient.from('pdv_users').select('id,username,display_name,role,active').order('display_name');
      if (error) throw error;
      const options = (data || []).filter(u => u.active).map(u => `<option value="${u.id}">${escapeHtml(u.display_name)}</option>`).join('');
      ['repasse-user','perf-user'].forEach(id => { document.getElementById(id).innerHTML = '<option value="all">Todos</option>' + options; });
      document.getElementById('users-list').innerHTML = `<table class="min-w-full text-sm"><thead><tr class="text-left border-b"><th class="p-2">Nome</th><th class="p-2">Usuário</th><th class="p-2">Perfil</th><th class="p-2">Acesso</th><th class="p-2">Ações</th></tr></thead><tbody>${(data||[]).map(u=>`<tr class="border-b"><td class="p-2">${escapeHtml(u.display_name)}</td><td class="p-2">${escapeHtml(u.username || 'login administrativo')}</td><td class="p-2">${u.role==='admin'?'Administrador':'Parceiro'}</td><td class="p-2">${u.active?'Ativo':'Inativo'}</td><td class="p-2 whitespace-nowrap">${u.role==='admin'?'—':`<button data-user-password="${u.id}" data-user-name="${escapeHtml(u.display_name)}" class="text-blue-700 underline mr-3">Redefinir senha</button><button data-user-toggle="${u.id}" data-active="${u.active}" class="text-orange-700 underline">${u.active?'Desativar':'Ativar'}</button>`}</td></tr>`).join('')}</tbody></table>`;
    }
    // 4) ESTOQUE E OPERAÇÃO DO PDV
    // A interface informa saldo; integridade e permissões devem ser garantidas
    // também no backend/banco.
    async function loadInventory() {
      const locationSelect=document.getElementById('inventory-location');
      if(locationSelect){
        const locations=currentUserLocations||[];
        locationSelect.innerHTML=locations.map(x=>`<option value="${x.location_id}">${escapeHtml(x.pdv_locations?.name||x.location_id)}</option>`).join('');
        if(!currentLocationId||!locations.some(x=>x.location_id===currentLocationId)) currentLocationId=locations[0]?.location_id||'';
        locationSelect.value=currentLocationId;
        locationSelect.disabled=locations.length<=1;
      }
            const { data, error } = await supabaseClient.from('pdv_product_inventory').select('product_id,quantity,minimum,products(id,name,available,stock_control_enabled,contains_alcohol)').eq('location_id',currentLocationId).order('product_id');
      if (error) throw error;
      const rows = (data || []).map(r => ({...r.products,id:r.product_id,stock_quantity:r.quantity,stock_minimum:r.minimum,stock_control_enabled:true})).filter(r=>r.id);
      inventoryRowsForTransfer = rows;
      const low = rows.filter(p => p.stock_control_enabled && p.stock_quantity <= p.stock_minimum);
      document.getElementById('inventory-alerts').innerHTML = low.length ? `<div class="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800 font-semibold">⚠️ ${low.length} sabor(es) no mínimo ou abaixo: ${low.map(p=>escapeHtml(p.name)).join(', ')}.</div>` : '<div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">Estoque dentro dos mínimos configurados.</div>';
      document.getElementById('inventory-products').innerHTML = rows.map(p => `<div class="grid grid-cols-1 sm:grid-cols-[1fr_110px_110px_120px] gap-2 items-center rounded-xl border border-stone-200 p-3"><div><strong class="text-sm text-[#0b2545]">${escapeHtml(p.name)}</strong><div class="text-xs text-stone-500">${p.stock_control_enabled?`Atual: ${p.stock_quantity} • mínimo: ${p.stock_minimum}`:'Contagem inicial pendente'}${p.contains_alcohol?' • contém álcool':''}</div></div><label class="text-xs font-semibold">Quantidade<input type="number" min="0" step="1" id="stock-qty-${p.id}" value="${p.stock_quantity}" class="mt-1 w-full rounded-lg border border-stone-200 p-2 text-sm"></label><label class="text-xs font-semibold">Mínimo<input type="number" min="0" step="1" id="stock-min-${p.id}" value="${p.stock_minimum}" class="mt-1 w-full rounded-lg border border-stone-200 p-2 text-sm"></label><div class="flex flex-wrap gap-2"><button data-stock-save="${p.id}" class="rounded-lg bg-orange-600 text-white px-3 py-2 text-sm font-bold">Salvar estoque</button></div></div>`).join('') || '<p class="text-sm text-stone-500">Nenhum produto cadastrado.</p>';
      const { data: moves, error: moveError } = await supabaseClient.from('pdv_inventory_movements').select('id,movement_type,quantity_delta,quantity_before,quantity_after,created_at,products(name),pdv_users(display_name)').eq('location_id',currentLocationId).order('created_at',{ascending:false}).limit(30);
      if (moveError) throw moveError;
      const labels={initial:'Contagem inicial',entry:'Reposição',production:'Entrada por produção',sale:'Venda',courtesy:'Cortesia',adjustment:'Ajuste de saldo',transfer_out:'Transferência enviada',transfer_in:'Transferência recebida',return_out:'Devolução enviada',return_in:'Devolução recebida'};
      document.getElementById('inventory-history').innerHTML = `<table class="min-w-full text-xs sm:text-sm"><thead><tr class="text-left border-b"><th class="p-2">Data</th><th class="p-2">Sabor</th><th class="p-2">Movimento</th><th class="p-2">Variação</th><th class="p-2">Saldo</th><th class="p-2">Responsável</th></tr></thead><tbody>${(moves||[]).map(m=>`<tr class="border-b"><td class="p-2">${new Date(m.created_at).toLocaleString('pt-BR')}</td><td class="p-2">${escapeHtml(m.products?.name||'Produto')}</td><td class="p-2">${labels[m.movement_type]||m.movement_type}</td><td class="p-2">${m.quantity_delta>0?'+':''}${m.quantity_delta}</td><td class="p-2">${m.quantity_after}</td><td class="p-2">${escapeHtml(m.pdv_users?.display_name||'Sistema')}</td></tr>`).join('')||'<tr><td colspan="6" class="p-3 text-stone-500">Ainda não há movimentações.</td></tr>'}</tbody></table>`;
    }
    async function saveInventoryRow(id) {
      const qty=Number(document.getElementById(`stock-qty-${id}`).value), min=Number(document.getElementById(`stock-min-${id}`).value);
      if(!Number.isInteger(qty)||qty<0||!Number.isInteger(min)||min<0){showToast('Use quantidades inteiras iguais ou maiores que zero.','error');return;}
      const reason=prompt('Informe o motivo obrigatório do ajuste de saldo:'); if(!reason||reason.trim().length<3){showToast('Informe um motivo para registrar o ajuste.','error');return;}
      const {error}=await supabaseClient.rpc('pdv_adjust_inventory',{p_product_id:id,p_location_id:currentLocationId,p_quantity:qty,p_minimum:min,p_reason:reason.trim()});
      if(error){console.error(error);showToast(error.message||'Não foi possível atualizar o estoque.','error');return;}
      await loadProductsFromCloud(); await loadInventory(); showToast('Estoque atualizado.');
    }

    // Cadastro de locais físicos. Não movimenta nem reescreve saldos legados.
    async function loadStorageLocations() {
      const [{data:stocks,error:stockError},{data:links,error:linkError},{data:pdvs,error:pdvError}] = await Promise.all([
        supabaseClient.from('estoques').select('id,nome,codigo,ativo,created_at').order('nome'),
        supabaseClient.from('pdv_estoques').select('pdv_id,estoque_id,estoque_padrao'),
        supabaseClient.from('pdvs').select('id,nome,slug').eq('ativo',true).order('nome')
      ]);
      if(stockError) throw stockError; if(linkError) throw linkError; if(pdvError) throw pdvError;
      const pdvById=new Map((pdvs||[]).map(p=>[p.id,p]));
      const linksByStock=new Map(); (links||[]).forEach(link=>{const arr=linksByStock.get(link.estoque_id)||[];arr.push({...link,pdv:pdvById.get(link.pdv_id)});linksByStock.set(link.estoque_id,arr);});
      const list=document.getElementById('storage-list');
      list.innerHTML=(stocks||[]).map(stock=>{
        const linked=linksByStock.get(stock.id)||[];
        return '<article class="rounded-2xl border '+(stock.ativo?'border-amber-200':'border-stone-200 opacity-70')+' p-4 space-y-3"><div class="flex flex-wrap justify-between gap-2"><div><strong class="text-[#0b2545]">'+escapeHtml(stock.nome)+'</strong><div class="text-xs text-stone-500">Código: '+escapeHtml(stock.codigo)+' · '+(stock.ativo?'Ativo':'Inativo')+'</div></div><button type="button" data-storage-toggle="'+stock.id+'" data-active="'+stock.ativo+'" class="rounded-lg border px-3 py-2 text-xs font-bold">'+(stock.ativo?'Desativar':'Reativar')+'</button></div><div class="flex flex-wrap gap-2">'+(linked.map(link=>'<span class="rounded-full bg-sky-50 text-sky-900 px-3 py-1 text-xs">'+escapeHtml(link.pdv?.nome||'PDV')+(link.estoque_padrao?' · padrão':'')+'</span>').join('')||'<span class="text-xs text-stone-500">Sem ponto de venda vinculado</span>')+'</div><div class="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2"><select data-storage-link-pdv="'+stock.id+'" class="rounded-lg border p-2 text-sm">'+(pdvs||[]).map(p=>'<option value="'+p.id+'">'+escapeHtml(p.nome)+'</option>').join('')+'</select><label class="inline-flex items-center gap-2 text-xs"><input type="checkbox" data-storage-link-default="'+stock.id+'" class="accent-orange-600"> Definir como padrão</label><button type="button" data-storage-link="'+stock.id+'" class="rounded-lg bg-[#0b2545] text-white px-3 py-2 text-xs font-bold">Vincular ao PDV</button></div></article>';
      }).join('')||'<p class="text-sm text-stone-500">Nenhum local cadastrado. Use o formulário acima para começar.</p>';
    }
    async function createStorageLocation(event) {
      event.preventDefault();
      if(currentPdvUser?.role!=='admin') throw new Error('Somente o administrador pode cadastrar estoques.');
      const nome=document.getElementById('storage-name').value.trim(), codigo=document.getElementById('storage-code').value.trim().toLowerCase().replace(/\s+/g,'-');
      const pdvSlug=document.getElementById('storage-pdv').value, isDefault=document.getElementById('storage-default').checked;
      if(!nome||!codigo) throw new Error('Informe nome e código do estoque.');
      const {data:pdv,error:pdvError}=await supabaseClient.from('pdvs').select('id').eq('slug',pdvSlug).single(); if(pdvError) throw pdvError;
      const {data:stock,error:stockError}=await supabaseClient.from('estoques').insert({nome,codigo,ativo:true}).select('id').single(); if(stockError) throw stockError;
      if(isDefault){const {error:clearError}=await supabaseClient.from('pdv_estoques').update({estoque_padrao:false}).eq('pdv_id',pdv.id);if(clearError)throw clearError;}
      const {error:linkError}=await supabaseClient.from('pdv_estoques').upsert({pdv_id:pdv.id,estoque_id:stock.id,estoque_padrao:isDefault},{onConflict:'pdv_id,estoque_id'});
      if(linkError) throw linkError;
      event.target.reset(); await loadStorageLocations(); showToast('Local de estoque cadastrado e vinculado.');
    }
    async function handleStorageListClick(event) {
      if(currentPdvUser?.role!=='admin') {showToast('Somente o administrador pode alterar estoques.','error');return;}
      const toggle=event.target.closest('[data-storage-toggle]'), link=event.target.closest('[data-storage-link]');
      if(toggle){const active=toggle.dataset.active==='true';const {error}=await supabaseClient.from('estoques').update({ativo:!active}).eq('id',toggle.dataset.storageToggle);if(error)throw error;await loadStorageLocations();showToast(active?'Estoque desativado.':'Estoque reativado.');return;}
      if(link){const stockId=link.dataset.storageLink,pdvId=document.querySelector('[data-storage-link-pdv="'+stockId+'"]').value,isDefault=document.querySelector('[data-storage-link-default="'+stockId+'"]').checked;
        if(isDefault){const {error}=await supabaseClient.from('pdv_estoques').update({estoque_padrao:false}).eq('pdv_id',pdvId);if(error)throw error;}
        const {error}=await supabaseClient.from('pdv_estoques').upsert({pdv_id:pdvId,estoque_id:stockId,estoque_padrao:isDefault},{onConflict:'pdv_id,estoque_id'});if(error)throw error;await loadStorageLocations();showToast('Vínculo do estoque atualizado.');}
    }

    async function loadPdvDiscountTypes() {
      const wrap=document.getElementById('pdv-custom-discount-wrap');
      const selector=document.getElementById('pdv-discount-type');
      if(!currentLocationId){pdvDiscountTypes=[];wrap.classList.add('hidden');return;}
      const {data,error}=await supabaseClient.from('pdv_discount_type_locations')
        .select('discount_type_id,pdv_discount_types(id,nome,ativo,aplicacao)')
        .eq('location_id',currentLocationId);
      if(error) throw error;
      pdvDiscountTypes=(data||[]).map(x=>x.pdv_discount_types).filter(x=>x&&x.ativo);
      selector.innerHTML='<option value="">Sem desconto</option>'+pdvDiscountTypes.map(x=>'<option value="'+x.id+'">'+escapeHtml(x.nome)+'</option>').join('');
      const visible=pdvDiscountTypes.length>0;
      wrap.classList.toggle('hidden',!visible);
      if(!visible){document.getElementById('pdv-discount-amount').value='';}
      renderPdvCart();
    }
    async function loadDiscountAdmin() {
      const [{data:types,error:typesError},{data:links,error:linksError}] = await Promise.all([
        supabaseClient.from('pdv_discount_types').select('id,nome,ativo,aplicacao').order('nome'),
        supabaseClient.from('pdv_discount_type_locations').select('discount_type_id,location_id')
      ]);
      if(typesError) throw typesError;if(linksError) throw linksError;
      const list=document.getElementById('discount-types-list');
      list.innerHTML=(types||[]).map(t=>{
        const locations=(links||[]).filter(x=>x.discount_type_id===t.id).map(x=>x.location_id);
        return '<article class="rounded-xl border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><strong class="text-[#0b2545]">'+escapeHtml(t.nome)+'</strong><p class="text-xs text-stone-500">'+(t.ativo?'Ativo':'Inativo')+' · '+(t.aplicacao==='total'?'No total da compra':'Por item')+' · '+(locations.length?locations.map(escapeHtml).join(', '):'Sem PDV associado')+'</p></div><div class="flex flex-wrap gap-3 text-sm"><label class="inline-flex items-center gap-2"><input type="checkbox" data-discount-link="'+t.id+'" data-location="loja" '+(locations.includes('loja')?'checked':'')+' class="accent-orange-600"> Loja</label><label class="inline-flex items-center gap-2"><input type="checkbox" data-discount-link="'+t.id+'" data-location="cooler" '+(locations.includes('cooler')?'checked':'')+' class="accent-orange-600"> Cooler</label><label class="inline-flex items-center gap-2"><input type="checkbox" data-discount-active="'+t.id+'" '+(t.ativo?'checked':'')+' class="accent-orange-600"> Ativo</label></div></article>';
      }).join('')||'<p class="text-sm text-stone-500">Nenhum tipo de desconto cadastrado.</p>';
    }
    async function createDiscountType(event) {
      event.preventDefault();if(currentPdvUser?.role!=='admin')throw new Error('Somente o administrador pode cadastrar descontos.');
      const nome=document.getElementById('discount-type-name').value.trim();
      const aplicacao=document.getElementById('discount-type-application').value;
      const locations=['loja','cooler'].filter(x=>document.getElementById('discount-type-'+x).checked);
      if(!nome)throw new Error('Informe o nome do desconto.');
      if(!['item','total'].includes(aplicacao))throw new Error('Selecione como o desconto será aplicado.');
      const {data:type,error}=await supabaseClient.from('pdv_discount_types').insert({nome,aplicacao,ativo:true}).select('id').single();
      if(error)throw error;
      if(locations.length){const {error:linkError}=await supabaseClient.from('pdv_discount_type_locations').insert(locations.map(location_id=>({discount_type_id:type.id,location_id})));if(linkError)throw linkError;}
      event.target.reset();await loadDiscountAdmin();await loadPdvDiscountTypes();showToast('Tipo de desconto cadastrado.');
    }
    async function handleDiscountAdminChange(event) {
      if(currentPdvUser?.role!=='admin')return;
      const link=event.target.closest('[data-discount-link]'),active=event.target.closest('[data-discount-active]');
      if(link){const args={discount_type_id:link.dataset.discountLink,location_id:link.dataset.location};
        const result=link.checked?await supabaseClient.from('pdv_discount_type_locations').upsert(args,{onConflict:'discount_type_id,location_id'}):await supabaseClient.from('pdv_discount_type_locations').delete().match(args);
        if(result.error)throw result.error;
      }
      if(active){const {error}=await supabaseClient.from('pdv_discount_types').update({ativo:active.checked}).eq('id',active.dataset.discountActive);if(error)throw error;}
      await loadDiscountAdmin();await loadPdvDiscountTypes();showToast('Configuração de desconto atualizada.');
    }

    // Associação de catálogo ao PDV: esta relação controla preço, mínimo e presença no menu.
    async function loadProductAssociations() {
      const selector=document.getElementById('association-location');
      if(!selector) return;
      selector.value=currentLocationId==='loja'?'loja':'cooler';
      const locationId=selector.value;
      const [{data:pdv,error:pdvError},{data:products,error:productsError}] = await Promise.all([
        supabaseClient.from('pdvs').select('id,nome,slug').eq('slug',locationId).single(),
        supabaseClient.from('products').select('id,name,category,photo_url,available').order('name')
      ]);
      if(pdvError) throw pdvError;
      if(productsError) throw productsError;
      const {data:associations,error:associationError}=await supabaseClient.from('pdv_produtos')
        .select('id,produto_id,preco_venda,ativo,estoque_minimo').eq('pdv_id',pdv.id);
      if(associationError) throw associationError;
      const {data:inventory,error:inventoryError}=await supabaseClient.from('pdv_product_inventory')
        .select('product_id,quantity').eq('location_id',locationId);
      if(inventoryError) throw inventoryError;
      const byAssociation=new Map((associations||[]).map(a=>[a.produto_id,a]));
      const byStock=new Map((inventory||[]).map(i=>[i.product_id,i]));
      const query=(document.getElementById('association-search').value||'').trim().toLowerCase();
      const rows=(products||[]).filter(p=>!query||p.name.toLowerCase().includes(query)||String(p.category||'').toLowerCase().includes(query));
      const active=(associations||[]).filter(a=>a.ativo).length;
      document.getElementById('association-summary').textContent=active+' produto(s) associado(s) ao '+pdv.nome+'. Produtos não associados não aparecem neste cardápio.';
      document.getElementById('association-products').innerHTML=rows.map(p=>{
        const a=byAssociation.get(p.id),stock=byStock.get(p.id),linked=!!a?.ativo;
        return '<article class="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_110px_100px_110px] gap-3 items-center rounded-2xl border '+(linked?'border-emerald-200 bg-emerald-50/30':'border-stone-200 bg-white')+' p-3">'+
          '<div class="flex items-center gap-3 min-w-0">'+(p.photo_url?'<img src="'+escapeHtml(p.photo_url)+'" alt="" class="w-14 h-14 rounded-xl object-cover">':'<div class="w-14 h-14 rounded-xl bg-amber-50 flex items-center justify-center">🍧</div>')+
          '<div class="min-w-0"><strong class="block text-sm text-[#0b2545]">'+escapeHtml(p.name)+'</strong><span class="text-xs text-stone-500">'+escapeHtml(p.category||'')+' · '+(linked?'Associado':'Não associado')+'</span></div></div>'+
          '<label class="text-xs font-semibold">Preço (R$)<input data-assoc-price="'+p.id+'" type="number" min="0" step="0.01" value="'+(a?Number(a.preco_venda).toFixed(2):'7.00')+'" class="mt-1 w-full rounded-lg border border-stone-200 p-2 text-sm" '+(!linked?'disabled':'')+'></label>'+
          '<label class="text-xs font-semibold">Saldo inicial<input data-assoc-stock="'+p.id+'" type="number" min="0" step="1" value="0" class="mt-1 w-full rounded-lg border border-stone-200 p-2 text-sm" '+(linked?'disabled':'')+'></label>'+
          '<label class="text-xs font-semibold">Mínimo<input data-assoc-min="'+p.id+'" type="number" min="0" step="1" value="'+(a?Number(a.estoque_minimo||0):'0')+'" class="mt-1 w-full rounded-lg border border-stone-200 p-2 text-sm" '+(!linked?'disabled':'')+'></label>'+
          '<div class="md:col-span-4 flex flex-wrap justify-end gap-2">'+(linked?'<button type="button" data-assoc-action="save" data-product-id="'+p.id+'" class="rounded-xl bg-orange-600 text-white px-4 py-2 text-xs font-bold">Salvar preço e mínimo</button>':'')+'<button type="button" data-assoc-action="'+(linked?'deactivate':'activate')+'" data-product-id="'+p.id+'" class="rounded-xl px-4 py-2 text-xs font-bold '+(linked?'bg-stone-100 text-stone-700':'bg-orange-600 text-white')+'">'+(linked?'Desassociar deste PDV':'Associar ao PDV')+'</button></div></article>';
      }).join('')||'<p class="text-sm text-stone-500">Nenhum produto encontrado.</p>';
    }

    async function saveProductAssociation(productId, action) {
      const locationId=document.getElementById('association-location').value;
      const {data:pdv,error:pdvError}=await supabaseClient.from('pdvs').select('id').eq('slug',locationId).single();
      if(pdvError) throw pdvError;
      const {data:existing,error:findError}=await supabaseClient.from('pdv_produtos').select('id,ativo').eq('pdv_id',pdv.id).eq('produto_id',productId).maybeSingle();
      if(findError) throw findError;
      if(action==='deactivate') {
        if(!existing) return;
        const {error}=await supabaseClient.from('pdv_produtos').update({ativo:false,updated_at:new Date().toISOString()}).eq('id',existing.id);
        if(error) throw error;
      } else {
        const price=Number(document.querySelector('[data-assoc-price="'+productId+'"]').value);
        const minimum=Number(document.querySelector('[data-assoc-min="'+productId+'"]').value);
        const initial=Number(document.querySelector('[data-assoc-stock="'+productId+'"]').value);
        if(!Number.isFinite(price)||price<0||!Number.isInteger(minimum)||minimum<0||!Number.isInteger(initial)||initial<0) throw new Error('Informe preço e quantidades válidos.');
        const payload={pdv_id:pdv.id,produto_id:productId,preco_venda:price,estoque_minimo:minimum,ativo:true,updated_at:new Date().toISOString()};
        const {error}=await supabaseClient.from('pdv_produtos').upsert(payload,{onConflict:'pdv_id,produto_id'});
        if(error) throw error;
        {
          const {data:stock,error:stockError}=await supabaseClient.from('pdv_product_inventory').select('quantity').eq('product_id',productId).eq('location_id',locationId).maybeSingle();
          if(stockError) throw stockError;
          if(!stock) {
            const {error:insertError}=await supabaseClient.from('pdv_product_inventory').insert({product_id:productId,location_id:locationId,quantity:initial,minimum:minimum});
            if(insertError) throw insertError;
            const {error:movementError}=await supabaseClient.from('pdv_inventory_movements').insert({product_id:productId,location_id:locationId,movement_type:'initial',quantity_delta:initial,quantity_before:0,quantity_after:initial,created_by:currentUser?.id||null,notes:'Saldo inicial na associação do produto ao PDV'});
            if(movementError) throw movementError;
          } else if(initial!==0) {
            throw new Error('Este produto já possui saldo neste PDV. Use o módulo Estoque para ajustar sem sobrescrever o histórico.');
          }
        }
        const {error:minimumError}=await supabaseClient.from('pdv_product_inventory').update({minimum,updated_at:new Date().toISOString()}).eq('product_id',productId).eq('location_id',locationId);
        if(minimumError) throw minimumError;
      }
      await loadProductAssociations();
      await loadProductsFromCloud();
      showToast(action==='activate'?'Produto associado ao PDV.':'Produto desassociado; histórico preservado.');
    }

    let pdvMenuCategory = 'Todos';
    function productIsOutOfStock(p) {
      const stockEnabled = p.stockControlEnabled === true || p.stock_control_enabled === true || p.stockControlEnabled === 'true' || p.stock_control_enabled === 'true';
      const stock = Number(p.stockQuantity ?? p.stock_quantity ?? 0);
      return stockEnabled && (!Number.isFinite(stock) || stock <= 0);
    }

    function productCanAppearInMenu(p) {
      return p.available === true || p.available === 'true';
    }
    function renderPdvProductMenu() {
      const grid=document.getElementById('pdv-products-grid');
      if(!grid) return;
      const available=appState.products.filter(p=>productCanAppearInMenu(p)&&p.isAssociated);
      const cats=['Todos',...new Set(available.map(p=>p.category).filter(Boolean))];
      if(!cats.includes(pdvMenuCategory)) pdvMenuCategory='Todos';
      document.getElementById('pdv-menu-categories').innerHTML=cats.length>2?cats.map(c=>'<button type="button" data-pdv-category="'+escapeHtml(c)+'" class="shrink-0 rounded-full border px-3 py-2 text-xs font-bold '+(c===pdvMenuCategory?'bg-orange-600 text-white border-orange-600':'bg-white text-[#0b2545] border-amber-200')+'">'+escapeHtml(c)+'</button>').join(''):'';
      const q=(document.getElementById('pdv-menu-search')?.value||'').trim().toLowerCase();
      const products=available.filter(p=>(pdvMenuCategory==='Todos'||p.category===pdvMenuCategory)&&(!q||p.name.toLowerCase().includes(q)||p.description.toLowerCase().includes(q)||p.category.toLowerCase().includes(q)));
      grid.innerHTML=products.map(p=>{
        const outOfStock=productIsOutOfStock(p);
        const photo=p.photo?'<img src="'+escapeHtml(p.photo)+'" alt="'+escapeHtml(p.name)+'" loading="lazy" referrerpolicy="no-referrer" class="h-full w-full object-cover '+(outOfStock?'grayscale opacity-50':'')+'" onerror="this.onerror=null;this.style.display=\'none\';this.nextElementSibling.classList.remove(\'hidden\');" />':'';
        return '<article class="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm flex flex-col"><div class="relative aspect-square bg-amber-50">'+photo+'<div class="'+(p.photo?'hidden ':'')+'absolute inset-0 flex flex-col items-center justify-center gap-2 text-amber-700 bg-amber-50"><span class="text-3xl">🍧</span><span class="text-xs font-semibold">Foto indisponível</span></div>'+(outOfStock?'<span class="absolute inset-0 flex items-center justify-center bg-black/35 text-center text-sm font-extrabold tracking-wider text-white">ESGOTADO</span>':'')+'</div><div class="p-2.5 flex flex-1 flex-col gap-2"><h3 class="text-sm font-extrabold text-[#0b2545] leading-tight">'+escapeHtml(p.name)+'</h3><strong class="text-sm text-orange-700">'+money(p.salePrice||0)+'</strong><p class="text-xs text-stone-500 line-clamp-2">'+escapeHtml(p.description)+'</p><div class="mt-auto flex items-center gap-2"><input aria-label="Quantidade de '+escapeHtml(p.name)+'" id="pdv-qty-'+escapeHtml(p.id)+'" type="number" min="1" step="1" value="1" '+(outOfStock?'disabled ':'')+'class="w-16 rounded-lg border border-stone-200 p-2 text-center text-sm" /><button type="button" data-pdv-add-product="'+escapeHtml(p.id)+'" '+(outOfStock?'disabled ':'')+'class="flex-1 rounded-lg '+(outOfStock?'bg-stone-400 cursor-not-allowed':'bg-[#0b2545]')+' px-2 py-2 text-xs font-bold text-white">'+(outOfStock?'ESGOTADO':'Adicionar')+'</button></div>'+(p.stockControlEnabled?'<span class="text-[10px] text-stone-500">Estoque: '+(p.stockQuantity??p.stock_quantity??0)+'</span>':'')+'</div></article>';
      }).join('')||'<p class="col-span-full py-8 text-center text-sm text-stone-500">Nenhum sabor encontrado.</p>';
    }

    function pdvUnitPrice(type) {
      const base = Number(pdvSettings.sale_price || 0);
      const discount = type === 'courtesy' ? Number(pdvSettings.courtesy_discount_percent || 0) : 0;
      return Math.round(base * (1 - discount / 100) * 100) / 100;
    }
    function renderPdvCart() {
      const payment=document.getElementById('pdv-payment').value;
      const saleType=payment==='courtesy'?'courtesy':'sale';
      const courtesyDiscount=saleType==='courtesy'?Number(pdvSettings.courtesy_discount_percent||0):0;
      const discountWrap=document.getElementById('pdv-custom-discount-wrap');
      const hasCustomDiscount=pdvDiscountTypes.length>0&&saleType==='sale';
      discountWrap.classList.toggle('hidden',!hasCustomDiscount);
      const selectedType=hasCustomDiscount?pdvDiscountTypes.find(x=>x.id===document.getElementById('pdv-discount-type').value):null;
      const application=selectedType?.aplicacao||'item';
      const enteredAmount=hasCustomDiscount?Number(document.getElementById('pdv-discount-amount').value||0):0;
      const list=document.getElementById('pdv-cart-list');
      const totalQty=pdvCart.reduce((n,x)=>n+x.quantity,0);
      const priced=pdvCart.map(x=>({...x,unit:Math.round(Number(x.unitPrice||0)*(1-courtesyDiscount/100)*100)/100}));
      const subtotal=priced.reduce((n,x)=>n+x.quantity*x.unit,0);
      const minUnit=priced.length?Math.min(...priced.map(x=>x.unit)):0;
      const discountTotal=application==='item'?enteredAmount*totalQty:enteredAmount;
      const validDiscount=!!selectedType&&enteredAmount>0&&(application==='item'?enteredAmount<=minUnit:enteredAmount<=subtotal);
      const total=Math.max(0,subtotal-(validDiscount?discountTotal:0));
      document.getElementById('pdv-discount-amount-caption').textContent=application==='item'?'Desconto por unidade (R$)':'Desconto no total da compra (R$)';
      document.getElementById('pdv-discount-help').textContent=application==='item'?'O valor informado será aplicado a cada unidade de todos os itens do carrinho.':'O valor informado será aplicado uma única vez sobre o total da compra.';
      list.innerHTML=priced.length?priced.map((x,i)=>'<div class="flex items-center justify-between gap-3 border-b border-stone-100 pb-2"><div><strong>'+escapeHtml(x.name)+'</strong><div class="text-xs text-stone-500">'+x.quantity+' × '+money(x.unit)+'</div></div><div class="flex items-center gap-2"><strong>'+money(x.quantity*x.unit)+'</strong><button type="button" data-cart-remove="'+i+'" class="text-red-700 underline text-xs">Remover</button></div></div>').join(''):'<p class="text-stone-500">Nenhum sabor adicionado.</p>';
      const unit=totalQty?total/totalQty:0;
      const preview=document.getElementById('pdv-price-preview');
      preview.textContent=saleType==='courtesy'?'Cortesia · desconto de '+Number(pdvSettings.courtesy_discount_percent||0)+'% aplicado · '+money(unit)+' por unidade · '+totalQty+' unidade(s) · sem pagamento agora':(validDiscount?'Desconto '+selectedType.nome+' ('+(application==='item'?money(enteredAmount)+' por unidade':'valor total')+') de '+money(discountTotal)+' aplicado · ':'')+'Venda normal · '+money(unit)+' por unidade · '+totalQty+' unidade(s)';
      document.getElementById('pdv-payment-help').textContent=saleType==='courtesy'?'Cortesia selecionada: o desconto é automático, o lançamento será registrado como cortesia e o valor ficará para repasse posterior.':'Escolha como o cliente vai pagar. Cada carrinho aceita uma única forma de pagamento.';
      document.getElementById('pdv-cart-total').textContent='Subtotal: '+money(subtotal)+(validDiscount?' · Desconto: -'+money(discountTotal):'')+' · Total: '+money(total);
      const selectedDiscount=!!selectedType;
      const valid=!!pdvCart.length&&(!hasCustomDiscount||(!selectedDiscount&&enteredAmount===0)||(selectedDiscount&&validDiscount));
      document.getElementById('pdv-submit').disabled=!valid;
      document.getElementById('pdv-submit').classList.toggle('opacity-50',!valid);
    }
    function updatePdvPreview() { renderPdvCart(); }
    async function loadTodaySales() {
      if (!currentLocationId) { document.getElementById('pdv-today-list').innerHTML = '<p class="text-sm text-stone-500">Selecione um ponto de venda para visualizar os lançamentos.</p>'; return; }
      const start = todayISO();
      let q = dateRangeFilter(start, start);
      q = q.eq('seller_id', currentUser.id).eq('location_id', currentLocationId);
      const { data, error } = await q;
      if (error) throw error;
      const showFinancials = currentPdvUser?.role === 'admin';
      document.getElementById('pdv-today-list').innerHTML = `<table class="min-w-full"><thead><tr class="text-left border-b"><th class="p-2">Horário</th><th class="p-2">Tipo</th><th class="p-2">Sabor</th><th class="p-2">Qtd.</th>${showFinancials?'<th class="p-2">Total</th>':''}</tr></thead><tbody>${(data||[]).map(r=>`<tr class="border-b"><td class="p-2">${new Date(r.created_at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</td><td class="p-2">${r.sale_type==='sale'?'Venda':'Cortesia'}</td><td class="p-2">${escapeHtml(r.product_name)}</td><td class="p-2">${r.quantity}</td>${showFinancials?`<td class="p-2">${money(r.total_amount)}</td>`:''}</tr>`).join('') || `<tr><td colspan="${showFinancials?5:4}" class="p-3 text-stone-500">Nenhum lançamento hoje.</td></tr>`}</tbody></table>`;
    }
    // 5) RELATÓRIOS DE REPASSES E DESEMPENHO
    // Consultas agregadas; respeitar o perfil autorizado e o escopo de dados.
    async function generateRepasseReport() {
      const start=document.getElementById('repasse-start').value, end=document.getElementById('repasse-end').value, user=document.getElementById('repasse-user').value;
      if (!start || !end || end < start) { showToast('Informe um período válido.', 'error'); return; }
      let q=dateRangeFilter(start,end); if(user!=='all') q=q.eq('seller_id',user);
      const {data,error}=await q; if(error){showToast('Erro ao gerar relatório. Confira a configuração do banco.','error');return;}
      const rows=data||[]; const ids=[...new Set(rows.map(r=>r.seller_id))];
      const summaries=ids.map(id=>{const rr=rows.filter(r=>r.seller_id===id); const courtesy=rr.filter(r=>r.sale_type==='courtesy').reduce((a,r)=>a+Number(r.total_amount),0); const sales=rr.filter(r=>r.sale_type==='sale').reduce((a,r)=>a+Number(r.total_amount),0); const commission=rr.reduce((a,r)=>a+Number(r.commission_amount||0),0); return {name:rr[0]?.pdv_users?.display_name||'Funcionário',courtesy,sales,commission,repasse:courtesy+sales-commission};});
      document.getElementById('repasse-results').innerHTML=`<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">${summaries.map(x=>`<div class="rounded-xl border border-amber-200 p-4"><h3 class="font-bold">${escapeHtml(x.name)}</h3><p class="text-sm mt-2">Cortesias: ${money(x.courtesy)}</p><p class="text-sm">Vendas: ${money(x.sales)}</p><p class="text-sm">Comissões: - ${money(x.commission)}</p><p class="font-extrabold text-lg mt-2">A repassar: ${money(x.repasse)}</p></div>`).join('')}</div><div class="rounded-xl bg-sky-50 p-4 font-extrabold">Total geral a repassar: ${money(summaries.reduce((a,x)=>a+x.repasse,0))}</div>`;
    }
    async function generatePerformanceReport() {
      const start=document.getElementById('perf-start').value, end=document.getElementById('perf-end').value, user=document.getElementById('perf-user').value, type=document.getElementById('perf-type').value;
      if (!start || !end || end < start) { showToast('Informe um período válido.', 'error'); return; }
      let q=dateRangeFilter(start,end); if(user!=='all') q=q.eq('seller_id',user); if(type!=='all') q=q.eq('sale_type',type);
      const {data,error}=await q; if(error){showToast('Erro ao gerar relatório de sabores.','error');return;}
      const grouped={}; (data||[]).forEach(r=>{const k=r.product_name; grouped[k] ||= {sale:0,courtesy:0,revenue:0}; grouped[k][r.sale_type]+=Number(r.quantity); if(r.sale_type==='sale') grouped[k].revenue+=Number(r.total_amount);});
      const rows=Object.entries(grouped).sort((a,b)=>(b[1].sale+b[1].courtesy)-(a[1].sale+a[1].courtesy));
      document.getElementById('perf-results').innerHTML=`<table class="min-w-full text-sm"><thead><tr class="text-left border-b"><th class="p-2">Sabor</th><th class="p-2">Vendas</th><th class="p-2">Cortesias</th><th class="p-2">Total unidades</th><th class="p-2">Faturamento</th></tr></thead><tbody>${rows.map(([name,x])=>`<tr class="border-b"><td class="p-2 font-semibold">${escapeHtml(name)}</td><td class="p-2">${x.sale}</td><td class="p-2">${x.courtesy}</td><td class="p-2 font-bold">${x.sale+x.courtesy}</td><td class="p-2">${money(x.revenue)}</td></tr>`).join('')||'<tr><td colspan="5" class="p-3 text-stone-500">Nenhum lançamento neste período.</td></tr>'}</tbody></table>`;
    }


    async function generateDiscountReport() {
      const start=document.getElementById('perf-start').value;
      const end=document.getElementById('perf-end').value;
      const user=document.getElementById('perf-user').value;
      if(!start||!end||end<start){showToast('Informe um período válido.','error');return;}
      const endExclusive=new Date(end+'T00:00:00');
      endExclusive.setDate(endExclusive.getDate()+1);
      let query=supabaseClient.from('v_pdv_item_discounts')
        .select('discount_type_name,product_name,location_id,quantity,discount_unit_amount,item_discount_total,seller_id')
        .gte('created_at',new Date(start+'T00:00:00').toISOString()).lt('created_at',endExclusive.toISOString());
      if(user!=='all')query=query.eq('seller_id',user);
      const {data,error}=await query;
      if(error){showToast('Não foi possível consultar os descontos por item. Verifique se a migração está aplicada no ambiente de testes.','error');return;}
      const grouped=new Map();
      (data||[]).forEach(row=>{
        const key=[row.discount_type_name,row.product_name,row.location_id].join('|');
        const current=grouped.get(key)||{discount:row.discount_type_name,product:row.product_name,location:row.location_id,quantity:0,amount:0};
        current.quantity+=Number(row.quantity||0);
        current.amount+=Number(row.item_discount_total||0);
        grouped.set(key,current);
      });
      const rows=[...grouped.values()].sort((a,b)=>b.quantity-a.quantity);
      document.getElementById('discount-report-results').innerHTML='<table class="min-w-full text-sm"><thead><tr class="text-left border-b"><th class="p-2">Tipo de desconto</th><th class="p-2">Sabor</th><th class="p-2">PDV</th><th class="p-2">Unidades</th><th class="p-2">Desconto médio/un.</th><th class="p-2">Desconto concedido</th></tr></thead><tbody>'+
        (rows.map(r=>'<tr class="border-b"><td class="p-2">'+escapeHtml(r.discount)+'</td><td class="p-2 font-semibold">'+escapeHtml(r.product)+'</td><td class="p-2">'+escapeHtml(r.location)+'</td><td class="p-2">'+r.quantity+'</td><td class="p-2">'+money(r.quantity?r.amount/r.quantity:0)+'</td><td class="p-2">'+money(r.amount)+'</td></tr>').join('')||'<tr><td colspan="6" class="p-3 text-stone-500">Nenhum item recebeu desconto neste período.</td></tr>')+'</tbody></table>';
    }


    // 6) RENDERIZAÇÃO DA INTERFACE
    // As funções render* refletem estado no DOM; não são barreira de segurança.
    function renderHeader() {
      // administrativo.html é uma página exclusiva: não depende de elementos do cardápio público.
      const btnAdminMode = document.getElementById('btn-admin-mode');
      const adminControls = document.getElementById('admin-header-controls');
      const toggleLabel = document.getElementById('toggle-view-label');
      const roleLabel = document.getElementById('header-role-label');
      const footerLogout = document.getElementById('btn-admin-logout');
      const adminDataTools = document.getElementById('admin-data-tools');
      const isManager = currentPdvUser?.role === 'admin';
      if (adminDataTools) adminDataTools.classList.toggle('hidden', !isManager);
      if (footerLogout) footerLogout.classList.toggle('hidden', !isLoggedIn);
      if (btnAdminMode) btnAdminMode.classList.toggle('hidden', isLoggedIn);
      if (adminControls) adminControls.classList.toggle('hidden', !isLoggedIn);
      const toggleViewButton = document.getElementById('btn-toggle-view');
      if (toggleViewButton) toggleViewButton.classList.add('hidden');
      if (roleLabel) roleLabel.textContent = isLoggedIn ? (isManager ? 'Gestor' : 'Operador de Caixa') : 'Acesso do lojista';
      if (toggleLabel) toggleLabel.textContent = 'Frente administrativa';
      document.title = 'Administração | Sacolé Lobisomem';
    }

    function renderViews() {
      const adminView = document.getElementById('admin-view');
      const showAdmin = Boolean(isLoggedIn && currentView === 'admin');
      if (adminView) {
        adminView.hidden = !showAdmin;
        adminView.setAttribute('aria-hidden', String(!showAdmin));
        adminView.style.setProperty('display', showAdmin ? 'block' : 'none', 'important');
        adminView.classList.toggle('hidden', !showAdmin);
      }
      if (showAdmin) renderAdminView();
      renderHeader();
      if (window.lucide) window.lucide.createIcons();
    }

    function renderPublicMenu() {
      const visibleProducts = appState.products.filter(productCanAppearInMenu);
      const categories = ['Todos', ...Array.from(new Set(visibleProducts.map(p => p.category).filter(Boolean)))];
      if (!categories.includes(activeCategory)) {
        activeCategory = 'Todos';
      }

      const catContainer = document.getElementById('category-filters');
      const hasMultipleCats = categories.length > 2;
      if (hasMultipleCats) {
        catContainer.classList.remove('hidden');
        catContainer.innerHTML = categories.map(cat => {
          const isActive = cat === activeCategory;
          const cls = isActive
            ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
            : 'bg-white text-[#0b2545] border-amber-200 hover:bg-amber-50';
          return `<button type="button" data-category="${escapeHtml(cat)}" class="cat-pill shrink-0 px-4 py-2 rounded-full text-sm font-semibold border transition cursor-pointer ${cls}">${escapeHtml(cat)}</button>`;
        }).join('');
      } else {
        catContainer.classList.add('hidden');
        catContainer.innerHTML = '';
      }

      const q = searchQuery.trim().toLowerCase();
      const filtered = visibleProducts.filter(p => {
        const matchCat = activeCategory === 'Todos' || p.category === activeCategory;
        const matchSearch = !q ||
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q);
        return matchCat && matchSearch;
      });

      const countBadge = document.getElementById('product-count-badge');
      countBadge.textContent = `${filtered.length} ${filtered.length === 1 ? 'sabor exibido' : 'sabores exibidos'}`;

      const grid = document.getElementById('products-grid');
      const empty = document.getElementById('empty-state');

      if (filtered.length === 0) {
        grid.innerHTML = '';
        empty.classList.remove('hidden');
      } else {
        empty.classList.add('hidden');
        grid.innerHTML = filtered.map(p => `
          <article data-id="${escapeHtml(p.id)}" role="button" tabindex="0" aria-label="Ampliar ${escapeHtml(p.name)}" class="product-card group bg-white rounded-2xl border border-amber-200/80 overflow-hidden shadow-sm hover:shadow-lg hover:border-orange-400 transition cursor-zoom-in flex flex-col">
            <div class="relative aspect-square bg-amber-50 overflow-hidden">
              ${(p.photo || p.photo_url) ? `<img src="${escapeHtml(p.photo || p.photo_url)}" alt="${escapeHtml(p.name)}" loading="eager" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none';" class="w-full h-full object-cover group-hover:scale-105 transition duration-300 ${productIsOutOfStock(p) ? 'grayscale opacity-50' : ''}" />` : '<div class="w-full h-full flex items-center justify-center text-4xl">🍧</div>'}
              ${productIsOutOfStock(p) ? '<span class="absolute inset-0 flex items-center justify-center bg-black/35 text-center text-sm font-extrabold tracking-wider text-white">ESGOTADO</span>' : ''}
              ${hasMultipleCats ? `<span class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold bg-[#0b2545]/90 text-amber-300 shadow-sm max-w-[85%] truncate">${escapeHtml(p.category)}</span>` : ''}
              ${p.containsAlcohol ? '<span class="absolute bottom-1.5 left-1.5 px-2 py-1 rounded-lg text-[9px] font-extrabold bg-rose-700 text-white shadow">18+ • CONTÉM ÁLCOOL</span>' : ''}
              ${!p.available ? '<span class="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full text-[9px] font-semibold bg-stone-900/85 text-white">Indisponível</span>' : ''}
              <span class="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-white/90 text-[#0b2545] flex items-center justify-center shadow" aria-hidden="true"><i data-lucide="zoom-in" class="w-3.5 h-3.5"></i></span>
            </div>
            <div class="p-2.5 sm:p-3 flex-1 flex flex-col gap-0.5">
              <h3 class="text-xs sm:text-sm font-extrabold text-[#0b2545] group-hover:text-orange-600 transition line-clamp-2">${escapeHtml(p.name)}</h3>
              <p class="text-[10px] sm:text-xs text-stone-600 line-clamp-1 leading-snug">${escapeHtml(p.description)}</p>
            </div>
          </article>
        `).join('');
      }
    }

    function renderAdminView() {
      const isManager = currentPdvUser?.role === 'admin';
      const adminDataTools = document.getElementById('admin-data-tools');
      if (adminDataTools) {
        adminDataTools.hidden = !isManager;
        adminDataTools.classList.toggle('hidden', !isManager);
        adminDataTools.setAttribute('aria-hidden', String(!isManager));
      }

      const keys = ['products','add','associations','discounts','pdv','storages','inventory','repasses','performance','settings','users'];
      keys.forEach(key => {
        const tab=document.getElementById(`tab-${key}`), panel=document.getElementById(`panel-${key}`);
        if(!tab || !panel) return;
        const allowed = currentPdvUser?.role === 'admin' || !['products','add','associations','discounts','storages','inventory','repasses','performance','settings','users'].includes(key);
        const active = key===activeAdminTab;
        tab.className = `admin-tab inline-flex items-center justify-center gap-2 min-h-11 px-3 sm:px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${active?'bg-orange-600 text-white shadow-sm':'text-[#0b2545] bg-stone-50 hover:bg-orange-50 hover:text-orange-700 border border-stone-200 hover:border-orange-200'} ${key==='add'||!allowed?'hidden':''}`;
        panel.classList.toggle('hidden', !active || !allowed);
      });
      const datalist = document.getElementById('category-suggestions');
      const cats = getCategories().filter(c => c !== 'Todos');
      datalist.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}"></option>`).join('');
      const list = document.getElementById('admin-products-list');
      if (appState.products.length === 0) list.innerHTML = '<div class="col-span-full bg-white rounded-2xl border border-amber-200 p-8 text-center text-sm text-stone-500">Nenhum produto cadastrado ainda.</div>';
      else list.innerHTML = appState.products.map(p => `
        <div class="bg-white rounded-2xl border border-amber-200 p-4 flex gap-4 items-center shadow-sm"><img src="${escapeHtml(p.photo)}" alt="${escapeHtml(p.name)}" class="w-24 h-20 rounded-xl object-cover bg-stone-100 shrink-0 ${p.available ? '' : 'grayscale opacity-60'}" /><div class="flex-1 min-w-0 space-y-1"><div class="flex items-center gap-2"><span class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-orange-800 border border-amber-200 truncate">${escapeHtml(p.category)}</span><span class="px-2 py-0.5 rounded-md text-[11px] font-semibold ${p.available ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-600'}">${p.available ? 'Disponível' : 'Indisponível'}</span></div><h3 class="text-sm font-bold text-[#0b2545] truncate">${escapeHtml(p.name)} ${p.containsAlcohol?'<span class="text-rose-700 text-[10px]">18+ ÁLCOOL</span>':''}</h3><p class="text-xs text-stone-500 line-clamp-2">${escapeHtml(p.description)}</p><p class="text-xs font-semibold ${p.stockControlEnabled && p.stockQuantity<=p.stockMinimum?'text-red-700':'text-stone-500'}">${p.stockControlEnabled?`Estoque: ${p.stockQuantity} • mínimo: ${p.stockMinimum}`:'Estoque ainda não contado'}</p><div class="flex flex-wrap items-center gap-2 pt-1.5"><button type="button" data-action="edit" data-id="${escapeHtml(p.id)}" class="px-2.5 py-1 rounded-lg text-xs bg-stone-100">Editar</button><button type="button" data-action="toggle" data-id="${escapeHtml(p.id)}" class="px-2.5 py-1 rounded-lg text-xs bg-stone-100">${p.available ? 'Pausar' : 'Ativar'}</button><button type="button" data-action="delete" data-id="${escapeHtml(p.id)}" class="px-2.5 py-1 rounded-lg text-xs bg-red-50 text-red-600">Excluir</button></div></div></div>`).join('');
      renderPdvProductMenu();
      renderPdvCart();
      if(currentPdvUser){ document.getElementById('tab-pdv').classList.remove('hidden'); }
      updatePdvPreview();
    }

    function resetProductForm() {
      document.getElementById('edit-product-id').value = '';
      document.getElementById('product-name').value = '';
      document.getElementById('product-category').value = '';
      document.getElementById('product-description').value = '';
      document.getElementById('product-photo-url').value = '';
      document.getElementById('product-photo-file').value = '';
      document.getElementById('product-available').checked = true;
      document.getElementById('product-contains-alcohol').checked = false;
      pendingPhotoDataUrl = '';
      updatePhotoPreview('');
      document.getElementById('form-heading').textContent = 'Cadastrar Novo Produto';
      document.getElementById('btn-submit-label').textContent = 'Salvar Produto';
      document.getElementById('btn-cancel-edit').classList.add('hidden');
    }

    function updatePhotoPreview(src) {
      const box = document.getElementById('photo-preview-box');
      if (src) {
        box.innerHTML = `<img src="${escapeHtml(src)}" alt="Pré-visualização" class="w-full h-full object-cover" />`;
      } else {
        box.innerHTML = `
          <i data-lucide="image-plus" class="w-7 h-7 text-amber-500"></i>
          <span class="text-xs text-stone-500 mt-1">Pré-visualização</span>
        `;
        if (window.lucide) window.lucide.createIcons();
      }
    }

    function startEditProduct(id) {
      const prod = appState.products.find(p => p.id === id);
      if (!prod) return;
      document.getElementById('edit-product-id').value = prod.id;
      document.getElementById('product-name').value = prod.name;
      document.getElementById('product-category').value = prod.category;
      document.getElementById('product-description').value = prod.description;
      document.getElementById('product-available').checked = prod.available;
      document.getElementById('product-contains-alcohol').checked = !!prod.containsAlcohol;
      pendingPhotoDataUrl = prod.photo;
      document.getElementById('product-photo-url').value = prod.photo.startsWith('http') ? prod.photo : '';
      updatePhotoPreview(prod.photo);
      document.getElementById('form-heading').textContent = 'Editar Produto';
      document.getElementById('btn-submit-label').textContent = 'Atualizar Produto';
      document.getElementById('btn-cancel-edit').classList.remove('hidden');
      activeAdminTab = 'add';
      renderViews();
    }

    function compressImageFile(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 900;
            let width = img.width;
            let height = img.height;
            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.82));
          };
          img.onerror = reject;
          img.src = ev.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

    function openProductModal(id) {
      const prod = appState.products.find(p => p.id === id);
      if (!prod) return;
      document.getElementById('modal-img').src = prod.photo;
      document.getElementById('modal-img').alt = prod.name;
      document.getElementById('modal-category').textContent = prod.category;
      document.getElementById('modal-title').textContent = prod.name;
      document.getElementById('modal-desc').textContent = prod.description;
      document.getElementById('modal-alcohol-warning').classList.toggle('hidden', !prod.containsAlcohol);
      const statusEl = document.getElementById('modal-status');
      if (prod.available) {
        statusEl.textContent = 'Disponível';
        statusEl.className = 'shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700';
      } else {
        statusEl.textContent = 'Indisponível';
        statusEl.className = 'shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold bg-stone-100 text-stone-600';
      }
      document.getElementById('product-modal').classList.remove('hidden');
    }

    // Listeners do cardápio público pertencem somente ao index.html.
    // Login Flow
    document.getElementById('btn-admin-mode').addEventListener('click', () => {
      document.getElementById('login-error').classList.add('hidden');
      document.getElementById('login-form').reset();
      document.getElementById('login-modal').classList.remove('hidden');
      document.getElementById('login-user').focus();
    });

    document.getElementById('btn-close-login').addEventListener('click', () => {
      document.getElementById('login-modal').classList.add('hidden');
    });

    document.getElementById('login-modal').addEventListener('click', (e) => {
      if (e.target.id === 'login-modal') {
        document.getElementById('login-modal').classList.add('hidden');
      }
    });

    // Um único fluxo de hidratação é usado tanto no login manual quanto na restauração da sessão.
    let authTransitionInProgress = false;
    // 7) CICLO DE VIDA DA SESSÃO
    // Validar identidade primeiro; falha auxiliar não deve causar logout indevido.
    async function activateAuthenticatedSession() {
      if (authTransitionInProgress) return;
      authTransitionInProgress = true;
      try {
        // Somente a validação da identidade/perfil é condição para entrar no painel.
        await loadPdvIdentity();
        isLoggedIn = true;
        currentView = 'admin';
        activeAdminTab = 'pdv';

        // Troca de tela imediatamente após validar a identidade.
        renderViews();

        // Falhas em consultas auxiliares não podem desfazer um login válido
        // nem devolver o usuário ao cardápio público.
        const auxiliaryTasks = [
          ['produtos', () => loadProductsFromCloud()],
          ['descontos', () => loadPdvDiscountTypes()],
          ['parâmetros do PDV', () => loadPdvSettings()],
          ['vendas do dia', () => loadTodaySales()]
        ];
        if (currentPdvUser.role === 'admin') {
          auxiliaryTasks.push(['usuários', () => loadPdvUsers()]);
        }

        for (const [label, task] of auxiliaryTasks) {
          try {
            await task();
          } catch (error) {
            console.error(`Falha ao carregar ${label} após autenticação:`, error);
            showToast(`Login realizado, mas não foi possível carregar ${label}.`, 'error');
          }
        }

        // Garante que a tela administrativa permaneça ativa após as consultas.
        isLoggedIn = true;
        currentView = 'admin';
        activeAdminTab = 'pdv';
        renderViews();
      } catch (error) {
        // Só falha na identidade/perfil invalida a entrada no painel.
        isLoggedIn = false;
        currentView = 'public';
        currentUser = null;
        currentPdvUser = null;
        pdvSettings = { sale_price: 7, courtesy_discount_percent: 50, cost_per_unit: 3.5, commission_per_unit: 1 };
        renderViews();
        throw error;
      } finally {
        authTransitionInProgress = false;
      }
    }

    async function clearAuthenticatedSession({ remoteSignOut = false } = {}) {
      isLoggedIn = false;
      currentView = 'public';
      currentUser = null;
      currentPdvUser = null;
      currentLocationId = 'cooler';
      currentUserLocations = [];
      activeAdminTab = 'pdv';
      pdvCart = [];
      pendingSaleTransactionId = null;
      pdvSettings = { sale_price: 7, courtesy_discount_percent: 50, cost_per_unit: 3.5, commission_per_unit: 1 };
      // Atualiza a interface imediatamente; a limpeza visual não depende da rede.
      renderViews();
      if (remoteSignOut && supabaseClient) {
        const { error } = await supabaseClient.auth.signOut();
        if (error) console.warn('Falha ao encerrar sessão remota:', error.message);
      }
    }

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = document.getElementById('login-user').value.trim();
      const pass = document.getElementById('login-pass').value;
      const errEl = document.getElementById('login-error');
      const submitButton = e.currentTarget.querySelector('button[type="submit"]');
      if (!ensureCloudConfigured()) return;
      const loginEmail = user.includes('@') ? user : `${user.toLowerCase().replace(/[^a-z0-9._-]/g,'')}@pdv.lobisomem.invalid`;
      submitButton.disabled = true;
      errEl.classList.add('hidden');
      try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email: loginEmail, password: pass });
        if (error || !data.session) throw error || new Error('Não foi possível iniciar a sessão.');
        await activateAuthenticatedSession();
        document.getElementById('login-modal').classList.add('hidden');
        showToast('Login realizado com sucesso!');
      } catch (error) {
        try { await clearAuthenticatedSession({ remoteSignOut: true }); } catch (signOutError) { console.warn(signOutError); }
        errEl.textContent = error.message || 'Não foi possível validar o acesso.';
        errEl.classList.remove('hidden');
      } finally {
        submitButton.disabled = false;
      }
    });

    document.getElementById('btn-logout').addEventListener('click', async () => {
      const logoutButton = document.getElementById('btn-logout');
      if (logoutButton) logoutButton.disabled = true;
      try {
        await clearAuthenticatedSession({ remoteSignOut: true });
      } catch (error) {
        console.warn('Falha ao encerrar sessão:', error);
        await clearAuthenticatedSession();
      } finally {
        if (window.location.pathname.endsWith('/administrativo.html')) {
          window.location.replace('/');
        } else {
          if (logoutButton) logoutButton.disabled = false;
          showToast('Você saiu do painel.');
        }
      }
    });
    document.getElementById('btn-admin-logout').addEventListener('click', async () => {
      const logoutButton = document.getElementById('btn-admin-logout');
      logoutButton.disabled = true;
      logoutButton.classList.add('opacity-60');
      try {
        await clearAuthenticatedSession({ remoteSignOut: true });
      } catch (error) {
        console.warn('Falha ao encerrar sessão:', error);
        await clearAuthenticatedSession();
      } finally {
        window.location.replace('/');
      }
    });


    document.getElementById('btn-toggle-view').addEventListener('click', () => {
      // A área autenticada permanece isolada do cardápio público.
      currentView = 'admin';
      activeAdminTab = 'pdv';
      renderViews();
    });

    // Admin Tabs
    document.getElementById('tab-products').addEventListener('click', () => {
      activeAdminTab = 'products';
      renderViews();
    });

    document.getElementById('tab-add').addEventListener('click', () => {
      resetProductForm();
      activeAdminTab = 'add';
      renderViews();
    });
    ['associations','discounts','pdv','storages','inventory','repasses','performance','settings','users'].forEach(key => {
      document.getElementById(`tab-${key}`).addEventListener('click', async () => {
        activeAdminTab=key; renderViews();
        try {
          if(key==='associations') await loadProductAssociations();
          if(key==='discounts') await loadDiscountAdmin();
          if(key==='pdv') await loadTodaySales();
          if(key==='storages') await loadStorageLocations();
          if(key==='inventory') await loadInventory();
          if(key==='settings') await loadPdvSettings();
          if(key==='users' || key==='repasses' || key==='performance') await loadPdvUsers();
        } catch(err){ console.error(err); showToast('Não foi possível carregar os dados do módulo. Verifique a instalação do banco.','error'); }
      });
    });

    document.getElementById('storage-create-form').addEventListener('submit',async e=>{try{await createStorageLocation(e);}catch(err){console.error(err);showToast(err.message||'Não foi possível cadastrar o estoque.','error');}});
    document.getElementById('storage-list').addEventListener('click',async e=>{try{await handleStorageListClick(e);}catch(err){console.error(err);showToast(err.message||'Não foi possível atualizar o estoque.','error');}});

    document.getElementById('association-location').addEventListener('change',async e=>{currentLocationId=e.target.value;try{await loadProductAssociations();await loadProductsFromCloud();}catch(err){showToast(err.message||'Falha ao trocar PDV.','error');}});
    document.getElementById('association-search').addEventListener('input',()=>loadProductAssociations().catch(err=>showToast(err.message,'error')));
    document.getElementById('association-products').addEventListener('click',async e=>{
      const button=e.target.closest('[data-assoc-action]');if(!button)return;
      button.disabled=true;
      try{await saveProductAssociation(button.dataset.productId,button.dataset.assocAction);}
      catch(err){console.error(err);showToast(err.message||'Não foi possível salvar a associação.','error');}
      finally{button.disabled=false;}
    });

    document.getElementById('btn-quick-add').addEventListener('click', () => {
      resetProductForm();
      activeAdminTab = 'add';
      renderViews();
    });

    document.getElementById('btn-cancel-edit').addEventListener('click', () => {
      resetProductForm();
      activeAdminTab = 'products';
      renderViews();
    });

    // Photo File & URL
    document.getElementById('product-photo-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const compressed = await compressImageFile(file);
        pendingPhotoDataUrl = compressed;
        document.getElementById('product-photo-url').value = '';
        updatePhotoPreview(compressed);
      } catch (err) {
        showToast('Não foi possível processar a imagem.', 'error');
      }
    });

    document.getElementById('product-photo-url').addEventListener('input', (e) => {
      const url = e.target.value.trim();
      if (url) {
        pendingPhotoDataUrl = url;
        updatePhotoPreview(url);
      }
    });

    // Save Product
    document.getElementById('product-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ensureCloudConfigured()) return;
      const id = document.getElementById('edit-product-id').value;
      const name = document.getElementById('product-name').value.trim();
      const category = document.getElementById('product-category').value.trim();
      const description = document.getElementById('product-description').value.trim();
      const available = document.getElementById('product-available').checked;
      const contains_alcohol = document.getElementById('product-contains-alcohol').checked;
            const photo = pendingPhotoDataUrl || document.getElementById('product-photo-url').value.trim();
      if (!photo) { showToast('Adicione uma foto do produto ou cole o link da imagem.', 'error'); return; }
      try {
        const photoUrl = await uploadPhoto(photo);
        const payload = { name, category, description, photo_url: photoUrl, available, contains_alcohol, stock_control_enabled: true };
        if (id) {
          const { error } = await supabaseClient.from('products').update(payload).eq('id', id);
          if (error) throw error;
        } else {
          const { data: created, error } = await supabaseClient.from('products').insert(payload).select('id').single();
          if (error) throw error;
        }
        showToast(id ? 'Produto atualizado!' : 'Novo produto adicionado ao cardápio!');
        resetProductForm(); activeAdminTab = 'products'; await loadProductsFromCloud(); renderViews();
      } catch (err) { console.error(err); showToast(err.message || 'Erro ao salvar. Confira a conexão e as permissões do Supabase.', 'error'); }
    });

    // Admin List Actions
    document.getElementById('admin-products-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === 'edit') {
        startEditProduct(id);
      } else if (action === 'toggle') {
        const prod = appState.products.find(p => p.id === id);
        if (prod) {
          const next = !prod.available;
          const { error } = await supabaseClient.from('products').update({ available: next }).eq('id', id);
          if (error) { showToast('Não foi possível alterar a disponibilidade.', 'error'); return; }
          prod.available = next; showToast(next ? 'Produto ativado no cardápio.' : 'Produto marcado como indisponível.'); renderViews();
        }
      } else if (action === 'delete') {
        const prod = appState.products.find(p => p.id === id);
        if (prod) {
          pendingDeleteId = id;
          document.getElementById('confirm-product-name').textContent = `Remover "${prod.name}" permanentemente?`;
          document.getElementById('confirm-modal').classList.remove('hidden');
        }
      }
    });

    document.getElementById('btn-cancel-delete').addEventListener('click', () => {
      pendingDeleteId = null;
      document.getElementById('confirm-modal').classList.add('hidden');
    });

    document.getElementById('btn-confirm-delete').addEventListener('click', async () => {
      if (pendingDeleteId) {
        const { error } = await supabaseClient.from('products').delete().eq('id', pendingDeleteId);
        if (error) { showToast('Não foi possível excluir o produto.', 'error'); return; }
        appState.products = appState.products.filter(p => p.id !== pendingDeleteId);
        pendingDeleteId = null;
        document.getElementById('confirm-modal').classList.add('hidden');
        showToast('Produto excluído.');
        renderViews();
      }
    });


    document.getElementById('pdv-payment').addEventListener('change', updatePdvPreview);
    document.getElementById('pdv-discount-type').addEventListener('change',updatePdvPreview);
    document.getElementById('pdv-discount-amount').addEventListener('input',updatePdvPreview);
    document.getElementById('discount-type-form').addEventListener('submit',async e=>{try{await createDiscountType(e);}catch(err){console.error(err);showToast(err.message||'Falha ao cadastrar desconto.','error');}});
    document.getElementById('discount-types-list').addEventListener('change',async e=>{try{await handleDiscountAdminChange(e);}catch(err){console.error(err);showToast(err.message||'Falha ao atualizar desconto.','error');}});
    document.getElementById('pdv-menu-search').addEventListener('input', renderPdvProductMenu);
    document.getElementById('pdv-location')?.addEventListener('change', async e => { currentLocationId=e.target.value; pdvCart=[]; pendingSaleTransactionId=null; renderPdvCart(); try { await loadProductsFromCloud(); await loadPdvDiscountTypes(); await loadTodaySales(); if(activeAdminTab==='inventory') await loadInventory(); } catch(err){ showToast('Não foi possível trocar o ponto de venda.','error'); } });
    document.getElementById('pdv-menu-categories').addEventListener('click',e=>{
      const btn=e.target.closest('[data-pdv-category]');if(!btn)return;
      pdvMenuCategory=btn.dataset.pdvCategory;renderPdvProductMenu();
    });
    document.getElementById('pdv-products-grid').addEventListener('click',e=>{
      const btn=e.target.closest('[data-pdv-add-product]');if(!btn)return;
      const product=appState.products.find(p=>String(p.id)===String(btn.dataset.pdvAddProduct));
      const card=btn.closest('article');
      const quantityInput=card?.querySelector('input[type="number"]');
      const quantity=Number(quantityInput?.value);
      if(!product){showToast('Não foi possível identificar este sabor. Atualize a página e tente novamente.','error');return;}
      if(productIsOutOfStock(product)){showToast('Este sabor está esgotado no momento.','error');renderPdvProductMenu();return;}
      if(!Number.isInteger(quantity)||quantity<1){showToast('Informe uma quantidade inteira maior que zero.','error');return;}
      const existing=pdvCart.find(x=>String(x.product_id)===String(product.id));
      const next=(existing?.quantity||0)+quantity;
      if(product.stockControlEnabled&&next>product.stockQuantity){showToast('Estoque insuficiente. Disponível: '+product.stockQuantity+' unidade(s).','error');return;}
      pendingSaleTransactionId = null;
      if(existing)existing.quantity=next;else pdvCart.push({product_id:String(product.id),name:product.name,quantity,unitPrice:Number(product.salePrice||0)});
      renderPdvCart();showToast(quantity+' × '+product.name+' adicionado(s) ao carrinho.');
    });
    document.getElementById('pdv-cart-list').addEventListener('click',e=>{
      const btn=e.target.closest('[data-cart-remove]');if(!btn)return;
      pendingSaleTransactionId = null;pdvCart.splice(Number(btn.dataset.cartRemove),1);renderPdvCart();
    });
    document.getElementById('pdv-cart-clear').addEventListener('click',()=>{pendingSaleTransactionId=null;pdvCart=[];renderPdvCart();});
    document.getElementById('pdv-submit').addEventListener('click', async () => {
      if(!currentLocationId){showToast('Selecione o ponto de venda antes de registrar a venda.','error');return;}
      if(!pdvCart.length){showToast('Adicione pelo menos um sabor ao carrinho.','error');return;}
      const payment=document.getElementById('pdv-payment').value;
      const type=payment==='courtesy'?'courtesy':'sale';
      const paymentMethod=type==='courtesy'?null:payment;
      const selectedDiscountType=type==='sale'&&pdvDiscountTypes.length?pdvDiscountTypes.find(x=>x.id===document.getElementById('pdv-discount-type').value)||null:null;
      const discountTypeId=selectedDiscountType?.id||null;
      const discountApplication=selectedDiscountType?.aplicacao||null;
      const enteredDiscount=discountTypeId?Math.round(Number(document.getElementById('pdv-discount-amount').value||0)*100)/100:0;
      const totalQuantity=pdvCart.reduce((sum,item)=>sum+item.quantity,0);
      const baseTotal=pdvCart.reduce((sum,item)=>sum+Math.round(Number(item.unitPrice||0)*(1-(type==='courtesy'?Number(pdvSettings.courtesy_discount_percent||0):0)/100)*100)/100*item.quantity,0);
      const minimumUnitPrice=Math.min(...pdvCart.map(item=>Math.round(Number(item.unitPrice||0)*(1-(type==='courtesy'?Number(pdvSettings.courtesy_discount_percent||0):0)/100)*100)/100));
      const discountTotal=discountApplication==='item'?enteredDiscount*totalQuantity:enteredDiscount;
      if(enteredDiscount<0||discountTotal>baseTotal){showToast('O desconto deve ser positivo e não pode superar o valor permitido.','error');return;}
      if(enteredDiscount>0&&!discountTypeId){showToast('Selecione um tipo de desconto.','error');return;}
      if(discountTypeId&&enteredDiscount<=0){showToast('Digite o valor do desconto.','error');return;}
      if(discountApplication==='item'&&enteredDiscount>minimumUnitPrice){showToast('O desconto por unidade não pode superar o preço unitário de nenhum item.','error');return;}
      if(discountApplication==='total'&&enteredDiscount>baseTotal){showToast('O desconto total não pode superar o subtotal da compra.','error');return;}

      // A mesma chave identifica o cabeçalho e todas as linhas; tentativas repetidas não duplicam a venda.
      pendingSaleTransactionId ||= crypto.randomUUID();
      const transactionId=pendingSaleTransactionId;
      if(discountApplication==='total'){
        const header={transaction_id:transactionId,seller_id:currentUser.id,location_id:currentLocationId,discount_type_id:discountTypeId,discount_type_name:selectedDiscountType.nome,discount_application:'total',discount_amount:enteredDiscount};
        const {error:headerError}=await supabaseClient.from('pdv_sale_transactions').upsert(header,{onConflict:'transaction_id',ignoreDuplicates:true});
        if(headerError){showToast('Não foi possível registrar o desconto no cabeçalho da venda: '+headerError.message,'error');return;}
        const {data:storedHeader,error:readHeaderError}=await supabaseClient.from('pdv_sale_transactions').select('seller_id,location_id,discount_type_id,discount_application,discount_amount').eq('transaction_id',transactionId).maybeSingle();
        if(readHeaderError||!storedHeader||storedHeader.seller_id!==currentUser.id||storedHeader.location_id!==currentLocationId||storedHeader.discount_type_id!==discountTypeId||storedHeader.discount_application!=='total'||Number(storedHeader.discount_amount)!==enteredDiscount){showToast('A chave desta venda já está vinculada a outro desconto. Limpe o carrinho e tente novamente.','error');return;}
      }
      const payload=pdvCart.map(item=>({
        transaction_id:transactionId,seller_id:currentUser.id,product_id:item.product_id,location_id:currentLocationId,
        sale_type:type,quantity:item.quantity,payment_method:paymentMethod,
        discount_type_id:discountApplication==='item'?discountTypeId:null,
        discount_unit_amount:discountApplication==='item'?enteredDiscount:0,
        discount_amount:discountApplication==='item'?Math.round(enteredDiscount*item.quantity*100)/100:0
      }));
      const button=document.getElementById('pdv-submit');
      button.disabled=true;
      try {
        const {error}=await supabaseClient.from('pdv_sales').insert(payload);
        if(error) {
          // Se o servidor gravou e a resposta se perdeu, confirma a transação pela mesma chave.
          const {data:existing,error:verifyError}=await supabaseClient.from('pdv_sales')
            .select('product_id,quantity,sale_type,payment_method,discount_type_id,discount_unit_amount,discount_amount')
            .eq('transaction_id',transactionId).eq('seller_id',currentUser.id);
          const expected=[...payload].sort((a,b)=>a.product_id.localeCompare(b.product_id));
          const actual=[...(existing||[])].sort((a,b)=>a.product_id.localeCompare(b.product_id));
          const alreadyCommitted=!verifyError&&actual.length===expected.length&&expected.every((row,i)=>
            actual[i].product_id===row.product_id&&Number(actual[i].quantity)===Number(row.quantity)&&
            actual[i].sale_type===row.sale_type&&actual[i].payment_method===row.payment_method&&actual[i].discount_type_id===row.discount_type_id&&Number(actual[i].discount_unit_amount)===Number(row.discount_unit_amount)&&Number(actual[i].discount_amount)===Number(row.discount_amount)
          );
          if(!alreadyCommitted) {
            console.error('Erro ao finalizar carrinho:',error);
            const detail=[error.message,error.details,error.hint,error.code].filter(Boolean).join(' · ');
            showToast(detail? `Falha ao finalizar: ${detail}`:'Falha ao finalizar carrinho. Confira a conexão e tente novamente.','error');
            return;
          }
        }
        pendingSaleTransactionId=null;
        pdvCart=[];
        document.getElementById('pdv-discount-amount').value='';
        renderPdvCart();
        await loadProductsFromCloud();
        await loadTodaySales();
        showToast('Carrinho finalizado com sucesso!');
      } catch (error) {
        console.error('Falha de comunicação ao finalizar venda:',error);
        showToast('Não foi possível confirmar a resposta do servidor. Tente novamente sem alterar o carrinho.','error');
      } finally {
        button.disabled=!pdvCart.length;
      }
    });
    document.getElementById('settings-save').addEventListener('click', async()=>{
      const payload={id:1,sale_price:Number(document.getElementById('setting-sale').value),courtesy_discount_percent:Number(document.getElementById('setting-discount').value),cost_per_unit:Number(document.getElementById('setting-cost').value),commission_per_unit:Number(document.getElementById('setting-commission').value),updated_at:new Date().toISOString()};
      if(Object.entries(payload).some(([k,v])=>typeof v==='number' && (!Number.isFinite(v)||v<0))||payload.courtesy_discount_percent>100){showToast('Informe valores válidos. O desconto deve ficar entre 0% e 100%.','error');return;}
      const {error}=await supabaseClient.from('pdv_settings').upsert(payload);
      if(error){showToast('Não foi possível salvar os parâmetros.','error');return;} pdvSettings=payload;updatePdvPreview();showToast('Parâmetros financeiros salvos!');
    });
    document.getElementById('repasse-run').addEventListener('click',generateRepasseReport);
    document.getElementById('perf-run').addEventListener('click',generatePerformanceReport);
    document.getElementById('discount-report-run').addEventListener('click',generateDiscountReport);
    document.getElementById('user-add').addEventListener('click',async()=>{
      const name=document.getElementById('user-display-name').value.trim(), username=document.getElementById('user-username').value.trim(), password=document.getElementById('user-password').value;
      if(!name||!username||password.length<8){showToast('Informe nome, usuário e senha com pelo menos 8 caracteres.','error');return;}
      try{await callPdvUserAdmin({action:'create',display_name:name,username,password});document.getElementById('user-display-name').value='';document.getElementById('user-username').value='';document.getElementById('user-password').value='';await loadPdvUsers();showToast('Funcionário cadastrado!');}
      catch(err){console.error(err);showToast(err.message||'Não foi possível cadastrar o funcionário.','error');}
    });
    document.getElementById('users-list').addEventListener('click',async e=>{
      const toggle=e.target.closest('[data-user-toggle]');
      const reset=e.target.closest('[data-user-password]');
      try{
        if(toggle){await callPdvUserAdmin({action:'set_active',user_id:toggle.dataset.userToggle,active:toggle.dataset.active!=='true'});await loadPdvUsers();showToast('Acesso atualizado.');}
        if(reset){const password=prompt(`Nova senha para ${reset.dataset.userName} (mínimo 8 caracteres):`);if(password===null)return;if(password.length<8){showToast('A senha precisa ter pelo menos 8 caracteres.','error');return;}await callPdvUserAdmin({action:'reset_password',user_id:reset.dataset.userPassword,password});showToast('Senha redefinida.');}
      }catch(err){console.error(err);showToast(err.message||'Não foi possível concluir a operação.','error');}
    });
    document.getElementById('inventory-products').addEventListener('click',e=>{const save=e.target.closest('[data-stock-save]');if(save)saveInventoryRow(save.dataset.stockSave);});
    document.getElementById('inventory-location')?.addEventListener('change',async e=>{
      const next=e.target.value;
      if(!currentUserLocations.some(x=>x.location_id===next)) return;
      currentLocationId=next;
      const pdvSelector=document.getElementById('pdv-location');
      if(pdvSelector) pdvSelector.value=next;
      pdvCart=[];pendingSaleTransactionId=null;renderPdvCart();
      try{await loadProductsFromCloud();await loadInventory();await loadTodaySales();}
      catch(err){console.error(err);showToast('Não foi possível carregar o estoque selecionado.','error');}
    });
    async function openStockTransferModal(){
      const allowed=(currentUserLocations||[]).map(x=>x.location_id);
      const from=document.getElementById('stock-transfer-from'); const to=document.getElementById('stock-transfer-to');
      from.innerHTML=allowed.map(id=>'<option value="'+id+'">'+(id==='loja'?'Loja':'Cooler')+'</option>').join('');
      if(allowed.length<2){showToast('Seu usuário precisa ter acesso aos dois estoques para transferir.','error');return;}
      from.value=allowed.includes(currentLocationId)?currentLocationId:allowed[0];
      to.innerHTML=allowed.filter(id=>id!==from.value).map(id=>'<option value="'+id+'">'+(id==='loja'?'Loja':'Cooler')+'</option>').join('');
      switchStockSubtab('transfer');
      await loadStockTransferItems();
    }
    async function loadStockTransferItems(){
      const from=document.getElementById('stock-transfer-from').value, list=document.getElementById('stock-transfer-items');
      list.innerHTML='<p class="p-3 text-sm text-stone-500">Carregando saldos...</p>';
      try{const {data,error}=await supabaseClient.from('pdv_product_inventory').select('product_id,quantity,products(name)').eq('location_id',from).gt('quantity',0).order('product_id');if(error)throw error;
        list.innerHTML=(data||[]).filter(x=>x.products).map(x=>'<div class="grid grid-cols-[minmax(0,1fr)_100px] gap-3 items-center border-b py-3"><div><strong class="block text-sm">'+escapeHtml(x.products.name)+'</strong><span class="text-xs text-stone-500">Disponível: '+x.quantity+'</span></div><input aria-label="Quantidade para transferir" data-transfer-product="'+x.product_id+'" data-transfer-max="'+x.quantity+'" type="number" min="0" max="'+x.quantity+'" step="1" value="0" class="w-full rounded-lg border p-3 text-center font-semibold"></div>').join('')||'<p class="p-3 text-sm text-stone-500">Não há saldo disponível neste estoque.</p>';
      }catch(err){console.error(err);list.innerHTML='<p class="p-3 text-sm text-red-700">Não foi possível carregar os saldos.</p>';}
    }
    async function submitStockTransfer(){
      const from=document.getElementById('stock-transfer-from').value,to=document.getElementById('stock-transfer-to').value;
      const items=Array.from(document.querySelectorAll('[data-transfer-product]')).map(input=>({product_id:input.dataset.transferProduct,quantity:Number(input.value),max:Number(input.dataset.transferMax)})).filter(x=>x.quantity>0);
      if(from===to){showToast('Escolha estoques diferentes.','error');return;} if(!items.length){showToast('Informe a quantidade de pelo menos um sabor.','error');return;}
      if(items.some(x=>!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>x.max)){showToast('Revise as quantidades: elas não podem superar o saldo disponível.','error');return;}
      const button=document.getElementById('stock-transfer-confirm');button.disabled=true;button.textContent='Processando...';
      try{const {data,error}=await supabaseClient.rpc('pdv_transfer_stock_batch',{p_items:items.map(x=>({product_id:x.product_id,quantity:x.quantity})),p_from:from,p_to:to,p_return:from==='cooler'});if(error)throw error;
        await loadProductsFromCloud();await loadInventory();showToast('Transferência concluída: '+data.units_transferred+' unidade(s) em '+data.products_transferred+' sabor(es).');
      }catch(err){console.error(err);showToast(err.message||'Não foi possível concluir a transferência.','error');}finally{button.disabled=false;button.textContent='Confirmar transferência';}
    }
    document.getElementById('stock-transfer-from').addEventListener('change',async()=>{const f=document.getElementById('stock-transfer-from').value;document.getElementById('stock-transfer-to').innerHTML=(currentUserLocations||[]).map(x=>x.location_id).filter(id=>id!==f).map(id=>'<option value="'+id+'">'+(id==='loja'?'Loja':'Cooler')+'</option>').join('');await loadStockTransferItems();});
    document.getElementById('stock-transfer-confirm').addEventListener('click',submitStockTransfer);

    function switchStockSubtab(name){
      document.querySelectorAll('.stock-subpanel').forEach(panel=>panel.classList.toggle('hidden',panel.id!=='stock-subpanel-'+name));
      document.querySelectorAll('.stock-subtab').forEach(button=>{const active=button.dataset.stockTab===name;button.classList.toggle('bg-orange-600',active);button.classList.toggle('text-white',active);button.classList.toggle('border',!active);});
      if(name==='transfer'){
        const allowed=(currentUserLocations||[]).map(x=>x.location_id);
        const from=document.getElementById('stock-transfer-from'),to=document.getElementById('stock-transfer-to');
        from.innerHTML=allowed.map(id=>'<option value="'+id+'">'+(id==='loja'?'Loja':'Cooler')+'</option>').join('');
        if(allowed.length>1){from.value=allowed.includes(currentLocationId)?currentLocationId:allowed[0];to.innerHTML=allowed.filter(id=>id!==from.value).map(id=>'<option value="'+id+'">'+(id==='loja'?'Loja':'Cooler')+'</option>').join('');loadStockTransferItems();}
        else document.getElementById('stock-transfer-items').innerHTML='<p class="text-sm text-red-700">Seu usuário precisa ter acesso aos dois estoques para transferir.</p>';
      }
      if(name==='production'||name==='adjustment') loadStockProductSelectors();
    }
    async function loadStockProductSelectors(){
      const {data,error}=await supabaseClient.from('products').select('id,name').eq('available',true).order('name');
      if(error){showToast('Não foi possível carregar os produtos.','error');return;}
      const options=(data||[]).map(p=>'<option value="'+p.id+'">'+escapeHtml(p.name)+'</option>').join('');
      ['stock-production-product','stock-adjustment-product'].forEach(id=>{const el=document.getElementById(id);if(el){const current=el.value;el.innerHTML=options;if(current)el.value=current;}});
    }
    document.querySelectorAll('.stock-subtab').forEach(button=>button.addEventListener('click',()=>switchStockSubtab(button.dataset.stockTab)));
    document.getElementById('stock-production-form').addEventListener('submit',async e=>{
      e.preventDefault();const button=document.getElementById('stock-production-submit');button.disabled=true;
      try{const {data,error}=await supabaseClient.rpc('pdv_register_production',{p_product_id:document.getElementById('stock-production-product').value,p_location_id:currentLocationId,p_quantity:Number(document.getElementById('stock-production-quantity').value),p_notes:document.getElementById('stock-production-notes').value.trim()||null});if(error)throw error;
      e.target.reset();await loadProductsFromCloud();await loadInventory();showToast('Produção registrada: +'+data.quantity_added+' unidade(s). Saldo: '+data.quantity_after+'.');}
      catch(err){console.error(err);showToast(err.message||'Não foi possível registrar a produção.','error');}finally{button.disabled=false;}
    });
    document.getElementById('stock-adjustment-form').addEventListener('submit',async e=>{
      e.preventDefault();const button=e.target.querySelector('button[type="submit"]');button.disabled=true;
      try{const {data,error}=await supabaseClient.rpc('pdv_adjust_inventory',{p_product_id:document.getElementById('stock-adjustment-product').value,p_location_id:currentLocationId,p_quantity:Number(document.getElementById('stock-adjustment-quantity').value),p_minimum:Number(document.getElementById('stock-adjustment-minimum').value),p_reason:document.getElementById('stock-adjustment-reason').value.trim()});if(error)throw error;
      e.target.reset();await loadProductsFromCloud();await loadInventory();showToast('Ajuste registrado. Saldo anterior: '+data.quantity_before+'; novo saldo: '+data.quantity_after+'.');}
      catch(err){console.error(err);showToast(err.message||'Não foi possível registrar o ajuste.','error');}finally{button.disabled=false;}
    });

    document.getElementById('inventory-refresh').addEventListener('click',async()=>{try{await loadInventory();}catch(e){showToast('Não foi possível atualizar o estoque.','error');}});
    document.getElementById('inventory-return-all')?.addEventListener('click',async()=>{if(currentLocationId!=='cooler')return;if(!confirm('Confirma devolver todo o saldo restante do Cooler para a Loja? Esta operação será registrada no histórico.'))return;const button=document.getElementById('inventory-return-all');button.disabled=true;try{const {data,error}=await supabaseClient.rpc('pdv_return_all_cooler_stock');if(error)throw error;await loadProductsFromCloud();await loadInventory();showToast(`${data?.units_returned||0} unidade(s) devolvida(s) de ${data?.products_returned||0} sabor(es) para a Loja.`);}catch(err){console.error(err);showToast(err.message||'Não foi possível concluir a devolução em lote.','error');}finally{button.disabled=false;}});

    // 8) EVENTOS E FERRAMENTAS ADMINISTRATIVAS
    // Importação/exportação é restrita ao admin na interface; backend também
    // precisa recusar chamadas não autorizadas.
    // Export & Import JSON Backup
    document.getElementById('btn-export-json').addEventListener('click', () => {
      if (currentPdvUser?.role !== 'admin') { showToast('Somente o administrador pode exportar cadastros.', 'error'); return; }
      const dataStr = JSON.stringify(appState, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cardapio-lobisomem-backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Backup exportado!');
    });

    document.getElementById('input-import-json').addEventListener('change', async (e) => {
      if (currentPdvUser?.role !== 'admin') { showToast('Somente o administrador pode importar cadastros.', 'error'); e.target.value = ''; return; }
      const file = e.target.files[0]; if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!ensureCloudConfigured()) return;
        await importProductsToCloud(parsed);
        showToast('Produtos importados para a nuvem!');
      } catch (err) { console.error(err); showToast('Falha na importação. Verifique o JSON e as permissões do Supabase.', 'error'); }
      e.target.value = '';
    });

    // 9) INICIALIZAÇÃO E RESTAURAÇÃO DA SESSÃO
    // INITIAL_SESSION restaura a sessão; SIGNED_OUT limpa o estado autenticado.
    // Bootstrap orientado pelos eventos oficiais do Supabase Auth.
    // INITIAL_SESSION é a fonte única da verdade na abertura/atualização da página;
    // o login manual continua usando activateAuthenticatedSession().
    if (!supabaseClient) {
      renderViews();
      showToast('Configure o Supabase para ativar o cardápio online.', 'error');
    } else {
      supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION') {
          // Não executar operações Supabase dentro do callback síncrono de Auth.
          Promise.resolve().then(async () => {
            try {
              if (session) {
                await activateAuthenticatedSession();
              } else {
                if (!window.location.pathname.endsWith('/administrativo.html')) await loadProductsFromCloud();
                renderViews();
              }
            } catch (error) {
              console.warn('Falha ao restaurar a sessão do PDV:', error);
              await clearAuthenticatedSession();
              if (!window.location.pathname.endsWith('/administrativo.html')) { try { await loadProductsFromCloud(); } catch (loadError) { console.warn(loadError); } }
              showToast('Não foi possível restaurar a sessão. Entre novamente.', 'error');
            }
          });
        }

        if (event === 'SIGNED_OUT') {
          Promise.resolve().then(() => clearAuthenticatedSession());
        }
      });
    }
