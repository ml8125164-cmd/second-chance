import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const cfg = window.NF_CONFIG || {};
const configured = /^https:\/\/.+\.supabase\.co$/.test(cfg.SUPABASE_URL || '') && !!cfg.SUPABASE_ANON_KEY && !String(cfg.SUPABASE_ANON_KEY).includes('YOUR_');
const status = document.getElementById('backendStatus');
const authBox = document.getElementById('authBox');
const authForm = document.getElementById('realAuthForm');
const authMessage = document.getElementById('authMessage');
const signOutBtn = document.getElementById('signOutBtn');
let supabase = null;

function say(message, bad=false) {
  if (!authMessage) return;
  authMessage.textContent = message;
  authMessage.dataset.error = bad ? 'true' : 'false';
}
function setStatus(message) { if (status) status.textContent = message; }
function showAuth() { if (authBox) authBox.hidden = false; }
function hideAuth() { if (authBox) authBox.hidden = true; }

if (!configured) {
  setStatus('Backend not connected — add Supabase keys');
  showAuth();
} else {
  supabase = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  setStatus('Connecting securely…');
  supabase.auth.getSession().then(({data, error}) => {
    if (error) return setStatus('Connection error');
    updateSession(data.session);
  });
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      const form = document.getElementById('newPasswordForm');
      if (form) form.hidden = false;
      say('Choose a new password to finish account recovery.');
    }
    updateSession(session);
  });
}

function paintAvatar(id, url, initial) {
  const el=document.getElementById(id); if(!el)return;
  el.replaceChildren();
  if(url){const img=document.createElement('img');img.src=url;img.alt='Profile photo';el.append(img);}
  else el.textContent=initial||'N';
}
function showAgeGate(statusText) {
  const el=document.getElementById('peopleResults');
  if(el) el.textContent=statusText;
  const messages=document.getElementById('chatStatus');
  if(messages) messages.textContent=statusText;
}
async function updateSession(session) {
  if (!session) {
    setStatus('Not signed in');
    showAuth();
    if (signOutBtn) signOutBtn.hidden = true;
    return;
  }
  hideAuth();
  if (signOutBtn) signOutBtn.hidden = false;
  setStatus(`Connected · ${session.user.email}`);
  // Fetch only the signed-in member's own profile.
  const { data, error } = await supabase.from('profiles').select('display_name, username, bio, interests, age_band, age_assurance_status, region, language, avatar_url, discoverable, notifications_enabled, quiet_hours').eq('id', session.user.id).maybeSingle();
  if (error) { say('Signed in, but profile could not be loaded. Check the database setup.', true); return; }
  if (!data) { say('Account created. Complete your profile in the next setup step.'); return; }
  // Reflect the authenticated database profile in the visible interface.
  const displayName = data.display_name || session.user.email.split('@')[0];
  ['sideName','homeName','profileName'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = displayName; });
  const initial = displayName.charAt(0).toUpperCase();
  ['sideAvatar','topAvatar','homeAvatar','profileAvatar'].forEach(id => paintAvatar(id,data.avatar_url,initial));
  const ageLabel = (data.age_band === 'under18' ? 'Under 18 space' : 'Adult space') + ' · ' + (data.age_assurance_status==='verified'?'Age checked':'Age check pending');
  const disc=document.getElementById('discoverableSetting'); if(disc)disc.checked=data.discoverable!==false;
  const ns=document.getElementById('notificationsSetting'); if(ns)ns.checked=data.notifications_enabled!==false;
  const qh=document.getElementById('quietHoursSetting'); if(qh)qh.checked=data.quiet_hours!==false;
  const regionSelect=document.getElementById('regionSelect'); if(regionSelect&&data.region)regionSelect.value=data.region;
  const languageSelect=document.getElementById('languageSelect'); if(languageSelect&&data.language)languageSelect.value=data.language;
  const bioEl=document.getElementById('profileBio'); if(bioEl)bioEl.textContent=data.bio||((data.interests||[]).join(' · ')||data.region||'');
  const tags=document.getElementById('profileTags'); if(tags)tags.textContent=(data.interests||[]).join(' · ');
  const avatarStatus=document.getElementById('avatarStatus'); if(avatarStatus)avatarStatus.textContent=data.avatar_url?'Profile photo saved.':'You have not added a profile photo yet.';
  const ageBox=document.getElementById('ageAssuranceStatus'); if(ageBox)ageBox.textContent=ageLabel;
  const sideStatus = document.getElementById('sideStatus'); if (sideStatus) sideStatus.textContent = ageLabel;
  try {
    const communities = await window.NF_BACKEND.listCommunities();
    setStatus(`Connected · ${communities.length} communities available`);
  } catch (e) { setStatus('Signed in · database access needs checking'); }
}

if (authForm) authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!supabase) return say('Add your Supabase URL and public anon key to config.js first.', true);
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const mode = document.getElementById('authMode').value;
  const displayName = document.getElementById('authDisplayName').value.trim();
  const ageBand = document.getElementById('authAgeBand').value;
  const region = document.getElementById('authRegion').value;
  const username = document.getElementById('authUsername')?.value.trim();
  const interests = Array.from(document.getElementById('authInterests')?.selectedOptions || []).map(o => o.value);
  if (mode === 'signup' && (!displayName || !username || !/^[A-Za-z0-9_]{3,20}$/.test(username) || !ageBand || !region || interests.length === 0)) return say('Complete your profile, choose a valid username and select at least one interest.', true);
  say('Please wait…');
  if (mode === 'signup') {
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: displayName, username, age_band: ageBand, region, interests } } });
    if (error) return say(error.message, true);
    if (data.user && data.session) {
      const { error: profileError } = await supabase.from('profiles').upsert({ id: data.user.id, display_name: displayName, username, age_band: ageBand, region, interests, language: 'en' });
      if (profileError) return say('Account created, but profile setup failed: ' + profileError.message, true);
      say('Account created successfully.');
    } else say('Check your email to confirm your account, then sign in.');
  } else {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return say(error.message, true);
    say('Signed in successfully.');
  }
});

const newPasswordForm = document.getElementById('newPasswordForm');
if (newPasswordForm) newPasswordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const password = document.getElementById('newPassword').value;
  if (password.length < 8) return say('Use at least 8 characters.', true);
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return say(error.message, true);
  newPasswordForm.hidden = true;
  say('Password updated. You can now sign in with your new password.');
});

const forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
if (forgotPasswordBtn) forgotPasswordBtn.addEventListener('click', async () => {
  if (!supabase) return say('Backend is not configured yet.', true);
  const email = document.getElementById('authEmail').value.trim();
  if (!email) return say('Enter your email address first.', true);
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) return say(error.message, true);
  say('If the address belongs to an account, a recovery email will be sent.');
});

const findPeopleBtn = document.getElementById('findPeopleBtn');
if (findPeopleBtn) findPeopleBtn.addEventListener('click', async () => {
  const box=document.getElementById('peopleResults');
  if(!supabase){box.textContent='Please sign in first.';return;}
  const {data:{user}}=await supabase.auth.getUser();
  if(!user){box.textContent='Please sign in first.';return;}
  const {data:me,error:meError}=await supabase.from('profiles').select('age_assurance_status,age_band').eq('id',user.id).maybeSingle();
  if(meError){box.textContent='Could not check your account status: '+meError.message;return;}
  if(!me||me.age_assurance_status!=='verified'){
    box.textContent='People search is paused until an independent age-assurance provider verifies your age group. Your selected age band alone is not verification.';
    return;
  }
  box.textContent='Searching eligible members in your age group…';
  const {data,error}=await supabase.rpc('nf_discover_people',{
    p_search:document.getElementById('peopleSearch').value.trim()||null,
    p_country:document.getElementById('peopleCountry').value||null,
    p_interest:document.getElementById('peopleInterest').value||null,p_limit:30
  });
  if(error){box.textContent='Directory unavailable: '+error.message;return;}
  if(!data||!data.length){box.textContent='No age-assured members match these filters yet.';return;}
  box.replaceChildren();
  for(const person of data){
    const card=document.createElement('article');card.className='card';card.dataset.userId=person.user_id;
    const head=document.createElement('div');head.className='person-card-head';
    if(person.avatar_url){const img=document.createElement('img');img.className='person-avatar';img.src=person.avatar_url;img.alt='';head.append(img);}else{const initial=document.createElement('div');initial.className='avatar';initial.textContent=(person.display_name||'M')[0].toUpperCase();head.append(initial);}
    const title=document.createElement('div');const h=document.createElement('h3');h.textContent=person.display_name||'Member';const handle=document.createElement('p');handle.className='muted';handle.textContent='@'+person.username+' · '+person.region;title.append(h,handle);head.append(title);
    const bio=document.createElement('p');bio.textContent=person.bio||'A member of Nobody Forgotten.';
    const tags=document.createElement('p');tags.className='fineprint';tags.textContent=(person.interests||[]).join(' · ');
    const actions=document.createElement('div');actions.className='person-actions';
    const open=document.createElement('button');open.type='button';open.className='btn primary';open.textContent='Open conversation';open.addEventListener('click',async()=>{selectedMember=person.user_id;await openConversation(person.user_id,person.display_name);});
    const report=document.createElement('button');report.type='button';report.className='btn outline';report.textContent='Report';report.addEventListener('click',()=>{selectedMember=person.user_id;const reason=prompt('Briefly explain the concern. Do not include private information.');if(reason&&reason.trim().length>=3)reportMember(person.user_id,reason.trim());});
    const block=document.createElement('button');block.type='button';block.className='text-btn';block.textContent='Block';block.addEventListener('click',async()=>{if(confirm('Block this member?'))await blockMember(person.user_id);});
    actions.append(open,report,block);card.append(head,bio,tags,actions);box.append(card);
  }
});
const modeSelect = document.getElementById('authMode');
if (modeSelect) modeSelect.addEventListener('change', () => {
  document.querySelectorAll('[data-signup-only]').forEach(el => el.hidden = modeSelect.value !== 'signup');
});
if (signOutBtn) signOutBtn.addEventListener('click', async () => {
  if (supabase) { const {error} = await supabase.auth.signOut(); if (error) say(error.message, true); }
});

// A safe, read-only smoke test for the live database. Membership writes are enabled
// only after a signed-in account and matching age-band policy are configured.
window.NF_BACKEND = {
  get client() { return supabase; },
  async listCommunities() {
    if (!supabase) throw new Error('Backend is not configured');
    const {data:profile,error:profileError}=await supabase.from('profiles').select('age_assurance_status,age_band').eq('id',(await supabase.auth.getUser()).data.user.id).maybeSingle();
    if(profileError)throw profileError;
    if(profile?.age_assurance_status!=='verified')return [];
    const {data, error} = await supabase.from('communities').select('id, name, description, category, age_band').eq('is_active', true).eq('age_band',profile.age_band).order('name');
    if (error) throw error;
    return data;
  },
  async listMyMemberships() {
    if(!supabase)throw new Error('Backend is not configured');
    const {data,error}=await supabase.from('memberships').select('community_id');if(error)throw error;return data.map(x=>x.community_id);
  },
  async joinCommunity(id) {
    const {data:{user}}=await supabase.auth.getUser();
    const {error}=await supabase.from('memberships').insert({user_id:user.id,community_id:id});if(error)throw error;
  },
  async leaveCommunity(id) {
    const {data:{user}}=await supabase.auth.getUser();
    const {error}=await supabase.from('memberships').delete().eq('user_id',user.id).eq('community_id',id);if(error)throw error;
  }
};


// Database-backed communities replace the local preview cards after authentication.
async function renderLiveCommunities(){
 if(!supabase)return;
 const discover=document.getElementById('discoverCircles'),home=document.getElementById('homeCircles'),joinedBox=document.getElementById('joinedCircles');
 if(!discover)return;
 let communities,memberships;
 try{communities=await window.NF_BACKEND.listCommunities();memberships=await window.NF_BACKEND.listMyMemberships();}
 catch(e){discover.textContent='Communities could not load: '+e.message;return;}
 if(!communities.length){const msg='Communities are safely locked until an approved age-assurance provider verifies your age group.';discover.textContent=msg;if(home)home.textContent=msg;if(joinedBox)joinedBox.textContent='No joined communities yet.';return;}
 const makeCard=(c)=>{const card=document.createElement('article');card.className='circle-card';const info=document.createElement('div');info.className='circle-info';const cat=safeText('span',c.category,'kicker');const name=safeText('h3',c.name);const desc=safeText('p',c.description);const meta=document.createElement('div');meta.className='circle-meta';const button=document.createElement('button');button.dataset.liveJoin=c.id;button.textContent=memberships.includes(c.id)?'Leave':'Join circle';meta.append(button);info.append(cat,name,desc,meta);card.append(info);return card;};
 discover.replaceChildren(...communities.map(makeCard));if(home)home.replaceChildren(...communities.slice(0,4).map(makeCard));if(joinedBox){const mine=communities.filter(c=>memberships.includes(c.id));joinedBox.replaceChildren(...mine.map(makeCard));if(!mine.length)joinedBox.textContent='You have not joined a community yet.';}
}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-live-join]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();b.disabled=true;try{const id=b.dataset.liveJoin;const joined=await window.NF_BACKEND.listMyMemberships();if(joined.includes(id))await window.NF_BACKEND.leaveCommunity(id);else await window.NF_BACKEND.joinCommunity(id);await renderLiveCommunities();}catch(err){say('Community action unavailable: '+err.message,true);}finally{b.disabled=false;}},true);
// Real private messaging, kindness notes, reporting and blocking.
let activeChatUser = null;
let activeChatName = '';
let chatChannel = null;
const chatStatus = document.getElementById('chatStatus');
const chatMessages = document.getElementById('chatMessages');
const chatHeader = document.getElementById('chatHeader');
const chatForm = document.getElementById('chatForm');
const conversationList = document.getElementById('conversationList');
let selectedMember = null;
function chatSay(message, bad=false) { if (chatStatus) { chatStatus.textContent=message; chatStatus.dataset.error=bad?'true':'false'; } }
function safeText(tag, value, className) { const el=document.createElement(tag); el.textContent=value ?? ''; if(className)el.className=className; return el; }
async function loadConversationList() {
  if (!supabase || !conversationList) return;
  const {data:{user}}=await supabase.auth.getUser(); if(!user)return;
  const {data,error}=await supabase.from('direct_messages').select('sender_id,recipient_id,body,created_at').or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`).order('created_at',{ascending:false}).limit(100);
  if(error){conversationList.textContent='Conversations unavailable: '+error.message;return;}
  const ids=[...new Set((data||[]).map(m=>m.sender_id===user.id?m.recipient_id:m.sender_id))];
  if(!ids.length){conversationList.textContent='No conversations yet. Find a verified member in People worldwide.';return;}
  const {data:profiles,error:contactsError}=await supabase.rpc('nf_chat_contacts');
  if(contactsError){conversationList.textContent='Contact list unavailable: '+contactsError.message;return;}
  conversationList.replaceChildren();
  for(const person of profiles||[]){const b=document.createElement('button');b.type='button';b.className='conversation-item';b.textContent=person.display_name+' · @'+person.username;b.addEventListener('click',()=>openConversation(person.user_id,person.display_name));conversationList.append(b);}
}
async function openConversation(userId,name){
  if(!supabase)return;
  activeChatUser=userId;activeChatName=name||'Member';
  if(chatHeader)chatHeader.textContent='Conversation with '+activeChatName;
  if(chatMessages)chatMessages.replaceChildren(safeText('p','Loading messages…','muted'));
  if(chatChannel){await supabase.removeChannel(chatChannel);chatChannel=null;}
  await refreshMessages();
  chatChannel=supabase.channel('nf-chat-'+[userId].join('-')).on('postgres_changes',{event:'INSERT',schema:'public',table:'direct_messages'},payload=>{const m=payload.new;if(m.sender_id===userId||m.recipient_id===userId)refreshMessages();}).subscribe();
  const f=document.getElementById('chatForm');if(f)f.hidden=false;
  document.getElementById('view-messages')?.scrollIntoView({behavior:'smooth',block:'start'});
  document.querySelector('[data-view="messages"]')?.click();
}
async function refreshMessages(){
  if(!supabase||!activeChatUser||!chatMessages)return;
  const {data:{user}}=await supabase.auth.getUser();if(!user)return;
  const {data,error}=await supabase.from('direct_messages').select('id,sender_id,recipient_id,body,is_kindness,created_at').or(`and(sender_id.eq.${user.id},recipient_id.eq.${activeChatUser}),and(sender_id.eq.${activeChatUser},recipient_id.eq.${user.id})`).order('created_at',{ascending:true}).limit(200);
  if(error){chatMessages.replaceChildren(safeText('p','Messages unavailable. Access is limited to age-assured members in the same age group. '+error.message,'muted'));return;}
  await supabase.from('direct_messages').update({read_at:new Date().toISOString()}).eq('sender_id',activeChatUser).eq('recipient_id',user.id).is('read_at',null);
  chatMessages.replaceChildren();
  for(const m of data||[]){const mine=m.sender_id===user.id;const item=document.createElement('article');item.className='chat-bubble '+(mine?'mine':'theirs');if(m.is_kindness)item.append(safeText('strong','♡ Message not forgotten · '));item.append(safeText('p',m.body));item.append(safeText('small',new Date(m.created_at).toLocaleString()));if(!mine){const report=document.createElement('button');report.type='button';report.className='text-btn';report.textContent='Report message';report.addEventListener('click',async()=>{const reason=prompt('Why are you reporting this message?');if(!reason||reason.trim().length<3)return;const {error}=await supabase.from('reports').insert({reporter_id:user.id,reported_user_id:m.sender_id,reported_message_id:m.id,reason:reason.trim()});if(error)chatSay('Could not report message: '+error.message,true);else chatSay('Message report sent to moderation.');});item.append(report);}chatMessages.append(item);}
  chatMessages.scrollTop=chatMessages.scrollHeight;
}
if(chatForm)chatForm.hidden=true;
if(chatForm)chatForm.addEventListener('submit',async e=>{
  e.preventDefault();if(!supabase||!activeChatUser)return chatSay('Choose a conversation first.',true);
  const {data:{user}}=await supabase.auth.getUser();const body=document.getElementById('chatInput').value.trim();if(!body)return;
  const btn=chatForm.querySelector('button[type="submit"]');btn.disabled=true;
  const {error}=await supabase.from('direct_messages').insert({sender_id:user.id,recipient_id:activeChatUser,body,is_kindness:document.getElementById('kindnessToggle').checked});
  btn.disabled=false;if(error){chatSay('Message not sent: '+error.message,true);return;}
  document.getElementById('chatInput').value='';document.getElementById('kindnessToggle').checked=false;chatSay('Message sent.');await refreshMessages();await loadConversationList();
});
const translateBtn=document.getElementById('translateDraftBtn');
if(translateBtn)translateBtn.addEventListener('click',async()=>{
  const text=document.getElementById('chatInput').value.trim();if(!text)return chatSay('Write a draft first.',true);
  const endpoint=cfg.TRANSLATE_URL;
  if(!endpoint)return chatSay('Translation is not active yet. The owner must configure a private translation endpoint; message text is not sent to a public translator.',true);
  try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:text,target:document.getElementById('translateTarget').value,format:'text'})});if(!response.ok)throw new Error('Translation service returned an error');const result=await response.json();if(!result.translatedText)throw new Error('No translated text returned');document.getElementById('chatInput').value=result.translatedText;chatSay('Draft translated. Review it before sending.');}catch(err){chatSay('Translation failed: '+err.message,true);}
});
async function reportMember(userId,reason){if(!supabase||!userId)return say('Choose a member first.',true);const {data:{user}}=await supabase.auth.getUser();const {error}=await supabase.from('reports').insert({reporter_id:user.id,reported_user_id:userId,reason});if(error)return say('Report could not be sent: '+error.message,true);say('Report sent to the moderation queue.');}
async function blockMember(userId){if(!supabase||!userId)return say('Choose a member first.',true);const {data:{user}}=await supabase.auth.getUser();const {error}=await supabase.from('blocks').upsert({blocker_id:user.id,blocked_id:userId});if(error)return say('Block could not be saved: '+error.message,true);say('Member blocked. They will no longer appear in discovery or be able to message you.');}
const reportButton=document.getElementById('reportBtn');if(reportButton)reportButton.onclick=()=>{if(!selectedMember)return say('Select a member from People worldwide first.',true);const reason=prompt('Briefly explain what happened (do not include private information):');if(reason&&reason.trim().length>=3)reportMember(selectedMember,reason.trim());};
const blockButton=document.getElementById('blockBtn');if(blockButton)blockButton.onclick=()=>{if(!selectedMember)return say('Select a member from People worldwide first.',true);if(confirm('Block this member?'))blockMember(selectedMember);};
async function loadNotifications(){
 if(!supabase)return;
 const list=document.getElementById('notificationList');if(!list)return;
 const {data,error}=await supabase.from('notifications').select('id,kind,title,body,created_at,read_at').order('created_at',{ascending:false}).limit(30);
 if(error){list.textContent='Notifications unavailable: '+error.message;return;}
 const unread=(data||[]).filter(n=>!n.read_at).length;
 const badge=document.getElementById('notificationCount');if(badge){badge.hidden=!unread;badge.textContent=unread>9?'9+':String(unread);}
 list.replaceChildren();
 if(!data||!data.length){list.textContent='No notifications yet.';return;}
 for(const n of data){const item=document.createElement('article');item.className='notification-item'+(!n.read_at?' unread':'');const title=document.createElement('b');title.textContent=n.title;const body=document.createElement('p');body.textContent=n.body;const date=document.createElement('small');date.textContent=new Date(n.created_at).toLocaleString();item.append(title,body,date);item.addEventListener('click',async()=>{if(!n.read_at){await supabase.from('notifications').update({read_at:new Date().toISOString()}).eq('id',n.id);await loadNotifications();}});list.append(item);}
}
const notifBtn=document.getElementById('notificationsBtn');
const notifPanel=document.getElementById('notificationPanel');
if(notifBtn&&notifPanel)notifBtn.addEventListener('click',()=>{notifPanel.hidden=!notifPanel.hidden;if(!notifPanel.hidden)loadNotifications();});
document.getElementById('closeNotifications')?.addEventListener('click',()=>{notifPanel.hidden=true;});
const avatarInput=document.getElementById('avatarUpload');
if(avatarInput)avatarInput.addEventListener('change',async()=>{
 const file=avatarInput.files?.[0];if(!file)return;
 const status=document.getElementById('avatarStatus');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){if(status)status.textContent='Choose a JPG, PNG or WebP image under 5 MB.';avatarInput.value='';return;}
 if(!supabase){if(status)status.textContent='Sign in first.';return;}
 const {data:{user}}=await supabase.auth.getUser();if(!user)return;
 if(status)status.textContent='Uploading profile photo…';
 const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
 const path=user.id+'/avatar.'+ext;
 const {error:uploadError}=await supabase.storage.from('nf-avatars').upload(path,file,{upsert:true,contentType:file.type,cacheControl:'3600'});
 if(uploadError){if(status)status.textContent='Photo upload failed: '+uploadError.message+' (run upgrade_v4.sql first).';return;}
 const {data:publicData}=supabase.storage.from('nf-avatars').getPublicUrl(path);
 const {error:updateError}=await supabase.from('profiles').update({avatar_url:publicData.publicUrl}).eq('id',user.id);
 if(updateError){if(status)status.textContent='Photo uploaded, but profile update failed: '+updateError.message;return;}
 ['sideAvatar','topAvatar','homeAvatar','profileAvatar'].forEach(id=>paintAvatar(id,publicData.publicUrl,'N'));
 if(status)status.textContent='Profile photo saved.';
});
const saveSettingsBtn=document.getElementById('saveSettings');
if(saveSettingsBtn)saveSettingsBtn.addEventListener('click',async()=>{
 if(!supabase)return say('Sign in to save account settings.',true);
 const {data:{user}}=await supabase.auth.getUser();if(!user)return;
 const region=document.getElementById('regionSelect').value;
 const language=document.getElementById('languageSelect').value;
 const discoverable=document.getElementById('discoverableSetting').checked;
 const notifications_enabled=document.getElementById('notificationsSetting').checked;
 const quiet_hours=document.getElementById('quietHoursSetting').checked;
 const {error}=await supabase.from('profiles').update({region,language,discoverable,notifications_enabled,quiet_hours}).eq('id',user.id);
 if(error)return say('Settings could not be saved: '+error.message,true);
 localStorage.setItem('tg_lang',language);say('Your account settings have been saved.');
});
if(supabase) {
 supabase.auth.onAuthStateChange(()=>{loadConversationList();renderLiveCommunities();loadNotifications();});
 setTimeout(()=>{loadConversationList();renderLiveCommunities();loadNotifications();},900);
 supabase.channel('nf-notifications').on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications'},()=>loadNotifications()).subscribe();
}

