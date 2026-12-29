const notice=document.getElementById('notice');
const list=document.getElementById('project-list');
const form=document.getElementById('create-form');
const createButton=document.getElementById('create-button');
const refreshButton=document.getElementById('refresh-projects');
function showNotice(message,isError=false){notice.textContent=message;notice.className='notice show'+(isError?' error':'');}
function clearNotice(){notice.textContent='';notice.className='notice';}
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
function renderProjects(projects){
 list.replaceChildren();
 if(!projects.length){list.append(node('div','empty','Belum ada project. Buat project pertama untuk memulai.'));return;}
 for(const project of projects){
  const item=node('article','project-item');
  const main=node('div','project-main');
  main.append(node('div','project-mark','◫'));
  const detail=node('div');
  detail.append(node('strong','',project.name),node('small','',project.slug+' · '+(project.repository_full_name||'Repository belum terhubung')));
  main.append(detail);
  item.append(main,node('span','project-state','Setup'));
  list.append(item);
 }
}
async function loadProjects(){
 refreshButton.disabled=true;refreshButton.textContent='Loading…';clearNotice();
 try{
  const res=await fetch('/api/projects',{headers:{Accept:'application/json'},cache:'no-store'});
  const data=await res.json();
  if(!res.ok||!data.success){
   if(res.status===503){showNotice('Penyimpanan project belum diaktifkan. API sudah siap, tetapi database D1 khusus Ellaria Cloud dan workspace awal belum dibuat.',true);}
   else if(res.status===403){showNotice('Akses ditolak. Periksa Cloudflare Access untuk akun Founder.',true);}
   else throw new Error(data.message||'Gagal memuat project.');
   list.replaceChildren(node('div','empty','Project belum tersedia sampai database Cloud siap.'));
   return;
  }
  renderProjects(Array.isArray(data.projects)?data.projects:[]);
 }catch(error){showNotice(error instanceof Error?error.message:'Terjadi kesalahan.',true);list.replaceChildren(node('div','empty','Project belum dapat dimuat.'));}
 finally{refreshButton.disabled=false;refreshButton.textContent='↻ Refresh';}
}
form.addEventListener('submit',async(event)=>{
 event.preventDefault();clearNotice();
 const name=document.getElementById('project-name').value.trim();
 const slug=document.getElementById('project-slug').value.trim().toLowerCase();
 createButton.disabled=true;createButton.textContent='Creating…';
 try{
  const res=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({name,slug})});
  const data=await res.json();
  if(!res.ok||!data.success){
   const message=data.error==='PROJECT_SLUG_TAKEN'?'Slug sudah digunakan. Pilih slug lain.':data.message||'Project gagal dibuat.';
   throw new Error(message);
  }
  form.reset();showNotice('Project berhasil dibuat.');await loadProjects();
 }catch(error){showNotice(error instanceof Error?error.message:'Terjadi kesalahan.',true);}
 finally{createButton.disabled=false;createButton.textContent='Create project';}
});
refreshButton.addEventListener('click',loadProjects);
loadProjects();
