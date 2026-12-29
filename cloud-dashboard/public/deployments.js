const list=document.getElementById('deployment-list');
const notice=document.getElementById('notice');
const filter=document.getElementById('status-filter');
const refresh=document.getElementById('refresh');
const params=new URLSearchParams(location.search);
const projectId=params.get('project_id');
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function time(value){if(!value)return '—';const date=new Date(value);return Number.isNaN(date.getTime())?'—':date.toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'});}
function shortCommit(value){return typeof value==='string'?value.slice(0,8):'—';}
function render(items){
 list.replaceChildren();
 if(!items.length){list.append(el('div','empty','Belum ada deployment pada filter ini. Push ke branch repository yang sudah terhubung akan membuat antrean deployment.'));return;}
 for(const item of items){
  const card=el('article','deployment-card');
  const head=el('div','deployment-head');
  const identity=el('div','deployment-identity');
  identity.append(el('strong','',item.project_name+' · #'+item.deployment_number),el('small','',item.project_slug+' · '+item.environment.toUpperCase()));
  const badge=el('span','status-badge status-'+item.status,item.status.replaceAll('_',' '));
  head.append(identity,badge);
  const meta=el('div','deployment-meta');
  meta.append(el('span','', 'Branch: '+item.source_branch),el('span','', 'Commit: '+shortCommit(item.source_commit)),el('span','', 'Created: '+time(item.created_at)));
  card.append(head,meta);
  if(item.source_message)card.append(el('p','commit-message',item.source_message));
  if(item.failure_summary)card.append(el('p','failure-message',item.failure_summary));
  const timeline=el('div','timeline');
  for(const event of item.events||[]){
   const row=el('div','timeline-event');
   row.append(el('span','timeline-dot'),el('div','timeline-copy',event.message),el('time','',time(event.created_at)));
   timeline.append(row);
  }
  if((item.events||[]).length)card.append(timeline);
  if(item.status==='queued')card.append(el('p','queue-note','Menunggu build runner. Belum ada artifact atau URL deployment.'));
  list.append(card);
 }
}
async function load(){
 refresh.disabled=true;refresh.textContent='Loading…';notice.className='notice';notice.textContent='';
 const query=new URLSearchParams();if(projectId)query.set('project_id',projectId);if(filter.value)query.set('status',filter.value);
 try{
  const response=await fetch('/api/deployments?'+query.toString(),{headers:{Accept:'application/json'},cache:'no-store'});
  const data=await response.json().catch(()=>({success:false,error:'Invalid response'}));
  if(!response.ok||!data.success)throw new Error(data.error||'Gagal memuat deployment.');
  render(data.deployments||[]);
  document.getElementById('subtitle').textContent=(data.count||0)+' deployment terbaru'+(projectId?' untuk project ini':' dalam workspace');
 }catch(error){
  list.replaceChildren(el('div','empty',error instanceof Error?error.message:'Gagal memuat deployment.'));
  notice.className='notice show error';notice.textContent='Periksa Cloudflare Access dan konfigurasi database Ellaria Cloud.';
  document.getElementById('subtitle').textContent='Data belum tersedia';
 }finally{refresh.disabled=false;refresh.textContent='↻ Refresh';}
}
refresh.addEventListener('click',load);filter.addEventListener('change',load);load();
