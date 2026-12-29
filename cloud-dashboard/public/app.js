const serviceMeta = [
  {key:'workers',name:'Workers',detail:'Serverless runtime dan edge functions.',icon:'◈'},
  {key:'pages',name:'Pages',detail:'Static sites dan dashboard hosting.',icon:'◎'},
  {key:'r2',name:'R2 Storage',detail:'Object storage untuk media dan asset.',icon:'▱'},
  {key:'hyperdrive',name:'Hyperdrive',detail:'Koneksi database ke PostgreSQL Neon.',icon:'▧'}
];
const labels = {connected:'Connected',not_configured:'Not configured',error:'Needs attention'};
function safeText(value){return String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function render(data){
  const cards=serviceMeta.map(meta=>{
    const service=data.services?.[meta.key] || {status:'not_configured',count:null};
    const status=['connected','error','not_configured'].includes(service.status)?service.status:'error';
    return '<article class="card"><div class="card-top"><span class="icon">'+meta.icon+'</span><span class="status '+status+'">'+labels[status]+'</span></div><h4>'+meta.name+'</h4><p>'+meta.detail+'</p><div class="count">Resources <strong>'+(service.count ?? '—')+'</strong></div>'+(service.error?'<p class="service-error">'+safeText(service.error)+'</p>':'')+'</article>';
  }).join('');
  document.getElementById('services').innerHTML=cards;
  const totals=data.totals||{};
  document.getElementById('resources').innerHTML=[
    ['Workers',totals.workers],['Pages projects',totals.pages],['R2 buckets',totals.buckets],['Hyperdrive configs',totals.hyperdrive]
  ].map(([name,count])=>'<div class="resource"><span>'+name+'</span><span class="num">'+(count??'—')+'</span></div>').join('');
  document.getElementById('checked').textContent=data.checkedAt?'Checked '+new Date(data.checkedAt).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}):'Belum diperiksa';
  const notice=document.getElementById('notice');
  if(!data.configured){notice.className='notice show';notice.textContent='Cloudflare API belum dikonfigurasi. Tambahkan binding rahasia pada Cloudflare Pages: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD, dan CLOUD_DASHBOARD_ALLOWED_EMAIL.';}
  else if(Object.values(data.services||{}).some(s=>s.status==='error')){notice.className='notice show';notice.textContent='Sebagian resource tidak dapat dibaca. Periksa izin API token dan status layanan yang ditampilkan.';}
  else {notice.className='notice';notice.textContent='';}
}
async function load(){
  const button=document.getElementById('refresh');button.disabled=true;button.innerHTML='↻ <span>Checking…</span>';
  const notice=document.getElementById('notice');
  try{
    const response=await fetch('/api/overview',{headers:{Accept:'application/json'},cache:'no-store'});
    if(response.status===401||response.status===403){throw new Error('Akses ditolak. Pastikan Cloudflare Access aktif dan email akun diizinkan.');}
    const data=await response.json();
    if(!response.ok||!data.success)throw new Error(data.error||'Gagal membaca status infrastruktur.');
    render(data);
  }catch(error){
    notice.className='notice show error';notice.textContent=error instanceof Error?error.message:'Terjadi kesalahan.';
    document.getElementById('services').innerHTML='<div class="empty">Status layanan belum dapat dimuat.</div>';
  }finally{button.disabled=false;button.innerHTML='↻ <span>Refresh</span>';}
}
document.getElementById('refresh').addEventListener('click',load);
load();
