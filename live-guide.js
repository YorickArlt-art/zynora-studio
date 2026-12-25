// The guide only moves between views. Pattern edits, downloads and playback
// always require the musician's own gestures on the regular controls.
const q=s=>document.querySelector(s);
const song=!!q('#app #arr');
const de=()=>document.documentElement.lang.startsWith('de');
const t=(a,b)=>de()?a:b;
const live=selector=>[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length);
const show=selector=>live(selector)[0];
const nav=key=>'[data-phone-nav="'+key+'"],[data-ht-view="'+key+'"]';
const coach=document.createElement('aside');
coach.id='z-coach';
coach.setAttribute('role','region');
coach.dataset.userContent='true';
coach.innerHTML=`<div class="z-top"><span class="z-which"></span><button type="button" class="z-toggle">−</button><button type="button" class="z-end">×</button></div>
 <div class="z-details"><div aria-live="polite" aria-atomic="true"><div class="z-title"></div><div class="z-explain"></div></div>
 <div class="z-controls"><button type="button" class="z-prev"></button><span class="z-progress"></span><button type="button" class="z-forward"></button></div></div>`;
const ui=cls=>coach.querySelector('.z-'+cls);
let index=-1,frame,anchor,targets=[],origin,collapsed=false;
const songSteps=[
 ['Kick auswählen','Tippe auf Kick. Du hörst den Klang und bearbeitest die Bassdrum. Deine Änderungen werden im aktuellen Song gespeichert.','.track[data-i="0"]'],
 ['Vier Schläge pro Takt','Tippe auf 01, 05, 09 und 13. Leuchtende Schritte sind schon aktiv. Noch einmal tippen entfernt einen Schlag.',beats([0,4,8,12])],
 ['Beat anhören','Starte mit Play. Die 16 Schritte laufen von links nach rechts. Mit derselben Taste pausierst du.','.play'],
 ['Hi-Hat auswählen','Tippe links auf Hi-Hat. Die Kick bleibt dabei erhalten.','.track[data-i="2"]'],
 ['Zwischen die Kicks','Aktiviere 03, 07, 11 und 15 auf der Hi-Hat. So erklingt sie immer zwischen zwei Kicks.',beats([2,6,10,14])],
 ['Sounds vergleichen','Tippe auf den Soundnamen. Höre einen Klang an und wähle „Übernehmen“. Das ändert die ganze Spur. Mit × behältst du den bisherigen Klang.','.voice'],
 ['Einen zweiten Teil bauen','Die zwei Quadrate kopieren den Abschnitt. Ändere in der Kopie ein paar Schritte. Über den Abschnittsnamen legst du Länge und Namen fest.','[data-a=duplicate]'],
 ['Spuren im Rack','Im Rack liegen die Spuren untereinander. Setze zwei Snares auf 05 und 13. Mit „Alle 16“ siehst du einen ganzen Takt auf einmal.','[data-a=rack]', 'rack'],
 ['Bass und Melodie','Wähle die Bass-Spur und tippe in der Piano Roll auf das Raster. Links hörst du die Töne vor. Ein Schritt spielt einen Ton pro Spur.','[data-a=piano]', 'piano'],
 ['Mehr Platz zum Zeichnen','Mit den vier Ecken vergrößerst du den Editor. Tippe erneut darauf, um die Zeitleiste zurückzuholen.','[data-a=focus]', 'piano'],
 ['Live einspielen','Der rote Punkt startet die Aufnahme der Pads. Spiele auf den farbigen Feldern. Ein weiterer Tipp auf den Punkt beendet die Aufnahme. Alle Treffer rasten im 16er-Raster ein.','[data-a=record]', 'pads'],
 ['Eigene Sounds aufnehmen','Mit dem Mikrofon nimmst du einen kurzen Klang auf oder lädst eine Datei. Wähle den Ausschnitt und höre ihn vor. Erst mit „Übernehmen“ ersetzt du den Sound der Spur.','[data-a=mic]', 'steps'],
 ['Weitere Spuren','„+ Spur“ legt einen neuen Kanal an. Über die drei Punkte im Editor kannst du ihn umbenennen. Bis zu zwölf Spuren sind möglich.','[data-a=addTrack]', 'steps'],
 ['Clips anordnen','Ziehe einen gefüllten Clip auf ein freies Feld. Halte ihn am Handy vorher kurz gedrückt. Die Schere teilt einen Abschnitt in zwei unabhängig bearbeitbare Teile.','[data-a=split]'],
 ['Lautstärke und Stummschalten','Im Mixer passt du die Lautstärke an. M schaltet eine Spur stumm. S spielt sie solo. Erneut tippen hebt das auf.', '#mix .mixer:first-child, [data-a=mix]', 'mix'],
 ['Effekte pro Spur','Über FX wählst du einen Kanal. Drive verzerrt, Tiefpass dämpft die Höhen und Delay erzeugt ein Echo. Mit dem Ein- und Ausschalter vergleichst du den Effekt.','[data-fx="0"]', 'mix'],
 ['Song sichern','Der Pfeil oben öffnet den Export. WAV enthält den Mix, MIDI überträgt die Noten. In der Projektdatei bleiben alle Sounds und Einstellungen erhalten.','[data-a=share]']
];
function beats(indices){return indices.map(i=>'.step[data-i="'+i+'"]').join(',')}
const row='#ht-grid > .ht-grid-row:nth-child(2)';
const samplerSteps=()=>[
 [t('Teste das erste Pad','Try the first pad'),t('Tippe im Trigger-Modus auf Pad 01. Du hörst den Sound. Deine Änderungen im Tutorial bleiben im aktuellen Projekt.','In Trigger mode, tap pad 01 to hear it. Edits you make during this tour stay in your current project.'),'[data-pad="0"]'],
 [t('Dein Sound für Pad 01','Your sound for pad 01'),t('Halte auf dem Handy Pad 01 gedrückt. Am Rechner wählst du Pad 01 und öffnest „Song Studio · 670 Sounds“ in der Bibliothek.','On a phone, hold pad 01. On desktop select pad 01, then open “Song Studio · 670 Sounds” in the library.'),'[data-pad="0"],#zb-bank'],
 [t('Sequencer öffnen','Open the sequencer'),t('Tippe auf Sequencer. Jede Zeile gehört zu einem Pad. Die Zahlen oben zeigen die Schritte eines Takts.','Tap Sequencer. Each row plays a pad. The numbers at the top are the steps in one bar.'),nav('steps')],
 [t('Die Kick setzen','Place your kicks'),t('Tippe in Zeile 01 auf 1, 5, 9 und 13. Bei einem schmalen Raster wechselst du mit der Bereichstaste zu 9–16. Aktive Felder leuchten.','In row 01 tap 1, 5, 9 and 13. In a narrow grid switch to 9–16 with the range button. Active steps light up.'),row+' .ht-step.beat'],
 [t('Hi-Hat ergänzen','Add a hi-hat'),t('In Zeile 07 liegt im Standardset die geschlossene Hi-Hat. Setze sie zwischen die Kicks auf 3, 7, 11 und 15.','Row 07 holds the closed hi-hat in the default kit. Add hits between kicks on 3, 7, 11 and 15.'),'#ht-grid > .ht-grid-row:nth-child(8) .ht-step:nth-child(4n+4)'],
 [t('Dein Pattern abspielen','Play your pattern'),t('Drücke Play. Bei mehreren Takten kannst du die nächsten Takte einzeln füllen. Stopp setzt die Wiedergabe zurück.','Press Play. If your pattern has multiple bars, fill each one in turn. Stop resets playback.'),'#ht-play'],
 [t('Part Mute ausprobieren','Try part mute'),t('Wähle Stumm (Mute) und tippe auf ein Pad. Es wird stumm. Tippe erneut, um es zurückzuholen. Wähle danach Trigger.','Select Mute and tap a pad to silence it. Tap it again to bring it back, then return to Trigger.'),'[data-phone-mode=mute],#ht-mode'],
 [t('Projekt sichern','Save your project'),t('Unter Werkzeuge → Projekte & Export oder oben am PC findest du WAV zum Anhören und Backup zum Weiterarbeiten. Dein Projekt bleibt lokal gespeichert.','Find WAV for listening and Backup for editing under Tools → Projects & Export, or above on desktop. Your project is saved locally.'),'[data-phone-nav=tools],#ht-backup,#ht-export']
];
function mount(){
 const host=song?(q('#sheet[open]')||document.body):(q('dialog.phone-library[open],dialog.phone-sheet[open],#ht-help-dialog[open]')||q('#studio-dialog'));
 if(coach.parentNode!==host){
   if(host.matches('.phone-library'))host.prepend(coach);else host.append(coach);
   if(coach.showPopover){
     coach.setAttribute('popover','manual');
     try{coach.showPopover()}catch{coach.removeAttribute('popover')}
   }
 }
}
function stepInfo(){
 let [title,body,selector]=(song?songSteps:samplerSteps())[index];
 if(song){
   if(q('#sheet[open]')){
     if(show('.hit .listen')){
       title='Sounds vorhören';
       body='Tippe auf einen Namen zum Vorhören. Mit dem Stern merkst du dir einen Sound. „Übernehmen“ setzt ihn ein. Schließe mit ×, um ihn nur zu testen.';
       selector=show('#commitSound:enabled')?'#commitSound':'.hit:nth-child(2) .listen';
       if(selector==='#commitSound'){
         title='Auswahl übernehmen';
         body='Tippe auf „Übernehmen“, um die Spur zu wechseln. Die gesetzten Schritte bleiben erhalten.';
       }
     }else if(show('[data-a=wav]'))selector='[data-a=wav],[data-a=json]';
     else selector='#sheet [data-a=close]';
   }else if([1,4].includes(index)){
     const track=index===1?0:2;
     if(!q('.track.sel[data-i="'+track+'"]')){
       selector='.track[data-i="'+track+'"]';
       body='Wähle zuerst '+(track===0?'Kick':'Hi-Hat')+' links in der Spurliste.';
     }else if(!show('.step')){
       selector='[data-a=steps]';body='Tippe auf Steps, um das Raster einzublenden.';
     }else{
       const active=live(selector).filter(el=>el.getAttribute('aria-pressed')==='true').length;
       if(active===4)body='Alle vier Schläge sind gesetzt. Du kannst jetzt weitergehen.';
       else title+=' · '+active+'/4';
     }
   }else if(index===7&&show('.zr-fit'))selector='.zr-fit';
   else if(index===8)selector='.track[data-i="3"]';
   else if(index===14&&show('#mix .mixer'))selector='#mix .mixer:first-child';
   else if(index===15&&show('#mix .mcRack'))selector='#mix [data-param=drive]';
   else if(index===15&&show('[data-a=mix]')&&!show('[data-fx]'))selector='[data-a=mix]';
 }else{
   if(show('.phone-library[open]')){
     title=t('Sounds vergleichen','Compare sounds');
     body=t('Öffne „Song Studio · 670 Sounds“. Mit ▶ hörst du vor, der Name weist den Klang zu. Mit × behältst du den bisherigen Sound.','Open “Song Studio · 670 Sounds”. Press ▶ to preview or tap a name to assign. Close with × to keep your sound.');
     selector=q('#zb-bank')?.getAttribute('aria-pressed')==='true'?'.zb-row:first-of-type,.zb-nav + .zb-row':'#zb-bank';
   }else if(show('.phone-sheet[open]'))selector='.phone-tool-items button:nth-child(5)';
   else if(index===1&&show('#zb-compact')){
     selector='#zb-compact';body=t('Tippe auf Sounds und öffne die Bibliothek mit 670 Sounds.','Tap Sounds to open the library of 670 sounds.');
   }
   else if(index===1&&show('#zb-bank')){
     if(q('#zb-bank').getAttribute('aria-pressed')==='true'){
       selector='.zb-nav + .zb-row';
       body=t('Mit ▶ hörst du den Sound an. Klicke auf den Namen, um ihn dem aktiven Pad zuzuweisen.','Press ▶ to preview. Click the name to assign it to the selected pad.');
     }else selector='#zb-bank';
   }
   else if(index===7&&show('[data-phone-proxy=ht-backup]'))selector='[data-phone-proxy=ht-backup]';
   else if([3,4].includes(index)&&!show(selector))selector=nav('steps');
 }
 return [title,body,selector];
}
function clear(){
 for(const el of targets)el.removeAttribute('data-z-focus');
 targets=[];anchor=null;
}
function place(){
 if(index<0)return;
 const box=anchor?.getBoundingClientRect();
 const v=window.visualViewport;
 const width=v?.width||innerWidth,height=v?.height||innerHeight;
 const w=coach.offsetWidth,h=coach.offsetHeight;
 const rects=targets.map(el=>el.getBoundingClientRect());
 const top=12,bottom=height-h-12,left=12,right=width-w-12;
 const centerX=(width-w)/2,centerY=(height-h)/2;
 const upper=box&&box.top+box.height/2>height/2;
 const candidates=[[centerX,upper?top:bottom],[centerX,upper?bottom:top],
  [right,top],[left,top],[right,bottom],[left,bottom],[right,centerY],[left,centerY]];
 if(box&&width>=780){
   if(box.left>w+26)candidates.unshift([box.left-w-16,box.top+(box.height-h)/2]);
   else if(width-box.right>w+26)candidates.unshift([box.right+16,box.top+(box.height-h)/2]);
 }
 if(collapsed)candidates.unshift([right,upper?top:bottom]);
 let x,y,best=Infinity;
 for(let [a,b] of candidates){
   a=Math.max(8,Math.min(width-w-8,a));b=Math.max(8,Math.min(height-h-8,b));
   let cost=0;
   for(const r of rects){
     const dx=Math.min(r.right+6,a+w)-Math.max(r.left-6,a);
     const dy=Math.min(r.bottom+6,b+h)-Math.max(r.top-6,b);
     if(dx>0&&dy>0)cost+=dx*dy;
   }
   if(cost<best){best=cost;x=a;y=b}
   if(!cost)break;
 }
 coach.style.left=Math.max(8,Math.min(x,width-w-8))+(v?.offsetLeft||0)+'px';
 coach.style.top=Math.max(8,Math.min(y,height-h-8))+(v?.offsetTop||0)+'px';
}
function paint(scroll=false){
 if(index<0)return;
 if(!song&&(!q('#studio-dialog[open]')||q('#sampler-workspace').hidden))return end();
 mount();
 const [title,body,selector]=stepInfo();
 const found=live(selector);
 if(found[0]!==anchor||targets.length!==found.length){
   clear();targets=found;anchor=targets[0];
   for(const el of found)el.setAttribute('data-z-focus','');
 }
 if((scroll||show('.phone-library[open]'))&&anchor){
   const b=anchor.getBoundingClientRect();
   if(b.top<52||b.bottom>innerHeight-65)anchor.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
 }
 const total=song?songSteps.length:8;
 const set=(name,txt)=>{if(ui(name).textContent!==txt)ui(name).textContent=txt};
 set('which','LIVE · '+(index+1)+' / '+total);
 set('title',title);set('explain',body);
 set('prev',t('Zurück','Back'));ui('prev').disabled=!index;
 set('forward',index===total-1?t('Fertig','Done'):t('Weiter','Next'));
 const progress=ui('progress');
 if(!progress.children.length)progress.innerHTML='<i></i>'.repeat(total);
 [...progress.children].forEach((el,i)=>el.classList.toggle('done',i<=index));
 coach.classList.toggle('mini',collapsed);
 set('toggle',collapsed?'+':'−');
 ui('toggle').ariaLabel=collapsed?t('Aufklappen','Expand'):t('Einklappen','Minimize');
 place();
}
function update(){if(index>=0&&!frame)frame=requestAnimationFrame(()=>{frame=0;paint()})}
function go(next){
 if(next>=(song?songSteps.length:8)){end();return}
 index=Math.max(0,next);collapsed=false;
 if(song){
   const sheet=q('#sheet[open]');
   if(sheet)sheet.close();
   if(q('#app.focused')&&index!==9)show('[data-a=focus]')?.click();
   const tab=songSteps[index][3]||(index<7?'steps':null);
   if(tab)show('[data-a='+tab+']:not([aria-pressed=true])')?.click();
 }else{
   for(const d of live('.phone-library[open],.phone-sheet[open],#ht-help-dialog[open]'))d.close();
   const tab=index<=1||index===6?'perform':index>=3&&index<=4?'steps':null;
   if(tab&&!show('[data-panel='+tab+']'))show(nav(tab))?.click();
 }
 paint(true);update();
}
function end(){
 index=-1;clear();coach.remove();observer.disconnect();
 if(origin?.isConnected&&origin.getClientRects().length)origin.focus({preventScroll:true});
}
const observer=new MutationObserver(records=>{
 if(records.some(r=>!coach.contains(r.target)&&(r.type==='attributes'||r.addedNodes[0]?.nodeType===1||r.removedNodes[0]?.nodeType===1)))update();
});
function start(el){
 origin=el;
 coach.ariaLabel=t('Live-Tutorial','Live tutorial');ui('end').ariaLabel=t('Tutorial beenden','Close tutorial');
 go(0);
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open']});
}
ui('forward').onclick=()=>go(index+1);
ui('prev').onclick=()=>go(index-1);
ui('toggle').onclick=()=>{collapsed=!collapsed;paint()};
ui('end').onclick=end;
document.addEventListener('keydown',e=>{
 if(index>=0&&e.key==='Escape'){e.preventDefault();e.stopPropagation();end()}
},true);
document.addEventListener('click',e=>{
 const el=e.target.closest('.z-live-start,[data-a=tour]');
 if(el){e.stopPropagation();start(el)}
 else update();
},true);
document.addEventListener('scroll',()=>{if(index>=0)place()},true);
window.addEventListener('resize',update);
window.visualViewport?.addEventListener('resize',update);
window.addEventListener('pagehide',end);
function launch(id){
 const b=document.createElement('button');
 b.id=id;b.className='z-live-start';b.type='button';
 b.innerHTML='<svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="9" cy="9" r="8"/><path d="m7 5 6 4-6 4Z" fill="currentColor" stroke="none"/></svg>Tutorial';
 b.ariaLabel=t('Live-Tutorial starten','Start live tutorial');
 return b;
}
if(song){
 q('#app header').append(launch('z-song-launch'));
 const help=q('[data-a=help]');
 help.title='Hilfe';
}else{
 function install(){
   if(!q('#ht-pads')||q('#z-pad-launch'))return;
   q('[data-panel=perform] .ht-sectionhead').append(launch('z-pad-launch'));
   q('#ht-help-dialog h2')?.after(launch('z-help-launch'));
   const stale=q('.ht-footer span:last-child');
   if(stale)stale.textContent=t('Lokale Projekte · 16-Bit Stereo-WAV','Local projects · 16-bit stereo WAV');
 }
 window.addEventListener('zynora-sampler-ready',install);
 install();
}
