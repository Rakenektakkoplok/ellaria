const notice=document.getElementById('notice');
const list=document.getElementById('project-list');
const form=document.getElementById('create-form');
const createButton=document.getElementById('create-button');
const refreshButton=document.getElementById('refresh-projects');
const dialog=document.getElementById('repo-dialog');
const installationSelect=document.getElementById('installation-select');
const repositorySelect=document.getElementById('repository-select');
const branchSelect=document.getElementById('branch-select');
const loadRepositoriesButton=document.getElementById('load-repositories');
const connectRepositoryButton=document.getElementById('connect-repository');
const dialogHelp=document.getElementById('repo-dialog-help');
let activeProjectId=null;
function showNotice(message,isError=false){notice.textContent=message;notice.className='notice show'+(isError?' error':'');}
function clearNotice(){notice.textContent='';notice.className='notice';}
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
async function api(url,options={}){
 const res=await fetch(url,{...options,headers:{Accept:'application/json',...(options.headers||{})},cache:'no-store'});
 const data=await res.json().catch(()=>({success:false,message:'Respons server tidak valid.'}));
 if(!res.ok||!data.success){
  const messages={
   GITHUB_APP_NOT_CONFIGURED:'GitHub App belum dikonfigurasi di server.',
   GITHUB_APP_KEY_INVALID:'Private key GitHub App tidak valid.',
   INSTALLATION_NOT_FOUND:'Installation tidak ditemukan. Pastikan GitHub App sudah dipasang dan webhook diterima.',
   GITHUB_INSTALLATION_ACCESS_FAILED:'GitHub menolak akses installation. Periksa izin GitHub App.',
   REPOSITORY_NOT_AVAILABLE:'Repository tidak tersedia pada installation yang dipilih.',
   BRANCH_NOT_AVAILABLE:'Branch tersebut tidak tersedia pada repository.',
   CLOUD_STORAGE_NOT_CONFIGURED:'Database control plane belum dikonfigurasi.'
  };
  throw new Error(messages[data.error]||data.message||data.error||'Permintaan gagal.');
 }
 return data;
}
function renderProjects(projects){
 list.replaceChildren();
 if(!projects.length){list.append(node('div','empty','Belum ada project. Buat project pertama untuk memulai.'));return;}
 for(const project of projects){
  const item=node('article','project-item');
  const main=node('div','project-main');
  main.append(node('div','project-mark','◫'));
  const detail=node('div');
  detail.append(node('strong','',project.name),node('small','',project.slug+' · '+(project.repository_full_name||'Repository belum terhubung')+' · production: '+(project.production_branch||'main')));
  main.append(detail);
  const actions=node('div','project-actions');
  const history=node('a','btn project-history','Deployments');history.href='/deployments?project_id='+encodeURIComponent(project.id);actions.append(history);
  const connect=node('button','btn project-connect',project.repository_full_name?'Change repo':'Connect GitHub');
  connect.type='button';connect.addEventListener('click',()=>openRepositoryDialog(project.id));
  actions.append(connect);
  item.append(main,actions);
  list.append(item);
 }
}
async function loadProjects(){
 refreshButton.disabled=true;refreshButton.textContent='Loading…';
 try{
  const data=await api('/api/projects');
  renderProjects(Array.isArray(data.projects)?data.projects:[]);
 }catch(error){
  showNotice(error instanceof Error?error.message:'Gagal memuat project.',true);
  list.replaceChildren(node('div','empty','Project belum dapat dimuat.'));
 }finally{refreshButton.disabled=false;refreshButton.textContent='↻ Refresh';}
}
async function loadInstallations(){
 installationSelect.replaceChildren(new Option('Loading installations…',''));
 repositorySelect.replaceChildren(new Option('Pilih installation terlebih dahulu',''));
 branchSelect.replaceChildren(new Option('Pilih repository terlebih dahulu',''));
 repositorySelect.disabled=true;branchSelect.disabled=true;connectRepositoryButton.disabled=true;
 const data=await api('/api/github/repositories');
 installationSelect.replaceChildren();
 if(!Array.isArray(data.installations)||!data.installations.length){
  installationSelect.append(new Option('Belum ada GitHub installation',''));
  dialogHelp.textContent='Pasang GitHub App ke akun atau organisasi GitHub, lalu pastikan webhook Installation aktif.';
  return;
 }
 installationSelect.append(new Option('Pilih akun GitHub',''));
 for(const item of data.installations){
  installationSelect.append(new Option(item.account_login+' ('+item.account_type+')',item.installation_id));
 }
 dialogHelp.textContent='Pilih installation, lalu muat daftar repository.';
}
async function loadRepositories(){
 const id=installationSelect.value;
 repositorySelect.replaceChildren(new Option('Loading repositories…',''));
 branchSelect.replaceChildren(new Option('Pilih repository terlebih dahulu',''));
 repositorySelect.disabled=true;branchSelect.disabled=true;connectRepositoryButton.disabled=true;
 if(!id){dialogHelp.textContent='Pilih GitHub installation terlebih dahulu.';return;}
 loadRepositoriesButton.disabled=true;
 try{
  const data=await api('/api/github/repositories?installation_id='+encodeURIComponent(id));
  repositorySelect.replaceChildren(new Option('Pilih repository',''));
  for(const repo of data.repositories||[]){
   repositorySelect.append(new Option(repo.full_name+(repo.private?' · Private':''),String(repo.id)));
  }
  repositorySelect.disabled=false;
  dialogHelp.textContent=(data.truncated?'Menampilkan maksimal 300 repository. ':'')+(data.repositories?.length?'Pilih repository yang akan dihubungkan.':'Tidak ada repository yang dapat diakses.');
 }catch(error){
  repositorySelect.replaceChildren(new Option('Gagal memuat repository',''));
  dialogHelp.textContent=error instanceof Error?error.message:'Gagal memuat repository.';
 }finally{loadRepositoriesButton.disabled=false;}
}
async function openRepositoryDialog(projectId){
 activeProjectId=projectId;dialogHelp.textContent='Memuat GitHub installation…';
 if(typeof dialog.showModal==='function')dialog.showModal();
 else{showNotice('Browser ini belum mendukung dialog repository.',true);return;}
 try{await loadInstallations();}catch(error){dialogHelp.textContent=error instanceof Error?error.message:'Gagal memuat installation.';}
}
installationSelect.addEventListener('change',loadRepositories);
loadRepositoriesButton.addEventListener('click',loadRepositories);
async function loadBranches(){
 const installationId=installationSelect.value;
 const repositoryId=repositorySelect.value;
 branchSelect.replaceChildren(new Option('Loading branches…',''));
 branchSelect.disabled=true;connectRepositoryButton.disabled=true;
 if(!installationId||!repositoryId){branchSelect.replaceChildren(new Option('Pilih repository terlebih dahulu',''));return;}
 try{
  const data=await api('/api/github/repositories?installation_id='+encodeURIComponent(installationId)+'&repository_id='+encodeURIComponent(repositoryId));
  branchSelect.replaceChildren(new Option('Pilih production branch',''));
  for(const branch of data.branches||[])branchSelect.append(new Option(branch.name,branch.name));
  if(data.default_branch&&!Array.from(branchSelect.options).some(option=>option.value===data.default_branch)){
   branchSelect.append(new Option(data.default_branch+' · default',data.default_branch));
  }
  branchSelect.disabled=false;
  if(data.default_branch)branchSelect.value=data.default_branch;
  connectRepositoryButton.disabled=!branchSelect.value;
  dialogHelp.textContent=(data.truncated?'Menampilkan maksimal 300 branch. ':'')+'Pilih branch yang akan digunakan untuk Production.';
 }catch(error){
  branchSelect.replaceChildren(new Option('Gagal memuat branches',''));
  dialogHelp.textContent=error instanceof Error?error.message:'Gagal memuat branches.';
 }
}
repositorySelect.addEventListener('change',loadBranches);
branchSelect.addEventListener('change',()=>{connectRepositoryButton.disabled=!branchSelect.value;});
connectRepositoryButton.addEventListener('click',async()=>{
 if(!activeProjectId||!installationSelect.value||!repositorySelect.value||!branchSelect.value)return;
 connectRepositoryButton.disabled=true;connectRepositoryButton.textContent='Connecting…';
 try{
  const data=await api('/api/github/repositories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
   project_id:activeProjectId,installation_id:installationSelect.value,repository_id:repositorySelect.value,production_branch:branchSelect.value
  })});
  dialog.close();showNotice('Repository '+data.repository.full_name+' berhasil dihubungkan. Build belum dijalankan.');
  await loadProjects();
 }catch(error){dialogHelp.textContent=error instanceof Error?error.message:'Gagal menghubungkan repository.';}
 finally{connectRepositoryButton.disabled=!repositorySelect.value||!branchSelect.value;connectRepositoryButton.textContent='Connect repository';}
});
form.addEventListener('submit',async(event)=>{
 event.preventDefault();clearNotice();
 const name=document.getElementById('project-name').value.trim();
 const slug=document.getElementById('project-slug').value.trim().toLowerCase();
 createButton.disabled=true;createButton.textContent='Creating…';
 try{
  await api('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,slug})});
  form.reset();showNotice('Project berhasil dibuat.');await loadProjects();
 }catch(error){showNotice(error instanceof Error?error.message:'Project gagal dibuat.',true);}
 finally{createButton.disabled=false;createButton.textContent='Create project';}
});
refreshButton.addEventListener('click',loadProjects);
loadProjects();
