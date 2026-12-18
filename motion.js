const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const select=selector=>[...document.querySelectorAll(selector)];
const running=new Set();
const entrances=new IntersectionObserver(entries=>entries.forEach(entry=>{if(!entry.isIntersecting)return;entrances.unobserve(entry.target);if(reduced.matches)return;const animation=entry.target.animate([{opacity:0,translate:'0 10px'},{opacity:1,translate:'0 0'}],{duration:380,delay:Number(entry.target.dataset.motionDelay||0),easing:'cubic-bezier(.16,1,.3,1)'});running.add(animation);animation.finished.catch(()=>{}).finally(()=>running.delete(animation));}),{threshold:.12});
select('.sampler-preview,.avatar-editor,.site-footer,.studio-path,.band').forEach((element,index)=>{element.dataset.motionDelay=String((index%3)*75);entrances.observe(element);});
function motionPreference(){document.body.classList.toggle('motion-reduced',reduced.matches);if(reduced.matches){running.forEach(animation=>animation.cancel());}}
reduced.addEventListener('change',motionPreference);motionPreference();
document.addEventListener('visibilitychange',()=>document.body.classList.toggle('motion-paused',document.hidden));
